import { getD1TestStores, getD1TestStoresData, setupi18n } from 'testing/test-utils';
import { generateCSVExportData } from './spreadsheets';
import { D1Store } from './store-types';

describe('process D1 stores', () => {
  let stores: D1Store[];
  beforeAll(async () => {
    await setupi18n();
    stores = getD1TestStores().stores;
  });

  it('builds a store for each character, plus the vault', () => {
    const { characters } = getD1TestStoresData();
    expect(stores.map((s) => s.id)).toEqual([...characters.map((c) => c.id), 'vault']);
  });

  it('builds every item without errors', () => {
    for (const store of stores) {
      expect({ store: store.name, hadErrors: store.hadErrors }).toEqual({
        store: store.name,
        hadErrors: false,
      });
    }
  });

  it('puts every item in a known bucket', () => {
    for (const store of stores) {
      for (const item of store.items) {
        if (item.bucket.hash === -1) {
          throw new Error(`"${item.name}" (${item.hash}) is in the unknown bucket`);
        }
      }
    }
  });

  it('gives characters their class, power level, and progressions', () => {
    for (const store of stores.filter((s) => !s.isVault)) {
      expect(store.className).toBeTruthy();
      expect(store.powerLevel).toBeGreaterThan(0);
      expect(store.progressions.length).toBeGreaterThan(0);
    }
  });

  it('gives each character exactly one equipped item per equippable bucket', () => {
    for (const store of stores.filter((s) => !s.isVault)) {
      const equippedCounts = new Map<string, number>();
      for (const item of store.items) {
        if (item.equipped) {
          const bucketName = item.bucket.name;
          equippedCounts.set(bucketName, (equippedCounts.get(bucketName) ?? 0) + 1);
        }
      }
      for (const [bucketName, count] of equippedCounts) {
        if (count > 1) {
          throw new Error(`${store.name} has ${count} equipped items in ${bucketName}`);
        }
      }
    }
  });

  it('processes currencies', () => {
    const { currencies } = getD1TestStores();
    expect(currencies.length).toBeGreaterThan(0);
    for (const currency of currencies) {
      expect(currency.displayProperties.name).toBeTruthy();
    }
  });

  test.each(['weapon', 'armor'] as const)('generates a correct %s CSV export', (type) => {
    const getTag = () => undefined;
    const getNotes = () => undefined;
    const csvExport = generateCSVExportData(type, stores, getTag, getNotes, {}, []);
    expect(csvExport).toMatchSnapshot();
  });
});
