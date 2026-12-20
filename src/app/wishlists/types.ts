export const enum DimWishList {
  WildcardItemId = -69420, // nice
}

/** A curator's recommendation. Each group requires one perk on a distinct socket. */
export interface WishListRoll {
  /** An item hash, legacy item category hash, or the wildcard for general and subtype rules. */
  itemHash: number;
  /** Alternatives within a group are OR, groups are AND. */
  plugs: number[][];
  /** Flat index for perk highlights and legacy consumers. Never use it to infer combinations. */
  recommendedPerks: Set<number>;
  /** Weapon subtypes for category rules, optionally restricted to a specific frame. */
  weaponOnly?: boolean;
  categories?: number[];
  intrinsic?: number;
  masterworkStats?: number[];
  tags?: string[];
  /**
   * Is this an expert mode recommendation?
   * With B-44 rolls, we make sure that most every perk asked for exists
   * on the item. (It does discard masterwork and some other odds and ends).
   * With expert rolls, you can be as vague or specific as you want, so we make
   * sure that at least every perk asked for is there.
   */
  isExpertMode: boolean;

  /**
   * Is this an undesirable item/roll?
   * By default, we expect things in the wish list to be desired rolls, but
   * it's possible that you might have some items/rolls that you want no part of.
   * We'll mark undesirable items with a thumbs down instead.
   */
  isUndesirable?: boolean;

  /** Optional notes from the curator. */
  notes?: string;

  /**
   * The index into the "infos" list for which wishlist this roll was sourced
   * from. Not set on some old wishlists from storage.
   */
  sourceWishListIndex?: number;

  /** Optional title and description from the curator. */
  title?: string;
  description?: string;
}

export interface WishListAndInfo {
  /** A merged list of wish list rolls from each of the source wish lists. */
  wishListRolls: WishListRoll[];
  /** The URL(s) we fetched the wish list(s) from */
  source?: string;
  /** Information about the wishlists themselves that contribute to the rolls. */
  infos: WishListInfo[];
}

/** One imported file stays on this device, independent of the synced URLs. */
export interface LocalWishList {
  list: WishListAndInfo;
  filename: string;
  enabled: boolean;
}

export interface WishListInfo {
  authors?: { name: string; url?: string }[];
  createdTime?: number;
  updatedTime?: number;
  /** The wish list URL. If undefined, this is a local wish list. */
  url: string | undefined;
  title?: string;
  description?: string;
  /** The number of rolls from this wish list that actually made it in (e.g. were valid and unique). */
  numRolls: number;
  /** The number of rolls in this list that were duplicates of other lists. */
  dupeRolls: number;
}
