import { ExpandableTextBlock } from 'app/dim-ui/ExpandableTextBlock';
import ExternalLink from 'app/dim-ui/ExternalLink';
import { t } from 'app/i18next-t';
import { DimItem } from 'app/inventory/item-types';
import { useD2Definitions } from 'app/manifest/selectors';
import { AppIcon, faCheck, minusIcon } from 'app/shell/icons';
import { Fragment, use, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import * as styles from './WishListMatches.m.scss';
import { getWishListRating } from './rating';
import { compareWishListRolls, RollComparison } from './roll-comparison';
import { wishListRollKey } from './roll-model';
import { WishListSelectionContext } from './selection';
import {
  showWishListGradesSelector,
  wishListInfosSelector,
  wishListRollsForItemHashSelector,
  wishListSelector,
} from './selectors';
import { guideLink, sourceName } from './wishlist-labels';
import { WishListMatch } from './wishlists';

/** Keep alternatives from one socket separate from perks required together. */
function matchPerks(item: DimItem, match: WishListMatch) {
  const perks = [];
  for (const socket of item.sockets?.allSockets ?? []) {
    const names = new Set(
      socket.plugOptions
        .filter((plug) =>
          match.selectedPerks
            ? match.selectedPerks.get(socket.socketIndex) === plug.plugDef.hash
            : match.wishListPerks.has(plug.plugDef.hash),
        )
        .map((plug) => plug.plugDef.displayProperties.name),
    );
    if (names.size) {
      perks.push([...names].join(' / '));
    }
  }
  const masterwork = item.masterworkInfo?.stats?.find(
    (s) => s.isPrimary && match.roll.masterworkStats?.includes(s.hash),
  );
  if (masterwork) {
    perks.push(`${t('Organizer.Columns.MasterworkStat')} ${masterwork.name}`);
  }
  return perks.join(' + ');
}

export function useWishListDetails(item: DimItem, enabled = true) {
  const wishlistItem = useSelector(wishListSelector(item));
  const showGrades = useSelector(showWishListGradesSelector);
  const defs = useD2Definitions();
  const rolls = useSelector(wishListRollsForItemHashSelector(item.hash));
  const comparison = useMemo(
    () =>
      enabled &&
      $featureFlags.wishLists &&
      item.wishListEnabled &&
      showGrades &&
      defs &&
      rolls.length
        ? compareWishListRolls(item, rolls, defs, wishlistItem?.matches[0])
        : undefined,
    [enabled, item, showGrades, defs, rolls, wishlistItem],
  );
  return { wishlistItem, comparison };
}

function ComparisonTable({ comparison }: { comparison: RollComparison }) {
  return (
    <table className={styles.comparison}>
      <thead>
        <tr>
          <th scope="col">{t('WishListRoll.Recommended')}</th>
          <th scope="col">{t('WishListRoll.YourRoll')}</th>
        </tr>
      </thead>
      <tbody>
        {comparison.rows.map(({ socketIndex, recommended, current, state, suggested, extra }) => {
          const missing = state === 'missing' || state === 'unspecified';
          const masterwork = socketIndex === 'masterwork';
          return (
            <tr key={socketIndex} className={masterwork ? styles.masterwork : undefined}>
              <td>
                {masterwork && (
                  <small>
                    {suggested
                      ? t('WishListRoll.SuggestedMasterwork')
                      : t('WishListRoll.Masterwork')}
                  </small>
                )}
                {extra && <small>{t('WishListRoll.ExtraPerk')}</small>}
                <span className={missing ? styles.missing : styles.matched}>
                  <AppIcon icon={missing ? minusIcon : faCheck} ariaHidden />
                  <span>{recommended || t('WishListRoll.Unspecified')}</span>
                </span>
              </td>
              <td>
                {masterwork || missing
                  ? current || t('WishListRoll.None')
                  : state === 'equipped'
                    ? t('WishListRoll.Equipped')
                    : t('WishListRoll.Available')}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function WishListMatches({
  item,
  matches = [],
  comparison: primaryComparison,
}: {
  item: DimItem;
  matches?: WishListMatch[];
  comparison?: RollComparison;
}) {
  const showGrades = useSelector(showWishListGradesSelector);
  const infos = useSelector(wishListInfosSelector);
  const groups = Map.groupBy(matches, (m) => m.roll.sourceWishListIndex);
  const popup = use(WishListSelectionContext);
  const [localChoice, setLocalChoice] = useState<WishListMatch['roll']>();
  const select = popup?.select ?? setLocalChoice;
  const best = matches.find((m) => m.roll === (popup?.selected ?? localChoice)) ?? matches[0];
  const others = groups.get(best?.roll.sourceWishListIndex)?.filter((m) => m !== best) ?? [];
  const multiple = groups.size > 1;
  const [expanded, setExpanded] = useState(false);
  const defs = useD2Definitions();
  const rolls = useSelector(wishListRollsForItemHashSelector(item.hash));
  const comparison =
    best === matches[0]
      ? primaryComparison
      : best && showGrades && defs && rolls.length
        ? compareWishListRolls(item, rolls, defs, best)
        : undefined;
  const otherActivity = comparison?.otherActivity;

  function nameFor(roll: RollComparison['roll']) {
    const info = infos[roll.sourceWishListIndex ?? -1];
    return (info && sourceName(info)) || roll.title || t('WishListRoll.Untitled');
  }
  const remaining = others.length + Number(Boolean(otherActivity));
  function renderMatch(match?: WishListMatch, details?: RollComparison) {
    const roll = match?.roll ?? details?.roll;
    if (!roll) {
      return null;
    }
    const rating =
      match &&
      getWishListRating(
        details?.activity
          ? {
              ...match,
              tags: [
                ...(match.tags ?? []).filter((tag) => !/^pv[ep]$/i.test(tag)),
                details.activity,
              ],
            }
          : match,
        showGrades,
      );
    const guide = guideLink(roll.notes);
    const info = infos[roll.sourceWishListIndex ?? -1];
    const activities = roll.tags?.filter((tag) => /^pv[ep]$/i.test(tag)) ?? [];
    return (
      <div className={styles.match} key={details?.activity ?? wishListRollKey(roll)}>
        <div className={styles.heading}>
          <strong>
            {rating ? (
              <>
                <AppIcon icon={rating.icon} ariaHidden /> {rating.label}
              </>
            ) : (
              [t('WishListRoll.Closest'), ...activities].join(' / ')
            )}
            {details && (
              <span className={styles.score}>
                {details.matched}/{details.total}
              </span>
            )}
          </strong>
          {!multiple && <span className={styles.source}>{nameFor(roll)}</span>}
        </div>
        {roll.title && info && roll.title !== info.title && roll.title !== nameFor(roll) && (
          <span>{roll.title}</span>
        )}
        {details ? (
          <ComparisonTable comparison={details} />
        ) : (
          match && <div>{matchPerks(item, match)}</div>
        )}
        {match && match !== best && !match.isUndesirable && (
          <button
            type="button"
            className="dim-button"
            onClick={() => {
              select(match.roll);
              setExpanded(false);
            }}
          >
            {t('WishListRoll.SelectRoll')}
          </button>
        )}
        {guide ? (
          <ExternalLink className={styles.guide} href={guide}>
            {t('WishListRoll.Guide')}
          </ExternalLink>
        ) : (
          roll.notes && (
            <ExpandableTextBlock
              className={styles.notes}
              linesWhenClosed={3}
              alreadyOpen={match !== best}
            >
              {roll.notes}
            </ExpandableTextBlock>
          )
        )}
      </div>
    );
  }

  return (
    <>
      {multiple && (
        <div className={styles.sources} role="group" aria-label={t('WishListRoll.Sources')}>
          {Array.from(groups, ([index, [first]]) => {
            const current = index === best?.roll.sourceWishListIndex ? best : first;
            const rating = getWishListRating(current, showGrades);
            return (
              <button
                key={index ?? 'unknown'}
                type="button"
                aria-pressed={index === best?.roll.sourceWishListIndex}
                title={rating.label}
                onClick={() => {
                  select(first.roll);
                  setExpanded(false);
                }}
              >
                <AppIcon icon={rating.icon} ariaHidden /> {nameFor(first.roll)}
              </button>
            );
          })}
        </div>
      )}
      {renderMatch(best, comparison)}
      {remaining > 0 && (
        <details
          key={`more-${best && wishListRollKey(best.roll)}`}
          className={styles.more}
          onToggle={(e) => setExpanded(e.currentTarget.open)}
        >
          <summary>{t('WishListRoll.MoreMatches', { count: remaining })}</summary>
          {otherActivity && renderMatch(best, otherActivity)}
          {others.map((match) => {
            // Don't scan a large list for every opinion until the user expands it.
            const extra =
              expanded && showGrades && defs && rolls.length
                ? compareWishListRolls(item, rolls, defs, match)
                : undefined;
            // A shorter rule for the same target already has a table above.
            if (!extra || extra.roll === comparison?.roll || extra.roll === otherActivity?.roll) {
              return renderMatch(match);
            }
            return (
              <Fragment key={wishListRollKey(match.roll)}>
                {renderMatch(match, extra)}
                {extra.otherActivity && renderMatch(match, extra.otherActivity)}
              </Fragment>
            );
          })}
        </details>
      )}
    </>
  );
}
