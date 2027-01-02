import { AlertIcon } from 'app/dim-ui/AlertIcon';
import { SpecialtyModSlotIcon } from 'app/dim-ui/SpecialtyModSlotIcon';
import { t } from 'app/i18next-t';
import { useD2Definitions } from 'app/manifest/selectors';
import { percent } from 'app/shell/formatters';
import {
  getArmor3StatFocus,
  getArmor3TuningStat,
  getSpecialtySocketMetadata,
  isArmor3,
  isArtifice,
  nonPullablePostmasterItem,
} from 'app/utils/item-utils';
import { getWeaponArchetype } from 'app/utils/socket-utils';
import { DestinyAmmunitionType } from 'bungie-api-ts/destiny2';
import clsx from 'clsx';
import { BucketHashes, ItemCategoryHashes } from 'data/d2/generated-enums';
import React, { useMemo } from 'react';
import BungieImage, { bungieBackgroundStyle } from '../dim-ui/BungieImage';
import { AppIcon, lockIcon, stickyNoteIcon, tunedStatIcon } from '../shell/icons';
import { InventoryWishListRoll } from '../wishlists/wishlists';
import BadgeInfo, { shouldShowBadge } from './BadgeInfo';
import { TagValue } from './dim-item-info';
import * as styles from './InventoryItem.m.scss';
import { DimItem } from './item-types';
import ItemIcon from './ItemIcon';
import ItemIconPlaceholder from './ItemIconPlaceholder';
import { getSubclassIconInfo } from './subclass';
import { canSyncLockState } from './SyncTagLock';
import TagIcon from './TagIcon';

export default function InventoryItem({
  item,
  tag,
  notes,
  searchHidden,
  autoLockTagged,
  wishlistRoll,
  hideSelectedSuper,
  onClick,
  onShiftClick,
  onDoubleClick,
  ref,
}: {
  item: DimItem;
  /** User defined tag */
  tag?: TagValue;
  /** Notes for the item. Used to show the icon and put notes in tooltips. */
  notes?: string;
  /** Has this been hidden by a search? */
  searchHidden?: boolean;
  /** Is the setting to automatically lock tagged items on? */
  autoLockTagged: boolean;
  wishlistRoll?: InventoryWishListRoll;
  /** Hide the selected Super ability on subclasses? */
  hideSelectedSuper?: boolean;
  ref?: React.Ref<HTMLDivElement>;
  /** TODO: item locked needs to be passed in */
  onClick?: (e: React.MouseEvent) => void;
  onShiftClick?: (e: React.MouseEvent) => void;
  onDoubleClick?: (e: React.MouseEvent) => void;
}) {
  let enhancedOnClick = onClick;

  if (onShiftClick) {
    enhancedOnClick = (e: React.MouseEvent) => {
      if (e.shiftKey) {
        onShiftClick(e);
      } else if (onClick) {
        onClick(e);
      }
    };
  }

  const hasNotes = Boolean(notes);
  const savedNotes = hasNotes ? `\nNotes: ${notes}` : '';
  const isSubclass = item?.destinyVersion === 2 && item.bucket.hash === BucketHashes.Subclass;
  const subclassIconInfo = isSubclass && !hideSelectedSuper ? getSubclassIconInfo(item) : null;
  const hasBadge = shouldShowBadge(item);
  const itemStyles = clsx('item', {
    [styles.searchHidden]: searchHidden,
    [styles.subclass]: isSubclass,
    [styles.hasBadge]: hasBadge,
  });
  // Subtitle for engram powerlevel vs regular item type
  const subtitle = item.destinyVersion === 2 && item.isEngram ? item.power : item.typeName;

  const statFocusHash =
    item.bucket.inArmor && isArmor3(item) ? getArmor3StatFocus(item)?.[0] : undefined;
  const hasInterestingModSlots =
    item.bucket.inArmor && (getSpecialtySocketMetadata(item) || isArtifice(item));

  // Memoize the contents of the item - most of the time if this is re-rendering it's for a search, or a new item
  const contents = useMemo(() => {
    // Subclasses have limited, but customized, display. They can't be new, or tagged, or locked, etc.
    if (subclassIconInfo) {
      return (
        <>
          {subclassIconInfo.base ? (
            <img
              src={subclassIconInfo.base}
              className={clsx('item-img', styles.subclassBase)}
              alt=""
            />
          ) : (
            <ItemIcon className={styles.subclassBase} item={item} />
          )}
          {subclassIconInfo.super && (
            <BungieImage src={subclassIconInfo.super} className={styles.subclassSuperIcon} alt="" />
          )}
        </>
      );
    }

    const isCapped = item.maxStackSize > 1 && item.amount === item.maxStackSize && item.uniqueStack;
    return (
      <>
        <ItemIcon item={item} />
        {item.percentComplete > 0 && !item.complete && (
          <div className={styles.xpBar}>
            <div className={styles.xpBarAmount} style={{ width: percent(item.percentComplete) }} />
          </div>
        )}
        <BadgeInfo item={item} isCapped={isCapped} wishlistRoll={wishlistRoll} />
        {(tag || item.locked || hasNotes) && (
          <div className={styles.icons}>
            {item.locked && (!autoLockTagged || !tag || !canSyncLockState(item)) && (
              <AppIcon
                title={t('MovePopup.LockUnlock.Locked')}
                className={styles.icon}
                icon={lockIcon}
              />
            )}
            {tag && <TagIcon className={styles.icon} tag={tag} />}
            {hasNotes && (
              <AppIcon
                title={t('Organizer.Columns.Notes')}
                className={styles.icon}
                icon={stickyNoteIcon}
              />
            )}
          </div>
        )}
        {statFocusHash !== undefined ? (
          <StatFocus
            statHash={statFocusHash}
            tuningStatHash={item.tier === 5 ? getArmor3TuningStat(item) : undefined}
          />
        ) : hasInterestingModSlots ? (
          <SpecialtyModSlotIcon className={clsx(styles.topRight, styles.statFocus)} item={item} />
        ) : (
          item.bucket.inWeapons && <WeaponFrame item={item} />
        )}
        {nonPullablePostmasterItem(item) && (
          <AlertIcon title={t('MovePopup.CantPullFromPostmaster')} className={styles.warningIcon} />
        )}
      </>
    );
  }, [
    item,
    hasNotes,
    subclassIconInfo,
    tag,
    wishlistRoll,
    autoLockTagged,
    statFocusHash,
    hasInterestingModSlots,
  ]);

  return (
    <div
      id={item.index}
      onClick={enhancedOnClick}
      onDoubleClick={onDoubleClick}
      title={`${item.name}\n${subtitle}${savedNotes}`}
      className={itemStyles}
      ref={ref}
    >
      <ItemIconPlaceholder item={item} hasBadge={hasBadge}>
        {contents}
      </ItemIconPlaceholder>
    </div>
  );
}

/**
 * Shows the item's stat archetype, and optionally which stat it can tune.
 */
function StatFocus({ statHash, tuningStatHash }: { statHash: number; tuningStatHash?: number }) {
  const defs = useD2Definitions()!;
  const { name, icon } = defs.Stat.get(statHash).displayProperties;
  const tuning =
    tuningStatHash !== undefined ? defs.Stat.get(tuningStatHash).displayProperties : undefined;

  // Bungie's stat images are partially transparent, so, we set the icon's
  // background to be the same image so it's doubled up.

  if (!tuning?.icon) {
    return (
      <BungieImage
        className={clsx(styles.topRight, styles.statFocus)}
        src={icon}
        style={bungieBackgroundStyle(icon)}
        alt={name}
      />
    );
  }

  return (
    <span className={clsx(styles.topRightStack, styles.statFocus)}>
      <BungieImage src={icon} style={bungieBackgroundStyle(icon)} alt={name} />
      {tuning?.icon && (
        <>
          <AppIcon icon={tunedStatIcon} ariaHidden />
          <BungieImage
            src={tuning.icon}
            style={bungieBackgroundStyle(tuning.icon)}
            alt={tuning.name}
            title={t('Item.CanTune', { stat: tuning.name })}
          />
        </>
      )}
    </span>
  );
}

function WeaponFrame({ item }: { item: DimItem }) {
  const isErgoSum =
    item.ammoType === DestinyAmmunitionType.Special &&
    item.itemCategoryHashes.includes(ItemCategoryHashes.Sword);
  if (!item.isExotic || isErgoSum) {
    const frame = getWeaponArchetype(item);
    return (
      frame && (
        <div
          className={clsx(styles.topRight, styles.weaponFrame, isErgoSum && styles.ergoSum)}
          style={bungieBackgroundStyle(frame.displayProperties.icon)}
        />
      )
    );
  }
}
