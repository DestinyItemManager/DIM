import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DimItem, PluggableInventoryItemDefinition } from 'app/inventory/item-types';
import { isPluggableItem } from 'app/inventory/store/sockets';
import { MAX_STAT } from 'app/loadout/known-values';
import { assignBucketSpecificMods, ModMap } from 'app/loadout/mod-assignment-utils';
import { mapToAvailableModCostVariant, plugCategoryHashToBucketHash } from 'app/loadout/mod-utils';
import { fontModHashes, getFontBoost, getFontStat } from 'app/loadout/stats';
import { mapValues, sumBy } from 'app/utils/collections';
import { PlugCategoryHashes } from 'data/d2/generated-enums';
import { partition } from 'es-toolkit';
import { ProcessItem } from '../process-worker/types';
import {
  ArmorBucketHash,
  ArmorBucketHashes,
  ArmorEnergyRules,
  ArmorStatHashes,
  ArmorStats,
  DesiredStatRange,
} from '../types';

interface FontOption {
  mods: PluggableInventoryItemDefinition[];
  statBonuses: Partial<ArmorStats>;
  lastStackBonuses: Partial<ArmorStats>;
}

export type FontOptionsByBucket = Partial<Record<ArmorBucketHash, FontOption[]>>;

export function splitFontMods(mods: PluggableInventoryItemDefinition[], allowReplacement: boolean) {
  const [required, replaceable] = allowReplacement
    ? partition(mods, (mod) => getFontStat(mod.hash) === undefined)
    : [mods, []];
  return { required, replaceable };
}

/**
 * Generate the distinct Font stacks for each armor slot. The stat contribution
 * of pinned copies is already in the loadout's stats, so add only the difference.
 */
export function getFontOptionsByBucket(
  defs: D2ManifestDefinitions,
  unlockedPlugs: Set<number>,
  lockedMods: ModMap['bucketSpecificMods'],
  desiredStatRanges: DesiredStatRange[],
) {
  // Unchanged stat ranges are left alone. This also keeps the search from
  // spending mod slots on incidental stats or multiplying every armor bucket.
  const targetedStats = new Set(
    desiredStatRanges
      .filter(({ minStat, maxStat }) => maxStat > 0 && (minStat > 0 || maxStat < MAX_STAT))
      .map(({ statHash }) => statHash),
  );
  const fontsByBucket = new Map<ArmorBucketHash, PluggableInventoryItemDefinition[]>();
  for (const fontHash of fontModHashes) {
    const stat = getFontStat(fontHash)!;
    if (!targetedStats.has(stat)) {
      continue;
    }
    const hash = mapToAvailableModCostVariant(fontHash, unlockedPlugs);
    const mod = unlockedPlugs.has(hash) ? defs.InventoryItem.get(hash) : undefined;
    if (!mod || !isPluggableItem(mod)) {
      continue;
    }
    const bucket = plugCategoryHashToBucketHash[mod.plug.plugCategoryHash as PlugCategoryHashes];
    const armorBucket = ArmorBucketHashes.find((hash) => hash === bucket);
    if (armorBucket !== undefined) {
      const fonts = fontsByBucket.get(armorBucket);
      if (fonts) {
        fonts.push(mod);
      } else {
        fontsByBucket.set(armorBucket, [mod]);
      }
    }
  }

  const optionsByBucket: FontOptionsByBucket = {};
  for (const [bucket, fonts] of fontsByBucket) {
    const pinned = lockedMods[bucket] ?? [];
    const freeSlots = Math.max(0, 3 - pinned.length);
    const options: FontOption[] = [{ mods: [], statBonuses: {}, lastStackBonuses: {} }];
    for (const mod of fonts) {
      const stat = getFontStat(mod.hash)!;
      const pinnedCopies = pinned.filter((mod) => getFontStat(mod.hash) === stat).length;
      const pinnedBoost = getFontBoost(pinnedCopies);
      for (const existing of options.slice()) {
        for (let copies = 1; copies <= freeSlots - existing.mods.length; copies++) {
          const additionalBoost = getFontBoost(pinnedCopies + copies) - pinnedBoost;
          if (additionalBoost === 0) {
            break;
          }
          options.push({
            mods: [...existing.mods, ...Array<PluggableInventoryItemDefinition>(copies).fill(mod)],
            statBonuses: { ...existing.statBonuses, [stat]: additionalBoost },
            lastStackBonuses: {
              ...existing.lastStackBonuses,
              [stat]: pinnedBoost + additionalBoost - getFontBoost(pinnedCopies + copies - 1),
            },
          });
        }
      }
    }
    optionsByBucket[bucket] = options.slice(1);
  }
  return optionsByBucket;
}

export function canFitFontOption(
  item: DimItem,
  option: FontOption,
  pinnedMods: PluggableInventoryItemDefinition[],
  armorEnergyRules: ArmorEnergyRules,
) {
  return !assignBucketSpecificMods(armorEnergyRules, item, [...pinnedMods, ...option.mods])
    .unassigned.length;
}

/** Apply the compatible optional Font stacks to an item's existing tuning variants. */
export function addFontVariants(
  dimItem: DimItem,
  variants: ProcessItem[],
  fontOptions: FontOption[],
  pinnedMods: PluggableInventoryItemDefinition[],
  armorEnergyRules: ArmorEnergyRules,
): ProcessItem[] {
  const fontVariants = fontOptions.flatMap((option) => {
    if (!canFitFontOption(dimItem, option, pinnedMods, armorEnergyRules)) {
      return [];
    }
    const { mods, statBonuses, lastStackBonuses } = option;
    const energy = sumBy(mods, (mod) => mod.plug.energyCost?.energyCost ?? 0);
    const addFontStats = (stats: ProcessItem['stats']) =>
      mapValues(
        stats,
        (value, hash) => value + (statBonuses[Number(hash) as ArmorStatHashes] ?? 0),
      );
    const fonts = { modHashes: mods.map((mod) => mod.hash), statBonuses, lastStackBonuses };
    return variants.map((item): ProcessItem => ({
      ...item,
      stats: addFontStats(item.stats),
      remainingEnergyCapacity: item.remainingEnergyCapacity - energy,
      tuningVariants: item.tuningVariants?.map((tuning) => ({
        ...tuning,
        stats: addFontStats(tuning.stats),
      })),
      fonts,
    }));
  });
  return [...variants, ...fontVariants];
}
