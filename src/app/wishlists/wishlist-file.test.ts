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

it('keeps activity-specific curator grades separate in Voltron lists', () => {
  const file = 'dimwishlist:item=1&perks=2,3#notes:Trials|tags:PvE,god-pvp';
  const rolls = toWishList([[undefined, file]]).wishListRolls;
  expect(rolls.map((roll) => roll.tags)).toEqual([['PvP', 'Godroll'], ['PvE']]);
});

it('separates trailing Voltron activity tags from shared and individual notes', () => {
  const file = [
    '//notes:Syncopation tags:pve',
    'dimwishlist:item=1&perks=2,3',
    'dimwishlist:item=1&perks=4,5#notes:Range.| tags:mkb,pvp',
    'dimwishlist:item=1&perks=6,7#notes:Do not remove tags:keep',
  ].join('\n');
  const rolls = toWishList([[undefined, file]]).wishListRolls;
  expect(rolls[0]).toMatchObject({ notes: 'Syncopation', tags: ['pve'] });
  expect(rolls[1]).toMatchObject({ notes: 'Range.', tags: ['mkb', 'pvp'] });
  expect(rolls[2].notes).toBe('Do not remove tags:keep');
});

it('keeps the last perk when a tag follows without notes', () => {
  const row = toWishList([[undefined, 'dimwishlist:item=1&perks=20,21|tags:PvE']]).wishListRolls[0];
  expect(row.recommendedPerks).toEqual(new Set([20, 21]));
  expect(row.tags).toEqual(['PvE']);
});
