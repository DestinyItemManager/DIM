import { clearWishLists, loadWishLists, setLocalWishList } from './actions';
import { wishLists } from './reducer';
import { builtInWishlists } from './utils';
import { toWishList } from './wishlist-file';
import { combineWishLists, sourceName } from './wishlist-labels';

const row = 'dimwishlist:item=100&perks=22,33';
const remote = toWishList([[builtInWishlists[0].url, row]]);
const local = { enabled: true, filename: 'other.txt', list: toWishList([[undefined, row]]) };

test('adding a file keeps identical matches from different sources', () => {
  const both = combineWishLists(remote, local);
  expect(both.infos.map(sourceName)).toEqual(['Voltron', 'other.txt']);
  expect(both.wishListRolls.map((r) => r.sourceWishListIndex)).toEqual([0, 1]);
  expect(remote.wishListRolls).toHaveLength(1);
  expect(local.list.wishListRolls[0].sourceWishListIndex).toBe(0);
  expect(combineWishLists(remote, { ...local, enabled: false })).toBe(remote);
  expect(combineWishLists(remote, null)).toBe(remote);
});

test('changing online sources preserves the file and reindexes it against the active lists', () => {
  const added = wishLists(undefined, setLocalWishList(local));
  const updated = wishLists(
    added,
    loadWishLists({
      wishListAndInfo: toWishList([
        [builtInWishlists[0].url, row],
        [builtInWishlists[1].url, row],
      ]),
    }),
  );
  expect(
    combineWishLists(updated.wishListAndInfo, updated.localFile).wishListRolls.map(
      (r) => r.sourceWishListIndex,
    ),
  ).toEqual([0, 1, 2]);
  const cleared = wishLists(updated, clearWishLists());
  expect(
    combineWishLists(cleared.wishListAndInfo, cleared.localFile).wishListRolls.map(
      (r) => r.sourceWishListIndex,
    ),
  ).toEqual([0]);
  expect(wishLists(updated, setLocalWishList(null)).wishListAndInfo).toBe(updated.wishListAndInfo);
});
