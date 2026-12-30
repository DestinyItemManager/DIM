import ExternalLink from 'app/dim-ui/ExternalLink';
import { PressTip } from 'app/dim-ui/PressTip';
import { t } from 'app/i18next-t';
import { DimItem, DimPlug, DimSocket } from 'app/inventory/item-types';
import Plug from 'app/item-popup/Plug';
import { useD2Definitions } from 'app/manifest/selectors';
import { faExclamationTriangle } from 'app/shell/icons';
import AppIcon from 'app/shell/icons/AppIcon';
import { compareBy } from 'app/utils/comparators';
import { wishListInfosSelector, wishListRollsForItemHashSelector } from 'app/wishlists/selectors';
import { WishListRoll } from 'app/wishlists/types';
import { DestinyInventoryItemDefinition, TierType } from 'bungie-api-ts/destiny2';
import { ItemCategoryHashes } from 'data/d2/generated-enums';
import { partition } from 'es-toolkit';
import { useSelector } from 'react-redux';
import * as styles from './AllWishlistRolls.m.scss';
import { getCraftingTemplate } from './crafting-utils';
import { consolidateRollsForOneWeapon, groupWishListRolls } from './wishlist-collapser';

/**
 * List out all the known wishlist rolls for a given item.
 *
 * This is currently only used with a fake definitions-built item,
 * that has every perk available in each perk socket
 * (with some overrides to set some as "plugged", when spawned from a real item).
 * This would render much weirder if it were fed an owned inventory item.
 */
export default function AllWishlistRolls({
  item,
  realAvailablePlugHashes,
}: {
  item: DimItem;
  /**
   * non-plugged, but available, plugs, from the real item this was spawned from.
   * used to mark sockets as available
   */
  realAvailablePlugHashes?: number[];
}) {
  const wishlistRolls = useSelector(wishListRollsForItemHashSelector(item.hash));
  const [goodRolls, badRolls] = partition(wishlistRolls, (r) => !r.isUndesirable);

  return (
    <>
      {goodRolls.length > 0 && (
        <>
          <h2>{t('Armory.WishlistedRolls', { count: goodRolls.length })}</h2>
          <WishlistRolls
            item={item}
            wishlistRolls={goodRolls}
            realAvailablePlugHashes={realAvailablePlugHashes}
          />
        </>
      )}
      {badRolls.length > 0 && (
        <>
          <h2>{t('Armory.TrashlistedRolls', { count: badRolls.length })}</h2>
          <WishlistRolls
            item={item}
            wishlistRolls={badRolls}
            realAvailablePlugHashes={realAvailablePlugHashes}
          />
        </>
      )}
    </>
  );
}

function WishlistRolls({
  wishlistRolls,
  item,
  realAvailablePlugHashes,
}: {
  wishlistRolls: WishListRoll[];
  item: DimItem;
  /**
   * non-plugged, but available, plugs, from the real item this was spawned from.
   * used to mark sockets as available
   */
  realAvailablePlugHashes?: number[];
}) {
  const defs = useD2Definitions()!;
  const wishlistInfos = useSelector(wishListInfosSelector);
  const groupedWishlistRolls = groupWishListRolls(wishlistRolls);

  const templateSockets = getCraftingTemplate(defs, item.hash)?.sockets?.socketEntries;

  const socketByPerkHash: Record<number, DimSocket> = {};
  const plugByPerkHash: Record<number, DimPlug> = {};
  // the order, within their column, that perks appear. for sorting barrels mags etc.
  const columnOrderByPlugHash: Record<number, number> = {};

  if (item.sockets) {
    for (const s of item.sockets.allSockets) {
      if (s.isReusable) {
        for (const p of s.plugOptions) {
          socketByPerkHash[p.plugDef.hash] = s;
          plugByPerkHash[p.plugDef.hash] = p;
        }

        // if this is a crafted item, use its template's plug order. otherwise fall back to its reusable or randomized plugsets
        const plugSetHash =
          templateSockets?.[s.socketIndex].reusablePlugSetHash ??
          (s.socketDefinition.randomizedPlugSetHash || s.socketDefinition.reusablePlugSetHash);

        if (plugSetHash) {
          const plugItems = defs.PlugSet.get(plugSetHash).reusablePlugItems;
          for (let i = 0; i < plugItems.length; i++) {
            const plugItem = plugItems[i];
            if (plugItem.currentlyCanRoll) {
              columnOrderByPlugHash[plugItem.plugItemHash] = i;
            }
          }
        }
      }
    }
  }

  // TODO: group by making a tree of least cardinality -> most?

  let previousTitle: string | undefined;
  function renderTitle(roll: WishListRoll) {
    const key = JSON.stringify([roll.sourceWishListIndex, roll.title, roll.description]);
    if (key === previousTitle) {
      return;
    }
    previousTitle = key;
    if (roll.title) {
      const url = wishlistInfos?.[roll.sourceWishListIndex ?? -1]?.url;
      return (
        <>
          <h3>{url ? <ExternalLink href={url}>{roll.title}</ExternalLink> : roll.title}</h3>
          {roll.description && <p className={styles.subtitle}>{roll.description}</p>}
        </>
      );
    }
  }

  return (
    <>
      {Object.entries(groupedWishlistRolls).map(([key, rolls]) => {
        const { tags, masterworkStats, notes } = rolls[0];
        const consolidatedRolls = consolidateRollsForOneWeapon(
          rolls,
          (hash) => socketByPerkHash[hash]?.socketIndex ?? -1,
          (hash) => isMajorPerk(defs.InventoryItem.get(hash)),
        );

        return (
          <div key={key} className={styles.rollGroup}>
            {renderTitle(rolls[0])}
            {tags && tags.length > 0 && <strong>{tags.join(', ')}</strong>}
            <p className={styles.notes}>{notes || t('Armory.NoNotes')}</p>
            {masterworkStats && (
              <p className={styles.subtitle}>
                {t('Organizer.Columns.MasterworkStat')}{' '}
                {masterworkStats
                  .map((h) => defs.Stat.get(h)?.displayProperties.name || h)
                  .join(' / ')}
              </p>
            )}
            <ul>
              {consolidatedRolls.map((bundles, index) => (
                <li key={index} className={styles.roll}>
                  {bundles.map((hashes, column) => (
                    <div key={column} className={styles.orGroup}>
                      {hashes
                        .toSorted(
                          compareBy(
                            // unrecognized/unrollable perks sort to last
                            (h) => columnOrderByPlugHash[h] ?? 9999,
                          ),
                        )
                        .map((h) => {
                          const socket = socketByPerkHash[h];
                          const plug = plugByPerkHash[h];
                          return plug && socket ? (
                            <Plug
                              key={plug.plugDef.hash}
                              plug={plug}
                              item={item}
                              socketInfo={socket}
                              hasMenu={false}
                              notSelected={realAvailablePlugHashes?.includes(plug.plugDef.hash)}
                            />
                          ) : (
                            <InvalidPlug key={h} hash={h} />
                          );
                        })}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

function isMajorPerk(item?: DestinyInventoryItemDefinition) {
  return Boolean(
    item &&
    (item.inventory!.tierType === TierType.Common ||
      item.itemCategoryHashes?.includes(ItemCategoryHashes.WeaponModsFrame) ||
      item.itemCategoryHashes?.includes(ItemCategoryHashes.WeaponModsIntrinsic)),
  );
}

function InvalidPlug({ hash }: { hash: number }) {
  const defs = useD2Definitions();
  const perkName = defs?.InventoryItem.get(hash)?.displayProperties.name;
  return (
    <PressTip
      tooltip={t('Armory.UnknownPerkHash', { hash, perkName: perkName ?? t('Armory.Unknown') })}
      className={styles.invalidPlug}
    >
      <AppIcon ariaHidden icon={faExclamationTriangle} />
    </PressTip>
  );
}
