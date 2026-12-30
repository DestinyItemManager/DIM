import { AlertIcon } from 'app/dim-ui/AlertIcon';
import BungieImage from 'app/dim-ui/BungieImage';
import { PressTip } from 'app/dim-ui/PressTip';
import { I18nKey, t, tl } from 'app/i18next-t';
import { ActiveSetBonusInfo, SetBonusesStatus } from 'app/item-popup/SetBonus';
import { MAX_STAT } from 'app/loadout/known-values';
import type { getFontStatChanges } from 'app/loadout/stats';
import { useD2Definitions } from 'app/manifest/selectors';
import { armorStats } from 'app/search/d2-known-values';
import { AppIcon, powerIndicatorIcon } from 'app/shell/icons';
import StatTooltip from 'app/store-stats/StatTooltip';
import { sumBy } from 'app/utils/collections';
import { DestinyStatDefinition } from 'bungie-api-ts/destiny2';
import clsx from 'clsx';
import { clamp } from 'es-toolkit';
import {
  ArmorStatHashes,
  ArmorStats,
  DesiredStatRange,
  ModStatChanges,
  ResolvedStatConstraint,
} from '../types';
import * as styles from './SetStats.m.scss';
import { sumEnabledStats } from './utils';

/**
 * Displays the overall stats and per-stat stat of a generated loadout set.
 */
// TODO: would be a lot easier if this was just passed a Loadout or FullyResolvedLoadout...
export function TierlessSetStats({
  stats,
  getStatsBreakdown,
  maxPower,
  desiredStatRanges,
  referenceStatConstraints,
  fontStatChanges,
  includeRuntimeStatBenefits,
  className,
  existingLoadoutName,
  equippedHashes,
  setBonusStatus,
  setBonusModWarning,
}: {
  stats: ArmorStats;
  getStatsBreakdown: () => ModStatChanges;
  maxPower: number;
  desiredStatRanges: DesiredStatRange[];
  referenceStatConstraints?: ResolvedStatConstraint[];
  fontStatChanges: ReturnType<typeof getFontStatChanges>;
  includeRuntimeStatBenefits: boolean;
  className?: string;
  existingLoadoutName?: string;
  equippedHashes: Set<number>;
  setBonusStatus: ActiveSetBonusInfo;
  setBonusModWarning?: boolean;
}) {
  const defs = useD2Definitions()!;
  const hasFonts = Object.keys(fontStatChanges).length > 0;
  const otherStats = { ...stats };
  for (const hash of armorStats) {
    const bonus = fontStatChanges[hash]?.value ?? 0;
    otherStats[hash] += includeRuntimeStatBenefits ? -bonus : bonus;
  }
  const alwaysActiveStats = includeRuntimeStatBenefits ? otherStats : stats;
  const withArmorChargeStats = includeRuntimeStatBenefits ? stats : otherStats;

  const renderTotal = (values: ArmorStats, label: I18nKey) => (
    <TotalStats
      label={label}
      enabledStats={sumEnabledStats(values, desiredStatRanges)}
      totalStats={sumBy(Object.values(values), (stat) => clamp(stat, 0, MAX_STAT))}
    />
  );

  return (
    <div className={clsx(styles.container, className)}>
      {hasFonts ? (
        <div className={styles.fontTotals}>
          <span>{renderTotal(alwaysActiveStats, tl('LoadoutBuilder.AlwaysActiveTotal'))}</span>
          <span>{renderTotal(withArmorChargeStats, tl('LoadoutBuilder.ArmorChargeTotal'))}</span>
        </div>
      ) : (
        <div className={styles.tierLightContainer}>
          {renderTotal(stats, tl('LoadoutBuilder.StatTotal'))}
        </div>
      )}
      {desiredStatRanges.map((c) => {
        const statHash: ArmorStatHashes = c.statHash;
        const statDef = defs.Stat.get(statHash);
        const value = stats[statHash];
        const effectiveValue = Math.min(value, c.maxStat);
        const fontValues = fontStatChanges[statHash]
          ? {
              alwaysActive: clamp(alwaysActiveStats[statHash], 0, MAX_STAT),
              withArmorCharge: clamp(withArmorChargeStats[statHash], 0, MAX_STAT),
            }
          : undefined;
        const referenceConstraint = referenceStatConstraints?.find((r) => r.statHash === statHash);
        const isImproved =
          c.maxStat > 0 &&
          referenceConstraint !== undefined &&
          !referenceConstraint.ignored &&
          effectiveValue > Math.min(referenceConstraint.minStat, c.maxStat);
        return (
          <PressTip
            key={statHash}
            tooltip={() => (
              <StatTooltip
                stat={{
                  hash: statHash,
                  displayProperties: statDef.displayProperties,
                  value,
                  breakdown: getStatsBreakdown()[statHash].breakdown,
                }}
                equippedHashes={equippedHashes}
              />
            )}
          >
            <TierlessStat
              isActive={c.maxStat > 0}
              isBoosted={Boolean(fontValues && includeRuntimeStatBenefits)}
              isImproved={isImproved}
              stat={statDef}
              value={value}
              effectiveValue={effectiveValue}
              fontValues={fontValues}
            />
          </PressTip>
        );
      })}
      <span className={styles.light}>
        <AppIcon ariaHidden icon={powerIndicatorIcon} />
        {maxPower}
      </span>
      <SetBonusesStatus setBonusStatus={setBonusStatus} />
      {setBonusModWarning && (
        <PressTip tooltip={t('LoadoutBuilder.SetBonusModWarning')}>
          <AlertIcon ariaHidden className={styles.statBarWarningIcon} />
        </PressTip>
      )}
      {existingLoadoutName ? (
        <span className={styles.existingLoadout}>
          {t('LoadoutBuilder.ExistingLoadout')}:{' '}
          <span className={styles.loadoutName}>{existingLoadoutName}</span>
        </span>
      ) : null}
    </div>
  );
}

function TierlessStat({
  stat,
  isActive,
  isBoosted,
  isImproved,
  value,
  effectiveValue,
  fontValues,
}: {
  stat: DestinyStatDefinition;
  isActive: boolean;
  isBoosted: boolean;
  isImproved: boolean;
  value: number;
  effectiveValue: number;
  fontValues?: { alwaysActive: number; withArmorCharge: number };
}) {
  let shownValue: number;
  let ignoredExcess: number | undefined;
  if (effectiveValue !== value) {
    if (effectiveValue === 0 || effectiveValue >= MAX_STAT) {
      shownValue = value;
    } else {
      shownValue = effectiveValue;
      ignoredExcess = value - effectiveValue;
    }
  } else {
    shownValue = value;
  }
  const showIgnoredExcess = ignoredExcess !== undefined;
  return (
    <span
      className={clsx(styles.statSegment, {
        [styles.nonActiveStat]: !showIgnoredExcess && !isActive,
      })}
    >
      <BungieImage className={styles.statIcon} src={stat.displayProperties.icon} />
      <span
        className={clsx(styles.tier, {
          [styles.boostedValue]: isBoosted,
          [styles.improvedValue]: isImproved,
        })}
      >
        {fontValues && fontValues.alwaysActive !== fontValues.withArmorCharge ? (
          <span
            aria-label={t('LoadoutBuilder.FontStatValues', {
              alwaysActive: fontValues.alwaysActive,
              withArmorCharge: fontValues.withArmorCharge,
            })}
          >
            {fontValues.alwaysActive} / {fontValues.withArmorCharge}
          </span>
        ) : (
          <>
            {shownValue}
            {showIgnoredExcess && <span className={styles.nonActiveStat}>+{ignoredExcess}</span>}
          </>
        )}
      </span>
    </span>
  );
}

function TotalStats({
  totalStats,
  enabledStats,
  label = tl('LoadoutBuilder.StatTotal'),
}: {
  totalStats: number;
  enabledStats: number;
  label?: I18nKey;
}) {
  return (
    <>
      <span className={styles.tier}>{t(label, { total: enabledStats })}</span>
      {enabledStats !== totalStats && (
        <span className={clsx(styles.tier, styles.nonActiveStat)}>({totalStats})</span>
      )}
    </>
  );
}

export function ReferenceConstraints({
  resolvedStatConstraints,
}: {
  resolvedStatConstraints: ResolvedStatConstraint[];
}) {
  const defs = useD2Definitions()!;
  const totalStats = sumBy(resolvedStatConstraints, (c) => c.minStat);
  const enabledStats = sumBy(resolvedStatConstraints, (c) => (c.ignored ? 0 : c.minStat));

  return (
    <div className={styles.container}>
      <TotalStats enabledStats={enabledStats} totalStats={totalStats} />
      {resolvedStatConstraints.map((c) => {
        const statHash: ArmorStatHashes = c.statHash;
        const statDef = defs.Stat.get(statHash);
        const value = c.minStat;
        return (
          <span
            key={statHash}
            className={clsx(styles.statSegment, {
              [styles.nonActiveStat]: c.ignored,
            })}
          >
            <BungieImage className={styles.statIcon} src={statDef.displayProperties.icon} />
            <span className={styles.tier}>{value}</span>
          </span>
        );
      })}
    </div>
  );
}
