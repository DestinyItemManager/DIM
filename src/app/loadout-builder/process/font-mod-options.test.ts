import { AssumeArmorMasterwork } from '@destinyitemmanager/dim-api-types';
import { fontModHashes } from 'app/loadout/stats';
import { BucketHashes, StatHashes } from 'data/d2/generated-enums';
import { noop } from 'es-toolkit';
import { getTestDefinitions, getTestStores } from 'testing/test-utils';
import { process, ProcessInputs } from '../process-worker/process';
import { ProcessItemsByBucket } from '../process-worker/types';
import { ArmorBucketHashes, ArmorStatHashes, ArmorStats } from '../types';
import { canFitFontOption, getFontOptionsByBucket, withFontOptions } from './font-mod-options';
import { getAutoMods, mapAutoMods } from './mappers';

const melee = 633101315;
const grenade = 1781551382;
const classFont = 1193713026;
const order: ArmorStatHashes[] = [
  StatHashes.Melee,
  StatHashes.Grenade,
  StatHashes.Class,
  StatHashes.Super,
  StatHashes.Health,
  StatHashes.Weapons,
];

// Use real armor sockets and deterministic stats. The base totals are 160/80/80.
async function makeInputs(
  min: number[] = [],
  max: number[] = [200, 200, 200],
  unlocked = fontModHashes,
): Promise<ProcessInputs> {
  const [defs, stores] = await Promise.all([getTestDefinitions(), getTestStores()]);
  const armorEnergyRules = { assumeArmorMasterwork: AssumeArmorMasterwork.None, minItemEnergy: 9 };
  const desiredStatRanges = order.map((statHash, i) => ({
    statHash,
    minStat: min[i] ?? 0,
    maxStat: max[i] ?? 0,
  }));
  const options = getFontOptionsByBucket(defs, new Set(unlocked), {}, desiredStatRanges);
  const gear = stores.flatMap((store) => store.items);
  const filteredItems = {} as ProcessItemsByBucket;
  for (const bucket of ArmorBucketHashes) {
    const slotOptions = options[bucket] ?? [];
    const item = gear.find(
      (i) =>
        i.bucket.hash === bucket &&
        !i.isExotic &&
        i.energy &&
        i.sockets &&
        slotOptions.every((option) => canFitFontOption(i, option, [], armorEnergyRules)),
    )!;
    filteredItems[bucket] = withFontOptions(
      item,
      [
        {
          id: item.id,
          isExotic: false,
          isArtifice: false,
          power: 100,
          stats: Object.fromEntries(order.map((hash, i) => [hash, [32, 16, 16, 0, 0, 0][i]])),
          remainingEnergyCapacity: 9,
        },
      ],
      slotOptions,
      [],
      armorEnergyRules,
    );
  }
  return {
    filteredItems,
    modStatTotals: Object.fromEntries(order.map((hash) => [hash, 0])) as ArmorStats,
    lockedMods: { generalMods: [], activityMods: [] },
    setBonuses: {},
    anySetBonusHashes: [],
    requiredPerks: [],
    desiredStatRanges,
    anyExotic: false,
    autoModOptions: mapAutoMods(getAutoMods(defs, new Set())),
    autoStatMods: false,
    strictUpgrades: false,
    stopOnFirstSet: false,
  };
}

for (const { name, min, max, unlocked, autoStats, expectedFonts, total } of [
  {
    name: 'improves stats even without minimums',
    min: [],
    max: [200, 200, 200],
    expectedFonts: [melee, melee, grenade, classFont, classFont, classFont],
    total: 430,
  },
  {
    name: 'shares the gauntlet sockets to reach 200/100/100 without wasting a Font',
    min: [200, 100, 100],
    max: [200, 100, 100],
    expectedFonts: [melee, melee, grenade, classFont],
    total: 400,
  },
  {
    name: 'combines Fonts with stat mods and only counts the benefit up to the cap',
    min: [200],
    max: [200, 81],
    unlocked: [grenade],
    autoStats: true,
    expectedFonts: [grenade],
    total: 281,
  },
  {
    name: 'does not spend sockets on ignored, capped or unavailable stats',
    min: [],
    max: [160, 0, 200],
    unlocked: [melee, grenade],
    expectedFonts: [],
    total: 240,
  },
  {
    name: 'prefers an unconditional boost when a Font would give the same usable stats',
    min: [170],
    max: [170],
    autoStats: true,
    expectedFonts: [],
    total: 170,
  },
]) {
  it(name, async () => {
    const inputs = await makeInputs(min, max, unlocked);
    inputs.autoStatMods = Boolean(autoStats);
    const { sets, combos } = await process(0, inputs, noop);
    expect(combos).toBe(1);
    expect(sets[0].armorStats[StatHashes.Melee]).toBe(160);
    const mods = sets[0].statMods.filter((hash) => fontModHashes.includes(hash));
    expect(mods.toSorted()).toEqual(expectedFonts.toSorted());
    expect(sets[0].enabledStatsTotal).toBe(total);
  });
}

it('reports the attainable Grenade range after reserving two sockets for Melee', async () => {
  const inputs = await makeInputs([200, 100, 100]);
  const { statRangesFiltered } = await process(0, inputs, noop);
  expect(statRangesFiltered[StatHashes.Grenade].maxStat).toBe(100);
});

it('respects other activity mods and finds a viable placement with the same energy total', async () => {
  const inputs = await makeInputs([200, 100, 100]);
  const arms = inputs.filteredItems[BucketHashes.Gauntlets][0];
  arms.compatibleActivityMod = 'raid';
  inputs.lockedMods.activityMods = [{ hash: 1, energyCost: 3, tag: 'raid' }];
  expect((await process(0, inputs, noop)).sets).toHaveLength(0);
  inputs.filteredItems[BucketHashes.Helmet][0].compatibleActivityMod = 'raid';
  expect((await process(0, inputs, noop)).sets).toHaveLength(1);
});

it('uses the last energy on each piece for a minor stat mod', async () => {
  const inputs = await makeInputs([], [200, 200, 200, 200, 200, 200]);
  inputs.autoStatMods = true;
  for (const bucket of ArmorBucketHashes) {
    inputs.filteredItems[bucket][0].remainingEnergyCapacity = 10;
  }
  const { sets } = await process(0, inputs, noop);
  // Three Fonts leave one energy per piece. The two different arm Fonts
  // can give +60 together. Other slots cap at +50.
  expect(sets[0].enabledStatsTotal).toBe(320 + 60 + 4 * 50 + 5 * 5);
});
