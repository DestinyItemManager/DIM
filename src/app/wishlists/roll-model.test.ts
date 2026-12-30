import { upgradeStoredRoll, wishListRollKey } from './roll-model';
import { toWishList } from './wishlist-file';

it('keeps opinions and sources distinct while deduplicating equivalent criteria', () => {
  const file = [
    'dimwishlist:item=1&perks=2,3#notes:First',
    'dimwishlist:item=1&perks=3,2#notes:First',
    'dimwishlist:item=1&perks=3,2#notes:Second',
    'dimwishlist:item=-1&perks=3,2#notes:First',
  ].join('\n');
  const list = toWishList([
    [undefined, file],
    ['second', file],
  ]);
  expect(list.wishListRolls).toHaveLength(6);
  expect(list.infos.map((info) => info.dupeRolls)).toEqual([1, 1]);
  const roll = list.wishListRolls[0];
  expect(wishListRollKey(roll)).not.toBe(wishListRollKey({ ...roll, plugs: [[2, 3]] }));
});

it('upgrades previously stored text lists without changing the source record', () => {
  const [roll] = toWishList([[undefined, 'dimwishlist:item=1&perks=2,3']]).wishListRolls;
  Reflect.deleteProperty(roll, 'plugs');
  expect(upgradeStoredRoll(roll).plugs).toEqual([[2], [3]]);
  expect(roll.plugs).toBeUndefined();
});
