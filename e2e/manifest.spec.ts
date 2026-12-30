import { expect, test } from './fixtures';

test('the manifest is cached, so reloading does not download it again', async ({ page }) => {
  let downloads = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/e2e-manifest/')) {
      downloads++;
    }
  });
  const item = page.getByTitle('Malfeasance\nHand Cannon');

  await page.goto('/');
  await expect(item).toBeVisible({ timeout: 60_000 });
  expect(downloads).toBeGreaterThan(0);

  downloads = 0;
  await page.reload();
  await expect(item).toBeVisible({ timeout: 60_000 });
  expect(downloads).toBe(0);
});
