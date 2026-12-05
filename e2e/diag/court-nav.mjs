// Temporary diagnostic: referee link opened right after Events loads, iPhone Safari (WebKit). Live site vs this branch's build.
import { webkit, devices } from '@playwright/test';
const b = await webkit.launch();
const tally = {};
for (const [name, base] of [['live rallyq.in (before)', 'https://rallyq.in/'], ['this branch (after)', 'http://localhost:4173/']]) {
  tally[name] = 0;
  for (let i = 1; i <= 20; i++) {
    const ctx = await b.newContext({ ...devices['iPhone 14'], baseURL: base, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    await p.goto('#/events');
    await p.goto('#/court/diagtoken1234');
    let ok = true;
    try { await p.getByLabel('PIN').waitFor({ timeout: 8000 }); } catch { ok = false; }
    if (ok) tally[name]++;
    await ctx.close();
  }
  console.log(`${name}: PIN screen shown ${tally[name]} of 20`);
}
await b.close();
