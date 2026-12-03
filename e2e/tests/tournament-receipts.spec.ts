import { expect, test } from '@playwright/test';
import {readFile} from 'node:fs/promises';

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

test.describe('receipts in the installed app',()=>{
  test.use({serviceWorkers:'allow'});
  test('the active app cache preserves standalone card and Story documents',async({page,browserName})=>{
    // Playwright's worker support is Chromium-only; the shared Story download journey still runs on WebKit.
    test.skip(browserName!=='chromium','Playwright supports Service Workers only in Chromium.');
    await page.goto('#/receipts');
    await expect(page.getByRole('heading',{name:'Tournament Receipts',exact:true})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),{timeout:30000}).toBe(true);
    await page.goto('receipts/central-november-open/?embed=card#akash-dhingra');
    await expect(page.getByText('Your living player card',{exact:true})).toBeVisible();
    await expect(page.locator('.pcard')).toHaveCount(0);
    await page.getByRole('button',{name:'Instagram Story',exact:true}).click();
    const save=page.getByRole('button',{name:'Save story image',exact:true});
    await expect(save).toBeEnabled();
    const download=page.waitForEvent('download');await save.click();
    const bytes=await readFile((await (await download).path())!);
    expect([...bytes.subarray(0,8)]).toEqual([137,80,78,71,13,10,26,10]);
    expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([1080,1920]);
  });
});
