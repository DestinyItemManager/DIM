import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DimItem } from 'app/inventory/item-types';
import { DimStore } from 'app/inventory/store-types';
import { buildFiltersMap, buildSearchConfig } from 'app/search/search-config';
import { makeSearchFilterFactory, parseAndValidateQuery } from 'app/search/search-filter';
import { WishListRoll } from 'app/wishlists/types';
import { toWishList } from 'app/wishlists/wishlist-file';
import {
  getInventoryWishListRoll,
  InventoryWishListRoll,
  WishListMatch,
} from 'app/wishlists/wishlists';
import wishlistFilters from './wishlist';

const config = buildSearchConfig('en', {}, buildFiltersMap(2, wishlistFilters));
type Recommendation = Partial<
  Pick<WishListMatch, 'tags' | 'isUndesirable' | 'notes' | 'sourceName'>
>;

function search(...matches: Recommendation[]) {
  const roll = matches.length ? ({ ...matches[0], matches } as InventoryWishListRoll) : undefined;
  return searchWeapon({ hash: 7, itemCategoryHashes: [] } as unknown as DimItem, [], roll);
}

function searchWeapon(item: DimItem, rules: WishListRoll[], roll?: InventoryWishListRoll) {
  const wishListsByHash = Map.groupBy(rules, (r) => r.itemHash);
  const wishListSourceNames = ['Voltron', 'Test guide'];
  const filter = makeSearchFilterFactory(config, {
    stores: [],
    allItems: [],
    currentStore: {} as DimStore,
    loadoutsByItem: {},
    getTag: () => undefined,
    getNotes: () => undefined,
    language: 'en',
    customStats: [],
    d2Definitions: {
      Stat: { getOptional: (hash: number) => hash },
    } as unknown as D2ManifestDefinitions,
    wishListFunction: () =>
      roll ?? getInventoryWishListRoll(item, wishListsByHash, wishListSourceNames),
    wishListsByHash,
  });
  return (query: string) => Boolean(filter(query)(item));
}

test('modes and notes search all recommendations', () => {
  const matches = search(
    { tags: ['PvE'] },
    { tags: ['Ctrl', 'PvP'], notes: 'Try this in Trials' },
    { tags: ['PvP'] },
  );
  expect(matches('wishlist:pvp')).toBe(true);
  expect(matches('wishlistnotes:trials')).toBe(true);
});

test('source searches match any positive contributor and can be combined', () => {
  const matches = search(
    { sourceName: 'Voltron' },
    { sourceName: 'Test guide' },
    { sourceName: 'Other', isUndesirable: true },
  );
  expect(matches('wishlistsource:Voltron wishlistsource:guide')).toBe(true);
  expect(matches('wishlistsource:guide -wishlistsource:voltron')).toBe(false);
  expect(matches('wishlistsource:other')).toBe(false);
  expect(search({ sourceName: 'Test guide' })('wishlistsource:guide -wishlistsource:voltron')).toBe(
    true,
  );
  expect(search()('wishlistsource:voltron')).toBe(false);
});

test('mode tags are case-insensitive and optional', () => {
  const matches = search({ tags: ['pvp', 'PVE'] });
  expect(matches('wishlist:PvP wishlist:pve')).toBe(true);
  expect(search({})('wishlist:pve')).toBe(false);
  expect(search({})('is:wishlist')).toBe(true);
  expect(search()('wishlist:pvp')).toBe(false);
});

test('a negative recommendation cannot supply a mode', () => {
  const trash = { isUndesirable: true, tags: ['PvP'] };
  const good: Recommendation = { tags: ['PvE'] };
  expect(search(trash, good)('is:trashlist not:wishlist -wishlist:pve')).toBe(true);
  expect(search(good, trash)('wishlist:pvp')).toBe(false);
});

test('mode searches appear in D2 suggestions and reject invalid modes', () => {
  expect(config.suggestions.map((s) => s.rawText)).toEqual(
    expect.arrayContaining(['wishlist:pvp', 'wishlist:pve']),
  );
  expect(parseAndValidateQuery('wishlist:typo', config.filtersMap).valid).toBe(false);
  expect(parseAndValidateQuery('wishlist:pvp', buildFiltersMap(1, wishlistFilters)).valid).toBe(
    false,
  );
});

test('a source narrows the activity to that list, in either order', () => {
  const matches = search(
    { sourceName: 'Voltron', tags: ['PvP'] },
    { sourceName: 'Test guide', tags: ['PvE'] },
  );
  expect(matches('wishlistsource:voltron wishlist:pve')).toBe(false);
  expect(matches('wishlist:pve wishlistsource:guide')).toBe(true);
  expect(matches('wishlist:pve (wishlistsource:guide or wishlistsource:voltron)')).toBe(true);
  expect(matches('wishlist:pve -wishlistsource:voltron')).toBe(false);
});
test('the same item and perk criteria can have different activities in two lists', () => {
  const rules = toWishList([
    ['one', 'dimwishlist:item=7#notes:Raids|tags:PvE'],
    ['two', 'dimwishlist:item=7#notes:Trials|tags:PvP'],
  ]).wishListRolls;
  const item = {
    hash: 7,
    itemCategoryHashes: [],
    sockets: { allSockets: [] },
  } as unknown as DimItem;
  const matches = searchWeapon(item, rules);
  expect(matches('wishlistsource:voltron wishlist:pvp')).toBe(false);
  expect(matches('wishlistsource:guide wishlist:pvp')).toBe(true);
  expect(matches('wishlistnotes:trials')).toBe(true);
});
