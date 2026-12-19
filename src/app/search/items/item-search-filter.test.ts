import { DimItem } from 'app/inventory/item-types';
import { getTestDefinitions, getTestStores, setupi18n } from 'testing/test-utils';
import { makeSearchFilterFactory, parseAndValidateQuery } from '../search-filter';
import { FilterContext } from './item-filter-types';
import { buildItemFiltersMap, buildItemSearchConfig } from './item-search-filter';

/*
 * These tests run searches against the items in the saved test profile, to
 * catch bugs in filter logic: a filter that matches the wrong items, or throws
 * on some real item. They're slow (they load the full manifest and profile), so
 * only add cases here for bugs that can only be reproduced by running a search
 * on real items.
 *
 * Anything about how a query is lexed, parsed, quoted, canonicalized or
 * validated belongs in the parsing tests instead (query-parser.test.ts and
 * search-config.test.ts), which don't need items at all. For example, a bug
 * where item names containing quotes couldn't be searched is a parsing bug,
 * even though it shows up as a search with no results.
 */

const filtersMap = buildItemFiltersMap(2);
let allItems: DimItem[];
let filterContext: FilterContext;

beforeAll(async () => {
  setupi18n();
  const [defs, stores] = await Promise.all([getTestDefinitions(), getTestStores()]);
  allItems = stores.flatMap((store) => store.items);
  filterContext = {
    stores,
    allItems,
    currentStore: stores.find((store) => store.current)!,
    loadoutsByItem: {},
    wishListFunction: () => undefined,
    wishListsByHash: new Map(),
    getTag: () => undefined,
    getNotes: () => undefined,
    language: 'en',
    customStats: [],
    d2Definitions: defs,
  };
});

/**
 * The items that match a query. This checks the query is valid first, only so
 * that a typo in a test case can't pass by matching nothing.
 */
function search(query: string) {
  expect(parseAndValidateQuery(query, filtersMap, filterContext).valid).toBe(true);
  const filter = makeSearchFilterFactory(
    { filtersMap, language: 'en', suggestions: [] },
    filterContext,
  )(query);
  return allItems.filter(filter);
}

const names = (items: DimItem[]) => items.map((item) => item.name).sort();

describe('queries match the expected items', () => {
  test.each<[query: string, expectedNames: string[]]>([
    // exactperk used to match the type of plug, like "Barrel" (#11658). The
    // first case makes sure exactperk matches anything at all.
    ['exactperk:"explosive shadow"', ['Malfeasance']],
    ['exactperk:"barrel"', []],
    // Bulk-locking search results failed on items that can't be locked (#11431)
    ['is:unlocked is:consumables', []],
    ['is:unlocked is:modifications', []],
    // Items without the searched stat never match a stat range (#11280)
    ['stat:range:<50 is:armor', []],
  ])('%s', (query, expectedNames) => {
    expect(names(search(query))).toEqual(expectedNames);
  });
});

describe('ranges cover everything', () => {
  // Pairs of queries that should split a set of items between them, with no
  // item left out or matching both.
  test.each<[all: string, below: string, rest: string]>([
    // Armor with no masterwork tier used to match neither (#11369)
    ['is:armor', 'masterwork:0', 'masterwork:>0'],
  ])('%s is split by %s and %s', (all, below, rest) => {
    const expected = names(search(all));
    expect(expected.length).toBeGreaterThan(0);
    const belowItems = search(`${all} ${below}`);
    const restItems = search(`${all} ${rest}`);
    expect(names([...belowItems, ...restItems])).toEqual(expected);
  });
});

// Filter functions can throw on items with unusual data, which only shows up
// when they run on real items.
test('every suggested query runs on every item', () => {
  const suggestions = buildItemSearchConfig(2, 'en', {
    allItems,
    d2Definitions: filterContext.d2Definitions,
  }).suggestions.map((s) => s.rawText);
  expect(suggestions.length).toBeGreaterThan(100);
  const keywordSuggestions = suggestions.filter(
    (q) =>
      // Skip the thousands of item and perk name suggestions, which are slow and all work the same way
      !q.includes('"') &&
      // and unfinished suggestions like "power:>" that autocomplete offers as a starting point
      !/[:<>=]$/.test(q),
  );
  const failures: string[] = [];
  for (const query of keywordSuggestions) {
    try {
      search(query);
    } catch (e) {
      failures.push(`${query}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  expect(failures).toEqual([]);
});
