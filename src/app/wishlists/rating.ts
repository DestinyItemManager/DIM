import { t } from 'app/i18next-t';
import { faCheck, starIcon, starOutlineIcon, thumbsDownIcon, thumbsUpIcon } from 'app/shell/icons';
import { WishListRating } from './wishlists';

/** Keep the mode attached to its own match. Another match may have a different grade. */
export function getWishListRating(roll: WishListRating, showGrades: boolean) {
  const modes = ['PvE', 'PvP'].filter((mode) =>
    roll.tags?.some((tag) => tag.toLowerCase() === mode.toLowerCase()),
  );
  const curatorGrade =
    showGrades &&
    !roll.isUndesirable &&
    roll.tags?.find((tag) => /^(?:good|excellent|godroll)$/i.test(tag))?.toLowerCase();
  const rating = (icon: string, title: string) => {
    const opinion =
      curatorGrade === 'godroll'
        ? t('WishListRoll.Godroll')
        : curatorGrade === 'excellent'
          ? t('WishListRoll.Excellent')
          : t('WishListRoll.Good');
    const label = !curatorGrade
      ? title
      : curatorGrade === roll.grade
        ? t('WishListRoll.CuratorGrade', { grade: title })
        : t('WishListRoll.CuratorOpinion', { grade: title, opinion });
    return {
      icon,
      label: showGrades && modes.length ? [label, ...modes].join(' / ') : label,
    };
  };
  if (roll.isUndesirable) {
    return rating(thumbsDownIcon, t('Item.ThumbsDown'));
  }
  if (showGrades && roll.grade) {
    switch (roll.grade) {
      case 'godroll':
        return rating(starIcon, t('WishListRoll.Godroll'));
      case 'excellent':
        return rating(starOutlineIcon, t('WishListRoll.Excellent'));
      case 'good':
        return rating(faCheck, t('WishListRoll.Good'));
    }
  }
  return rating(thumbsUpIcon, t('Item.ThumbsUp'));
}
