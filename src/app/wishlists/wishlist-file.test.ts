import { WishListRoll } from './types';
import { toWishList } from './wishlist-file';

const cases: [wishlist: string, result: WishListRoll][] = [
  [
    'dimwishlist:item=-69420&perks=2682205016,2402480669#notes:Enh Over, Enh FocuFury',
    {
      itemHash: -69420,
      recommendedPerks: new Set([2682205016, 2402480669]),
      notes: 'Enh Over, Enh FocuFury',
      isExpertMode: true,
      isUndesirable: false,
      description: undefined,
      sourceWishListIndex: 0,
      title: undefined,
    },
  ],
  [
    `
//notes:Example1 with\\nline break working
dimwishlist:item=-69420&perks=2682205016,2402480669`,
    {
      itemHash: -69420,
      recommendedPerks: new Set([2682205016, 2402480669]),
      notes: 'Example1 with\nline break working',
      isExpertMode: true,
      isUndesirable: false,
      description: undefined,
      sourceWishListIndex: 0,
      title: undefined,
    },
  ],
  [
    `dimwishlist:item=-69420&perks=2682205016,2402480669#notes:Example2 with\\nline break working`,
    {
      itemHash: -69420,
      recommendedPerks: new Set([2682205016, 2402480669]),
      notes: 'Example2 with\nline break working',
      isExpertMode: true,
      isUndesirable: false,
      description: undefined,
      sourceWishListIndex: 0,
      title: undefined,
    },
  ],
];

test.each(cases)('parse wishlist line: %s', (wishlist, result) => {
  expect(toWishList([[undefined, wishlist]]).wishListRolls[0]).toStrictEqual(result);
});

it('keeps notes, tags, disposition and source with each recommendation', () => {
  const row = 'dimwishlist:item=42&perks=1,2';
  const list = toWishList([
    [
      'first',
      [
        '//notes:Raids|tags:PvE',
        row,
        row,
        `${row}#notes:Trials|tags:PvP`,
        `${row}#notes:Other`,
        row.replace('=42', '=-42'),
      ].join('\r\n'),
    ],
    ['second', `${row}#notes:Raids|tags:PvE`],
  ]);
  expect(
    list.wishListRolls.map((r) => [r.sourceWishListIndex, r.notes, r.tags, r.isUndesirable]),
  ).toEqual([
    [0, 'Raids', ['PvE'], false],
    [0, 'Trials', ['PvP'], false],
    [0, 'Other', undefined, false],
    [0, 'Raids', ['PvE'], true],
    [1, 'Raids', ['PvE'], false],
  ]);
  expect(list.infos[0].dupeRolls).toBe(1);
});
