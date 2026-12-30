import { expect, membershipId, test } from './fixtures';

test('filters Armory recommendations by source and activity together', async ({ page }) => {
  // Both lists recommend the same traits on Agape for different activities.
  const roll = 'dimwishlist:item=4124362340&perks=3017780555,3081867624';
  const second = 'https://raw.githubusercontent.com/example/lists/main/second.txt';
  for (const [url, note] of [
    ['https://raw.githubusercontent.com/**/voltron.txt', 'Trials|tags:PvP'],
    [second, 'Raids|tags:PvE'],
  ]) {
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/plain',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `${roll}#notes:${note}`,
      }),
    );
  }
  await page.route('https://api.destinyitemmanager.com/profile**', (route) => {
    if (route.request().method() !== 'GET') {
      return route.fallback();
    }
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        syncToken: 'e2e-sync-token',
        settings: {
          wishListSource: `https://raw.githubusercontent.com/48klocs/dim-wish-list-sources/master/voltron.txt|${second}`,
        },
      },
    });
  });
  await page.goto(`/${membershipId}/d2/armory/4124362340`);
  const source = page.getByRole('combobox', { name: 'Wish list sources' });
  await expect(source).toBeVisible({ timeout: 60000 });
  const activity = page.getByRole('combobox', { name: 'Activity', exact: true });
  await source.selectOption({ label: 'Voltron' });
  await activity.selectOption('pve');
  await expect(page.getByText('No recommendations match these filters.')).toBeVisible();
  await source.selectOption('');
  await expect(page.getByText('Raids', { exact: true })).toBeVisible();
  await expect(page.getByText('Trials', { exact: true })).toHaveCount(0);
  await activity.selectOption('');
  await expect(page.getByText('Trials', { exact: true })).toBeVisible();
});
