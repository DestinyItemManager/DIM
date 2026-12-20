import { DimItem } from 'app/inventory/item-types';
import { PlugCategoryHashes, SocketCategoryHashes } from 'data/d2/generated-enums';
import { DimWishList, WishListRoll } from './types';
import { getInventoryWishListRoll, targetGradeFilter } from './wishlists';

function roll(plugs: number[][], overrides?: Partial<WishListRoll>): WishListRoll {
  return {
    itemHash: 101,
    isExpertMode: true,
    plugs,
    recommendedPerks: new Set(plugs.flat()),
    ...overrides,
  };
}

function weapon() {
  const allSockets = [
    [PlugCategoryHashes.Barrels, 1],
    [PlugCategoryHashes.Magazines, 2],
    [PlugCategoryHashes.Frames, 3, 5],
    [PlugCategoryHashes.Frames, 4, 1834828808],
    [PlugCategoryHashes.Origins, 6],
    [PlugCategoryHashes.Intrinsics, 7],
  ].map(([plugCategoryHash, ...hashes], socketIndex) => {
    const plugOptions = hashes.map((hash) => ({
      plugDef: { hash, plug: { plugCategoryHash }, inventory: {} },
    }));
    return { socketIndex, isPerk: true, plugged: plugOptions[0], plugOptions };
  });
  return {
    hash: 101,
    itemCategoryHashes: [202],
    bucket: { inWeapons: true },
    sockets: {
      allSockets,
      categories: [
        { category: { hash: SocketCategoryHashes.IntrinsicTraits }, socketIndexes: [5] },
      ],
    },
    masterworkInfo: {
      stats: [
        { isPrimary: true, hash: 8 },
        { isPrimary: false, hash: 9 },
      ],
    },
  } as unknown as DimItem;
}

function match(...rolls: WishListRoll[]) {
  return getInventoryWishListRoll(
    weapon(),
    Map.groupBy(rolls, (r) => r.itemHash),
    10,
  );
}

test('alternatives need distinct sockets and can displace an earlier choice', () => {
  expect(match(roll([[3], [5]]))).toBeUndefined();
  const result = match(roll([[3, 4], [3]]));
  expect(result?.selectedPerks).toEqual(
    new Map([
      [2, 3],
      [3, 4],
    ]),
  );
  expect(result?.grade).toBe('good');
});

test('the highlighted perk is the enhanced version actually owned', () => {
  expect(match(roll([[3], [5699512]]))?.wishListPerks).toEqual(new Set([3, 1834828808]));
});

test('only two traits, two components and a recommended primary masterwork give a full match', () => {
  const four = [[1], [2], [3], [4]];
  expect(match(roll([[1], [2], [3], [6]]))?.grade).toBeUndefined();
  expect(match(roll([[1], [3], [4], [6]]))?.grade).toBe('good');
  expect(match(roll(four))?.grade).toBe('excellent');
  expect(match(roll(four, { masterworkStats: [9] }))).toBeUndefined();
  expect(match(roll(four, { masterworkStats: [9, 8] }))?.grade).toBe('godroll');
});

test('separate recommendations do not contribute perks or tags to each other', () => {
  const result = match(
    roll([[1], [2]], { notes: 'Components' }),
    roll([[3], [4]], { tags: ['PvE'] }),
    roll([[5], [4]], { tags: ['PvP', 'GodRoll'], notes: 'Trials' }),
  );
  expect(result?.matches.map((m) => m.grade)).toEqual(['good', 'good', undefined]);
  expect(result?.wishListPerks).toEqual(new Set([3, 4]));
  expect(result?.matches[1].wishListPerks).toEqual(new Set([5, 4]));
  expect(result?.matches[1].notes).toBe('Trials');
  expect(result?.matches[1].tags).toEqual(['PvP', 'GodRoll']);
});

test('a curator tag neither promotes nor demotes the measured grade', () => {
  const four = [[1], [2], [3], [4]];
  expect(match(roll([[3]], { tags: ['Godroll'] }))?.grade).toBeUndefined();
  expect(match(roll([[3], [4]], { tags: ['Godroll'] }))?.grade).toBe('good');
  expect(match(roll(four, { tags: ['Godroll'], notes: '[MW: Range]' }))?.grade).toBe('excellent');
  expect(match(roll(four, { tags: ['Good'], masterworkStats: [8] }))?.grade).toBe('godroll');
});

test('Armory target grade uses the eligible slots, not tags or the current masterwork', () => {
  const test = targetGradeFilter(weapon(), 'godroll');
  const four = [[1], [2], [3], [4]];
  expect(test(roll(four, { tags: ['Godroll'] }))).toBe(false);
  expect(test(roll(four, { masterworkStats: [9] }))).toBe(true);
  expect(test(roll([[1], [2], [3], [5]], { masterworkStats: [8] }))).toBe(false);
  expect(test(roll(four, { masterworkStats: [8], isUndesirable: true }))).toBe(false);
});

test('first disposition wins and a negative recommendation has no grade', () => {
  const result = match(
    roll([[3], [4]], { itemHash: DimWishList.WildcardItemId, tags: ['Godroll'] }),
    roll([[5]], { itemHash: 202 }),
    roll([[3]], { isUndesirable: true, tags: ['Godroll'] }),
  );
  expect(result?.isUndesirable).toBe(true);
  expect(result?.grade).toBeUndefined();
  expect(result?.matches).toHaveLength(3);
});

test('a category recommendation can require both a subtype and a frame', () => {
  const category = {
    itemHash: DimWishList.WildcardItemId,
    weaponOnly: true,
    categories: [10],
    intrinsic: 7,
  };
  expect(match(roll([[3]], category))).toBeDefined();
  expect(match(roll([[3]], { ...category, categories: [11] }))).toBeUndefined();
  expect(match(roll([[3]], { ...category, intrinsic: 11 }))).toBeUndefined();
});

test('weapon rules and grades do not apply to armor', () => {
  const item = weapon();
  const armor = { ...item, bucket: { ...item.bucket, inWeapons: false } };
  const rules = [roll([[3], [4]], { weaponOnly: true }), roll([[5]], { tags: ['Godroll'] })];
  const result = getInventoryWishListRoll(armor, new Map([[101, rules]]));
  expect(result?.matches).toHaveLength(1);
  expect(result?.grade).toBeUndefined();
});

test('legacy URL rolls allow multiple choices within a single socket', () => {
  const legacy = roll([[1, 2, 3, 4, 5, 6]], { isExpertMode: false });
  expect(match(legacy)?.wishListPerks).toEqual(new Set([1, 2, 3, 4, 5, 6]));
  expect(match(roll([[1, 2, 3, 5, 6]], { isExpertMode: false }))).toBeUndefined();
});

test('a currently equipped option wins over equivalent alternatives', () => {
  const result = match(roll([[5, 3], [4]]));
  expect(result?.selectedPerks).toEqual(
    new Map([
      [2, 3],
      [3, 4],
    ]),
  );
});

test('collapses base and enhanced variants only when the same opinion and perks match', () => {
  const result = match(
    roll([[3], [5699512]], { notes: 'Raid' }),
    roll([[3], [1834828808]], { notes: 'Raid' }),
    roll([[5], [1834828808]], { notes: 'Raid' }),
    roll([[3], [1834828808]], { notes: 'Trials' }),
    roll([[3], [1834828808]], { notes: 'Raid', sourceWishListIndex: 1 }),
  );
  expect(result?.matches.map((m) => m.notes)).toEqual(['Raid', 'Raid', 'Trials', 'Raid']);
});
