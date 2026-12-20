import { DimItem } from 'app/inventory/item-types';
import { useD2Definitions } from 'app/manifest/selectors';
import { createContext, ReactNode, use, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { compareWishListRolls, RollComparison } from './roll-comparison';
import {
  showWishListGradesSelector,
  wishListRollsForItemHashSelector,
  wishListSelector,
} from './selectors';
import { WishListRoll } from './types';
import { InventoryWishListRoll, WishListMatch } from './wishlists';

interface Selection {
  selected?: WishListRoll;
  select: (roll: WishListRoll) => void;
}

export const WishListSelectionContext = createContext<Selection | undefined>(undefined);

/** Keep the choice inside a single popup while switching between Triage and Overview. */
export function WishListSelectionProvider({ children }: { children: ReactNode }) {
  const [selected, select] = useState<WishListRoll>();
  const value = useMemo(() => ({ selected, select }), [selected]);
  return <WishListSelectionContext value={value}>{children}</WishListSelectionContext>;
}

export function useSelectedWishListRoll(item: DimItem): InventoryWishListRoll | undefined {
  const roll = useSelector(wishListSelector(item));
  const selection = use(WishListSelectionContext);
  const showGrades = useSelector(showWishListGradesSelector);
  const defs = useD2Definitions();
  const rolls = useSelector(wishListRollsForItemHashSelector(item.hash));
  // A socket preview recreates the item and its matches, but the rules stay the same.
  // Removed or replaced files cannot accidentally select an unrelated recommendation.
  const selected = selection?.selected;
  const inPopup = Boolean(selection);
  return useMemo(() => {
    if (!inPopup || !roll) {
      return roll;
    }
    const match = roll.matches.find((m) => m.roll === selected) ?? roll.matches[0];
    const details =
      showGrades && defs && match.selectedPerks && match.selectedPerks.size < 4
        ? compareWishListRolls(item, rolls, defs, match)
        : undefined;
    return { ...previewMatch(match, details), matches: roll.matches };
  }, [inPopup, roll, selected, showGrades, defs, item, rolls]);
}

/** A matching trait pair can have a more specific target with a barrel or magazine we own. */
export function previewMatch(match: WishListMatch, details?: RollComparison): WishListMatch {
  if (!details || match.isUndesirable || !match.selectedPerks) {
    return match;
  }
  const selectedPerks = new Map(match.selectedPerks);
  for (const row of details.rows) {
    if (row.socketIndex !== 'masterwork' && row.ownedHash !== undefined) {
      selectedPerks.set(row.socketIndex, row.ownedHash);
    }
  }
  return { ...match, selectedPerks, wishListPerks: new Set(selectedPerks.values()) };
}
