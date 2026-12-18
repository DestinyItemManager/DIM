import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import { AddressInfo } from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const cacheDir = path.join(root, 'manifest-cache');
// Kept out of manifest-cache/, whose cleanup steps expect only aggregate files
const tablesCacheDir = path.join(root, 'node_modules', '.cache', 'e2e-manifest');

/**
 * Prepare the Destiny manifest for the e2e tests. The jest tests (and
 * build/download-manifest.sh) keep a single "aggregate" manifest file in
 * manifest-cache/, but DIM loads the manifest one table at a time. Split the
 * aggregate into one file per table (cached in node_modules/.cache), and
 * serve them from a local HTTPS server. The tables are too big to pass through
 * Playwright's route.fulfill, so the mocked Bungie.net reroutes manifest
 * requests to this server instead.
 */
export default async function globalSetup() {
  let aggregate = findLatestAggregate();
  if (!aggregate) {
    console.log('No cached manifest found, downloading one...');
    execFileSync('bash', ['build/download-manifest.sh'], {
      cwd: root,
      stdio: 'inherit',
    });
    aggregate = findLatestAggregate();
    if (!aggregate) {
      throw new Error(`Could not find a manifest in ${cacheDir}`);
    }
  }

  const version = path.basename(aggregate, '.json');
  const tablesDir = path.join(tablesCacheDir, version);
  const doneMarker = path.join(tablesDir, '.complete');

  if (!fs.existsSync(doneMarker)) {
    console.log(`Splitting ${path.basename(aggregate)} into per-table files...`);
    fs.rmSync(tablesCacheDir, { recursive: true, force: true });
    fs.mkdirSync(tablesDir, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(aggregate, 'utf-8')) as Record<string, unknown>;
    for (const [table, contents] of Object.entries(manifest)) {
      fs.writeFileSync(path.join(tablesDir, `${table}.json`), JSON.stringify(contents));
    }
    fs.writeFileSync(doneMarker, '');
  }

  const server = https.createServer(
    {
      // The same self-signed cert the dev server uses
      key: fs.readFileSync(path.join(root, 'key.pem')),
      cert: fs.readFileSync(path.join(root, 'cert.pem')),
    },
    (req, res) => {
      const file = path.join(tablesDir, path.basename(new URL(req.url!, 'https://x').pathname));
      if (!fs.existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      });
      fs.createReadStream(file).pipe(res);
    },
  );
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));

  // Workers inherit the environment of the main process
  process.env.E2E_MANIFEST_VERSION = version;
  process.env.E2E_MANIFEST_DIR = tablesDir;
  process.env.E2E_MANIFEST_ORIGIN = `https://localhost:${(server.address() as AddressInfo).port}`;

  return () => new Promise<void>((resolve) => server.close(() => resolve()));
}

function findLatestAggregate() {
  if (!fs.existsSync(cacheDir)) {
    return undefined;
  }
  const candidates = fs
    .readdirSync(cacheDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => path.join(cacheDir, f));
  let latest: string | undefined;
  let latestTime = 0;
  for (const file of candidates) {
    const mtime = fs.statSync(file).mtimeMs;
    if (mtime > latestTime) {
      latest = file;
      latestTime = mtime;
    }
  }
  return latest;
}
