import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DimItem, DimSocket } from 'app/inventory/item-types';
import { DimStore } from 'app/inventory/store-types';
import { Loadout } from 'app/loadout/loadout-types';
import { DEFAULT_SHADER } from 'app/search/d2-known-values';
import { canonicalFilterFormats } from 'app/search/filter-types';
import { buildSearchConfig } from 'app/search/search-config';
import { makeSearchFilterFactory, parseAndValidateQuery } from 'app/search/search-filter';
import {
  DestinyClass,
  DestinyInventoryItemDefinition,
  DestinyItemSubType,
} from 'bungie-api-ts/destiny2';
import { BucketHashes, PlugCategoryHashes } from 'data/d2/generated-enums';
import { setupi18n } from 'testing/test-utils';
import { LoadoutFilterContext } from './loadout-filter-types';
import { buildLoadoutsFiltersMap } from './loadout-search-filter';

describe('buildSearchConfig', () => {
  const searchConfig = buildLoadoutsFiltersMap(2);

  test('generates a reasonable filter map', () => {
    expect(Object.keys(searchConfig.isFilters).sort()).toMatchSnapshot('is filters');
    expect(Object.keys(searchConfig.kvFilters).sort()).toMatchSnapshot('key-value filters');
  });

  test('filter formats specify unambiguous formats ', () => {
    /*
     * We have a bunch of filter formats for which `keyword:value`
     * with purely alphabetic values can be valid syntax. Filters should
     * avoid specifying more than one of these.
     * query and freeform filters are sort of the same thing,
     * except queries are exhaustive and freeform aren't. Overloaded
     * range filters can also accept single words as filter value,
     * because `season:worthy` is actually `season:10` and we don't
     * want these to be mistaken for queries or freeforms.
     */

    for (const filter of searchConfig.allFilters) {
      let formats = canonicalFilterFormats(filter.format);

      if (formats.length < 1) {
        // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
        throw new Error(`filter ${filter.keywords} has no formats`);
      }

      formats = formats.filter(
        (f) => f === 'query' || f === 'freeform' || (f === 'range' && filter.overload),
      );
      if (formats.length > 1) {
        // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
        throw new Error(`filter ${filter.keywords} specifies ambiguous formats ${formats}`);
      }
    }
  });
});

describe('shader filter', () => {
  beforeAll(setupi18n);

  const LUMINOUS_VOID_HASH = 1001;
  const SUPERBLACK_HASH = 1002;
  const CALUS_SELECTED_HASH = 1003;
  const HELMET_DEF_HASH = 2001;
  const WEAPON_DEF_HASH = 2002;

  const itemDefs: Record<number, DestinyInventoryItemDefinition> = {
    [LUMINOUS_VOID_HASH]: {
      hash: LUMINOUS_VOID_HASH,
      displayProperties: { name: 'Luminous Void', description: '' },
      itemSubType: DestinyItemSubType.Shader,
      plug: { plugCategoryHash: PlugCategoryHashes.Shader },
    } as DestinyInventoryItemDefinition,
    [SUPERBLACK_HASH]: {
      hash: SUPERBLACK_HASH,
      displayProperties: { name: 'Superblack', description: '' },
      itemSubType: DestinyItemSubType.Shader,
      plug: { plugCategoryHash: PlugCategoryHashes.Shader },
    } as DestinyInventoryItemDefinition,
    [CALUS_SELECTED_HASH]: {
      hash: CALUS_SELECTED_HASH,
      displayProperties: { name: "Calus's Selected", description: '' },
      itemSubType: DestinyItemSubType.Shader,
      plug: { plugCategoryHash: PlugCategoryHashes.Shader },
    } as DestinyInventoryItemDefinition,
    [DEFAULT_SHADER]: {
      hash: DEFAULT_SHADER,
      displayProperties: { name: 'Default Shader', description: '' },
      itemSubType: DestinyItemSubType.Shader,
      plug: { plugCategoryHash: PlugCategoryHashes.Shader },
    } as DestinyInventoryItemDefinition,
    [HELMET_DEF_HASH]: {
      hash: HELMET_DEF_HASH,
      displayProperties: { name: 'Test Helmet', description: '' },
      inventory: { bucketTypeHash: BucketHashes.Helmet, isInstanceItem: true },
    } as DestinyInventoryItemDefinition,
    [WEAPON_DEF_HASH]: {
      hash: WEAPON_DEF_HASH,
      displayProperties: { name: 'Test Weapon', description: '' },
      inventory: { bucketTypeHash: BucketHashes.KineticWeapons, isInstanceItem: true },
    } as DestinyInventoryItemDefinition,
  };

  const d2Definitions = {
    InventoryItem: {
      get: (h: number) => itemDefs[h],
      getOptional: (h: number) => itemDefs[h],
      getAll: () => itemDefs,
    },
  } as unknown as D2ManifestDefinitions;

  function makeItem(
    id: string,
    hash: number,
    bucketHash: BucketHashes,
    shaderHash: number,
  ): DimItem {
    return {
      id,
      hash,
      name: `Item ${id}`,
      destinyVersion: 2,
      equipment: true,
      bucket: {
        hash: bucketHash,
        inArmor: bucketHash === BucketHashes.Helmet,
        inWeapons: bucketHash === BucketHashes.KineticWeapons,
      },
      sockets: {
        allSockets: [
          {
            socketIndex: 0,
            plugged: { plugDef: itemDefs[shaderHash] },
          } as DimSocket,
        ],
        categories: [],
      },
    } as unknown as DimItem;
  }

  const luminousHelmet = makeItem(
    'helmet-lv',
    HELMET_DEF_HASH,
    BucketHashes.Helmet,
    LUMINOUS_VOID_HASH,
  );
  const superblackWeapon = makeItem(
    'weapon-sb',
    WEAPON_DEF_HASH,
    BucketHashes.KineticWeapons,
    SUPERBLACK_HASH,
  );
  const unshadedHelmet = makeItem(
    'helmet-default',
    HELMET_DEF_HASH,
    BucketHashes.Helmet,
    DEFAULT_SHADER,
  );
  const allItems = [luminousHelmet, superblackWeapon, unshadedHelmet];

  const hunterStore = {
    id: 'hunter-1',
    classType: DestinyClass.Hunter,
  } as DimStore;

  const filtersMap = buildLoadoutsFiltersMap(2);
  const filterFactory = makeSearchFilterFactory({ filtersMap, language: 'en', suggestions: [] }, {
    selectedLoadoutsStore: hunterStore,
    loadoutsByItem: {},
    language: 'en',
    allItems,
    d2Definitions,
  } satisfies LoadoutFilterContext);

  const loadouts: Loadout[] = [
    {
      id: 'item-shader',
      name: 'Item Shader',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [{ id: luminousHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true }],
    },
    {
      id: 'fashion-shader',
      name: 'Fashion Shader',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [{ id: unshadedHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true }],
      parameters: {
        modsByBucket: {
          [BucketHashes.Helmet]: [LUMINOUS_VOID_HASH],
        },
      },
    },
    {
      id: 'override-shader',
      name: 'Socket Override Shader',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [
        {
          id: unshadedHelmet.id,
          hash: HELMET_DEF_HASH,
          amount: 1,
          equip: true,
          socketOverrides: { 0: SUPERBLACK_HASH },
        },
      ],
    },
    {
      id: 'fashion-overrides-item-to-default',
      name: 'Fashion Resets To Default',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [
        { id: luminousHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true },
        { id: superblackWeapon.id, hash: WEAPON_DEF_HASH, amount: 1, equip: true },
      ],
      parameters: {
        modsByBucket: {
          [BucketHashes.Helmet]: [DEFAULT_SHADER],
        },
      },
    },
    {
      id: 'titan-loadout',
      name: 'Wrong Class',
      classType: DestinyClass.Titan,
      clearSpace: false,
      items: [{ id: luminousHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true }],
    },
    {
      id: 'unshaded-loadout',
      name: 'Unshaded',
      classType: DestinyClass.Unknown,
      clearSpace: false,
      items: [{ id: unshadedHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true }],
    },
  ];

  const cases: [query: string, expectedIds: string[]][] = [
    ['shader:"luminous void"', ['item-shader', 'fashion-shader']],
    ['shader:"Luminous Void"', ['item-shader', 'fashion-shader']],
    ['shader:superblack', ['override-shader', 'fashion-overrides-item-to-default']],
    ['shader:"calus\'s selected"', []],
    ['shader:default', []],
  ];

  test('validates shader query syntax', () => {
    expect(parseAndValidateQuery('shader:"luminous void"', filtersMap).valid).toBe(true);
    expect(parseAndValidateQuery('shader:superblack', filtersMap).valid).toBe(true);
  });

  test.each(cases)('query %s matches loadout IDs %j', (query, expectedIds) => {
    const matchedIds = loadouts.filter(filterFactory(query)).map((l) => l.id);
    expect(matchedIds).toEqual(expectedIds);
  });

  test('generates shader suggestions from compatible loadouts', () => {
    const config = buildSearchConfig(
      'en',
      { loadouts, allItems, d2Definitions, selectedLoadoutsStore: hunterStore },
      filtersMap,
    );
    const shaderSuggestions = config.suggestions
      .map((s) => s.rawText)
      .filter((s) => s.startsWith('shader:'));
    expect(shaderSuggestions).toEqual(['shader:', 'shader:"luminous void"', 'shader:superblack']);
  });
});
