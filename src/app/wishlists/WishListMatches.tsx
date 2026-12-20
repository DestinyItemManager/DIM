import { ExpandableTextBlock } from 'app/dim-ui/ExpandableTextBlock';
import ExternalLink from 'app/dim-ui/ExternalLink';
import { t } from 'app/i18next-t';
import { DimItem } from 'app/inventory/item-types';
import { useState } from 'react';
import { useSelector } from 'react-redux';
import * as styles from './WishListMatches.m.scss';
import WishListPerkThumb from './WishListPerkThumb';
import { wishListInfosSelector } from './selectors';
import { sourceName } from './utils';
import { WishListMatch } from './wishlists';

/** Keep alternatives from one socket separate from perks required together. */
function matchPerks(item: DimItem, match: WishListMatch) {
  const perks = [];
  for (const socket of item.sockets?.allSockets ?? []) {
    const names = new Set(
      socket.plugOptions
        .filter((plug) => match.wishListPerks.has(plug.plugDef.hash))
        .map((plug) => plug.plugDef.displayProperties.name),
    );
    if (names.size) {
      perks.push([...names].join(' / '));
    }
  }
  return perks.join(' + ');
}

export default function WishListMatches({
  item,
  matches,
}: {
  item: DimItem;
  matches: WishListMatch[];
}) {
  const infos = useSelector(wishListInfosSelector);
  const groups = Map.groupBy(matches, (m) => m.roll.sourceWishListIndex);
  const [localChoice, select] = useState<WishListMatch['roll']>();
  const best = matches.find((m) => m.roll === localChoice) ?? matches[0];
  const others = groups.get(best?.roll.sourceWishListIndex)?.filter((m) => m !== best) ?? [];
  const multiple = groups.size > 1;
  function nameFor(roll: WishListMatch['roll']) {
    const info = infos[roll.sourceWishListIndex ?? -1];
    return (info && sourceName(info)) || roll.title || t('WishListRoll.Untitled');
  }
  const remaining = others.length;
  function renderMatch(match: WishListMatch) {
    const roll = match.roll;
    const guide =
      roll.notes && /^https:\/\/[a-z0-9.-]+\/[\w./-]+$/i.test(roll.notes) ? roll.notes : undefined;
    const info = infos[roll.sourceWishListIndex ?? -1];
    return (
      <div className={styles.match} key={matches.indexOf(match)}>
        <div className={styles.heading}>
          <strong>
            <WishListPerkThumb wishListRoll={roll} /> {roll.tags?.join(' / ')}
          </strong>
          {!multiple && <span className={styles.source}>{nameFor(roll)}</span>}
        </div>
        {roll.title && info && roll.title !== info.title && roll.title !== nameFor(roll) && (
          <span>{roll.title}</span>
        )}
        <div>{matchPerks(item, match)}</div>
        {match !== best && !match.isUndesirable && (
          <button type="button" className="dim-button" onClick={() => select(match.roll)}>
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
          {Array.from(groups, ([index, [first]]) => (
            <button
              key={index ?? 'unknown'}
              type="button"
              aria-pressed={index === best?.roll.sourceWishListIndex}
              onClick={() => select(first.roll)}
            >
              {nameFor(first.roll)}
            </button>
          ))}
        </div>
      )}
      {best && renderMatch(best)}
      {remaining > 0 && (
        <details key={`more-${matches.indexOf(best)}`} className={styles.more}>
          <summary>{t('WishListRoll.MoreMatches', { count: remaining })}</summary>
          {others.map(renderMatch)}
        </details>
      )}
    </>
  );
}
