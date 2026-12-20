import RichDestinyText from 'app/dim-ui/destiny-symbols/RichDestinyText';
import { t } from 'app/i18next-t';
import { DimItem } from 'app/inventory/item-types';
import WishListMatches, { useWishListDetails } from 'app/wishlists/WishListMatches';
import clsx from 'clsx';
import * as styles from './ItemDescription.m.scss';
import NotesArea from './NotesArea';

export default function ItemDescription({ item }: { item: DimItem }) {
  const { wishlistItem, comparison } = useWishListDetails(item, !$featureFlags.triage);

  // suppressing some unnecessary information for weapons and armor,
  // to make room for all that other delicious info
  const showFlavor = !item.bucket.inWeapons && !item.bucket.inArmor;

  return (
    <>
      {showFlavor && (
        <>
          {Boolean(item.description?.length) && (
            <div className={styles.description}>
              <RichDestinyText
                text={item.description}
                ownerId={item.vendor?.characterId ?? item.owner}
              />
            </div>
          )}
          {Boolean(item.displaySource?.length) && (
            <div className={clsx(styles.description, styles.secondaryText)}>
              <RichDestinyText
                text={item.displaySource}
                ownerId={item.vendor?.characterId ?? item.owner}
              />
            </div>
          )}
        </>
      )}
      {!$featureFlags.triage && (wishlistItem || comparison) && (
        <div className={styles.description}>
          <div className={styles.label}>{t('WishListRoll.Header')}</div>
          <WishListMatches item={item} matches={wishlistItem?.matches} comparison={comparison} />
        </div>
      )}
      <NotesArea item={item} className={styles.description} />
    </>
  );
}
