import { AssumeArmorMasterwork } from '@destinyitemmanager/dim-api-types';
import { isPluggableItem } from 'app/inventory/store/sockets';
import { calculateAssumedItemEnergy } from 'app/loadout/armor-upgrade-utils';
import { getFontStatChanges } from 'app/loadout/stats';
import { armorStats } from 'app/search/d2-known-values';
import { BucketHashes, StatHashes } from 'data/d2/generated-enums';
import { getTestDefinitions, getTestStores } from 'testing/test-utils';
import { process, ProcessInputs } from '../process-worker/process';
import { ProcessItem, ProcessItemsByBucket } from '../process-worker/types';
import { ArmorBucketHashes, ArmorStats } from '../types';
import { addFontVariants, getFontOptionsByBucket } from './font-mod-options';

const meleeFont = 633101315;
const grenadeFont = 1781551382;
const classFont = 1193713026;
const fontHashes = [meleeFont, grenadeFont, classFont];
const targets: Partial<ArmorStats> = {
  [StatHashes.Melee]: 200,
  [StatHashes.Grenade]: 100,
  [StatHashes.Class]: 100,
};
const desiredStatRanges = armorStats.map((statHash) => ({
  statHash,
  minStat: targets[statHash] ?? 0,
  maxStat: targets[statHash] ?? 0,
}));
const armorEnergyRules = {
  assumeArmorMasterwork: AssumeArmorMasterwork.None,
  minItemEnergy: 9,
};
const statsPerItem: ArmorStats = {
  [StatHashes.Melee]: 32,
  [StatHashes.Grenade]: 16,
  [StatHashes.Class]: 16,
  [StatHashes.Weapons]: 0,
  [StatHashes.Health]: 0,
  [StatHashes.Super]: 0,
};

test.each([false, true])(
  'finds a 200/100/100 build with effective energy and slots (pinned Melee Font: %s)',
  async (pinMeleeFont) => {
    const [defs, stores] = await Promise.all([getTestDefinitions(), getTestStores()]);
    const pinned = defs.InventoryItem.get(meleeFont);
    if (!pinned || !isPluggableItem(pinned)) {
      throw new Error('The test manifest is missing Melee Font.');
    }
    const pinnedByBucket = { [BucketHashes.Gauntlets]: pinMeleeFont ? [pinned] : [] };
    const options = getFontOptionsByBucket(
      defs,
      new Set(fontHashes),
      pinnedByBucket,
      desiredStatRanges,
    );

    const filteredItems = {} as ProcessItemsByBucket;
    const gear = stores.flatMap((store) => store.items);
    for (const bucket of ArmorBucketHashes) {
      const dimItem = gear.find(
        (item) => item.bucket.hash === bucket && !item.isExotic && item.energy && item.sockets,
      );
      if (!dimItem) {
        throw new Error(`No mod-capable item for bucket ${bucket} in the test inventory.`);
      }
      const pinnedMods = bucket === BucketHashes.Gauntlets ? pinnedByBucket[bucket] : [];
      const baseItem: ProcessItem = {
        id: dimItem.id,
        isExotic: false,
        isArtifice: false,
        power: 100,
        stats: statsPerItem,
        remainingEnergyCapacity:
          calculateAssumedItemEnergy(dimItem, armorEnergyRules) -
          (pinnedMods.length ? (pinned.plug.energyCost?.energyCost ?? 0) : 0),
      };
      filteredItems[bucket] = addFontVariants(
        dimItem,
        [baseItem],
        options[bucket] ?? [],
        pinnedMods,
        armorEnergyRules,
      );
      if (bucket === BucketHashes.Gauntlets) {
        expect(filteredItems[bucket].every((variant) => variant.remainingEnergyCapacity >= 0)).toBe(
          true,
        );
        expect(
          filteredItems[bucket].every(
            (variant) => (variant.fonts?.modHashes.length ?? 0) + pinnedMods.length <= 3,
          ),
        ).toBe(true);
      }
    }

    const pinnedChanges = getFontStatChanges(pinnedByBucket[BucketHashes.Gauntlets]);
    const inputs: ProcessInputs = {
      filteredItems,
      modStatTotals: Object.fromEntries(
        armorStats.map((hash) => [hash, pinnedChanges[hash]?.value ?? 0]),
      ) as ArmorStats,
      lockedMods: { generalMods: [], activityMods: [] },
      setBonuses: {},
      anySetBonusHashes: [],
      requiredPerks: [],
      desiredStatRanges,
      anyExotic: false,
      autoModOptions: { generalMods: {}, artificeMods: {} },
      autoStatMods: false,
      strictUpgrades: false,
      stopOnFirstSet: false,
    };
    const { sets } = await process(1, inputs, () => {
      // The test only checks the final result.
    });
    expect(sets).toHaveLength(1);
    expect(sets[0].stats).toMatchObject(targets);
    expect(sets[0].armorStats).toMatchObject({
      [StatHashes.Melee]: 160,
      [StatHashes.Grenade]: 80,
      [StatHashes.Class]: 80,
    });
    expect(sets[0].statMods.toSorted()).toEqual(
      (pinMeleeFont ? fontHashes : [...fontHashes, meleeFont]).toSorted(),
    );
  },
);
