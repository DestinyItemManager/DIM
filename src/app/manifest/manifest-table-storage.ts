import { get, set } from 'app/storage/idb-keyval';

/** Saved in place of the table's contents when they're split into chunks. */
interface ChunkIndex {
  chunkCount: number;
}

type Table = Record<string, unknown>;

function chunkKey(key: string, chunk: number) {
  return `${key}-chunk-${chunk}`;
}

/** Definition tables are keyed by hash, so they never have a "chunkCount" key. */
function isChunkIndex(saved: Table | ChunkIndex): saved is ChunkIndex {
  return typeof saved.chunkCount === 'number';
}

/**
 * Save a manifest table to IndexedDB. If defsPerChunk is provided, tables with
 * more definitions than that are split into several values.
 */
export async function saveTable(key: string, table: Table, defsPerChunk = Infinity) {
  const hashes = Object.keys(table);
  if (hashes.length <= defsPerChunk) {
    await set(key, table);
    return;
  }

  // Save one chunk at a time to limit peak memory.
  let chunkCount = 0;
  for (let i = 0; i < hashes.length; i += defsPerChunk) {
    const chunk: Table = {};
    for (const hash of hashes.slice(i, i + defsPerChunk)) {
      chunk[hash] = table[hash];
    }
    await set(chunkKey(key, chunkCount++), chunk);
  }
  await set(key, { chunkCount } satisfies ChunkIndex);
}

/** Load a table saved by saveTable. Returns undefined if any of it is missing. */
export async function loadTable(key: string): Promise<Table | undefined> {
  const saved = await get<Table | ChunkIndex | undefined>(key);
  if (!saved || !isChunkIndex(saved)) {
    return saved;
  }

  const table: Table = {};
  for (let i = 0; i < saved.chunkCount; i++) {
    const chunk = await get<Table | undefined>(chunkKey(key, i));
    if (!chunk) {
      return undefined;
    }
    Object.assign(table, chunk);
  }
  return table;
}
