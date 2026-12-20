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
export function wishListRollKey(roll: WishListRoll, stringId?: (value: string) => number): string {
  return JSON.stringify([
    roll.itemHash,
    roll.isExpertMode,
    roll.plugs
      .map((group) => (group.length === 1 ? group[0] : group.toSorted((a, b) => a - b).join()))
      .sort(),
    Boolean(roll.weaponOnly),
    roll.categories?.toSorted(),
    roll.intrinsic,
    roll.masterworkStats?.toSorted(),
    roll.tags?.toSorted(),
    Boolean(roll.isUndesirable),
    stringId && roll.notes ? stringId(roll.notes) : roll.notes,
    stringId && roll.title ? stringId(roll.title) : roll.title,
    stringId && roll.description ? stringId(roll.description) : roll.description,
    roll.sourceWishListIndex,
  ]);
}
