import { MAX_STAT } from 'app/loadout/known-values';
import { StatHashes } from 'data/d2/generated-enums';
import { mergeStrictUpgradeStatConstraints } from './utils';

test('a zero minimum does not guarantee an upgrade over a negative stat', () => {
  const current = { statHash: StatHashes.Class, minStat: -5, maxStat: MAX_STAT, ignored: false };
  const compare = (minStat: number) =>
    mergeStrictUpgradeStatConstraints([current], [{ ...current, minStat }]);

  expect(compare(0).mergedConstraintsImplyStrictUpgrade).toBe(false);
  expect(compare(1).mergedConstraintsImplyStrictUpgrade).toBe(true);
});
