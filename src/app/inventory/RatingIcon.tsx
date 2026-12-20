import { AppIcon } from 'app/shell/icons';
import { getWishListRating } from 'app/wishlists/rating';
import { showWishListGradesSelector } from 'app/wishlists/selectors';
import { WishListRating } from 'app/wishlists/wishlists';
import clsx from 'clsx';
import { useSelector } from 'react-redux';
import * as styles from './RatingIcon.m.scss';

export default function RatingIcon({
  roll,
  inPopup,
  className,
}: {
  roll: WishListRating;
  inPopup?: boolean;
  className?: string;
}) {
  const showGrades = useSelector(showWishListGradesSelector);
  const { icon, label } = getWishListRating(roll, showGrades);
  const sources = new Map<string, string>();
  for (const match of roll.matches ?? []) {
    if (match.sourceName && !sources.has(match.sourceName)) {
      sources.set(match.sourceName, getWishListRating(match, showGrades).label);
    }
  }
  const description = sources.size
    ? Array.from(sources, ([name, rating]) => `${name} - ${rating}`).join('\n')
    : label;
  return (
    <span
      className={clsx(
        inPopup ? styles.popup : styles.tile,
        roll.isUndesirable && styles.trashlist,
        className,
      )}
      role="img"
      aria-label={description}
      title={description}
    >
      <AppIcon icon={icon} ariaHidden />
    </span>
  );
}
