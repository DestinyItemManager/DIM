import { jest } from '@jest/globals';

const storage = new Map<IDBValidKey, unknown>();

jest.unstable_mockModule('app/storage/idb-keyval', () => ({
  get: (key: IDBValidKey) => Promise.resolve(storage.get(key)),
  set: (key: IDBValidKey, value: unknown) => {
    storage.set(key, value);
    return Promise.resolve();
  },
}));

const { loadTable, saveTable } = await import('./manifest-table-storage');

function makeTable(size: number) {
  return Object.fromEntries(
    Array.from({ length: size }, (_, i) => [4294967295 - i, { hash: 4294967295 - i }]),
  );
}

beforeEach(() => storage.clear());

test.each([
  { size: 0, savedValues: 1 },
  { size: 9, savedValues: 1 },
  { size: 10, savedValues: 1 },
  // Chunked tables also save an index
  { size: 11, savedValues: 3 },
  { size: 20, savedValues: 3 },
  { size: 21, savedValues: 4 },
])('a table of $size definitions round-trips as $savedValues values', async (testCase) => {
  const table = makeTable(testCase.size);
  await saveTable('table', table, 10);
  expect(storage.size).toBe(testCase.savedValues);
  expect(await loadTable('table')).toEqual(table);
});

test('tables are saved whole by default', async () => {
  const table = makeTable(25);
  await saveTable('table', table);
  expect(storage.size).toBe(1);
  expect(await loadTable('table')).toEqual(table);
});

test.each(['table', 'table-chunk-0', 'table-chunk-2'])(
  'a table with %s missing does not load',
  async (key) => {
    await saveTable('table', makeTable(25), 10);
    storage.delete(key);
    expect(await loadTable('table')).toBeUndefined();
  },
);
