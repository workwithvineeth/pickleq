// Temporary diagnostic: does a referee link opened from Events show the PIN screen in iPhone Safari (WebKit)?
import { webkit, devices } from '@playwright/test';
const base = 'https://rallyq.in/';
const b = await webkit.launch();
const modes = ['goto', 'location.hash', 'link click', 'goto+popstate-only?'];
const tally = {};
for (const mode of modes.slice(0, 3)) {
  tally[mode] = 0;
  for (let i = 1; i <= 10; i++) {
    const ctx = await b.newContext({ ...devices['iPhone 14'], baseURL: base, serviceWorkers: 'block' });
    await ctx.addInitScript(() => { window.__ev = []; addEventListener('hashchange', () => window.__ev.push('hashchange')); addEventListener('popstate', () => window.__ev.push('popstate')); });
    const p = await ctx.newPage();
    await p.goto('#/events');
    if (mode === 'goto') await p.goto('#/court/diagtoken1234');
    else if (mode === 'location.hash') await p.evaluate(() => { location.hash = '#/court/diagtoken1234'; });
    else await p.evaluate(() => { const a = document.createElement('a'); a.href = '#/court/diagtoken1234'; a.textContent = 'x'; document.body.append(a); a.click(); });
    let ok = true;
    try { await p.getByLabel('PIN').waitFor({ timeout: 8000 }); } catch { ok = false; }
    if (ok) tally[mode]++;
    console.log(`${mode} ${i}: ${ok ? 'OK' : 'FAIL'} events=${JSON.stringify(await p.evaluate(() => window.__ev))} hash=${await p.evaluate(() => location.hash)}`);
    await ctx.close();
  }
}
console.log('OK counts out of 10', JSON.stringify(tally));
await b.close();
