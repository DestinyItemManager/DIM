import { render } from '@testing-library/react';
import { hashesToPluggableItems } from 'app/inventory/store/sockets';
import { getSetBonusStatus } from 'app/item-popup/SetBonus';
import { getFontStatChanges } from 'app/loadout/stats';
import { armorStats } from 'app/search/d2-known-values';
import { StatHashes } from 'data/d2/generated-enums';
import { Provider } from 'react-redux';
import { legacy_createStore as createStore } from 'redux';
import { getTestDefinitions, setupi18n } from 'testing/test-utils';
import { TierlessSetStats } from './SetStats';

beforeAll(setupi18n);

test.each([true, false])(
  'shows ignored and capped stats separately in both Font totals (include runtime benefits: %s)',
  async (includeRuntimeStatBenefits) => {
    const defs = await getTestDefinitions();
    const store = createStore(() => ({ manifest: { d2Manifest: defs } }));
    const meleeFont = 633101315;
    const fontStatChanges = getFontStatChanges(hashesToPluggableItems(defs, [meleeFont]));
    // Ignore Health and count at most 100 Melee, even though the Font brings it up to 110.
    const stats = {
      [StatHashes.Health]: 50,
      [StatHashes.Melee]: includeRuntimeStatBenefits ? 110 : 90,
      [StatHashes.Grenade]: 40,
      [StatHashes.Class]: 0,
      [StatHashes.Super]: 0,
      [StatHashes.Weapons]: 0,
    };
    const desiredStatRanges = armorStats.map((statHash) => ({
      statHash,
      minStat: 0,
      maxStat: statHash === StatHashes.Health ? 0 : 100,
    }));
    const { getByText, getByLabelText } = render(
      <Provider store={store}>
        <TierlessSetStats
          stats={stats}
          desiredStatRanges={desiredStatRanges}
          fontStatChanges={fontStatChanges}
          includeRuntimeStatBenefits={includeRuntimeStatBenefits}
          getStatsBreakdown={() => {
            throw new Error('No tooltip is open');
          }}
          maxPower={100}
          equippedHashes={new Set()}
          setBonusStatus={getSetBonusStatus(defs, [])}
        />
      </Provider>,
    );
    expect(getByText('Always active: 130').nextElementSibling?.textContent).toBe('(180)');
    expect(getByText('With Armor Charge: 140').nextElementSibling?.textContent).toBe('(200)');
    expect(getByLabelText('90 always active, 110 with Armor Charge').textContent).toBe('90 / 110');
  },
);
