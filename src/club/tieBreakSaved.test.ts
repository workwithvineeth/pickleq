import { describe, expect, it } from 'vitest';
import { buildTournamentRows, type NewDivisionInput } from './plan';
import { applyChoice } from './registration';
import { formatJson } from './server';
import type { ClubPlayer, Division } from './types';

// RQ-02 round 2 (1 Dec 2026): an event set to "Points difference" showed head-to-head rules after the draw. The choice was
// dropped when the tournament was created and again at the draw, so every event fell back to head-to-head.
let n = 0;
const id = () => `id-${++n}`;
const fmt = { pointsTo: 11 as const, bestOf: 1 as const, scoring: 'sideout' as const, golden: false };

describe('the pool tie-break choice is kept', () => {
  it('when a tournament is created, and in what is saved to the server', () => {
    const players = Array.from({ length: 8 }, (_, i): ClubPlayer => ({ id: `p${i}`, clubId: 'c', name: `Player ${i}`, share: {} }));
    const div: NewDivisionInput = { name: 'Open Singles', kind: 'singles', format: fmt, koFormat: fmt, pools: 2, advance: 2, entries: players.map((p) => [p.id]), tieBreak: 'diff' };
    const rows = buildTournamentRows({ clubId: 'c', name: 'Test Open', startDate: '2026-12-05', startTime: '17:00', courts: 2, slotMinutes: 15, divisions: [div] }, new Map(players.map((p) => [p.id, p])), id);
    expect(rows.divisions[0].tieBreak).toBe('diff');
    expect(formatJson(rows.divisions[0]).tieBreak).toBe('diff');
  });

  it('at the draw: the choice made there wins, otherwise the event keeps its own', () => {
    const div = { id: 'd', tournamentId: 't', clubId: 'c', name: 'Open Doubles', kind: 'doubles', format: fmt, koFormat: fmt, pools: 1, advance: 0, sort: 0, rules: {}, tieBreak: 'h2h' } as Division;
    expect(applyChoice(div, { divisionId: 'd', pools: 2, advance: 2, tieBreak: 'diff' }).tieBreak).toBe('diff');
    expect(applyChoice(div, { divisionId: 'd', pools: 2, advance: 2 }).tieBreak).toBe('h2h');
    expect(applyChoice(div, { divisionId: 'd', pools: 1, advance: 0, shape: 'ko', tieBreak: 'diff' }).tieBreak).toBeUndefined();
  });
});
