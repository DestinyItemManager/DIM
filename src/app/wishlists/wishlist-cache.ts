import { WishListAndInfo, WishListRoll } from './types';

type StoredRoll = Omit<WishListRoll, 'title' | 'description' | 'notes' | 'recommendedPerks'> & {
  plugs: number[][];
  title?: number;
  description?: number;
  notes?: number;
};

export type StoredWishList = Omit<WishListAndInfo, 'wishListRolls'> & {
  strings: string[];
  rolls: StoredRoll[];
};

// IndexedDB copies repeated strings for every roll. With Voltron this can
// exceed Chromium's per-value limit even though the source file fits easily.
export function packWishList({ wishListRolls, ...info }: WishListAndInfo): StoredWishList {
  const ids = new Map<string, number>();
  const index = (value?: string) => {
    if (value === undefined) {
      return;
    }
    const existing = ids.get(value);
    if (existing !== undefined) {
      return existing;
    }
    const id = ids.size;
    ids.set(value, id);
    return id;
  };
  const rolls = wishListRolls.map(({ title, description, notes, recommendedPerks, ...roll }) => ({
    ...roll,
    plugs: Array.from(recommendedPerks, (hash) => [hash]),
    title: index(title),
    description: index(description),
    notes: index(notes),
  }));
  return { ...info, rolls, strings: Array.from(ids.keys()) };
}

export function unpackWishList(list: StoredWishList | WishListAndInfo): WishListAndInfo {
  if (
    !Array.isArray(list.infos) ||
    !('rolls' in list
      ? Array.isArray(list.rolls) && Array.isArray(list.strings)
      : Array.isArray(list.wishListRolls))
  ) {
    throw new Error('Invalid cached wish list');
  }
  if (!('rolls' in list)) {
    return list;
  }
  const { rolls, strings, ...info } = list;
  const text = (id?: number) => (id === undefined ? undefined : strings[id]);
  return {
    ...info,
    wishListRolls: rolls.map(({ title, description, notes, plugs, ...roll }) => ({
      ...roll,
      title: text(title),
      description: text(description),
      notes: text(notes),
      recommendedPerks: new Set(plugs.flat()),
    })),
  };
}
