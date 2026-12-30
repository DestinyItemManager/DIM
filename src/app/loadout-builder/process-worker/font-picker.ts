import { artificeStatBoost, majorStatBoost, minorStatBoost } from '../types';
import { chooseAutoMods, ModsPick, packStatNeeds } from './auto-stat-mod-utils';
import type { LoSessionInfo } from './process-utils';
import { ProcessFontOption, ProcessItem } from './types';

export interface FontPicker {
  /** Maximum gain, including regular mods, for this particular layout. */
  maxTotal: number;
  canFit: (needed: number[]) => boolean;
  best: (needed: number[], room: number[]) => { mods: number[]; bonusStats: number[] } | undefined;
  maxBoostMemo: Map<number, number>;
}

export interface FontPickers {
  maxTotal: number;
  maxByStat: number[];
  forSet: (armor: readonly ProcessItem[], numArtifice: number) => FontPicker;
}

/**
 * Most armor sets differ in stats but have exactly the same sockets and energy.
 * Share one solver per distinct layout. Unlike general stat mods, a Font needs
 * energy on a specific piece, so the order of the five capacities matters.
 */
export function createFontPickers(
  buckets: ProcessItem[][],
  info: LoSessionInfo,
  getEnergies: (armor: readonly ProcessItem[]) => number[][],
  pickStats: PickStats,
): FontPickers | undefined {
  if (!buckets.some((bucket) => bucket.some((item) => item.fontOptions?.length))) {
    return undefined;
  }

  const generalBoost = getGeneralBoosts(info);
  const maxByStat = [0, 0, 0, 0, 0, 0];
  let maxTotal = 0;
  let maxFonts = 0;
  // Give each slot its own digit in a mixed-radix key. The first digit is
  // reserved for the number of artifice slots (0-5).
  const keys = new Map<ProcessItem, number>();
  let multiplier = 6;
  for (const bucket of buckets) {
    const layouts = new Map<string, number>();
    let maxBucket = 0;
    let maxBucketFonts = 0;
    for (const item of bucket) {
      const key = JSON.stringify([
        item.remainingEnergyCapacity,
        info.hasActivityMods ? item.compatibleActivityMod : undefined,
        item.fontOptions,
      ]);
      if (!layouts.has(key)) {
        layouts.set(key, layouts.size * multiplier);
      }
      keys.set(item, layouts.get(key)!);
      maxBucket = Math.max(maxBucket, generalBoost(item.remainingEnergyCapacity));
      for (const option of item.fontOptions ?? []) {
        let total = 0;
        for (const { statIndex, value } of option.stacks) {
          maxByStat[statIndex] = Math.max(maxByStat[statIndex], value);
          total += value;
        }
        maxBucketFonts = Math.max(maxBucketFonts, total);
        maxBucket = Math.max(
          maxBucket,
          total + generalBoost(item.remainingEnergyCapacity - option.cost),
        );
      }
    }
    multiplier *= layouts.size;
    maxTotal += maxBucket;
    maxFonts += maxBucketFonts;
  }

  const pickers = new Map<number, FontPicker>();
  return {
    maxTotal: Math.min(maxTotal, maxFonts + info.numAvailableGeneralMods * majorStatBoost),
    maxByStat,
    forSet(armor, numArtifice) {
      let key = numArtifice;
      for (let i = 0; i < 5; i++) {
        key += keys.get(armor[i])!;
      }
      let picker = pickers.get(key);
      if (!picker) {
        picker = makePicker(info, armor, numArtifice, getEnergies(armor), generalBoost, pickStats);
        pickers.set(key, picker);
      }
      return picker;
    },
  };
}

type PickStats = (
  info: LoSessionInfo,
  needs: number[],
  room: number[],
  numArtifice: number,
  capacities: number[][],
  budget: number,
) => ModsPick[];

/** Upper bound on what one general socket can add after paying for Fonts. */
function getGeneralBoosts(info: LoSessionInfo) {
  // A +5 and two Artifice mods can also cover +10, but do not count that
  // as a cheap major mod in every slot. Artifice is budgeted separately.
  let minor = Infinity;
  let major = Infinity;
  for (let i = 0; i < 6; i++) {
    const options = info.autoModOptions[i];
    for (const pick of options[minorStatBoost] ?? []) {
      if (pick.numGeneralMods === 1 && pick.numArtificeMods === 0) {
        minor = Math.min(minor, pick.modEnergyCost);
      }
    }
    for (const pick of options[majorStatBoost] ?? []) {
      if (pick.numGeneralMods === 1 && pick.numArtificeMods === 0) {
        major = Math.min(major, pick.modEnergyCost);
      }
    }
  }
  return (energy: number) =>
    energy >= major ? majorStatBoost : energy >= minor ? minorStatBoost : 0;
}

const noFonts: ProcessFontOption = { cost: 0, stacks: [] };

/**
 * Try useful Font stacks first, then let DIM's stat mod solver fill the gaps.
 * For example, two Melee Fonts cover a 35-point shortfall, but one Font and
 * 15 points from stat mods may leave room for a Grenade Font on the same arms.
 */
function makePicker(
  info: LoSessionInfo,
  armor: readonly ProcessItem[],
  numArtifice: number,
  assignments: number[][],
  generalBoost: (energy: number) => number,
  pickStats: PickStats,
): FontPicker {
  const artifice = numArtifice * artificeStatBoost;
  const maxRegular = info.numAvailableGeneralMods * majorStatBoost + artifice;
  const generalCost = info.generalModCosts.reduce((a, b) => a + b, 0);
  const memo = new Map<number, boolean>();
  const byCapacity = new Map<number, { sorted: number[][]; budget: number }>();
  const target = [0, 0, 0, 0, 0, 0];
  const ceil = Math.ceil;
  const step = minorStatBoost;
  // With no Artifice sockets, every available boost is a multiple of five.
  // Needing 16 points and needing 20 therefore have the same solutions.
  function normalize(needed: number[]) {
    for (let i = 0; i < 6; i++) {
      target[i] = numArtifice ? needed[i] : ceil(needed[i] / step) * step;
    }
    return packStatNeeds(target);
  }
  const bestByRoom = new Map<number, Map<number, { mods: number[]; bonusStats: number[] }>>();
  const roomLimits = [0, 0, 0, 0, 0, 0];
  const slotForStat = [-1, -1, -1, -1, -1, -1];
  const maxBonus = [0, 0, 0, 0, 0, 0];
  const layouts = assignments.map((energies) => {
    const options = armor.map((item, slot) =>
      [...(item.fontOptions ?? []), noFonts]
        .filter(({ cost }) => cost <= energies[slot])
        .map(({ cost, stacks }) => {
          const energy = energies[slot] - cost;
          const regular = generalBoost(energy);
          let bound = regular;
          let count = 0;
          for (const stack of stacks) {
            slotForStat[stack.statIndex] = slot;
            maxBonus[stack.statIndex] = Math.max(maxBonus[stack.statIndex], stack.value);
            bound += stack.value;
            count += stack.count;
          }
          return { energy, stacks, bound, regular, count };
        })
        .sort((a, b) => b.bound - a.bound),
    );
    const suffix = [0, 0, 0, 0, 0, artifice];
    for (let i = 4; i >= 0; i--) {
      suffix[i] = suffix[i + 1] + options[i][0].bound;
    }
    return { options, suffix };
  });

  const maxTotal = Math.max(0, ...layouts.map((layout) => layout.suffix[0]));
  // Reuse the scratch arrays across visits. Each stat's Font fits a single
  // armor slot, so siblings can restore just the entries they changed.
  const potential = [0, 0, 0, 0, 0];
  const remaining = [0, 0, 0, 0, 0];
  const boosts = [0, 0, 0, 0, 0, 0];
  const selected: ProcessFontOption['stacks'][] = [];
  const needs = [0, 0, 0, 0, 0, 0];
  const headroom = [0, 0, 0, 0, 0, 0];
  let bestTotal = -1;
  let bestFontCount = 0;
  let bestStats: number[] | undefined;
  let bestMods: number[] | undefined;

  // With just a target we can stop at the first feasible assignment. With
  // room up to each stat cap, compare all stacks that could still win.
  // 'spare' tracks how many points we can afford to lose and still hit the
  // minimums. 'upper' bounds the useful points from slots already visited.
  function visit(
    layout: (typeof layouts)[number],
    slot: number,
    spare: number,
    upper: number,
    target: number[],
    room?: number[],
    available = artifice + 5 * majorStatBoost,
    fontCount = 0,
  ): boolean {
    if (slot === 5) {
      const key =
        (((remaining[0] * 16 + remaining[1]) * 16 + remaining[2]) * 16 + remaining[3]) * 16 +
        remaining[4];
      let capacity = byCapacity.get(key);
      if (!capacity) {
        capacity = {
          sorted: [remaining.toSorted((a, b) => b - a)],
          budget:
            remaining[0] + remaining[1] + remaining[2] + remaining[3] + remaining[4] - generalCost,
        };
        byCapacity.set(key, capacity);
      }
      const { sorted, budget } = capacity;
      for (let i = 0; i < 6; i++) {
        needs[i] = Math.max(0, target[i] - boosts[i]);
      }
      if (!chooseAutoMods(info, needs, numArtifice, sorted, budget)) {
        return false;
      }
      if (!room) {
        return true;
      }
      for (let i = 0; i < 6; i++) {
        headroom[i] = room[i] - boosts[i];
      }
      const picks = pickStats(info, needs, headroom, numArtifice, sorted, budget);
      const bonus = boosts.slice();
      for (const pick of picks) {
        bonus[pick.targetStatIndex] += pick.exactStatPoints;
      }
      let total = 0;
      let tie = 0;
      for (let i = 0; i < 6; i++) {
        const gain = Math.min(room[i], bonus[i]);
        total += gain;
        if (!tie && bestStats) {
          tie = gain - Math.min(room[i], bestStats[i]);
        }
      }
      // When the capped stats are identical, avoid spending extra sockets
      // on boosts that depend on Armor Charge.
      if (
        total > bestTotal ||
        (total === bestTotal && (tie > 0 || (tie === 0 && fontCount < bestFontCount)))
      ) {
        bestTotal = total;
        bestFontCount = fontCount;
        bestStats = bonus;
        bestMods = [];
        for (const pick of picks) {
          bestMods.push(...pick.modHashes);
        }
        for (const stacks of selected) {
          for (const stack of stacks) {
            for (let k = 0; k < stack.count; k++) {
              bestMods.push(stack.hash);
            }
          }
        }
      }
      return false;
    }
    spare -= potential[slot];
    const choices = layout.options[slot];
    next: for (let i = 0; i < choices.length; i++) {
      const { energy, stacks, bound, regular, count } = choices[i];
      if (upper + bound + layout.suffix[slot + 1] < bestTotal) {
        break;
      }
      let saved = 0;
      let useful = bound;
      for (let j = 0; j < stacks.length; j++) {
        const stack = stacks[j];
        const index = stack.statIndex;
        const limit = (room ?? target)[index];
        if (limit <= stack.previousValue) {
          continue next;
        }
        saved += Math.min(target[index], stack.value);
        useful -= Math.max(0, stack.value - limit);
      }
      const remainingMax = available + regular - majorStatBoost;
      if (
        spare + saved < Math.max(0, maxRegular - remainingMax) ||
        upper + useful + layout.suffix[slot + 1] < bestTotal
      ) {
        continue;
      }
      remaining[slot] = energy;
      selected[slot] = stacks;
      for (let j = 0; j < stacks.length; j++) {
        boosts[stacks[j].statIndex] = stacks[j].value;
      }
      const done = visit(
        layout,
        slot + 1,
        spare + saved,
        upper + useful,
        target,
        room,
        remainingMax,
        fontCount + count,
      );
      for (let j = 0; j < stacks.length; j++) {
        boosts[stacks[j].statIndex] = 0;
      }
      if (done) {
        return true;
      }
    }
    return false;
  }

  function search(target: number[], room?: number[]) {
    let spare = maxRegular;
    bestTotal = -1;
    bestStats = undefined;
    bestMods = undefined;
    potential.fill(0);
    for (let i = 0; i < 6; i++) {
      const gain = Math.min(target[i], maxBonus[i]);
      if (slotForStat[i] >= 0) {
        potential[slotForStat[i]] += gain;
      }
      spare -= target[i] - gain;
    }
    if (spare < 0) {
      return false;
    }
    for (const layout of layouts) {
      if (visit(layout, 0, spare, 0, target, room)) {
        return true;
      }
    }
    return false;
  }

  return {
    maxBoostMemo: new Map(),
    maxTotal,
    canFit(needed) {
      const key = normalize(needed);
      let ok = memo.get(key);
      if (ok === undefined) {
        ok = search(target);
        memo.set(key, ok);
      }
      return ok;
    },
    best(needed, room) {
      // Once a cap is out of reach, its exact value can't affect which mods win.
      for (let i = 0; i < 6; i++) {
        roomLimits[i] = Math.max(0, Math.min(room[i], maxBonus[i] + maxRegular + 2));
      }
      const limitKey = packStatNeeds(roomLimits);
      const key = normalize(needed);
      let cache = bestByRoom.get(limitKey);
      if (!cache) {
        cache = new Map();
        bestByRoom.set(limitKey, cache);
      }
      const hit = cache.get(key);
      if (hit) {
        return { mods: hit.mods.slice(), bonusStats: hit.bonusStats };
      }
      search(target, roomLimits);
      if (!bestStats || !bestMods) {
        return undefined;
      }
      cache.set(key, { mods: bestMods, bonusStats: bestStats });
      return { mods: bestMods.slice(), bonusStats: bestStats };
    },
  };
}
