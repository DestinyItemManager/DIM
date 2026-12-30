import { packWishList, unpackWishList } from './wishlist-cache';
import { toWishList } from './wishlist-file';

test('stores shared notes once and restores alternative perks and source metadata', () => {
  const text = [
    'title:Trials',
    '//notes:Shared note',
    'dimwishlist:item=10&perks=20,21',
    'dimwishlist:item=-10&perks=20,22',
  ].join('\n');
  const json = JSON.stringify({
    format: 'wishlist.v1',
    name: 'Trials',
    itemRolls: [{ hash: 10, plugs: [[20, 21], [22]], tags: ['PvE'], masterworkStats: [23] }],
  });
  const list = toWishList([
    ['https://example.org/a', text],
    ['https://example.org/b', json],
  ]);
  const packed = packWishList(list);
  expect(packed.rolls).toHaveLength(3);
  expect(packed.strings).toEqual(['Trials', 'Shared note']);
  expect(unpackWishList(packed)).toEqual(list);
  expect(unpackWishList(list)).toBe(list);
  expect(() => unpackWishList({ ...packed, strings: null! })).toThrow('Invalid cached wish list');
  expect(() => unpackWishList({ ...list, wishListRolls: null! })).toThrow(
    'Invalid cached wish list',
  );
});
