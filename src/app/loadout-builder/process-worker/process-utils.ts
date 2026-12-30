import { MAX_STAT } from 'app/loadout/known-values';
import { generatePermutationsOfFive } from 'app/loadout/mod-permutations';
import { count } from 'app/utils/collections';
import {
  ArmorStatHashes,
  artificeStatBoost,
  DesiredStatRange,
  majorStatBoost,
  MinMaxStat,
} from '../types';
import {
  AutoModsCache,
  buildAutoModsMap,
  buildContextKey,
  chooseAutoMods,
  ModsPick,
  packStatNeeds,
} from './auto-stat-mod-utils';
import { createFontPickers, FontPicker, FontPickers } from './font-picker';
import { AutoModData, ModAssignmentStatistics, ProcessItem, ProcessMod } from './types';

/**
 * Data that stays the same in a given LO run.
 */
export interface LoSessionInfo {
  autoModOptions: AutoModsCache;
  fonts?: FontPickers;
  hasActivityMods: boolean;
  /** The total cost of all user-picked general and activity mods. */
  totalModEnergyCost: number;
  /** The cost of user-picked general mods, sorted descending. */
  generalModCosts: number[];
  /** How many general mod slots are available for auto stat mods. */
  numAvailableGeneralMods: number;
  /** All uniquely distinguishable activity mod permutations */
  activityModPermutations: (ProcessMod | null)[][];
  /** How many activity mods we have per tag. */
  activityTagCounts: { [tag: string]: number };
  /**
   * Memoized chooseAutoMods results, keyed by (energy capacities + artifice
   * count + energy budget) then by packed needed stats. Bounded: there are only
   * a few thousand energy multisets and a few hundred stat patterns each.
   */
  autoModsMemo: Map<number | string, Map<number, ModsPick[] | null>>;
  /**
   * Memoized maximum single-stat boosts for updateMaxStats, keyed like
   * autoModsMemo, then by (statIndex, packed other-stat minimums).
   */
  maxBoostMemo: Map<number | string, Map<number, number>>;
}

export function precalculateStructures(
  autoModOptions: AutoModData,
  generalMods: ProcessMod[],
  activityMods: ProcessMod[],
  autoStatMods: boolean,
  statOrder: ArmorStatHashes[],
  buckets?: ProcessItem[][],
): LoSessionInfo {
  const generalModCosts = generalMods.map((m) => m.energyCost).sort((a, b) => b - a);
  const numAvailableGeneralMods = autoStatMods ? 5 - generalModCosts.length : 0;

  const info: LoSessionInfo = {
    autoModOptions: buildAutoModsMap(autoModOptions, numAvailableGeneralMods, statOrder),
    hasActivityMods: activityMods.length > 0,
    generalModCosts,
    numAvailableGeneralMods,
    totalModEnergyCost:
      generalModCosts.reduce((acc, cost) => acc + cost, 0) +
      activityMods.reduce((acc, mod) => acc + mod.energyCost, 0),
    activityModPermutations: generateProcessModPermutations(activityMods),
    activityTagCounts: activityMods.reduce<{ [tag: string]: number }>((acc, mod) => {
      if (mod.tag) {
        acc[mod.tag] = (acc[mod.tag] || 0) + 1;
      }
      return acc;
    }, {}),
    autoModsMemo: new Map(),
    maxBoostMemo: new Map(),
  };
  if (buckets) {
    info.fonts = createFontPickers(
      buckets,
      info,
      (items) =>
        getRemainingEnergiesPerAssignment(info.activityModPermutations, items, false)
          .remainingEnergiesPerAssignment,
      greedyPickStatMods,
    );
  }
  return info;
}

/**
 * For each possible permutation of activity mods, see which ones can fit on
 * this item set, and how much energy you'd have remaining in each piece if you
 * do.
 */
function getRemainingEnergiesPerAssignment(
  activityModPermutations: (ProcessMod | null)[][],
  items: readonly ProcessItem[],
  sort = true,
): {
  /** Total remaining energy capacity across the set */
  setEnergy: number;
  /**
   * For each valid permutation, how much energy is left on per item? Each list
   * is sorted descending unless we need the original slots to assign Fonts.
   */
  remainingEnergiesPerAssignment: number[][];
} {
  const remainingEnergiesPerAssignment: number[][] = [];

  let setEnergy = 0;
  for (let i = 0; i < items.length; i++) {
    setEnergy += items[i].remainingEnergyCapacity;
  }

  activityModLoop: for (let p = 0; p < activityModPermutations.length; p++) {
    const activityPermutation = activityModPermutations[p];
    const remainingEnergyCapacities = [0, 0, 0, 0, 0];

    // Check each item to see if it's possible to slot the activity mods in this
    // permutation.
    for (let i = 0; i < items.length; i++) {
      const activityMod = activityPermutation[i];
      const item = items[i];
      remainingEnergyCapacities[i] = item.remainingEnergyCapacity;
      if (activityMod) {
        const tag = activityMod.tag!;
        const energyCost = activityMod.energyCost;

        // The activity mod for this slot won't fit in the item so move on to
        // the next permutation.
        if (energyCost > item.remainingEnergyCapacity || item.compatibleActivityMod !== tag) {
          continue activityModLoop;
        }

        remainingEnergyCapacities[i] -= activityMod.energyCost;
      }
    }
    // Sort once at construction so key packing and fit checks can rely on the
    // order instead of re-sorting per call.
    if (sort) {
      remainingEnergyCapacities.sort((a, b) => b - a);
    }
    remainingEnergiesPerAssignment.push(remainingEnergyCapacities);
  }

  return { setEnergy, remainingEnergiesPerAssignment };
}

/**
 * Per-armor-set cache for the result of getRemainingEnergiesPerAssignment, so
 * updateMaxStats and pickOptimalStatMods compute it at most once per set. The
 * caller owns one instance and must clear `result` for each new armor set.
 */
export interface SetEnergyCache {
  result: ReturnType<typeof getRemainingEnergiesPerAssignment> | undefined;
}

function computeRemainingEnergies(
  info: LoSessionInfo,
  items: readonly ProcessItem[],
  cache: SetEnergyCache | undefined,
) {
  if (cache?.result) {
    return cache.result;
  }
  const result = getRemainingEnergiesPerAssignment(info.activityModPermutations, items);
  if (cache) {
    cache.result = result;
  }
  return result;
}

// How many extra points we need to add to each stat to hit the minimums. We
// reuse a single array to avoid allocations.
const requiredMinimumExtraStats = [0, 0, 0, 0, 0, 0];

/**
 * Updates the max stat range by trying to individually get the highest value in
 * each stat.
 * @returns true if it's possible to bump at least one stat to higher
 * than the desired range's minStat for that stat.
 */
export function updateMaxStats(
  info: LoSessionInfo,
  armor: readonly ProcessItem[],
  /** Stats for the current set. */
  setStats: readonly number[],
  /** Total number of available artifice mods, */
  numArtificeMods: number,
  /** The min/max stat value the user has requested. */
  desiredStatRanges: readonly DesiredStatRange[],
  /** Current stat ranges across all sets we've seen so far. */
  statRanges: MinMaxStat[], // mutated
  /** Optional per-set cache shared with pickOptimalStatMods. */
  energyCache?: SetEnergyCache,
): boolean {
  let foundAnyImprovement = false;

  // First, track absolutely required stats (and update existing maxes)
  for (let statIndex = 0; statIndex < desiredStatRanges.length; statIndex++) {
    const value = setStats[statIndex];
    const filter = desiredStatRanges[statIndex];
    const statRange = statRanges[statIndex];
    if (statRange.maxStat < filter.minStat) {
      // This is only called with sets that satisfy stat constraints,
      // so optimistically bump these up
      statRange.maxStat = filter.minStat;
    }
    if (value > statRange.maxStat) {
      statRange.maxStat = value;
      // statRange.maxStat is guaranteed to be at least filter.minStat above, so
      // if the value is larger than that, we've found an improvement - unless
      // the filter also has a maxStat that's equal to the minStat, in which
      // case it's impossible to improve this stat within the user's desired
      // range.
      foundAnyImprovement ||= filter.minStat < filter.maxStat;
    }
    const neededValue = filter.minStat - value;
    if (neededValue > 0) {
      // All sets need at least these extra stats to hit minimums
      requiredMinimumExtraStats[statIndex] = neededValue;
    } else {
      requiredMinimumExtraStats[statIndex] = 0;
    }
  }

  if (!info.fonts && info.numAvailableGeneralMods === 0 && numArtificeMods === 0) {
    // If there are no general mods or artifice mods available, we can't improve
    // stats any further.
    return foundAnyImprovement;
  }

  // Cheap upper bound on what auto mods can add to one stat (ignoring energy and
  // slot limits), used to skip the search for sets that can't raise the max.
  const maxRegularBonus =
    info.numAvailableGeneralMods * majorStatBoost + numArtificeMods * artificeStatBoost;

  let remainingEnergiesPerAssignment: number[][];
  let energyBudget: number;
  let fontPicker: FontPicker | undefined;
  let boostMemo: Map<number, number> | undefined;

  // You wouldn't believe it, but Firefox is actually slow loading constants
  // from another module.
  const maxStat = MAX_STAT;

  // Then, for every stat where we haven't shown that we can hit MAX_STAT with any
  // set, try to see if we can exceed the previous max by adding auto stat mods.
  for (let statIndex = 0; statIndex < desiredStatRanges.length; statIndex++) {
    const value = setStats[statIndex];
    const filter = desiredStatRanges[statIndex];
    const statRange = statRanges[statIndex];
    if (statRange.maxStat >= maxStat) {
      // We can already hit MAX_STAT for this stat, so skip it.
      continue;
    }

    // If even the best-case mod bonus can't beat the running max, the search
    // below would just fail, so skip it (and its energy precompute).
    const maxSingleStatBonus = maxRegularBonus + (info.fonts?.maxByStat[statIndex] ?? 0);
    if (value + maxSingleStatBonus <= statRange.maxStat) {
      continue;
    }

    // The largest boost this stat can get (holding the other stats at their
    // minimums) doesn't depend on the stat's current value or on the running
    // max, so it can be memoized across sets that share the same energy
    // profile and minimums.
    if (info.fonts) {
      fontPicker ??= info.fonts.forSet(armor, numArtificeMods);
      boostMemo = fontPicker.maxBoostMemo;
    } else if (boostMemo === undefined) {
      const energies = computeRemainingEnergies(info, armor, energyCache);
      remainingEnergiesPerAssignment = energies.remainingEnergiesPerAssignment;
      energyBudget = energies.setEnergy - info.totalModEnergyCost;
      const contextKey = buildContextKey(
        remainingEnergiesPerAssignment,
        numArtificeMods,
        energyBudget,
      );
      boostMemo = info.maxBoostMemo.get(contextKey);
      if (boostMemo === undefined) {
        boostMemo = new Map();
        info.maxBoostMemo.set(contextKey, boostMemo);
      }
    }
    const previousRequiredMinimum = requiredMinimumExtraStats[statIndex];
    requiredMinimumExtraStats[statIndex] = 0;
    const boostKey = statIndex * 0x1000000000000 + packStatNeeds(requiredMinimumExtraStats);
    let maxBoost = boostMemo.get(boostKey);
    if (maxBoost === undefined) {
      // Binary search for the largest achievable boost. chooseAutoMods is
      // monotonic in a single stat's requirement, so this is exact. -1 means
      // even the base minimums can't be met.
      let good = -1;
      let high = maxSingleStatBonus;
      while (good < high) {
        const mid = (good + high + 1) >> 1;
        requiredMinimumExtraStats[statIndex] = mid;
        if (
          fontPicker
            ? fontPicker.canFit(requiredMinimumExtraStats)
            : chooseAutoMods(
                info,
                requiredMinimumExtraStats,
                numArtificeMods,
                remainingEnergiesPerAssignment!,
                energyBudget!,
              )
        ) {
          good = mid;
        } else {
          high = mid - 1;
        }
      }
      maxBoost = good;
      boostMemo.set(boostKey, maxBoost);
    }
    requiredMinimumExtraStats[statIndex] = previousRequiredMinimum;

    // The first loop already raised the running max to at least `value`, so
    // this only updates when mods genuinely beat it (the old probe condition).
    const newValue = value + Math.min(maxBoost, maxStat - value);
    if (newValue > statRange.maxStat) {
      // filter.minStat < filter.maxStat just checks to make sure you can
      // actually improve the stat given the user's new constraints.
      foundAnyImprovement ||= filter.minStat < filter.maxStat && newValue > filter.minStat;
      statRange.maxStat = newValue;
    }
  }

  return foundAnyImprovement;
}

/**
 * This figures out if all user-chosen general, combat and activity mods can be
 * assigned to an armour set and auto stat mods can be picked to provide the
 * neededStats. This is a version of pickOptimalStatMods that only cares about
 * hitting the neededStats (minimum stat targets) and not finding the optimal
 * stat mods for the highest tier.
 *
 * The param info.activityModPermutations is assumed to be the result from
 * processUtils.ts#generateModPermutations, i.e. all permutations of activity
 * mods. By preprocessing all the assignments we skip a lot of work in the
 * middle of the big process algorithm.
 *
 * Returns a ModsPick representing the automatically picked stat mods in the
 * success case, even if no auto stat mods were requested/needed, in which case
 * the arrays will be empty.
 *
 * TODO: Doesn't need to return anything in its current usage
 */
export function pickAndAssignSlotIndependentMods(
  info: LoSessionInfo,
  modStatistics: ModAssignmentStatistics, // mutated
  items: readonly ProcessItem[],
  neededStats: number[] | undefined,
  numArtifice: number,
): ModsPick[] | undefined {
  modStatistics.earlyModsCheck.timesChecked++;

  let setEnergy = 0;
  for (const item of items) {
    setEnergy += item.remainingEnergyCapacity;
  }

  if (setEnergy < info.totalModEnergyCost) {
    modStatistics.earlyModsCheck.timesFailed++;
    return undefined;
  }

  // An early check to ensure we have enough activity mod combos
  // It works by creating an index of tags to totals of said tag
  // we can then ensure we have enough items with said tags.
  if (info.hasActivityMods) {
    for (const [tag, tagCount] of Object.entries(info.activityTagCounts)) {
      let socketsCount = 0;
      for (const item of items) {
        if (item.compatibleActivityMod === tag) {
          socketsCount++;
        }
      }
      if (socketsCount < tagCount) {
        modStatistics.earlyModsCheck.timesFailed++;
        return undefined;
      }
    }
  }

  if (info.fonts && neededStats) {
    modStatistics.finalAssignment.modAssignmentAttempted++;
    const result = info.fonts.forSet(items, numArtifice).canFit(neededStats);
    if (!result) {
      modStatistics.finalAssignment.autoModsAssignmentFailed++;
    }
    return result ? [] : undefined;
  }

  let assignedModsAtLeastOnce = false;
  const remainingEnergyCapacities = [0, 0, 0, 0, 0];

  modStatistics.finalAssignment.modAssignmentAttempted++;

  // Now we begin looping over all the mod permutations.
  activityModLoop: for (const activityPermutation of info.activityModPermutations) {
    activityItemLoop: for (let i = 0; i < items.length; i++) {
      const activityMod = activityPermutation[i];

      // If a mod is null there is nothing being socketed into the item so move on
      if (!activityMod) {
        continue activityItemLoop;
      }

      const item = items[i];
      const tag = activityMod.tag!;
      const energyCost = activityMod.energyCost;

      // The activity mods won't fit in the item set so move on to the next set of mods
      if (energyCost > item.remainingEnergyCapacity || item.compatibleActivityMod !== tag) {
        continue activityModLoop;
      }
    }

    assignedModsAtLeastOnce = true;

    // This is a valid activity and combat mod assignment. See how much energy is left over per piece
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      remainingEnergyCapacities[idx] =
        item.remainingEnergyCapacity - (activityPermutation[idx]?.energyCost || 0);
    }
    // Descending order is required for the greedy fit check below and assumed
    // by chooseAutoMods' key packing.
    remainingEnergyCapacities.sort((a, b) => b - a);

    if (neededStats) {
      const result = chooseAutoMods(
        info,
        neededStats,
        numArtifice,
        [remainingEnergyCapacities],
        setEnergy - info.totalModEnergyCost,
      );

      if (result) {
        return result;
      }
    } else if (
      info.generalModCosts.every((cost, index) => cost <= remainingEnergyCapacities[index])
    ) {
      return [];
    }
  }

  if (assignedModsAtLeastOnce && neededStats) {
    modStatistics.finalAssignment.autoModsAssignmentFailed++;
  } else {
    modStatistics.finalAssignment.modsAssignmentFailed++;
  }
  return undefined;
}

/**
 * Optimizes the auto stat mod picks to maximize total stats, prioritizing stats
 * earlier in the stat order. This differs from
 * `pickAndAssignSlotIndependentMods` in that it assumes that the stat minimums
 * can definitely be hit, and instead tries to maximize the total stats by
 * picking the best auto stat mods.
 */
export function pickOptimalStatMods(
  info: LoSessionInfo,
  items: ProcessItem[],
  setStats: number[],
  desiredStatRanges: DesiredStatRange[],
  /** Number of artifice items in the set, if the caller already knows it. */
  numArtificeMods?: number,
  /** Optional per-set cache shared with updateMaxStats. */
  energyCache?: SetEnergyCache,
): { mods: number[]; bonusStats: number[] } | undefined {
  // The amount of additional stat points after which stats don't give us a benefit anymore.
  const maxAddedStats = [0, 0, 0, 0, 0, 0];
  // The amount of additional stat points we need to add to each stat to hit the minimums.
  const explorationStats = [0, 0, 0, 0, 0, 0];

  for (let statIndex = setStats.length - 1; statIndex >= 0; statIndex--) {
    const filter = desiredStatRanges[statIndex];
    if (filter.maxStat > 0) {
      const value = setStats[statIndex];
      if (filter.minStat > 0) {
        const neededValue = filter.minStat - value;
        if (neededValue > 0) {
          explorationStats[statIndex] = neededValue;
        }
      }
      maxAddedStats[statIndex] = filter.maxStat - value;
    }
  }

  numArtificeMods ??= count(items, (i) => i.isArtifice);
  if (info.fonts) {
    return info.fonts.forSet(items, numArtificeMods).best(explorationStats, maxAddedStats);
  }

  const { remainingEnergiesPerAssignment, setEnergy } = computeRemainingEnergies(
    info,
    items,
    energyCache,
  );
  if (remainingEnergiesPerAssignment.length === 0) {
    // No valid activity mod assignments
    return undefined;
  }

  const picks = greedyPickStatMods(
    info,
    explorationStats,
    maxAddedStats,
    numArtificeMods,
    remainingEnergiesPerAssignment,
    setEnergy - info.totalModEnergyCost,
  );

  const bonusStats = [0, 0, 0, 0, 0, 0];
  for (const pick of picks) {
    bonusStats[pick.targetStatIndex] += pick.exactStatPoints;
  }
  return {
    mods: picks.flatMap((pick) => pick.modHashes),
    bonusStats,
  };
}

// const majorMinorRatio = majorStatBoost / minorStatBoost;

/**
 * In the post-Edge of Fate world, there are no more stat tiers - every stat
 * point gives some linear benefit. So we can use a much simpler greedy
 * algorithm to pick stat mods.
 */

// TODO: I think this is roughly right - each armor piece can have up to 1
// artifice mod and one general mod. If we start with a list of items' remaining
// energy capacities, we can just greedily pick the best stat mods for each stat
// until we hit the max or run out of mods or energy for mods. The one bit
// that's glaringly missing is we probably need to do this for each combination
// of activity mod permutations, since those can affect the remaining energy
// capacities of the items. So we need to loop over all activity mod
// permutations and then for each one, greedily pick stat mods. We can maybe
// even short-circuit based on a total stat high water mark (or if we've already
// used 5 major mods... ). This might be fast enough that we can do it within
// the process loop!
//
// This also has the concept of avoiding wasting stats, which is a bit different
// from the old setup. It's unclear whether this is something we'd want to make
// optional (at the very least we'd need to disable it for some calculations).
// I'm also not sure we do the *best* job of avoiding wasted stats, since there
// might be a situation where it'd be better to not assign an artifice mod to a
// stat but instead give it a major stat mod on its own, or something like that.
// (e.g. if the stat is at 190, it's better to give it a +10 mod than a +3 and
// +5 or a +3 and +10). So maybe the exploration algorithm is still worthwhile
// with a tier size of 1?
function greedyPickStatMods(
  info: LoSessionInfo,
  explorationStats: number[],
  /**
   * The highest allowed additional stat values. we are not allowed to boost stats beyond this,
   * otherwise we would go over the stats' tier maxes (or MAX_STAT if no max)
   */
  maxAddedStats: number[],
  /** How many artifice mods this set has */
  numArtificeMods: number,
  /** The different permutations of leftover energy after assigning activity mods permutations */
  remainingEnergyCapacities: number[][],
  /** The total amount of energy left over in this set */
  totalModEnergyCapacity: number,
): ModsPick[] {
  // Vectors are sorted descending, so a 0 in front means all-zero.
  if (remainingEnergyCapacities[0][0] === 0 && numArtificeMods === 0) {
    return [];
  }
  let picks: ModsPick[] | undefined = chooseAutoMods(
    info,
    explorationStats,
    numArtificeMods,
    remainingEnergyCapacities,
    totalModEnergyCapacity,
  );

  if (!picks) {
    // If we can't hit the target stats with the current exploration stats, we
    // can't do anything.
    return [];
  }

  for (let i = 0; i < explorationStats.length; i++) {
    if (maxAddedStats[i] <= 0) {
      continue; // No need to boost this stat
    }

    let candidatePick: ModsPick[] | undefined;
    const originalExplorationStat = explorationStats[i];

    // Binary search for the best stat boost we can get for this stat.
    let lastGoodCandidatePick: ModsPick[] | undefined = undefined;
    let lastGoodCandidatePickExplorationStat = 0;
    let minBoost = Math.max(artificeStatBoost, originalExplorationStat);
    let maxBoost = maxAddedStats[i] - 1;
    while (minBoost < maxBoost) {
      explorationStats[i] = Math.floor((minBoost + maxBoost) / 2);
      if (explorationStats[i] <= 0) {
        break; // No need to boost this stat
      }
      candidatePick = chooseAutoMods(
        info,
        explorationStats,
        numArtificeMods,
        remainingEnergyCapacities,
        totalModEnergyCapacity,
      );
      if (candidatePick) {
        // We can hit this stat with the current exploration stats, so try to
        // increase it.
        minBoost = explorationStats[i] + 1;
        lastGoodCandidatePick = candidatePick;
        lastGoodCandidatePickExplorationStat = explorationStats[i];
      } else {
        // We can't hit this stat with the current exploration stats, so try to
        // decrease it.
        maxBoost = explorationStats[i];
      }
    }
    if (candidatePick) {
      picks = candidatePick;
    } else if (lastGoodCandidatePick) {
      picks = lastGoodCandidatePick;
      explorationStats[i] = lastGoodCandidatePickExplorationStat;
    } else {
      // Reset
      explorationStats[i] = originalExplorationStat;
    }
  }
  return picks;
}

// only exported for testing purposes
export function generateProcessModPermutations(mods: (ProcessMod | null)[]) {
  // Creates a string from the mod permutation containing the unique properties
  // that we care about, so we can reduce to the minimum number of permutations.
  // If two different mods that fit in the same socket have the same cost, they
  // are identical from the mod assignment perspective.
  // This works because we check to see if we have already recorded this string
  // in heaps algorithm before we add the permutation to the result.
  const createPermutationKey = (permutation: (ProcessMod | null)[]) =>
    permutation.map((mod) => (mod ? `${mod.energyCost}${mod.tag}` : undefined)).join(',');
  return generatePermutationsOfFive(mods, createPermutationKey);
}
