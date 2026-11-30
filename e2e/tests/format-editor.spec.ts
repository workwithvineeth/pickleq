import { expect, test, type Page } from '@playwright/test';

async function openDemo(page: Page) {
  await page.route('https://*.supabase.co/**', (route) => route.fulfill({ json: false }));
  await page.goto('#/demo');
  await page.getByLabel('Your name in the demo').fill('Robot');
  await page.getByRole('button', { name: 'Open PQ Demo Club' }).click();
  await expect(page.getByRole('heading', { name: 'PQ Demo Club' })).toBeVisible();
}

const selectPoints = (page: Page, label: string, points: string) =>
  page.getByRole('group', { name: `${label} games to`, exact: true }).getByRole('button', { name: points, exact: true }).click();

test('format editor changes the draw defaults and an unplayed semi-final on a 320 px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await openDemo(page);

  await page.getByRole('button', { name: /PQ Demo Night/ }).click();
  const beforeDraw = page.getByRole('region', { name: 'Men’s Doubles 3.5 formats' });
  await beforeDraw.getByRole('button', { name: 'Edit Men’s Doubles 3.5 formats' }).click();
  await selectPoints(page, 'Men’s Doubles 3.5 knockout', '21');
  await beforeDraw.getByRole('button', { name: 'Save formats' }).click();
  await expect(beforeDraw.getByText(/Knockouts.*to 21/)).toBeVisible();
  await page.reload();
  await expect(beforeDraw.getByText(/Knockouts.*to 21/)).toBeVisible();

  // Use the sample Open Doubles bracket, with the group scores cleared to exercise the first rally.
  const { eventId, groupId, semiId } = await page.evaluate(() => {
    const key = 'pq-club-demo-v1';
    const state = JSON.parse(localStorage.getItem(key) ?? '{}');
    const event = state.tournaments.find((t: { name: string }) => t.name === 'PQ Demo Open');
    const division = state.divisions.find((d: { tournamentId: string; name: string }) => d.tournamentId === event.id && d.name === 'Open Doubles');
    const groups = state.matches.filter((m: { divisionId: string; stage: string }) => m.divisionId === division.id && m.stage === 'pool');
    const semi = state.matches.find((m: { divisionId: string; stage: string }) => m.divisionId === division.id && m.stage === 'sf');
    for (const group of groups) Object.assign(group, { status: 'scheduled', games: [], winner: undefined });
    localStorage.setItem(key, JSON.stringify(state));
    return { eventId: event.id, groupId: groups[0].id, semiId: semi.id };
  });
  await page.goto(`?format-robot=1#/club-tournament/${eventId}`);
  const doubles = page.getByRole('region', { name: 'Open Doubles formats' });
  await expect(doubles.getByText('Locked: this round has started')).toHaveCount(1); // Only the quarter-finals.

  await page.goto(`#/club-score/${groupId}`);
  await page.getByRole('button', { name: 'Rally scoring' }).click();
  await page.getByRole('button', { name: /^Point to / }).first().click();
  await expect.poll(() => page.evaluate((id) => {
    const state = JSON.parse(localStorage.getItem('pq-club-demo-v1') ?? '{}');
    return state.matches.find((m: { id: string }) => m.id === id)?.status;
  }, groupId)).toBe('live');

  await page.goto(`#/club-tournament/${eventId}`);
  await expect(doubles.getByText(/Group matches.*Locked: this round has started/)).toBeVisible();
  await doubles.getByRole('button', { name: 'Edit Open Doubles formats' }).click();
  await doubles.getByText('Knockout default', { exact: true }).click();
  await doubles.getByText('Each knockout round', { exact: true }).click();
  await doubles.getByText('Semi-finals', { exact: true }).click();
  await selectPoints(page, 'Open Doubles Semi-finals', '15');
  await doubles.getByRole('group', { name: 'Open Doubles Semi-finals games per match' }).getByRole('button', { name: 'One game' }).click();
  await expect(doubles.getByText(/2 matches will update/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const selected = doubles.getByRole('group', { name: 'Open Doubles Semi-finals games to' }).getByRole('button', { name: '15' });
  await expect(selected).toHaveCSS('background-color', 'rgb(122, 31, 43)');
  expect((await selected.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  const screenshots = process.env.PQ_FORMAT_SCREENSHOTS;
  if (screenshots) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 1150 : 1040 });
      await doubles.getByRole('button', { name: 'Save formats' }).evaluate((button) => button.scrollIntoView({ block: 'end' }));
      await page.screenshot({ path: `${screenshots}/format-editor-${width}.png`, scale: 'css', animations: 'disabled' });
    }
    await page.setViewportSize({ width: 320, height: 760 });
  }

  await doubles.getByRole('button', { name: 'Save formats' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Open Doubles formats saved. 2 matches updated.' })).toBeVisible();
  await page.goto(`#/club-score/${semiId}`);
  await expect(page.getByText(/Game 1 · .*to 15/)).toBeVisible();
});
