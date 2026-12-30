import ExternalLink from 'app/dim-ui/ExternalLink';
import { PressTip } from 'app/dim-ui/PressTip';
import { t } from 'app/i18next-t';
import { DimItem, DimPlug, DimSocket } from 'app/inventory/item-types';
import Plug from 'app/item-popup/Plug';
import { useD2Definitions } from 'app/manifest/selectors';
import { faExclamationTriangle } from 'app/shell/icons';
import AppIcon from 'app/shell/icons/AppIcon';
import { compareBy } from 'app/utils/comparators';
import { isEnhancedPerkHash } from 'app/utils/perk-utils';
import { wishListInfosSelector, wishListRollsForItemHashSelector } from 'app/wishlists/selectors';
import { WishListRoll } from 'app/wishlists/types';
import { sourceName } from 'app/wishlists/utils';
import { partition } from 'es-toolkit';
import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import * as styles from './AllWishlistRolls.m.scss';
import { getCraftingTemplate } from './crafting-utils';
import { consolidateRollsForOneWeapon, consolidateSecondaryPerks } from './wishlist-collapser';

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
  const infos = useSelector(wishListInfosSelector);
  const [source, setSource] = useState('');
  const [mode, setMode] = useState('');
  const sources = useMemo(() => {
    const names = new Map<number, string>();
    for (const roll of wishlistRolls) {
      const info = infos[roll.sourceWishListIndex ?? -1];
      const name = (info && sourceName(info)) || roll.title;
      names.set(roll.sourceWishListIndex ?? -1, name || t('Armory.WishListUntitled'));
    }
    return names;
  }, [infos, wishlistRolls]);
  const currentSource = sources.size > 1 && sources.has(Number(source)) ? source : '';
  const [goodRolls, badRolls] = useMemo(() => {
    const visible = wishlistRolls.filter(
      (r) =>
        (!currentSource || (r.sourceWishListIndex ?? -1) === Number(currentSource)) &&
        (!mode || r.tags?.some((tag) => tag.toLowerCase() === mode)),
    );
    return partition(visible, (r) => !r.isUndesirable);
  }, [wishlistRolls, currentSource, mode]);

  if (!wishlistRolls.length) {
    return null;
  }

  return (
    <>
      <div className={styles.filters}>
        {sources.size > 1 && (
          <select
            className="dim-select"
            aria-label={t('Armory.WishListSources')}
            value={currentSource}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">{t('Armory.WishListAnySource')}</option>
            {Array.from(sources, ([index, name]) => (
              <option key={index} value={index}>
                {name}
              </option>
            ))}
          </select>
        )}
        <select
          className="dim-select"
          aria-label={t('Armory.WishListActivityFilter')}
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="">{t('Armory.WishListAnyMode')}</option>
          <option value="pve">PvE</option>
          <option value="pvp">PvP</option>
        </select>
      </div>
      {!goodRolls.length && !badRolls.length && <p role="status">{t('Armory.WishListNoRolls')}</p>}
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
  const groupedWishlistRolls = Object.groupBy(wishlistRolls, (r) =>
    JSON.stringify([r.sourceWishListIndex, r.title, r.notes, r.tags]),
  );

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

  const spentTitles = new Set<string>();
  function spendTitle(roll: WishListRoll) {
    const info = wishlistInfos[roll.sourceWishListIndex ?? -1];
    const name = (info && sourceName(info)) || roll.title;
    const key = JSON.stringify([roll.sourceWishListIndex, roll.title]);
    if (name && !spentTitles.has(key)) {
      spentTitles.add(key);
      const url = info?.url;
      return (
        <>
          <h3>{url ? <ExternalLink href={url}>{name}</ExternalLink> : name}</h3>
          {roll.title && roll.title !== info?.title && roll.title !== name && <b>{roll.title}</b>}
          {roll.description && <p className={styles.subtitle}>{roll.description}</p>}
        </>
      );
    }
  }

  return (
    <>
      {Object.entries(groupedWishlistRolls).map(([key, rolls]) => {
        const { notes, tags } = rolls[0];
        const consolidatedRolls = consolidateRollsForOneWeapon(defs, item, rolls);

        return (
          <div key={key} className={styles.rollGroup}>
            {spendTitle(rolls[0])}
            {tags && <strong>{tags.join(', ')}</strong>}
            <p className={styles.notes}>{notes || t('Armory.NoNotes')}</p>
            <ul>
              {consolidatedRolls.map((cr) => {
                // groups [outlaw, enhanced outlaw, rampage]
                // into {
                //   "3": [outlaw, enhanced outlaw]
                //   "4": [rampage]
                // }
                const primariesGroupedByColumn = Object.groupBy(
                  cr.commonPrimaryPerks,
                  (h) => socketByPerkHash[h]?.socketIndex ?? -1,
                );

                // turns the above into
                // [[outlaw, enhanced outlaw], [rampage]]
                const primaryBundles = cr.rolls[0].primarySocketIndices.map((socketIndex) =>
                  primariesGroupedByColumn[socketIndex ?? -1].sort(
                    // establish a consistent base -> enhanced perk order
                    compareBy((h) => Number(isEnhancedPerkHash(h))),
                  ),
                );

                // i.e.
                // [
                //   [[drop mag], [smallbore, extended barrel]],
                //   [[tac mag], [rifled barrel, extended barrel]]
                // ]
                const consolidatedSecondaries = consolidateSecondaryPerks(cr.rolls);
                // if there were no secondary perks in any of the rolls,
                // consolidateSecondaryPerks will *correctly* return an array with no permutations.
                // if so, we'll add a blank dummy one so there's something to iterate below.
                if (!consolidatedSecondaries.length) {
                  consolidatedSecondaries.push([]);
                }

                return consolidatedSecondaries.map((secondaryBundle) => {
                  const bundles = [...secondaryBundle, ...primaryBundles];
                  return (
                    <li key={bundles.map((b) => b.join()).join()} className={styles.roll}>
                      {bundles.map((hashes) => (
                        <div key={hashes.join()} className={styles.orGroup}>
                          {hashes
                            .sort(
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
                  );
                });
              })}
            </ul>
          </div>
        );
      })}
    </>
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
