import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoBackend } from './demo';
import { formatFor, diffFirst } from './domain/engine';
import { editableFormat } from './formatEditor';
import { divisionToDraft, draftToDivision } from './screens/Formats';
import type { ClubMatch } from './types';

async function fixture() {
  const backend = new DemoBackend();
  const club = await backend.start('Robot');
  const format = { pointsTo: 11, bestOf: 1, golden: false, scoring: 'sideout' } as const;
  const id = await backend.createTournament({
    clubId: club, name: 'Format Cup', startDate: '2099-01-01', startTime: '08:00', courts: 2, slotMinutes: 20,
    entryMode: 'registration', divisions: [{ name: 'Open', kind: 'singles', format, koFormat: format, pools: 2, advance: 2, entries: [] }],
  });
  const bundle = () => backend.tournamentBundle(id);
  const [division] = (await bundle()).divisions;
  const add = async (id: string, stage: ClubMatch['stage'], status: ClubMatch['status'] = 'scheduled', games: ClubMatch['games'] = []) => {
    await backend.addMatches([{ id, stage, status, divisionId: division.id, tournamentId: division.tournamentId, clubId: club, sideA: [], sideB: [], format, games }]);
  };
  const change = (patch: Partial<ReturnType<typeof editableFormat>>, override = false) =>
    backend.setDivisionFormat(division.id, { ...editableFormat(division), ...patch }, override);
  return { backend, division, change, add, bundle, format };
}

describe('demo format editor', () => {
  beforeEach(() => localStorage.clear());

  it('updates staff formats and tie-breaks before the draw, preserving the settings through the draw controls', async () => {
    const { backend, division, change, add, bundle, format } = await fixture();
    vi.spyOn(backend, 'isPlatformAdmin').mockResolvedValue(false);
    await add('p1', 'pool');
    const pool = { ...format, pointsTo: 15 as const };
    const ko = { ...format, scoring: 'rally' as const };
    const final = { ...format, pointsTo: 21 as const, golden: true };
    expect(await change({ format: pool, koFormat: ko, stageFormats: { final }, tieBreak: 'diff' }))
      .toEqual({ updated_matches: 1, locked_stages: [] });
    expect((await bundle()).matches[0].format).toEqual(pool);
    expect(diffFirst(division.id)).toBe(true);
    const drawn = draftToDivision(divisionToDraft(division));
    expect(drawn.koFormat).toEqual(ko);
    expect(formatFor(drawn, 'final')).toEqual(final);
    expect(JSON.parse(localStorage.getItem('pq-club-demo-v1') ?? '{}').formatChanges)
      .toEqual([expect.objectContaining({ divisionId: division.id, before: expect.objectContaining({ format }), after: expect.objectContaining({ format: pool }) })]);
  });

  it('protects started matches, only lets an admin override, and updates an unlocked semi-final', async () => {
    const { backend, change, add, bundle, format } = await fixture();
    const admin = vi.spyOn(backend, 'isPlatformAdmin').mockResolvedValue(false);
    await add('scheduled', 'pool');
    await add('done', 'pool', 'done');
    await add('live', 'pool', 'live');
    await add('rally', 'pool', 'scheduled', [{ points: '', a: 0, b: 0, rallies: 'B' }]);
    await add('void', 'pool', 'void');
    await add('sf', 'sf');
    const next = { ...format, pointsTo: 21 as const };
    await expect(change({ format: next })).rejects.toThrow('Locked: this round has started');
    await expect(change({ format: next }, true)).rejects.toThrow('Only RallyQ admins');
    await expect(change({ tieBreak: 'diff' })).rejects.toThrow('knockouts have been drawn');
    expect(await change({ stageFormats: { sf: next } })).toEqual({ updated_matches: 1, locked_stages: ['pool', 'tieBreak'] });
    admin.mockResolvedValue(true);
    expect(await change({ format: next }, true)).toMatchObject({ updated_matches: 1 });
    const matches = (await bundle()).matches;
    expect(matches.filter((m) => m.format.pointsTo === 21).map((m) => m.id)).toEqual(['scheduled', 'sf']);
  });

  it('rejects malformed formats and a signed-out caller', async () => {
    const { backend, change, format } = await fixture();
    await expect(change({ format: { ...format, golden: undefined } })).rejects.toThrow('Choose a valid match format');
    await backend.signOut();
    await expect(change({ format })).rejects.toThrow('Only the organiser');
  });
});
