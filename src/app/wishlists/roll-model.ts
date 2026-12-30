import { WishListRoll } from './types';

/** DIM text rolls require every listed perk, unlike old URL rolls which list alternatives. */
export function legacyGroups(perks: Set<number>, expert: boolean): number[][] {
  return expert ? Array.from(perks, (hash) => [hash]) : [Array.from(perks)];
}

/** Older IndexedDB records predate grouped recommendations. */
export function upgradeStoredRoll(roll: WishListRoll): WishListRoll {
  return roll.plugs
    ? roll
    : { ...roll, plugs: legacyGroups(roll.recommendedPerks, roll.isExpertMode) };
}

/** Identical criteria can carry different opinions. Keep their metadata and sources separate. */
export function wishListRollKey(roll: WishListRoll): string {
  return JSON.stringify([
    roll.itemHash,
    roll.isExpertMode,
    roll.plugs.map((group) => group.toSorted((a, b) => a - b).join()).sort(),
    Boolean(roll.weaponOnly),
    roll.categories?.toSorted(),
    roll.intrinsic,
    roll.masterworkStats?.toSorted(),
    roll.tags?.toSorted(),
    Boolean(roll.isUndesirable),
    roll.notes,
    roll.title,
    roll.description,
    roll.sourceWishListIndex,
  ]);
}
