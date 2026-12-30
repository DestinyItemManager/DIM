import { DimWishList } from './types';
import { toWishList } from './wishlist-file';
import { parseWishListSource } from './wishlist-json';

it('keeps grouped DIM rolls, metadata and legacy lists side by side', () => {
  const metadata = {
    description: 'Scout rifles',
    authors: [{ name: 'A', url: 'https://example.org' }],
    createdTime: 123,
    updatedTime: 456,
  };
  const json = JSON.stringify({
    format: 'wishlist.v1',
    name: 'My list',
    ...metadata,
    itemRolls: [
      { hash: 10, plugs: [[1, 2], [3]], masterworkStats: [4, 5], tags: ['PvE', 'Good', 'custom'] },
      { hash: 10, plugs: [[3], [2, 1]], masterworkStats: [5, 4], tags: ['Good', 'custom', 'PvE'] },
    ],
    perkRolls: [{ plugs: [[1], [2]], tags: ['Trash'], description: 'Bad combo' }],
    categoryRolls: [{ categories: [14], intrinsic: 20, plugs: [[1, 2]] }],
  });
  const list = toWishList([
    ['legacy', 'dimwishlist:item=10&perks=1,3'],
    ['json', `\uFEFF ${json}`],
  ]);
  expect(list.infos[1]).toMatchObject({ ...metadata, title: 'My list', numRolls: 3, dupeRolls: 1 });
  expect(list.wishListRolls).toMatchObject([
    { itemHash: 10, plugs: [[1], [3]], sourceWishListIndex: 0 },
    {
      itemHash: 10,
      plugs: [[1, 2], [3]],
      recommendedPerks: new Set([1, 2, 3]),
      masterworkStats: [4, 5],
      tags: ['PvE', 'Good', 'custom'],
      title: 'My list',
      sourceWishListIndex: 1,
    },
    {
      itemHash: DimWishList.WildcardItemId,
      weaponOnly: true,
      isUndesirable: true,
      notes: 'Bad combo',
    },
    { itemHash: DimWishList.WildcardItemId, weaponOnly: true, categories: [14], intrinsic: 20 },
  ]);
});

it('keeps Little Light grades specific to their activity and skips placeholders', () => {
  const json = JSON.stringify({
    data: [
      {
        hash: 17,
        plugs: [[1, 2], [3]],
        tags: ['PVE', 'GodPVE', 'PVP', 'Controller'],
        description: 'Try this',
        originalWishlist: 'Source',
      },
      { hash: 18, plugs: [[4]], tags: ['Mouse', 'GodPVP', 'GodPVE'] },
      { hash: 19, plugs: [[5]], tags: ['Trash'] },
      { hash: 20, plugs: [] },
    ],
  });
  const list = toWishList([[undefined, json]]);
  expect(list.wishListRolls).toMatchObject([
    { itemHash: 17, tags: ['Ctrl', 'PvE', 'Godroll'], notes: 'Try this', title: 'Source' },
    { itemHash: 17, tags: ['Ctrl', 'PvP'], plugs: [[1, 2], [3]] },
    { itemHash: 18, tags: ['MnK', 'PvP', 'PvE', 'Godroll'] },
    { itemHash: 19, isUndesirable: true },
  ]);
});

it('rejects a malformed rule instead of silently dropping a constraint', () => {
  const json = JSON.stringify({
    format: 'wishlist.v1',
    itemRolls: [
      null,
      { hash: 1, plugs: [[1], []] },
      { hash: 1, plugs: [[1], [2, '3']] },
      { hash: 1, plugs: [[1]], masterworkStats: [0] },
      { hash: 1, plugs: [[1]], tags: [false] },
      { hash: -1, plugs: [[1]] },
      { hash: 2 ** 32, plugs: [[1]] },
      { hash: 2, plugs: [] },
    ],
    perkRolls: [{ plugs: [] }, { hash: 1, plugs: [[1]] }, { plugs: [[1]], categories: [14] }],
    categoryRolls: [
      { plugs: [[1]] },
      { plugs: [[1]], categories: [] },
      { plugs: [[1]], categories: [14], intrinsic: 1.5 },
    ],
  });
  expect(toWishList([[undefined, json]]).wishListRolls).toMatchObject([{ itemHash: 2 }]);
});

it.each(['{', '[]', '{}', '{"format":"wishlist.v2","data":[]}'])(
  'rejects invalid or unsupported JSON %s',
  (source) => {
    expect(parseWishListSource(source)).toBeNull();
  },
);
