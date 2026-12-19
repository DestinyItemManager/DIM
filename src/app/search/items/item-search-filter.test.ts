import { DimItem } from 'app/inventory/item-types';
import { getTestDefinitions, getTestStores, setupi18n } from 'testing/test-utils';
import { makeSearchFilterFactory, parseAndValidateQuery } from '../search-filter';
import { FilterContext } from './item-filter-types';
import { buildItemFiltersMap, buildItemSearchConfig } from './item-search-filter';

// These run search queries against the items in the saved test profile, to
// check what filters actually match (rather than how queries parse).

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

/** The items that match a query. Fails if the query isn't valid, since invalid queries match nothing. */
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
    ['exactperk:"explosive shadow"', ['Malfeasance']],
    // exactperk used to match the type of plug, like "Barrel" (#11658)
    ['exactperk:"barrel"', []],
    // Names with quote characters used to break searches (#11599)
    [`name:"felwinter's lie"`, ["Felwinter's Lie"]],
    [`exactname:"felwinter's lie"`, ["Felwinter's Lie"]],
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
    ['is:weapon', 'power:<300', 'power:>=300'],
  ])('%s is split by %s and %s', (all, below, rest) => {
    const expected = names(search(all));
    expect(expected.length).toBeGreaterThan(0);
    const belowItems = search(`${all} ${below}`);
    const restItems = search(`${all} ${rest}`);
    expect(names([...belowItems, ...restItems])).toEqual(expected);
  });
});

test('every suggested query is valid and runs on every item', () => {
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
  for (const query of keywordSuggestions) {
    expect({ query, valid: parseAndValidateQuery(query, filtersMap, filterContext).valid }).toEqual(
      { query, valid: true },
    );
    search(query);
  }
});
