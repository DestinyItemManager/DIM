import { DimItem } from 'app/inventory/item-types';
import { d2ManifestSelector } from 'app/manifest/selectors';
import { RootState } from 'app/store/types';
import { emptyArray } from 'app/utils/empty';
import { createSelector } from 'reselect';
import { combineWishLists, sourceName } from './wishlist-labels';
import { getInventoryWishListRoll, InventoryWishListRoll } from './wishlists';

export const wishListsSelector = (state: RootState) => state.wishLists;

export const showWishListGradesSelector = (state: RootState) => state.wishLists.showGrades;

export const combinedWishListSelector = createSelector(
  (state: RootState) => state.wishLists.wishListAndInfo,
  (state: RootState) => state.wishLists.localFile,
  combineWishLists,
);

export const wishListInfosSelector = (state: RootState) => combinedWishListSelector(state).infos;

const sourceNamesSelector = createSelector(wishListInfosSelector, (infos) => infos.map(sourceName));

export const wishListsLastFetchedSelector = (state: RootState) =>
  wishListsSelector(state).lastFetched;

export const wishListsByHashSelector = createSelector(
  (state: RootState) => combinedWishListSelector(state).wishListRolls,
  (rolls) => Map.groupBy(rolls, (r) => r.itemHash),
);

export const wishListRollsForItemHashSelector = (itemHash: number) => (state: RootState) =>
  wishListsByHashSelector(state).get(itemHash) ?? emptyArray();

export const hasWishListSelector = createSelector(
  wishListsByHashSelector,
  (wishlists) => wishlists.size > 0,
);

/** Returns a memoized function to look up wishlist by item, which is reset when the wishlist changes. Prefer wishListSelector */
export const wishListFunctionSelector = createSelector(
  wishListsByHashSelector,
  d2ManifestSelector,
  sourceNamesSelector,
  (wishlists, defs, names): ((item: DimItem) => InventoryWishListRoll | undefined) => {
    // A refreshed item can have different sockets or a new masterwork under the same ID.
    const cache = new WeakMap<DimItem, InventoryWishListRoll | null>();
    return (item: DimItem) => {
      if (
        !($featureFlags.wishLists && wishlists && item.wishListEnabled) ||
        !item.sockets ||
        item.sockets.fromDefinitions
      ) {
        return undefined;
      }
      const cachedRoll = cache.get(item);
      if (cachedRoll !== undefined) {
        return cachedRoll || undefined;
      }
      const roll = getInventoryWishListRoll(
        item,
        wishlists,
        defs?.InventoryItem.get(item.hash)?.itemSubType,
        names,
      );
      cache.set(item, roll ?? null);
      return roll;
    };
  },
);

/**
 * A reverse-curried selector that is easier to use in useSelector. This will re-render the component only when
 * this item's wishlist state changes.
 *
 * @example
 *
 * useSelector(wishListSelector(item))
 */
export const wishListSelector = (item: DimItem) => (state: RootState) =>
  wishListFunctionSelector(state)(item);
