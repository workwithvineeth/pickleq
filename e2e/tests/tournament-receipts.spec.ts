import { expect, test } from '@playwright/test';

test('a visitor finds the original card and saves an Instagram Story without an account', async ({ page }) => {
  await page.goto('#/receipts');
  await expect(page.getByRole('heading', { name: 'Tournament Receipts', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Find your receipt', exact: true }).click();
  await expect(page).toHaveURL(/\/receipts\/central-november-open\//);
  await expect(page.locator('.pcard')).toHaveCount(42);
  await page.locator('.pcard').first().click();
  await expect(page.getByText('Your living player card', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Instagram Story', exact: true }).click();
  const save = page.getByRole('button', { name: 'Save story image', exact: true });
  await expect(save).toBeEnabled();
  await expect(page.locator('#story-preview')).toBeVisible();
  const download = page.waitForEvent('download');
  await save.click();
  expect((await download).suggestedFilename()).toMatch(/^rallyq-.*-instagram-story\.png$/);
  await page.getByRole('button', { name: 'Close Instagram Story', exact: true }).click();
});
