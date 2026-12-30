import { DimItem } from 'app/inventory/item-types';
import { PlugCategoryHashes } from 'data/d2/generated-enums';
import { toWishList } from './wishlist-file';
import { getInventoryWishListRoll } from './wishlists';

test('enhanced and normal traits resolve to the same recommendation on the owned weapon', () => {
  const plug = {
    plugDef: { hash: 1834828808, plug: { plugCategoryHash: PlugCategoryHashes.Frames } },
  };
  const item = {
    hash: 42,
    itemCategoryHashes: [],
    sockets: { allSockets: [{ plugged: plug, plugOptions: [plug] }] },
  } as unknown as DimItem;
  const normal = 'dimwishlist:item=42&perks=5699512#notes:Raid|tags:PvE';
  const enhanced = normal.replace('5699512', '1834828808');
  const list = toWishList([
    [
      'first',
      [normal, enhanced, enhanced.replace('Raid', 'Other'), enhanced.replace('PvE', 'PvP')].join(
        '\n',
      ),
    ],
    ['second', normal],
  ]);
  const hit = getInventoryWishListRoll(item, new Map([[42, list.wishListRolls]]))!;
  expect(hit.wishListPerks).toEqual(new Set([1834828808]));
  expect(hit.matches.map((m) => [m.roll.sourceWishListIndex, m.notes, m.tags])).toEqual([
    [0, 'Raid', ['PvE']],
    [0, 'Other', ['PvE']],
    [0, 'Raid', ['PvP']],
    [1, 'Raid', ['PvE']],
  ]);
});
