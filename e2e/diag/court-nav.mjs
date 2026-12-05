// Temporary diagnostic: does a referee link opened from Events show the PIN screen in iPhone Safari (WebKit)?
import { webkit, devices } from '@playwright/test';
const base = 'https://paddleq.in/';
const b = await webkit.launch();
let fails = 0;
for (let i = 1; i <= 25; i++) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], baseURL: base, serviceWorkers: 'block',
    storageState: { cookies: [], origins: [{ origin: new URL(base).origin, localStorage: [{ name: 'pq-demo-robot', value: '1' }] }] } });
  const p = await ctx.newPage();
  const logs = [];
  p.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`.slice(0, 300)));
  p.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`.slice(0, 300)));
  p.on('framenavigated', (f) => { if (f === p.mainFrame()) logs.push(`nav: ${f.url()}`); });
  const t0 = Date.now();
  await p.goto('#/events');
  const tEvents = Date.now() - t0;
  await p.goto('#/court/diagtoken1234');
  try {
    await p.getByLabel('PIN').waitFor({ timeout: 15000 });
    console.log(`run ${i}: OK (events load ${tEvents} ms)`);
  } catch {
    fails++;
    console.log(`run ${i}: FAIL (events load ${tEvents} ms) url=${p.url()} hash=${await p.evaluate(() => location.hash)}`);
    console.log('  history.length', await p.evaluate(() => history.length), 'state', await p.evaluate(() => JSON.stringify(history.state)));
    console.log('  headings', JSON.stringify(await p.getByRole('heading').allInnerTexts()).slice(0, 400));
    console.log('  body', (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 600));
    console.log('  viewTransition?', await p.evaluate(() => typeof document.startViewTransition));
    for (const l of logs) console.log('  ' + l);
  }
  await ctx.close();
}
console.log(`FAILS ${fails}/25`);
await b.close();
