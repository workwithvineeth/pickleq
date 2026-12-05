/* eslint-disable @typescript-eslint/no-explicit-any */
// Parity check (local only): the server's first knockout round (migration 20261205100000) against plan.ts knockoutMatchesToAdd
// on random pool results, ties included. Needs the local database (bash scripts/local-db/reset.sh), then:
// PQ_PARITY=1 npx vitest run --dir scripts/parity   (PN = number of random events, PSEED = random seed)
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { knockoutMatchesToAdd } from '../../src/club/plan';
import { noteTieBreaks } from '../../src/club/domain/engine';
import type { ClubMatch, ClubTournament, Division, Entry } from '../../src/club/types';

type Format = Division['format'];

let seed = Number(process.env.PSEED ?? 1);
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const q = (s: string) => `'${s}'`;
const psql = (sql: string) => execFileSync('psql', ['-h', '/tmp', '-p', '54322', '-U', 'postgres', '-Atq', '-v', 'ON_ERROR_STOP=1'], { input: sql }).toString();

function scenario(i: number) {
  const pools = pick([2, 3, 3, 3, 4]);
  const sizes = Array.from({ length: pools }, () => pick([3, 4, 4, 5, 6]));
  const advance = pick([1, 2, 2]);
  const base = pools * advance;
  const extras = [0, 1, 2, 3, 4, 6].filter((x) => [2, 4, 8, 16].includes(base + x) && x <= pools);
  const extra = extras.length ? pick(extras) : 0;
  const tieBreak = pick(['diff', 'h2h', undefined]);
  const club = randomUUID(), t = randomUUID(), div = randomUUID();
  const courts = pick([1, 2, 3, 4]);
  const pf: Format = { pointsTo: 11, bestOf: 1, scoring: 'sideout' } as Format;
  const fmt = { pool: pf, ko: pf, ...(extra ? { extra } : {}), ...(tieBreak ? { tieBreak } : {}), stages: { qf: { pointsTo: 15, bestOf: 1 } } };
  let sql = `begin;\ninsert into public.clubs (id, name) values (${q(club)}, 'Parity ${i}');\n`;
  sql += `insert into public.tournaments (id, club_id, name, start_date, courts, approval) values (${q(t)}, ${q(club)}, 'Parity Cup', '2026-12-05', ${courts}, 'approved');\n`;
  sql += `insert into public.divisions (id, tournament_id, club_id, name, kind, format, pools, advance) values (${q(div)}, ${q(t)}, ${q(club)}, 'Open Doubles', 'doubles', ${q(JSON.stringify(fmt))}, ${pools}, ${advance});\n`;
  const entries: string[][] = [];
  let s = 1;
  sizes.forEach((n, p) => { const list: string[] = []; for (let k = 0; k < n; k++) { const id = randomUUID(); list.push(id);
    sql += `insert into public.entries (id, division_id, club_id, player_ids, seed, pool) values (${q(id)}, ${q(div)}, ${q(club)}, array[${q(randomUUID())}, ${q(randomUUID())}]::uuid[], ${s++}, ${p + 1});\n`; } entries.push(list); });
  const ids: string[] = []; let slot = 0, court = 0;
  entries.forEach((list, p) => { for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    const id = randomUUID(); ids.push(id);
    const lose = pick([3, 5, 9, 9, 7]); const aw = rnd() < 0.5;
    const g = aw ? { a: 11, b: lose } : { a: lose, b: 11 };
    court++; if (court > courts) { court = 1; slot++; }
    sql += `insert into public.club_matches (id, club_id, tournament_id, division_id, stage, pool, round, slot, court, entry_a, entry_b, side_a, side_b, format, games, status, winner)
      select ${q(id)}, ${q(club)}, ${q(t)}, ${q(div)}, 'pool', ${p + 1}, 1, ${slot}, ${court}, ${q(list[a])}, ${q(list[b])}, ea.player_ids, eb.player_ids, ${q(JSON.stringify(pf))}, ${q(JSON.stringify([g]))}, 'scheduled', ${q(aw ? 'A' : 'B')}
      from public.entries ea, public.entries eb where ea.id = ${q(list[a])} and eb.id = ${q(list[b])};\n`;
  } });
  for (const id of [...ids].sort(() => rnd() - 0.5)) sql += `update public.club_matches set status = 'done' where id = ${q(id)};\n`;
  sql += `select (json_build_object('t', (select row_to_json(x) from public.tournaments x where id = ${q(t)}), 'd', (select row_to_json(x) from public.divisions x where id = ${q(div)}),
    'e', (select json_agg(x) from public.entries x where division_id = ${q(div)}), 'm', (select json_agg(x) from public.club_matches x where division_id = ${q(div)})))::jsonb::text;\nrollback;\n`;
  return JSON.parse(psql(sql).trim().split('\n').filter((l) => l.startsWith('{')).pop() as string);
}

test.skipIf(!process.env.PQ_PARITY)('server first knockout round matches the app', () => {
  const N = Number(process.env.PN ?? 200);
  let compared = 0;
  for (let i = 0; i < N; i++) {
    const r = scenario(i);
    const f = r.d.format;
    const d: Division = { id: r.d.id, tournamentId: r.d.tournament_id, clubId: r.d.club_id, name: 'D', kind: 'doubles', format: f.pool, koFormat: f.ko, pools: r.d.pools, advance: r.d.advance, sort: 0,
      ...(f.extra ? { extra: f.extra } : {}), ...(f.stages ? { stageFormats: f.stages } : {}), ...(f.tieBreak ? { tieBreak: f.tieBreak } : {}) } as Division;
    noteTieBreaks([d]);
    const t = { id: r.t.id, clubId: r.t.club_id, startDate: r.t.start_date, courts: r.t.courts } as ClubTournament;
    const entries: Entry[] = r.e.map((e: any) => ({ id: e.id, divisionId: e.division_id, clubId: e.club_id, playerIds: e.player_ids, seed: e.seed, pool: e.pool, status: 'active' }));
    const all: ClubMatch[] = r.m.map((m: any) => ({ id: m.id, clubId: m.club_id, tournamentId: m.tournament_id, divisionId: m.division_id, stage: m.stage, pool: m.pool ?? undefined, round: m.round ?? undefined,
      bracketPos: m.bracket_pos ?? undefined, slot: m.slot ?? undefined, court: m.court ?? undefined, entryA: m.entry_a, entryB: m.entry_b, sideA: m.side_a, sideB: m.side_b, format: m.format, games: m.games, status: m.status, winner: m.winner ?? undefined }));
    const pool = all.filter((m) => m.stage === 'pool');
    const server = all.filter((m) => m.stage !== 'pool').sort((a, b) => (a.bracketPos ?? 0) - (b.bracketPos ?? 0));
    const app = knockoutMatchesToAdd(t, [d], entries, pool, () => randomUUID());
    const shape = (m: any) => `${m.stage} r${m.round} p${m.bracketPos} ${m.entryA}-${m.entryB} s${m.slot} c${m.court} f${m.format.pointsTo}`;
    expect(server.map(shape), `scenario ${i}: pools ${d.pools} adv ${d.advance} extra ${d.extra} tb ${d.tieBreak}`).toEqual(app.map(shape));
    if (app.length) compared++;
  }
  console.log(`compared ${compared} of ${N} with knockouts`);
}, 600000);
