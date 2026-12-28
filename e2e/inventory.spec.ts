import type { Page } from '@playwright/test';
import { characters, expect, membershipId, test } from './fixtures';

// An exotic hand cannon that's in the vault in the saved profile
const malfeasance = {
  name: 'Malfeasance',
  hash: 204878059,
  id: '6917529908784615228',
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  // Wait for the inventory (including the manifest) to finish loading
  await expect(page.getByTitle(`${malfeasance.name}\nHand Cannon`)).toBeVisible({
    timeout: 60_000,
  });
});

/**
 * A character's header. Its accessible name is the class, the equipped title
 * (if any), and the power level. Only the class is matched, since the title and
 * power change whenever the saved profile is refreshed.
 */
function characterHeader(page: Page, className: 'Hunter' | 'Titan' | 'Warlock') {
  return page
    .getByRole('main', { name: 'Inventory' })
    .getByRole('button', { name: new RegExp(`^${className} (.* )?\\d+\\b`) });
}

test('shows each character and the vault', async ({ page }) => {
  await expect(page).toHaveURL(`/${membershipId}/d2/inventory`);

  for (const className of ['Hunter', 'Titan', 'Warlock'] as const) {
    await expect(characterHeader(page, className)).toBeVisible();
  }
  const inventory = page.getByRole('main', { name: 'Inventory' });
  await expect(inventory.getByRole('button', { name: /^Vault/ })).toBeVisible();
});

test('searching filters the inventory', async ({ page }) => {
  const search = page.getByRole('combobox', { name: /^Search item/ });
  await search.fill('is:exotic is:weapon');
  await search.press('Enter');
  // The exact count changes whenever the saved profile is refreshed
  await expect(page.getByRole('button', { name: /^\d+ items/ })).toBeVisible();

  await search.fill(malfeasance.name.toLowerCase());
  await search.press('Enter');
  await expect(page.getByRole('button', { name: /^1 item/ })).toBeVisible();
});

test('clicking an item opens its details', async ({ page }) => {
  await page.getByTitle(`${malfeasance.name}\nHand Cannon`).click();

  const popup = page.getByRole('dialog');
  await expect(popup.getByRole('heading', { level: 1, name: malfeasance.name })).toBeVisible();
  // The intrinsic perk and some stats
  await expect(popup.getByText('Explosive Shadow')).toBeVisible();
  await expect(popup.getByLabel('Rounds Per Minute')).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Pull to Exo Titan' })).toBeVisible();
});

test('moving an item to a character transfers it via the Bungie API', async ({ page, mockApi }) => {
  // (scoped to the inventory, since the move notification also shows the item)
  const item = page.getByRole('main', { name: 'Inventory' }).locator(`[id="${malfeasance.id}"]`);
  await item.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Pull to Exo Titan' }).click();

  const transfer = await mockApi.waitForWrite(/\/Actions\/Items\/TransferItem\/$/);
  expect(transfer.body).toEqual({
    itemReferenceHash: malfeasance.hash,
    stackSize: 1,
    transferToVault: false,
    itemId: malfeasance.id,
    characterId: characters.titan,
    membershipType: 2,
  });

  // The item should now be drawn in the Titan's column, which sits between the
  // Titan and Warlock headers.
  const titan = (await characterHeader(page, 'Titan').boundingBox())!;
  const warlock = (await characterHeader(page, 'Warlock').boundingBox())!;
  await expect
    .poll(async () => {
      const box = await item.boundingBox();
      return box !== null && box.x >= titan.x && box.x < warlock.x;
    })
    .toBe(true);
});

test('tagging an item saves the tag to the DIM API', async ({ page, mockApi }) => {
  await page.getByTitle(`${malfeasance.name}\nHand Cannon`).click();
  const popup = page.getByRole('dialog');
  await popup.getByRole('combobox').filter({ hasText: 'Tag Item' }).click();
  await popup.getByRole('option', { name: /Favorite/ }).click();

  const update = await mockApi.waitForWrite(/^\/profile$/);
  expect(update.body).toMatchObject({
    platformMembershipId: membershipId,
    destinyVersion: 2,
    updates: [{ action: 'tag', payload: { id: malfeasance.id, tag: 'favorite' } }],
  });
});

test('tooltips open on keyboard focus and close with Escape', async ({ page }) => {
  const refresh = page.getByRole('button', { name: /^Refresh/ });
  const tooltip = page.getByRole('tooltip');

  await refresh.focus();
  await expect(tooltip).toBeVisible();
  await expect(refresh).toHaveAttribute('aria-describedby', (await tooltip.getAttribute('id'))!);

  await page.keyboard.press('Escape');
  await expect(tooltip).toBeHidden();
  await expect(refresh).not.toHaveAttribute('aria-describedby');
});

test('perks in the item popup are named', async ({ page }) => {
  await page.getByTitle(`${malfeasance.name}\nHand Cannon`).click();
  await expect(
    page.getByRole('dialog').getByRole('img', { name: 'Explosive Shadow' }).first(),
  ).toBeVisible();
});
