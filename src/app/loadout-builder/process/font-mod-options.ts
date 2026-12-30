import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DimItem, PluggableInventoryItemDefinition } from 'app/inventory/item-types';
import { isPluggableItem } from 'app/inventory/store/sockets';
import { assignBucketSpecificMods, ModMap } from 'app/loadout/mod-assignment-utils';
import { mapToAvailableModCostVariant, plugCategoryHashToBucketHash } from 'app/loadout/mod-utils';
import { fontModHashes, getFontBoost, getFontStat } from 'app/loadout/stats';
import { PlugCategoryHashes } from 'data/d2/generated-enums';
import { ProcessFontOption, ProcessItem } from '../process-worker/types';
import { ArmorBucketHash, ArmorBucketHashes, ArmorEnergyRules, DesiredStatRange } from '../types';

interface FontOption {
  mods: PluggableInventoryItemDefinition[];
  option: ProcessFontOption;
}

export type FontOptionsByBucket = Partial<Record<ArmorBucketHash, FontOption[]>>;

/**
 * Build the candidate Font stacks once per search. The saved Fonts have already
 * been filtered out, so only other selected mods reserve sockets here.
 *
 * For example, with one gauntlet socket occupied, we can use two Melee Fonts
 * (+40), one of each (+20 Melee and +20 Grenade), two Grenade Fonts, or fewer.
 * The empty choice is implicit. Ignored stats never get a Font.
 */
export function getFontOptionsByBucket(
  defs: D2ManifestDefinitions,
  unlockedPlugs: Set<number>,
  lockedMods: ModMap['bucketSpecificMods'],
  desiredStatRanges: DesiredStatRange[],
): FontOptionsByBucket {
  const byBucket: FontOptionsByBucket = {};
  for (const baseHash of fontModHashes) {
    const statIndex = desiredStatRanges.findIndex(
      (range) => range.statHash === getFontStat(baseHash) && range.maxStat > 0,
    );
    if (statIndex < 0) {
      continue;
    }
    const hash = mapToAvailableModCostVariant(baseHash, unlockedPlugs);
    const mod = unlockedPlugs.has(hash) ? defs.InventoryItem.get(hash) : undefined;
    if (!mod || !isPluggableItem(mod)) {
      continue;
    }
    const bucket = plugCategoryHashToBucketHash[mod.plug.plugCategoryHash as PlugCategoryHashes];
    const slot = ArmorBucketHashes.find((b) => b === bucket);
    if (slot === undefined) {
      continue;
    }

    const options = (byBucket[slot] ??= []);
    const freeSlots = 3 - (lockedMods[slot]?.length ?? 0);
    const cost = mod.plug.energyCost?.energyCost ?? 0;
    const empty: FontOption = { mods: [], option: { cost: 0, stacks: [] } };
    for (const { mods, option } of [empty, ...options]) {
      for (let count = 1; count <= freeSlots - mods.length; count++) {
        options.push({
          mods: [...mods, ...Array<PluggableInventoryItemDefinition>(count).fill(mod)],
          option: {
            cost: option.cost + count * cost,
            stacks: [
              ...option.stacks,
              {
                hash,
                statIndex,
                count,
                value: getFontBoost(count),
                previousValue: getFontBoost(count - 1),
              },
            ],
          },
        });
      }
    }
  }
  return byBucket;
}

/** Check actual socket compatibility as well as energy, especially on older armor. */
export function canFitFontOption(
  item: DimItem,
  option: FontOption,
  pinnedMods: PluggableInventoryItemDefinition[],
  armorEnergyRules: ArmorEnergyRules,
) {
  return !assignBucketSpecificMods(armorEnergyRules, item, [...pinnedMods, ...option.mods])
    .unassigned.length;
}

/** Keep one list of legal stacks on each item, shared by its tuning variants. */
export function withFontOptions(
  dimItem: DimItem,
  variants: ProcessItem[],
  fontOptions: FontOption[],
  pinnedMods: PluggableInventoryItemDefinition[],
  armorEnergyRules: ArmorEnergyRules,
): ProcessItem[] {
  const options = fontOptions
    .filter((option) => canFitFontOption(dimItem, option, pinnedMods, armorEnergyRules))
    .map(({ option }) => option);
  return options.length ? variants.map((item) => ({ ...item, fontOptions: options })) : variants;
}
