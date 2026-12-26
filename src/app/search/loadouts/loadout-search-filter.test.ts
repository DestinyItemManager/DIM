import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DimItem, DimPlug, DimSocket } from 'app/inventory/item-types';
import { DimStore } from 'app/inventory/store-types';
import { UNSET_PLUG_HASH } from 'app/loadout/known-values';
import { Loadout } from 'app/loadout/loadout-types';
import { DEFAULT_ORNAMENTS, DEFAULT_SHADER } from 'app/search/d2-known-values';
import { canonicalFilterFormats } from 'app/search/filter-types';
import { buildSearchConfig } from 'app/search/search-config';
import { makeSearchFilterFactory } from 'app/search/search-filter';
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

describe('perkname and exactperk filters', () => {
  beforeAll(setupi18n);

  const LUMINOUS_VOID_HASH = 1001;
  const SUPERBLACK_HASH = 1002;
  const OUTLAW_HASH = 1003;
  const RAMPAGE_HASH = 1004;
  const REAPER_MOD_HASH = 1005;
  const ORNAMENT_HASH = 1006;
  const MISSING_ITEM_OVERRIDE_HASH = 1007;
  const HELMET_DEF_HASH = 2001;
  const WEAPON_DEF_HASH = 2002;
  const MISSING_WEAPON_DEF_HASH = 2003;
  const DEFAULT_ORNAMENT_HASH = DEFAULT_ORNAMENTS[0];

  const makePlugDef = (
    hash: number,
    name: string,
    itemSubType: DestinyItemSubType,
    plugCategoryHash: PlugCategoryHashes,
  ) =>
    ({
      hash,
      displayProperties: { name, description: '' },
      itemSubType,
      plug: { plugCategoryHash },
    }) as DestinyInventoryItemDefinition;

  const itemDefs: Record<number, DestinyInventoryItemDefinition> = {
    [LUMINOUS_VOID_HASH]: makePlugDef(
      LUMINOUS_VOID_HASH,
      'Luminous Void',
      DestinyItemSubType.Shader,
      PlugCategoryHashes.Shader,
    ),
    [SUPERBLACK_HASH]: makePlugDef(
      SUPERBLACK_HASH,
      'Superblack',
      DestinyItemSubType.Shader,
      PlugCategoryHashes.Shader,
    ),
    [DEFAULT_SHADER]: makePlugDef(
      DEFAULT_SHADER,
      'Default Shader',
      DestinyItemSubType.Shader,
      PlugCategoryHashes.Shader,
    ),
    [ORNAMENT_HASH]: makePlugDef(
      ORNAMENT_HASH,
      'Luxe Visage',
      DestinyItemSubType.Ornament,
      PlugCategoryHashes.ArmorSkinsSharedHead,
    ),
    [DEFAULT_ORNAMENT_HASH]: makePlugDef(
      DEFAULT_ORNAMENT_HASH,
      'Default Ornament',
      DestinyItemSubType.Ornament,
      PlugCategoryHashes.ArmorSkinsSharedHead,
    ),
    [OUTLAW_HASH]: makePlugDef(
      OUTLAW_HASH,
      'Outlaw',
      DestinyItemSubType.None,
      PlugCategoryHashes.Frames,
    ),
    [RAMPAGE_HASH]: makePlugDef(
      RAMPAGE_HASH,
      'Rampage',
      DestinyItemSubType.None,
      PlugCategoryHashes.Frames,
    ),
    [REAPER_MOD_HASH]: makePlugDef(
      REAPER_MOD_HASH,
      'Reaper',
      DestinyItemSubType.None,
      PlugCategoryHashes.EnhancementsV2ClassItem,
    ),
    [MISSING_ITEM_OVERRIDE_HASH]: makePlugDef(
      MISSING_ITEM_OVERRIDE_HASH,
      'Kill Clip',
      DestinyItemSubType.None,
      PlugCategoryHashes.Frames,
    ),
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
    [MISSING_WEAPON_DEF_HASH]: {
      hash: MISSING_WEAPON_DEF_HASH,
      displayProperties: { name: 'Missing Weapon', description: '' },
      inventory: { bucketTypeHash: BucketHashes.KineticWeapons, isInstanceItem: true },
    } as DestinyInventoryItemDefinition,
  };

  const d2Definitions = {
    InventoryItem: {
      get: (h: number) => itemDefs[h],
      getOptional: (h: number) => itemDefs[h],
      getAll: () => itemDefs,
    },
    SandboxPerk: {
      get: () => undefined,
      getOptional: () => undefined,
    },
  } as unknown as D2ManifestDefinitions;

  function makePlug(hash: number): DimPlug {
    return { plugDef: itemDefs[hash] } as DimPlug;
  }

  function makeItem(
    id: string,
    hash: number,
    bucketHash: BucketHashes,
    sockets: DimSocket[],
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
        allSockets: sockets,
        categories: [],
      },
    } as unknown as DimItem;
  }

  const shaderSocket = (hash: number, isPerk = false): DimSocket =>
    ({
      socketIndex: 0,
      isPerk,
      plugged: makePlug(hash),
      plugOptions: [makePlug(hash)],
      plugSet: {
        plugs: [makePlug(LUMINOUS_VOID_HASH), makePlug(SUPERBLACK_HASH), makePlug(DEFAULT_SHADER)],
      },
    }) as unknown as DimSocket;

  const perkSocket = (pluggedHash: number, optionHashes: number[]): DimSocket =>
    ({
      socketIndex: 1,
      isPerk: true,
      plugged: makePlug(pluggedHash),
      plugOptions: optionHashes.map(makePlug),
      reusablePlugItems: optionHashes.map((plugItemHash) => ({ plugItemHash })),
    }) as unknown as DimSocket;

  const luminousHelmet = makeItem('helmet-lv', HELMET_DEF_HASH, BucketHashes.Helmet, [
    shaderSocket(LUMINOUS_VOID_HASH),
  ]);
  const unshadedHelmet = makeItem('helmet-default', HELMET_DEF_HASH, BucketHashes.Helmet, [
    shaderSocket(DEFAULT_SHADER),
  ]);
  const perkWeapon = makeItem('weapon-outlaw', WEAPON_DEF_HASH, BucketHashes.KineticWeapons, [
    shaderSocket(DEFAULT_SHADER),
    perkSocket(OUTLAW_HASH, [OUTLAW_HASH, RAMPAGE_HASH]),
  ]);
  const allItems = [luminousHelmet, unshadedHelmet, perkWeapon];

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
      id: 'fashion-only',
      name: 'Fashion Only',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [],
      parameters: {
        modsByBucket: {
          [BucketHashes.Helmet]: [LUMINOUS_VOID_HASH, ORNAMENT_HASH],
        },
      },
    },
    {
      id: 'equipped-shader',
      name: 'Equipped Shader',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [{ id: luminousHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true }],
    },
    {
      id: 'fashion-overrides-shader',
      name: 'Fashion Overrides Shader',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [{ id: luminousHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true }],
      parameters: {
        modsByBucket: {
          [BucketHashes.Helmet]: [SUPERBLACK_HASH],
        },
      },
    },
    {
      id: 'fashion-resets-default',
      name: 'Fashion Resets To Default',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [{ id: luminousHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true }],
      parameters: {
        modsByBucket: {
          [BucketHashes.Helmet]: [DEFAULT_SHADER, DEFAULT_ORNAMENT_HASH],
        },
      },
    },
    {
      id: 'armor-mod-loadout',
      name: 'Armor Mod Loadout',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [],
      parameters: {
        mods: [REAPER_MOD_HASH],
      },
    },
    {
      id: 'weapon-perk-loadout',
      name: 'Weapon Perk Loadout',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [{ id: perkWeapon.id, hash: WEAPON_DEF_HASH, amount: 1, equip: true }],
    },
    {
      id: 'weapon-perk-overridden',
      name: 'Weapon Perk Overridden',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [
        {
          id: perkWeapon.id,
          hash: WEAPON_DEF_HASH,
          amount: 1,
          equip: true,
          socketOverrides: { 1: RAMPAGE_HASH },
        },
      ],
    },
    {
      id: 'weapon-perk-unset-override',
      name: 'Weapon Perk Unset Override',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [
        {
          id: perkWeapon.id,
          hash: WEAPON_DEF_HASH,
          amount: 1,
          equip: true,
          socketOverrides: { 1: UNSET_PLUG_HASH },
        },
      ],
    },
    {
      id: 'missing-item-override',
      name: 'Missing Item Override',
      classType: DestinyClass.Hunter,
      clearSpace: false,
      items: [
        {
          id: 'missing-1',
          hash: MISSING_WEAPON_DEF_HASH,
          amount: 1,
          equip: true,
          socketOverrides: { 1: MISSING_ITEM_OVERRIDE_HASH },
        },
      ],
    },
    {
      id: 'titan-incompatible',
      name: 'Titan Incompatible',
      classType: DestinyClass.Titan,
      clearSpace: false,
      items: [{ id: luminousHelmet.id, hash: HELMET_DEF_HASH, amount: 1, equip: true }],
      parameters: {
        mods: [REAPER_MOD_HASH],
      },
    },
  ];

  const matchingIds = (query: string) => loadouts.filter(filterFactory(query)).map((l) => l.id);

  test('matches shaders in modsByBucket and equipped inventory gear while respecting overrides', () => {
    expect(matchingIds('perkname:"luminous void"')).toEqual(['fashion-only', 'equipped-shader']);
    expect(matchingIds('exactperk:"luminous void"')).toEqual(['fashion-only', 'equipped-shader']);
    expect(matchingIds('perkname:luminous')).toEqual(['fashion-only', 'equipped-shader']);
    expect(matchingIds('exactperk:luminous')).toEqual([]);

    expect(matchingIds('perkname:superblack')).toEqual(['fashion-overrides-shader']);
    expect(matchingIds('perkname:"default shader"')).toEqual([
      'fashion-resets-default',
      'weapon-perk-loadout',
      'weapon-perk-overridden',
      'weapon-perk-unset-override',
    ]);
  });

  test('matches loadout mods, item perks, socketOverrides, and UNSET_PLUG_HASH', () => {
    expect(matchingIds('perkname:reaper')).toEqual(['armor-mod-loadout']);
    expect(matchingIds('exactperk:outlaw')).toEqual([
      'weapon-perk-loadout',
      'weapon-perk-unset-override',
    ]);
    expect(matchingIds('exactperk:rampage')).toEqual([
      'weapon-perk-loadout',
      'weapon-perk-overridden',
      'weapon-perk-unset-override',
    ]);
    expect(matchingIds('perkname:"kill clip"')).toEqual(['missing-item-override']);
  });

  test('generates exactperk suggestions excluding default fashion plugs and incompatible loadouts', () => {
    const perkFilter = filtersMap.allFilters.find((f) =>
      Array.isArray(f.keywords) ? f.keywords.includes('perkname') : f.keywords === 'perkname',
    )!;
    const suggestions = perkFilter.suggestionsGenerator!({
      loadouts: [
        {
          id: 's1',
          name: 'Compatible',
          classType: DestinyClass.Hunter,
          clearSpace: false,
          items: [
            {
              id: perkWeapon.id,
              hash: WEAPON_DEF_HASH,
              amount: 1,
              equip: true,
              socketOverrides: { 0: UNSET_PLUG_HASH, 1: RAMPAGE_HASH },
            },
          ],
          parameters: {
            mods: [REAPER_MOD_HASH],
            modsByBucket: {
              [BucketHashes.Helmet]: [
                LUMINOUS_VOID_HASH,
                ORNAMENT_HASH,
                DEFAULT_SHADER,
                DEFAULT_ORNAMENT_HASH,
              ],
            },
          },
        },
        {
          id: 's2',
          name: 'Missing Override',
          classType: DestinyClass.Hunter,
          clearSpace: false,
          items: [
            {
              id: 'missing-1',
              hash: MISSING_WEAPON_DEF_HASH,
              amount: 1,
              equip: true,
              socketOverrides: { 0: SUPERBLACK_HASH, 1: DEFAULT_SHADER },
            },
          ],
        },
        {
          id: 's3',
          name: 'Incompatible Titan',
          classType: DestinyClass.Titan,
          clearSpace: false,
          items: [],
          parameters: {
            modsByBucket: {
              [BucketHashes.Helmet]: [OUTLAW_HASH],
            },
          },
        },
      ],
      allItems,
      d2Definitions,
      selectedLoadoutsStore: hunterStore,
    });

    const config = buildSearchConfig(
      'en',
      {
        loadouts: [],
        allItems,
        d2Definitions,
        selectedLoadoutsStore: hunterStore,
      },
      filtersMap,
    );
    expect(config).toBeDefined();

    expect(suggestions).toContain('exactperk:reaper');
    expect(suggestions).toContain('exactperk:"luminous void"');
    expect(suggestions).toContain('exactperk:"luxe visage"');
    expect(suggestions).toContain('exactperk:rampage');
    expect(suggestions).toContain('exactperk:superblack');
    expect(suggestions).not.toContain('exactperk:"default shader"');
    expect(suggestions).not.toContain('exactperk:"default ornament"');
    expect(suggestions).not.toContain('exactperk:outlaw');
  });
});
