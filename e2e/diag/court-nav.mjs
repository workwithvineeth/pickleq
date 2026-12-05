// Temporary diagnostic: why does the screen stay on Events after the hash changes (WebKit)?
import { webkit, devices } from '@playwright/test';
const base = 'https://rallyq.in/';
const b = await webkit.launch();
const tally = {};
for (const mode of ['instrumented', 'no view transitions']) {
  tally[mode] = 0;
  for (let i = 1; i <= 10; i++) {
    const ctx = await b.newContext({ ...devices['iPhone 14'], baseURL: base, serviceWorkers: 'block' });
    if (mode === 'no view transitions') await ctx.addInitScript(() => { delete Document.prototype.startViewTransition; });
    await ctx.addInitScript(() => {
      window.__ev = [];
      const log = (s) => window.__ev.push(`${Math.round(performance.now())} ${s}`);
      addEventListener('hashchange', () => log('hashchange'));
      const orig = Document.prototype.startViewTransition;
      if (orig) Document.prototype.startViewTransition = function (cb) {
        log('svt called');
        const vt = orig.call(this, () => { log('svt cb start'); try { const r = cb(); log('svt cb done'); return r; } catch (e) { log('svt cb THREW ' + e); throw e; } });
        vt.updateCallbackDone.then(() => log('updateCallbackDone'), (e) => log('updateCallbackDone REJECT ' + e));
        vt.finished.then(() => log('finished'), (e) => log('finished REJECT ' + e));
        return vt;
      };
      const ce = console.error; console.error = (...a) => { log('console.error ' + String(a[0]).slice(0, 200)); ce.apply(console, a); };
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('  pageerror', e.message));
    await p.goto('#/events');
    await p.evaluate(() => window.__ev.push(`${Math.round(performance.now())} --- jump`));
    await p.goto('#/court/diagtoken1234');
    let ok = true;
    try { await p.getByLabel('PIN').waitFor({ timeout: 8000 }); } catch { ok = false; }
    if (ok) tally[mode]++;
    console.log(`${mode} ${i}: ${ok ? 'OK' : 'FAIL'}`);
    if (!ok || i <= 2) console.log('   ' + (await p.evaluate(() => window.__ev)).join(' | '));
    await ctx.close();
  }
}
console.log('OK counts out of 10', JSON.stringify(tally));
await b.close();
