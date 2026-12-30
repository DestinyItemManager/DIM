import { DimItem } from 'app/inventory/item-types';
import { ProcessItem } from './process-worker/types';

/**
 * Get the maximum average power for a particular set of armor.
 */
export function getPower(items: DimItem[] | ProcessItem[]) {
  let power = 0;
  let numPoweredItems = 0;
  for (const item of items) {
    if (item.power) {
      power += item.power;
      numPoweredItems++;
    }
  }

  return Math.floor(power / numPoweredItems);
}
