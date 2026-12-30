import { Locator, Page } from '@playwright/test';
import { expect, membershipId, test } from './fixtures';

// Visit each page of the app and make sure it renders without hitting an error
// boundary. Bungie data changes regularly break whole pages (or sections of
// them), and unit tests rarely render enough of the app to notice. The fixtures
// separately fail any test that throws an uncaught error.

const account = `/${membershipId}/d2`;

const pages: {
  name: string;
  path: string;
  /** Something that only shows up once the page has loaded */
  loaded: (page: Page) => Locator;
}[] = [
  {
    name: 'Inventory',
    path: `${account}/inventory`,
    loaded: (page) => page.getByRole('heading', { name: 'Weapons' }),
  },
  {
    name: 'Progress',
    path: `${account}/progress`,
    loaded: (page) => page.getByRole('heading', { name: 'Ranks' }),
  },
  {
    name: 'Records',
    path: `${account}/records`,
    loaded: (page) => page.getByRole('heading', { name: /^Monument of Triumph/ }),
  },
  {
    name: 'Vendors',
    path: `${account}/vendors`,
    loaded: (page) => page.getByRole('link', { name: 'Xûr' }).first(),
  },
  {
    // Opened directly (e.g. from a bookmark), with no characterId param
    name: 'Single vendor',
    path: `${account}/vendors/2190858386`,
    loaded: (page) => page.getByText('Xûr').first(),
  },
  {
    name: 'Loadouts',
    path: `${account}/loadouts`,
    loaded: (page) => page.getByRole('heading', { name: 'In-Game Loadouts' }),
  },
  {
    name: 'Loadout Optimizer',
    path: `${account}/optimizer`,
    loaded: (page) => page.getByRole('heading', { name: 'Stat Priorities & Ranges' }),
  },
  {
    name: 'Organizer',
    path: `${account}/organizer`,
    loaded: (page) => page.getByRole('button', { name: /^Enabled Columns/ }),
  },
  {
    name: 'Armory',
    path: `${account}/armory/204878059`,
    loaded: (page) => page.getByRole('heading', { level: 1, name: 'Malfeasance' }),
  },
  {
    name: 'Item Feed',
    path: `${account}/item-feed`,
    loaded: (page) => page.getByRole('button', { name: 'Clear Feed' }),
  },
  {
    name: 'Search History',
    path: `${account}/search-history`,
    loaded: (page) => page.getByRole('button', { name: 'Delete all non-starred searches' }),
  },
  {
    name: 'Settings',
    path: '/settings',
    loaded: (page) => page.getByRole('heading', { name: 'Appearance' }),
  },
  {
    name: "What's New",
    path: '/whats-new',
    loaded: (page) => page.getByRole('heading', { name: 'DIM Changes' }),
  },
  {
    name: 'About',
    path: '/about',
    loaded: (page) => page.getByRole('heading', { name: 'DIM (Destiny Item Manager)' }),
  },
];

for (const { name, path, loaded } of pages) {
  test(`${name} page renders without errors`, async ({ page }) => {
    await page.goto(path);
    // Allow for loading the manifest and profile on first visit
    await expect(loaded(page)).toBeVisible({ timeout: 60_000 });
    // Let anything still loading (vendor details, lazy sections) finish rendering
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: /^Something went wrong/ })).toHaveCount(0);
  });
}
