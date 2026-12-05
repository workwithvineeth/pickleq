import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { stagingStaticAnalytics } from '../scripts/stagingStaticAnalytics';

const temporary: string[] = [];
afterEach(() => { for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true }); });

it('uses the staging endpoint and key in copied public HTML while preserving the page and counter', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rallyq-static-'));
  temporary.push(dir);
  mkdirSync(join(dir, 'central-open'));
  writeFileSync(join(dir, 'central-open/index.html'), "<h1>Central Open</h1><script>fetch('https://bgaorexagktxxofdkbcm.supabase.co/rest/v1/rpc/log_page_visit',{headers:{apikey:'original-public-key'}})</script>");
  const hook = stagingStaticAnalytics('https://test-project.supabase.co', 'test-publishable-key').writeBundle as (options: { dir: string }) => void;
  hook({ dir });
  const result = readFileSync(join(dir, 'central-open/index.html'), 'utf8');
  expect(result).toContain('<h1>Central Open</h1>');
  expect(result).toContain('https://test-project.supabase.co/rest/v1/rpc/log_page_visit');
  expect(result).toContain("apikey:'test-publishable-key'");
  expect(result).not.toContain('bgaorexagktxxofdkbcm');
  expect(result).not.toContain('original-public-key');
});

it('refuses a production endpoint for staging analytics', () => {
  const hook = stagingStaticAnalytics('https://bgaorexagktxxofdkbcm.supabase.co', 'key').writeBundle as (options: { dir: string }) => void;
  expect(() => hook({ dir: '.' })).toThrow('separate staging analytics');
});
