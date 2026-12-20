import { getBuckets as getD1Buckets } from 'app/destiny1/d1-buckets';
import { buildD1DefinitionsFromManifest } from 'app/destiny1/d1-definitions';
import {
  AllD1DestinyManifestComponents,
  D1GetAccountResponse,
  D1GetAdvisorsResponse,
  D1GetInventoryResponse,
  D1GetProgressionResponse,
  D1GetVaultInventoryResponse,
  D1StoresData,
} from 'app/destiny1/d1-manifest-types';
import { getBuckets } from 'app/destiny2/d2-buckets';
import { allTables, buildDefinitionsFromManifest } from 'app/destiny2/d2-definitions';
import { buildD1Stores } from 'app/inventory/store/d1-store-factory';
import { buildStores } from 'app/inventory/store/d2-store-factory';
import { mergeManifest } from 'app/manifest/d1-manifest-merge';
import { downloadManifestComponents } from 'app/manifest/manifest-service-json';
import { percent } from 'app/shell/formatters';
import { humanBytes } from 'app/storage/human-bytes';
import { delay } from 'app/utils/promises';
import {
  AllDestinyManifestComponents,
  DestinyManifest,
  DestinyProfileResponse,
  DestinyVendorsResponse,
  ServerResponse,
} from 'bungie-api-ts/destiny2';
import { F_OK } from 'constants';
import { maxBy, once } from 'es-toolkit';
import i18next from 'i18next';
import fetchMock from 'jest-fetch-mock';
import de from 'locale/de.json' with { type: 'json' };
import en from 'locale/en.json' with { type: 'json' };
import es from 'locale/es.json' with { type: 'json' };
import esMX from 'locale/esMX.json' with { type: 'json' };
import fr from 'locale/fr.json' with { type: 'json' };
import it from 'locale/it.json' with { type: 'json' };
import ja from 'locale/ja.json' with { type: 'json' };
import ko from 'locale/ko.json' with { type: 'json' };
import pl from 'locale/pl.json' with { type: 'json' };
import ptBR from 'locale/ptBR.json' with { type: 'json' };
import ru from 'locale/ru.json' with { type: 'json' };
import zhCHS from 'locale/zhCHS.json' with { type: 'json' };
import zhCHT from 'locale/zhCHT.json' with { type: 'json' };
import { readdirSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getManifest as d2GetManifest } from '../app/bungie-api/destiny2-api';

declare global {
  /** Provided by jest-environment.cjs: parses a JSON file once per Jest worker, and shares it between test files. */
  var __loadSharedJson: ((filename: string) => unknown) | undefined;
}

/**
 * Read a big JSON file of test data. This is shared between test files when
 * running under our Jest environment, so tests must not modify the result.
 */
async function readTestJson<T>(filename: string): Promise<T> {
  if (globalThis.__loadSharedJson) {
    return globalThis.__loadSharedJson(filename) as T;
  }
  return JSON.parse(await fs.readFile(filename, 'utf-8')) as T;
}

function readTestJsonSync<T>(filename: string): T {
  if (globalThis.__loadSharedJson) {
    return globalThis.__loadSharedJson(filename) as T;
  }
  return JSON.parse(readFileSync(filename, 'utf-8')) as T;
}

const testDataDir = path.resolve(process.cwd(), 'src/testing/data');

/**
 * Get the current manifest as JSON. Downloads the manifest if not cached.
 */
// TODO: maybe use the fake indexeddb and just insert it from a file on startup??
// fake indexeddb + mock server (msw or jest-mock-fetch) to simulate the API??
export async function getTestManifestJson() {
  fetchMock.dontMock();
  try {
    // download and parse manifest
    const cacheDir = path.resolve(process.cwd(), 'manifest-cache');

    // In this mode we assume the last-written file in the manifest-cache directory is the one we want
    if (process.env.LOCAL_MANIFEST) {
      const result = await getLocalManifest(cacheDir);
      if (result) {
        return result;
      }
    }

    let manifest: DestinyManifest;
    for (let i = 0; ; i++) {
      try {
        manifest = await d2GetManifest();
        break;
      } catch (e) {
        if (i === 4) {
          // Fall back on local manifest when Bungie.net is down
          const result = await getLocalManifest(cacheDir);
          if (result) {
            return result;
          }
          throw e;
        }
        await delay(1000);
      }
    }

    const enManifestUrl = manifest.jsonWorldContentPaths.en;
    const filename = path.resolve(cacheDir, path.basename(enManifestUrl));

    const fileExists = await fs
      .access(filename, F_OK)
      .then(() => true)
      .catch(() => false);

    if (fileExists) {
      return [await readTestJson<AllDestinyManifestComponents>(filename), filename] as const;
    }

    await fs.mkdir(cacheDir, { recursive: true });

    const manifestDb = await downloadManifestComponents(
      manifest.jsonWorldComponentContentPaths.en,
      allTables,
    );
    await fs.writeFile(filename, JSON.stringify(manifestDb), 'utf-8');
    return [manifestDb, filename] as const;
  } finally {
    fetchMock.dontMock();
  }
}

// This gets the local manifest by finding the most recently modified json file in the cache directory.
async function getLocalManifest(cacheDir: string) {
  const files = (await fs.readdir(cacheDir)).filter((f) => path.extname(f) === '.json');
  if (files.length) {
    const mtimes = await Promise.all(
      files.map(async (f) => ({
        filename: f,
        mtime: (await fs.stat(path.join(cacheDir, f))).mtime.getTime(),
      })),
    );

    const filename = path.resolve(cacheDir, maxBy(mtimes, (f) => f.mtime)!.filename);
    return [await readTestJson<AllDestinyManifestComponents>(filename), filename] as const;
  }
}

export const getTestDefinitions = once(async () => {
  const [manifestJson] = await getTestManifestJson();
  return buildDefinitionsFromManifest(manifestJson);
});

export const testAccount = {
  displayName: 'VidBoi-BMC',
  originalPlatformType: 2,
  membershipId: '4611686018433092312',
  platformLabel: 'PlayStation',
  destinyVersion: 2,
  platforms: [1, 3, 5, 2],
  lastPlayed: '2021-05-08T03:34:26.000Z',
};

const getProfileResponse = once(() =>
  readTestJsonSync<ServerResponse<DestinyProfileResponse>>(
    path.join(testDataDir, 'profile-2026-12-19.json'),
  ),
);
const getVendorsResponse = once(() =>
  readTestJsonSync<ServerResponse<DestinyVendorsResponse>>(
    path.join(testDataDir, 'vendors-2026-12-19.json'),
  ),
);

export const getTestProfile = () => getProfileResponse().Response;
export const fetchTestProfile = async () => getProfileResponse().Response;
export const getTestVendors = () => getVendorsResponse().Response;

export const getTestStores = once(async () => {
  const manifest = await getTestDefinitions();

  const stores = buildStores({
    defs: manifest,
    buckets: getBuckets(manifest),
    profileResponse: getTestProfile(),
    customStats: [],
  });
  return stores;
});

const d1TestDataDir = path.join(testDataDir, 'd1');
const d1ManifestDir = path.resolve(process.cwd(), 'src/data/d1/manifests');

/**
 * Read a saved D1 API response. Its file is named with the date it was saved
 * (by build/update-test-data.ts), so find it by the rest of its name.
 */
function readD1TestResponse<T>(prefix: string, optional?: false): T;
function readD1TestResponse<T>(prefix: string, optional: true): T | undefined;
function readD1TestResponse<T>(prefix: string, optional = false): T | undefined {
  const fileRegex = new RegExp(`^${prefix}-\\d{4}-\\d{2}-\\d{2}\\.json$`);
  const files = readdirSync(d1TestDataDir).filter((f) => fileRegex.test(f));
  if (files.length > 1) {
    throw new Error(`More than one D1 test data file for ${prefix}: ${files.join(', ')}`);
  }
  if (!files.length) {
    if (optional) {
      return undefined;
    }
    throw new Error(`No D1 test data file for ${prefix}`);
  }
  return readTestJsonSync<ServerResponse<T>>(path.join(d1TestDataDir, files[0])).Response;
}

/** The D1 account, characters, and vault, as getStores in destiny1-api.ts returns them. */
export const getD1TestStoresData = once((): D1StoresData => {
  const { characters, inventory: profileInventory } =
    readD1TestResponse<D1GetAccountResponse>('d1profiles').data;
  return {
    characters: characters.map((character) => {
      const prefix = `character-${character.characterBase.characterId}`;
      return {
        id: character.characterBase.characterId,
        character,
        inventory: readD1TestResponse<D1GetInventoryResponse>(`${prefix}-inventory`).data,
        progression: readD1TestResponse<D1GetProgressionResponse>(`${prefix}-progression`).data,
        // The advisors endpoint can fail, and DIM carries on without them
        advisors: readD1TestResponse<D1GetAdvisorsResponse>(`${prefix}-advisors`, true)?.data,
      };
    }),
    profileInventory,
    vaultInventory: readD1TestResponse<D1GetVaultInventoryResponse>('vault').data,
  };
});

/** D1 definitions, from the English D1 manifest checked in to src/data. */
export const getD1TestDefinitions = once(() => {
  const base = readTestJsonSync(path.join(d1ManifestDir, 'd1-manifest-base.json'));
  const strings = readTestJsonSync(path.join(d1ManifestDir, 'd1-manifest-strings-en.json'));
  return buildD1DefinitionsFromManifest(
    mergeManifest(base, strings) as AllD1DestinyManifestComponents,
  );
});

/** The D1 stores (characters and vault) and currencies for the saved D1 account. */
export const getD1TestStores = once(() => {
  const defs = getD1TestDefinitions();
  return buildD1Stores(defs, getD1Buckets(defs), getD1TestStoresData());
});

/**
 * Set up i18n so the `t` function will work, for en and ja locales.
 *
 * Use `i18next.changeLanguage('en');` to set language before tests.
 */
export async function setupi18n() {
  await i18next.init({
    lng: 'en',
    debug: true,
    lowerCaseLng: true,
    interpolation: {
      escapeValue: false,
    },
    resources: {
      en: {
        translation: en,
      },
      ja: {
        translation: ja,
      },
      de: {
        translation: de,
      },
      es: {
        translation: es,
      },
      'es-mx': {
        translation: esMX,
      },
      fr: {
        translation: fr,
      },
      it: {
        translation: it,
      },
      ko: {
        translation: ko,
      },
      pl: {
        translation: pl,
      },
      'pt-br': {
        translation: ptBR,
      },
      ru: {
        translation: ru,
      },
      'zh-chs': {
        translation: zhCHS,
      },
      'zh-cht': {
        translation: zhCHT,
      },
    },
  });
  i18next.services.formatter?.add('pct', percent);
  i18next.services.formatter?.add('humanBytes', (val) => humanBytes(parseInt(val as string, 10)));
}
