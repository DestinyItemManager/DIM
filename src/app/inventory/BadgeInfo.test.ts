import { render } from '@testing-library/react';
import { getArmor3TuningStat } from 'app/utils/item-utils';
import { getArmor3TuningSocket } from 'app/utils/socket-utils';
import { createElement } from 'react';
import { getTestStores, setupi18n } from 'testing/test-utils';
import BadgeInfo from './BadgeInfo';
import { DimItem } from './item-types';

function renderBadge(item: DimItem) {
  return render(createElement(BadgeInfo, { item, isCapped: false }));
}

describe('armor tuning on item tiles', () => {
  let armor: DimItem[];

  beforeAll(async () => {
    await setupi18n();
    armor = (await getTestStores())
      .flatMap((store) => store.items)
      .filter((item) => item.bucket.inArmor);
  });

  it('shows the available tuning stat alongside the power level', () => {
    const item = armor.find((i) => getArmor3TuningStat(i) !== undefined)!;
    const stat = item.stats!.find((s) => s.statHash === getArmor3TuningStat(item))!;
    const { getByAltText, getByText } = renderBadge(item);
    const icon = getByAltText(`Can tune ${stat.displayProperties.name}`);
    expect(icon.getAttribute('src')).toContain(stat.displayProperties.icon);
    expect(getByText(String(item.primaryStat!.value))).toBeTruthy();
  });

  it('omits the tuner on exotics with multiple tuning options', () => {
    const item = armor.find((i) => i.isExotic && getArmor3TuningSocket(i))!;
    const { queryByAltText } = renderBadge(item);
    expect(queryByAltText(/Can tune/)).toBeNull();
  });

  it('omits the tuner below tier 5', () => {
    const item = armor.find((i) => i.tier === 4)!;
    const { queryByAltText } = renderBadge(item);
    expect(queryByAltText(/Can tune/)).toBeNull();
  });
});
