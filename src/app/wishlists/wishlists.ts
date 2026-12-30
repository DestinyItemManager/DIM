import { weaponComponentPCHs } from 'app/search/d2-known-values';
import { normalizeToEnhanced, normalizeToUnenhanced } from 'app/utils/perk-utils';
import { getWeaponArchetype } from 'app/utils/socket-utils';
import { BucketHashes, ItemCategoryHashes, PlugCategoryHashes } from 'data/d2/generated-enums';
import { DimItem, DimPlug, DimSocket } from '../inventory/item-types';
import { DimWishList, WishListRoll } from './types';

export const enum UiWishListRoll {
  Good = 1,
  Bad,
}

export function toUiWishListRoll(
  inventoryWishListRoll?: WishListRating,
): UiWishListRoll | undefined {
  if (!inventoryWishListRoll) {
    return undefined;
  }
  return inventoryWishListRoll.isUndesirable ? UiWishListRoll.Bad : UiWishListRoll.Good;
}

export type WishListGrade = 'good' | 'excellent' | 'godroll';

export type WishListRating = Pick<WishListMatch, 'grade' | 'tags' | 'isUndesirable'>;

export interface WishListMatch {
  roll: WishListRoll;
  wishListPerks: Set<number>;
  /** A valid combination of alternative perks, keyed by socket index. */
  selectedPerks?: Map<number, number>;
  notes?: string;
  tags?: string[];
  grade?: WishListGrade;
  isUndesirable?: boolean;
}

/** Existing consumers use the best match. The popup can show every curator's opinion. */
export interface InventoryWishListRoll extends WishListMatch {
  matches: WishListMatch[];
}

/**
 * Is this a weapon or armor plug that we'll consider?
 * This is in place so that we can disregard intrinsics, shaders/cosmetics
 * and other things (like masterworks) which add more variance than we need.
 */
function isWeaponOrArmorOrGhostMod(plug: DimPlug): boolean {
  const category = plug.plugDef.plug.plugCategoryHash;
  if (
    weaponComponentPCHs.has(category) ||
    category === PlugCategoryHashes.Frames ||
    category === PlugCategoryHashes.Origins
  ) {
    return true;
  }

  if (
    plug.plugDef.itemCategoryHashes?.find(
      (ich) =>
        ich === ItemCategoryHashes.WeaponModsIntrinsic ||
        ich === ItemCategoryHashes.WeaponModsGameplay ||
        ich === ItemCategoryHashes.ArmorModsGameplay,
    )
  ) {
    return false;
  }

  // if it's an instanced modification, ignore it
  if (
    plug.plugDef.inventory!.bucketTypeHash === BucketHashes.Modifications &&
    plug.plugDef.inventory!.isInstanceItem
  ) {
    return false;
  }

  return (
    plug.plugDef.itemCategoryHashes?.some(
      (ich) =>
        ich === ItemCategoryHashes.WeaponMods ||
        ich === ItemCategoryHashes.ArmorMods ||
        ich === ItemCategoryHashes.BonusMods ||
        ich === ItemCategoryHashes.GhostModsPerks,
    ) ?? false
  ); // weapon, then armor, then bonus (found on armor perks), then ghost mod
}

/** Is the plug's hash included in the recommended perks from the wish list roll? */
export function isWishListPlug(
  plug: DimPlug,
  wishListRoll?: WishListRoll | InventoryWishListRoll,
): boolean {
  const perks =
    wishListRoll &&
    ('recommendedPerks' in wishListRoll
      ? wishListRoll.recommendedPerks
      : wishListRoll.wishListPerks);
  return Boolean(
    perks &&
    // Either the enhanced or unenhanced version of the perk is present
    (perks.has(normalizeToUnenhanced(plug.plugDef.hash)) ||
      perks.has(normalizeToEnhanced(plug.plugDef.hash))),
  );
}

/** Get all of the plugs for this item that match the wish list roll. */
function getWishListPlugs(item: DimItem, wishListRoll: WishListRoll): Set<number> {
  const wishListPlugs = new Set<number>();
  if (!item.sockets) {
    return wishListPlugs;
  }

  for (const s of item.sockets.allSockets) {
    if (s.plugged) {
      for (const dp of s.plugOptions) {
        if (isWeaponOrArmorOrGhostMod(dp) && isWishListPlug(dp, wishListRoll)) {
          wishListPlugs.add(dp.plugDef.hash);
        }
      }
    }
  }

  return wishListPlugs;
}

interface Option {
  socket: DimSocket;
  plug: DimPlug;
}

function indexPerks(sockets: DimSocket[]) {
  const options: Option[] = [];
  for (const socket of sockets) {
    for (const plug of socket.plugOptions) {
      options.push({ socket, plug });
    }
  }
  return Map.groupBy(options, ({ plug }) => normalizeToUnenhanced(plug.plugDef.hash));
}

/**
 * A perk in the same column can't fill two requirements. Reassign earlier choices
 * when a later group needs the same socket, e.g. [A or B] + [A] must pick B first.
 */
function selectPerks(groups: number[][], options: Map<number, Option[]>) {
  const selected = new Map<DimSocket, { group: number[]; plug: DimPlug }>();
  function assign(group: number[], visited: Set<DimSocket>): boolean {
    for (const hash of group) {
      const choices = options.get(normalizeToUnenhanced(hash));
      if (!choices) {
        continue;
      }
      for (const { socket, plug } of choices) {
        if (visited.has(socket)) {
          continue;
        }
        visited.add(socket);
        const previous = selected.get(socket);
        if (!previous || assign(previous.group, visited)) {
          selected.set(socket, { group, plug });
          return true;
        }
      }
    }
    return false;
  }
  for (const group of groups) {
    if (!assign(group, new Set())) {
      return undefined;
    }
  }
  return selected;
}

function gradeRoll(
  roll: WishListRoll,
  sockets: DimSocket[],
  perks: Set<number>,
): WishListGrade | undefined {
  if (roll.isUndesirable) {
    return undefined;
  }
  let traits = 0;
  let components = 0;
  for (const socket of sockets) {
    const plug = socket.plugOptions.find((p) => perks.has(p.plugDef.hash));
    const category = plug?.plugDef.plug.plugCategoryHash;
    if (category === PlugCategoryHashes.Frames) {
      traits++;
    } else if (weaponComponentPCHs.has(category)) {
      components++;
    }
  }
  if (traits >= 2) {
    if (components >= 2) {
      return roll.masterworkStats ? 'godroll' : 'excellent';
    }
    return 'good';
  }
}

const rank = { godroll: 3, excellent: 2, good: 1 };

function score(match: WishListMatch) {
  return match.grade ? rank[match.grade] : 0;
}

export function getInventoryWishListRoll(
  item: DimItem,
  wishListRolls: Map<number, WishListRoll[]>,
  itemSubType?: number,
): InventoryWishListRoll | undefined {
  if (!item.sockets) {
    return undefined;
  }
  const { allSockets } = item.sockets;
  const matches: WishListMatch[] = [];
  let options: ReturnType<typeof indexPerks> | undefined;
  for (const hash of new Set([item.hash, DimWishList.WildcardItemId, ...item.itemCategoryHashes])) {
    for (const roll of wishListRolls.get(hash) ?? []) {
      if (
        (roll.weaponOnly && !item.bucket.inWeapons) ||
        (roll.categories &&
          (itemSubType === undefined || !roll.categories.includes(itemSubType))) ||
        (roll.intrinsic && roll.intrinsic !== getWeaponArchetype(item)?.hash) ||
        (roll.masterworkStats &&
          !item.masterworkInfo?.stats?.some(
            (stat) => stat.isPrimary && roll.masterworkStats!.includes(stat.hash),
          ))
      ) {
        continue;
      }
      let wishListPerks: Set<number>;
      let selectedPerks: Map<number, number> | undefined;
      let sockets = allSockets;
      if (roll.isExpertMode) {
        if (roll.plugs.length > allSockets.length) {
          continue;
        }
        options ??= indexPerks(allSockets);
        const selected = selectPerks(roll.plugs, options);
        if (!selected) {
          continue;
        }
        selectedPerks = new Map();
        for (const [socket, { plug }] of selected) {
          selectedPerks.set(socket.socketIndex, plug.plugDef.hash);
        }
        wishListPerks = new Set(selectedPerks.values());
        sockets = Array.from(selected.keys());
      } else {
        // Legacy URL rolls specify all permitted options per weapon column.
        if (
          !allSockets.every(
            (s) =>
              !s.plugged ||
              !isWeaponOrArmorOrGhostMod(s.plugged) ||
              s.plugOptions.some((dp) => isWishListPlug(dp, roll)),
          )
        ) {
          continue;
        }
        wishListPerks = getWishListPlugs(item, roll);
        if (!wishListPerks.size) {
          continue;
        }
      }
      matches.push({
        roll,
        wishListPerks,
        selectedPerks,
        notes: roll.notes,
        tags: roll.tags,
        isUndesirable: roll.isUndesirable,
        grade: item.bucket.inWeapons ? gradeRoll(roll, sockets, wishListPerks) : undefined,
      });
    }
  }
  if (!matches.length) {
    return undefined;
  }
  // Keep the existing first-match decision when curators disagree about trash.
  // Within each opinion, prefer the highest grade, then the most specific roll.
  const undesirable = Boolean(matches[0].isUndesirable);
  matches.sort(
    (a, b) =>
      Number(Boolean(a.isUndesirable) !== undesirable) -
        Number(Boolean(b.isUndesirable) !== undesirable) ||
      score(b) - score(a) ||
      b.roll.plugs.length - a.roll.plugs.length,
  );
  return { ...matches[0], matches };
}
