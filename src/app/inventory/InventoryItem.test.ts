import { render } from '@testing-library/react';
import { getArmor3TuningStat } from 'app/utils/item-utils';
import { getArmor3TuningSocket } from 'app/utils/socket-utils';
import { createElement } from 'react';
import { getTestStores, setupi18n } from 'testing/test-utils';
import { ArmorTuner } from './InventoryItem';
import { DimItem } from './item-types';

function renderTuner(item: DimItem) {
  return render(createElement(ArmorTuner, { item }));
}

describe('armor tuning on item tiles', () => {
  let armor: DimItem[];

  beforeAll(async () => {
    await setupi18n();
    armor = (await getTestStores())
      .flatMap((store) => store.items)
      .filter((item) => item.bucket.inArmor);
  });

  it('shows the available tuning stat with a descriptive label', () => {
    const item = armor.find((i) => getArmor3TuningStat(i) !== undefined)!;
    const stat = item.stats!.find((s) => s.statHash === getArmor3TuningStat(item))!;
    const { getByAltText, getByTitle } = renderTuner(item);
    const icon = getByAltText(`Can tune ${stat.displayProperties.name}`);
    expect(icon.getAttribute('src')).toContain(stat.displayProperties.icon);
    expect(getByTitle(`Can tune ${stat.displayProperties.name}`).contains(icon)).toBe(true);
  });

  it('omits the tuner on exotics with multiple tuning options', () => {
    const item = armor.find((i) => i.isExotic && getArmor3TuningSocket(i))!;
    const { queryByAltText } = renderTuner(item);
    expect(queryByAltText(/Can tune/)).toBeNull();
  });

  it('omits the tuner below tier 5', () => {
    const item = armor.find((i) => i.tier === 4)!;
    const { queryByAltText } = renderTuner(item);
    expect(queryByAltText(/Can tune/)).toBeNull();
  });
});
