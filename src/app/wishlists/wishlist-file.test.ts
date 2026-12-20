import { WishListRoll } from './types';
import { toWishList } from './wishlist-file';

const cases: [wishlist: string, result: WishListRoll][] = [
  [
    'dimwishlist:item=-69420&perks=2682205016,2402480669#notes:Enh Over, Enh FocuFury',
    {
      itemHash: -69420,
      plugs: [[2682205016], [2402480669]],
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
      plugs: [[2682205016], [2402480669]],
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
      plugs: [[2682205016], [2402480669]],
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

it('reads curator tags from inline and shared notes without leaking them into other rolls', () => {
  const file = [
    '//notes:Shared|tags:PvE PvE-God M+KB Controller',
    'dimwishlist:item=1&perks=2,3',
    'dimwishlist:item=1&perks=4,5#notes:Trials|tags:pvp, mnk',
    'dimwishlist:item=1&perks=6,7#notes:Different note',
    '',
    'dimwishlist:item=1&perks=8,9',
  ].join('\r\n');
  const rolls = toWishList([[undefined, file]]).wishListRolls;
  expect(rolls[0]).toMatchObject({
    notes: 'Shared',
    tags: ['M+KB', 'Controller', 'PvE', 'Godroll'],
  });
  expect(rolls[1]).toMatchObject({ notes: 'Trials', tags: ['pvp', 'mnk'] });
  expect(rolls[2].tags).toBeUndefined();
  expect(rolls[3].tags).toBeUndefined();
  expect(rolls[3].notes).toBeUndefined();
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

it('keeps the last required perk when tags follow without a note', () => {
  const row = 'dimwishlist:item=10&perks=20,21|tags:PvE';
  const [roll] = toWishList([[undefined, row]]).wishListRolls;
  expect(roll.plugs).toEqual([[20], [21]]);
  expect(roll.notes).toBeUndefined();
  expect(roll.tags).toEqual(['PvE']);
});
