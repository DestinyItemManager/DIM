import { DimItem, DimSocket } from 'app/inventory/item-types';
import { DestinyItemSubType } from 'bungie-api-ts/destiny2';
import { BucketHashes, PlugCategoryHashes } from 'data/d2/generated-enums';
import { setupi18n } from 'testing/test-utils';
import { DEFAULT_SHADER } from './d2-known-values';
import { FilterContext, ItemFilterDefinition } from './items/item-filter-types';
import { buildItemFiltersMap, buildItemSearchConfig } from './items/item-search-filter';
import {
  makeSearchFilterFactory,
  parseAndValidateQuery,
  rangeStringToComparator,
} from './search-filter';
import { allStatNames, searchableArmorStatNames } from './search-filter-values';
import { generateSuggestionsForFilter } from './suggestions-generation';

describe('generateSuggestionsForFilter', () => {
  const cases: [
    format: ItemFilterDefinition['format'],
    keywords: ItemFilterDefinition['keywords'],
    suggestions: ItemFilterDefinition['suggestions'],
    overload: { [key: string]: number } | undefined,
  ][] = [
    [undefined, ['a', 'b', 'c'], undefined, undefined],
    ['query', 'a', ['b', 'c'], undefined],
    ['stat', 'a', ['b', 'c'], undefined],
    ['range', 'a', undefined, undefined],
    ['range', 'a', undefined, { worthy: 10, arrivals: 11 }],
    ['freeform', 'a', ['b', 'c'], undefined],
    [undefined, ['a'], undefined, undefined],
    ['stat', 'stat', allStatNames, undefined],
    ['query', 'maxstatvalue', searchableArmorStatNames, undefined],
    ['query', 'maxstatvalue', searchableArmorStatNames, undefined],
    ['range', 'energycapacity', undefined, undefined],
  ];

  test.each(cases)(
    "full suggestions for filter format '%s', keyword '%s' with suggestions %s, overload %s",
    (
      format: ItemFilterDefinition['format'],
      keywords: string | string[],
      suggestions?: string[],
      overload?: { [key: string]: number },
    ) => {
      const candidates = generateSuggestionsForFilter(
        {
          format,
          keywords,
          suggestions,
          overload,
        },
        {},
      );
      expect(candidates).toMatchSnapshot();
    },
  );
});

describe('rangeStringToComparator', () => {
  const cases: [input: string, reference: number, result: boolean][] = [
    ['<10', 8, true],
    ['<10', 10, false],
    ['>10', 10, false],
    ['>10', 15, true],
    ['<=10', 10, true],
    ['>=10', 10, true],
    ['<=10', 8, true],
    ['>=10', 15, true],
    ['<=10', 15, false],
    ['>=10', 8, false],
    ['=10', 10, true],
    ['=10', 15, false],
    ['10', 10, true],
  ];

  test.each(cases)(
    "rangeStringToComparator('%s')(%d) === %s",
    (input: string, reference: number, result: boolean) => {
      const fn = rangeStringToComparator(input);
      expect(fn(reference)).toBe(result);
    },
  );
});

describe('rangeStringToComparatorWithOverloads', () => {
  const overloads = { worthy: 10, arrivals: 11 };
  const cases: [input: string, reference: number, result: boolean][] = [
    ['<worthy', 8, true],
    ['<worthy', 10, false],
    ['>10', 10, false],
    ['>10', 15, true],
    ['<=worthy', 10, true],
    ['>=worthy', 10, true],
    ['=worthy', 10, true],
    ['=worthy', 15, false],
    ['arrivals', 11, true],
    ['arrivals', 10, false],
  ];

  test.each(cases)(
    "rangeStringToComparatorWithOverloads('%s')(%d) === %s",
    (input: string, reference: number, result: boolean) => {
      const fn = rangeStringToComparator(input, overloads);
      expect(fn(reference)).toBe(result);
    },
  );
});

describe('shader filter', () => {
  beforeAll(setupi18n);

  const filtersMap = buildItemFiltersMap(2);
  const filterFactory = makeSearchFilterFactory({ filtersMap, language: 'en', suggestions: [] }, {
    language: 'en',
  } as FilterContext);

  function makeShadedItem(
    id: string,
    shader?: { hash: number; name: string },
    noSockets = false,
  ): DimItem {
    return {
      id,
      name: `Item ${id}`,
      destinyVersion: 2,
      bucket: { hash: BucketHashes.Helmet, inArmor: true },
      sockets: noSockets
        ? null
        : {
            allSockets: shader
              ? [
                  {
                    socketIndex: 0,
                    plugged: {
                      plugDef: {
                        hash: shader.hash,
                        displayProperties: { name: shader.name, description: '' },
                        itemSubType: DestinyItemSubType.Shader,
                        plug: { plugCategoryHash: PlugCategoryHashes.Shader },
                      },
                    },
                  } as DimSocket,
                ]
              : [],
            categories: [],
          },
    } as unknown as DimItem;
  }

  const luminousVoidItem = makeShadedItem('1', { hash: 1001, name: 'Luminous Void' });
  const superblackItem = makeShadedItem('2', { hash: 1002, name: 'Superblack' });
  const unshadedItem = makeShadedItem('3', { hash: DEFAULT_SHADER, name: 'Default Shader' });
  const noSocketItem = makeShadedItem('4', undefined, true);
  const allItems = [luminousVoidItem, superblackItem, unshadedItem, noSocketItem];

  const cases: [query: string, expectedIds: string[]][] = [
    ['shader:"luminous void"', ['1']],
    ['shader:"Luminous Void"', ['1']],
    ['shader:luminous', ['1']],
    ['shader:void', ['1']],
    ['shader:superblack', ['2']],
    ['shader:"calus\'s selected"', []],
    ['shader:default', []],
  ];

  test('validates shader query syntax', () => {
    expect(parseAndValidateQuery('shader:"luminous void"', filtersMap).valid).toBe(true);
    expect(parseAndValidateQuery('shader:superblack', filtersMap).valid).toBe(true);
  });

  test.each(cases)('query %s matches item IDs %j', (query, expectedIds) => {
    const matchedIds = allItems.filter(filterFactory(query)).map((i) => i.id);
    expect(matchedIds).toEqual(expectedIds);
  });

  test('generates shader suggestions excluding default shader', () => {
    const config = buildItemSearchConfig(2, 'en', { allItems });
    const shaderSuggestions = config.suggestions
      .map((s) => s.rawText)
      .filter((s) => s.startsWith('shader:'));
    expect(shaderSuggestions).toEqual(['shader:', 'shader:"luminous void"', 'shader:superblack']);
  });
});
