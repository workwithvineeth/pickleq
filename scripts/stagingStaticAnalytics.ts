import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/** Static HTML is copied verbatim, so its counter also needs the staging environment before precaching. */
export function stagingStaticAnalytics(url: string, key: string): Plugin {
  return {
    name: 'staging-static-analytics', apply: 'build',
    writeBundle(options) {
      if (!url || !key || !options.dir || new URL(url).hostname === 'bgaorexagktxxofdkbcm.supabase.co') throw new Error('A separate staging analytics configuration is required');
      const file = resolve(options.dir, 'central-open/index.html');
      const html = readFileSync(file, 'utf8');
      const configured = html.replace(/fetch\('https:\/\/[^']+\/rest\/v1\/rpc\/log_page_visit',/, `fetch('${url.replace(/\/$/, '')}/rest/v1/rpc/log_page_visit',`)
        .replace(/apikey:'[^']+'/, `apikey:'${key}'`);
      if (!configured.includes(`${url.replace(/\/$/, '')}/rest/v1/rpc/log_page_visit`)) throw new Error('Static analytics endpoint was not configured');
      writeFileSync(file, configured);
    },
  };
}
