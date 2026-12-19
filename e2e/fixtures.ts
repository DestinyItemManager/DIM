import { test as base, BrowserContext, expect, Request, Route } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Playwright fixtures that run DIM against a fake Bungie.net and DIM API.
 *
 * The app itself is unmodified: we seed localStorage with fake credentials so
 * DIM thinks it's logged in, and intercept every network request that leaves
 * the dev server. Bungie.net API calls are answered with the saved responses
 * in src/testing/data, and the manifest comes from manifest-cache (see
 * global-setup.ts). Any request we don't know how to answer fails the test, so
 * tests can't accidentally depend on the real network.
 */

const testDataDir = path.resolve(import.meta.dirname, '..', 'src', 'testing', 'data');

const bungieMembershipId = '7094';
/** The Destiny membership in the saved profile */
export const membershipId = '4611686018433092312';
const membershipType = 2;

/** The character IDs in the saved profile */
export const characters = {
  hunter: '2305843009260802821',
  warlock: '2305843009260802822',
  titan: '2305843009260802823',
};

/** Read a saved test data file once per worker */
const readTestData = (() => {
  const cache = new Map<string, Buffer>();
  return (file: string) => {
    let data = cache.get(file);
    if (!data) {
      data = fs.readFileSync(path.join(testDataDir, file));
      cache.set(file, data);
    }
    return data;
  };
})();

/** A non-GET request DIM made to Bungie.net or the DIM API. */
export interface RecordedWrite {
  url: string;
  path: string;
  body: unknown;
}

export interface MockApi {
  /** Writes (transfers, equips, profile updates, etc.) DIM has sent, in order. */
  writes: RecordedWrite[];
  /** Requests DIM made that these mocks don't know how to answer. The test fails if there are any. */
  unmocked: string[];
  /** Uncaught exceptions and unhandled promise rejections in the page. The test fails if there are any. */
  pageErrors: string[];
  /** Wait for a write whose path matches, and return its body. */
  waitForWrite: (pathPattern: RegExp) => Promise<RecordedWrite>;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
}

/** Wrap a response in Bungie.net's ServerResponse envelope */
function bungieResponse<T>(response: T) {
  return {
    Response: response,
    ErrorCode: 1,
    ThrottleSeconds: 0,
    ErrorStatus: 'Success',
    Message: 'Ok',
    MessageData: {},
  };
}

// A 1x1 transparent PNG, served in place of every bungie.net image.
const blankPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

function fakeManifest() {
  const version = process.env.E2E_MANIFEST_VERSION!;
  const tablesDir = process.env.E2E_MANIFEST_DIR!;
  const tables = fs
    .readdirSync(tablesDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => path.basename(f, '.json'));
  return {
    version,
    mobileAssetContentPath: '',
    mobileGearAssetDataBases: [],
    mobileWorldContentPaths: {},
    jsonWorldContentPaths: { en: `/e2e-manifest/${version}/aggregate.json` },
    jsonWorldComponentContentPaths: {
      en: Object.fromEntries(
        tables.map((table) => [table, `/e2e-manifest/${version}/${table}.json`]),
      ),
    },
    mobileClanBannerDatabasePath: '',
    mobileGearCDN: {},
    iconImagePyramidInfo: [],
  };
}

type SavedComponents = Record<string, { data?: Record<string, unknown> } | undefined>;
let savedVendors: SavedComponents | undefined;

function singleVendorResponse(vendorHash: number) {
  savedVendors ??= (
    JSON.parse(readTestData('vendors-2026-06-29.json').toString()) as { Response: SavedComponents }
  ).Response;
  const vendors = savedVendors;
  return {
    vendor: { data: vendors.vendors?.data?.[vendorHash] },
    categories: { data: vendors.categories?.data?.[vendorHash] },
    sales: { data: vendors.sales?.data?.[vendorHash] },
    itemComponents: {},
    currencyLookups: vendors.currencyLookups,
    stringVariables: vendors.stringVariables,
  };
}

async function handleBungie(route: Route, request: Request, mock: MockApi) {
  const url = new URL(request.url());
  const p = url.pathname;

  if (p.startsWith('/e2e-manifest/')) {
    // Transparently reroute to the manifest server started in global-setup.ts
    return route.continue({ url: `${process.env.E2E_MANIFEST_ORIGIN}/${path.basename(p)}` });
  }

  if (p.startsWith('/D1/Platform/')) {
    // This account has no Destiny 1 characters
    return json(route, {
      ErrorCode: 1601,
      ThrottleSeconds: 0,
      ErrorStatus: 'DestinyAccountNotFound',
      Message: 'We were unable to find your Destiny account information.',
      MessageData: {},
    });
  }

  if (!p.toLowerCase().startsWith('/platform/')) {
    // Images and other static content
    return route.fulfill({ headers: corsHeaders, contentType: 'image/png', body: blankPng });
  }

  if (request.method() === 'POST') {
    mock.writes.push({ url: request.url(), path: p, body: request.postDataJSON() });
    if (p.endsWith('/Actions/Items/EquipItems/')) {
      const { itemIds } = request.postDataJSON() as { itemIds: string[] };
      return json(
        route,
        bungieResponse({
          equipResults: itemIds.map((itemInstanceId) => ({ itemInstanceId, equipStatus: 1 })),
        }),
      );
    }
    if (p.includes('/Actions/')) {
      return json(route, bungieResponse(0));
    }
  } else {
    if (p === '/Platform/Destiny2/Manifest/') {
      return json(route, bungieResponse(fakeManifest()));
    }
    if (p === '/Platform/GlobalAlerts/') {
      return json(route, bungieResponse([]));
    }
    if (p === '/Platform/Settings/') {
      // DIM only reads a few optional fields from destiny2CoreSettings
      return json(route, bungieResponse({ destiny2CoreSettings: {} }));
    }
    if (p === `/Platform/Destiny2/254/Profile/${bungieMembershipId}/LinkedProfiles/`) {
      return json(
        route,
        bungieResponse(JSON.parse(readTestData('linkedaccounts-2025-07-15.json').toString())),
      );
    }
    if (p.startsWith(`/Platform/Destiny2/${membershipType}/Profile/${membershipId}/Character/`)) {
      if (p.endsWith('/Vendors/')) {
        return json(route, readTestData('vendors-2026-06-29.json'));
      }
      const singleVendor = /\/Vendors\/(\d+)\/$/.exec(p);
      if (singleVendor) {
        // DIM fetches item details for each vendor separately. Answer with that
        // vendor's slice of the saved vendors response (which has no item
        // components, so DIM keeps what it already has).
        return json(route, bungieResponse(singleVendorResponse(Number(singleVendor[1]))));
      }
    } else if (p === `/Platform/Destiny2/${membershipType}/Profile/${membershipId}/`) {
      return json(route, readTestData('profile-2026-06-09.json'));
    }
  }

  return unexpected(route, request, mock);
}

async function handleDimApi(route: Route, request: Request, mock: MockApi) {
  const p = new URL(request.url()).pathname;
  if (p === '/platform_info') {
    return json(route, {
      settings: {
        dimApiEnabled: true,
        destinyProfileMinimumRefreshInterval: 15,
        destinyProfileRefreshInterval: 120,
        // Don't reload the profile behind the test's back
        autoRefresh: false,
        refreshProfileOnVisible: false,
        dimProfileMinimumRefreshInterval: 600,
        showIssueBanner: false,
        lastUpdated: 0,
      },
    });
  }
  if (p === '/auth/token') {
    return json(route, { accessToken: 'e2e-dim-api-token', expiresInSeconds: 86400 });
  }
  if (p === '/profile' && request.method() === 'GET') {
    return json(route, { syncToken: 'e2e-sync-token' });
  }
  if (p === '/profile' && request.method() === 'POST') {
    const body = request.postDataJSON() as { updates: unknown[] };
    mock.writes.push({ url: request.url(), path: p, body });
    return json(route, { results: body.updates.map(() => ({ status: 'Success' })) });
  }
  return unexpected(route, request, mock);
}

function unexpected(route: Route, request: Request, mock: MockApi) {
  const message = `Unmocked request: ${request.method()} ${request.url()}`;
  if (!mock.unmocked.includes(message)) {
    mock.unmocked.push(message);
  }
  return route.fulfill({ status: 404, headers: corsHeaders, body: message });
}

/** Hosts we just block, since tests don't care about them. */
const ignoredHosts = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'www.googletagmanager.com',
  'sentry.io',
  'database-clarity.github.io',
  // The donation banner on the About page
  'opencollective.com',
];

async function installMocks(context: BrowserContext, baseURL: string, mock: MockApi) {
  const appOrigin = new URL(baseURL).origin;

  // Pretend we've already set up developer API keys and logged in to both Bungie.net and the DIM API.
  await context.addInitScript(
    ({ bungieMembershipId, membershipId, appOrigin }) => {
      if (window !== window.top || window.location.origin !== appOrigin) {
        // Only seed the app itself: not iframes, or the blank page a new tab starts on
        return;
      }
      if (localStorage.getItem('authorization')) {
        return; // Already seeded; don't clobber state on reload
      }
      const now = Date.now();
      localStorage.setItem('apiKey', 'e2e-api-key');
      localStorage.setItem('oauthClientId', 'e2e-client-id');
      localStorage.setItem('oauthClientSecret', 'e2e-client-secret');
      localStorage.setItem('dimApiKey', 'e2e-dim-api-key');
      // Skip the "sync your data with the DIM API?" prompt
      localStorage.setItem('dim-api-enabled', 'true');
      localStorage.setItem(
        'authorization',
        JSON.stringify({
          accessToken: { value: 'e2e-access', expires: 86400, name: 'access', inception: now },
          refreshToken: {
            value: 'e2e-refresh',
            expires: 86400 * 90,
            name: 'refresh',
            inception: now,
          },
          bungieMembershipId,
        }),
      );
      localStorage.setItem(
        'dimApiToken',
        JSON.stringify({
          accessToken: 'e2e-dim-api-token',
          expiresInSeconds: 86400,
          inception: now,
        }),
      );
      localStorage.setItem('dim-last-membership-id', membershipId);
      localStorage.setItem('dim-last-destiny-version', '2');
    },
    { bungieMembershipId, membershipId, appOrigin },
  );

  await context.route('**/*', async (route, request) => {
    const url = new URL(request.url());
    if (url.origin === appOrigin || url.protocol === 'data:' || url.protocol === 'blob:') {
      return route.fallback();
    }
    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    if (url.hostname === 'www.bungie.net') {
      return handleBungie(route, request, mock);
    }
    if (url.hostname === 'api.destinyitemmanager.com') {
      return handleDimApi(route, request, mock);
    }
    if (url.hostname === 'raw.githubusercontent.com') {
      // Wish lists
      return route.fulfill({ headers: corsHeaders, contentType: 'text/plain', body: '' });
    }
    if (ignoredHosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) {
      return route.abort();
    }
    return unexpected(route, request, mock);
  });
}

export const test = base.extend<{ mockApi: MockApi }>({
  mockApi: [
    async ({ context, baseURL }, use) => {
      const writes: RecordedWrite[] = [];
      const mock: MockApi = {
        writes,
        unmocked: [],
        pageErrors: [],
        waitForWrite: async (pathPattern) => {
          await expect
            .poll(() => writes.some((w) => pathPattern.test(w.path)), {
              message: `Waiting for a request matching ${pathPattern}`,
            })
            .toBe(true);
          return writes.find((w) => pathPattern.test(w.path))!;
        },
      };
      context.on('weberror', (webError) => {
        const error = webError.error();
        mock.pageErrors.push(error.stack ?? String(error));
      });
      await installMocks(context, baseURL!, mock);
      await use(mock);
      expect(mock.unmocked, 'DIM made requests the e2e mocks do not handle').toEqual([]);
      expect(mock.pageErrors, 'DIM threw uncaught errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
