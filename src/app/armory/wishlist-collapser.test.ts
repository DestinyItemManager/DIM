import { WishListRoll } from 'app/wishlists/types';
import {
  consolidateRollsForOneWeapon,
  consolidateSecondaryPerks,
  groupWishListRolls,
} from './wishlist-collapser';

describe('perkConsolidator', () => {
  it('does its thing', () => {
    expect(
      consolidateSecondaryPerks([
        {
          secondaryPerksMap: { 1: 4134353779, 2: 1482024992 },
          secondarySocketIndices: [1, 2],
          primaryPerksList: [],
          primarySocketIndices: [],
          primaryPerkIdentifier: '',
          primaryPerkIdentifierNormalized: '',
          secondaryPerkIdentifier: '',
        },

        {
          secondaryPerksMap: { 1: 4134353779, 2: 1467527085 },
          secondarySocketIndices: [1, 2],
          primaryPerksList: [],
          primarySocketIndices: [],
          primaryPerkIdentifier: '',
          primaryPerkIdentifierNormalized: '',
          secondaryPerkIdentifier: '',
        },

        {
          secondaryPerksMap: { 1: 106909392, 2: 1332244541 },
          secondarySocketIndices: [1, 2],
          primaryPerksList: [],
          primarySocketIndices: [],
          primaryPerkIdentifier: '',
          primaryPerkIdentifierNormalized: '',
          secondaryPerkIdentifier: '',
        },

        {
          secondaryPerksMap: { 1: 106909392, 2: 1467527085 },
          secondarySocketIndices: [1, 2],
          primaryPerksList: [],
          primarySocketIndices: [],
          primaryPerkIdentifier: '',
          primaryPerkIdentifierNormalized: '',
          secondaryPerkIdentifier: '',
        },
      ]),
    ).toMatchInlineSnapshot(`
      [
        [
          [
            4134353779,
          ],
          [
            1482024992,
          ],
        ],
        [
          [
            106909392,
          ],
          [
            1332244541,
          ],
        ],
        [
          [
            106909392,
            4134353779,
          ],
          [
            1467527085,
          ],
        ],
      ]
    `);
  });
});

describe('Armory wish list rolls', () => {
  function roll(plugs: number[][]): WishListRoll {
    return {
      itemHash: 1,
      isExpertMode: true,
      plugs,
      recommendedPerks: new Set(plugs.flat()),
      notes: 'Same notes',
    };
  }

  it('keeps distinct opinions and masterworks even when their notes are identical', () => {
    const first = {
      ...roll([[1]]),
      sourceWishListIndex: 0,
      tags: ['PvP'],
      masterworkStats: [10, 20],
    };
    const groups = groupWishListRolls([
      first,
      { ...first, masterworkStats: [20, 10] },
      { ...first, masterworkStats: [30] },
      { ...first, tags: ['PvE'] },
      { ...first, sourceWishListIndex: 1 },
    ]);
    expect(Object.values(groups).map((group) => group.length)).toEqual([2, 1, 1, 1]);
  });

  it('keeps alternative columns intact alongside consolidated legacy rolls', () => {
    const columns = [[1, 2, 3], [4, 5], [5699512, 1834828808], [6]];
    const alternatives = roll([[1, 2], [4, 5], [5699512], [6]]);
    const bundles = consolidateRollsForOneWeapon(
      [
        alternatives,
        roll([[3], [4]]),
        roll([[3], [5]]),
        roll([[5699512], [6]]),
        roll([[3], [4], [5699512], [6]]),
      ],
      (hash) => columns.findIndex((column) => column.includes(hash)),
      (hash) => hash >= 6,
    );
    expect(bundles).toEqual([
      [[1, 2], [4, 5], [5699512, 1834828808], [6]],
      [[3], [4, 5]],
      [[5699512, 1834828808], [6]],
      [[3], [4], [5699512, 1834828808], [6]],
    ]);
    expect(alternatives.plugs).toEqual([[1, 2], [4, 5], [5699512], [6]]);
  });
});
