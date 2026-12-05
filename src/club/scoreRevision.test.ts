import { describe, expect, it } from 'vitest';
import { DemoBackend } from './demo';
import { isStaleScoreError, StaleScoreError, type ScorePatch } from './backend';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, v); },
  };
}

const live = (rallies: string, revision?: number): ScorePatch => {
  const a = [...rallies].filter((x) => x === 'A').length;
  return { games: [{ points: rallies, a, b: rallies.length - a, rallies, mode: 'rally' }], status: 'live', ...(revision !== undefined ? { revision } : {}) };
};

/** A demo tournament with a referee link for every court, the desk open, and one match to score. */
async function setup() {
  const b = new DemoBackend(memoryStorage());
  const clubId = await b.start('Robot');
  const t = (await b.clubBundle(clubId)).tournaments.find((x) => x.name === 'PQ Demo Open')!;
  await b.setEventPin(t.id, '4371');
  await b.setDeskPin(t.id, '583920');
  const [link] = await b.createScorerLinks(t.id, clubId, [null]);
  const { deskToken } = await b.tournamentAccess(t.id);
  const view = await b.scorerOpen(link.token, '4371');
  const m = view.matches.find((x) => x.status === 'scheduled')!;
  const ref = (patch: ScorePatch) => b.scorerSave(link.token, '4371', m.id, patch);
  const desk = (patch: ScorePatch) => b.deskSaveScore(deskToken, '583920', m.id, patch);
  const current = async () => (await b.scorerOpen(link.token, '4371')).matches.find((x) => x.id === m.id)!;
  return { b, m, ref, desk, current, deskToken };
}

describe('Score revisions in the demo (same rules as the server, 20261205120000)', () => {
  it('the referee list carries each match’s revision and every accepted save answers the next one', async () => {
    const { m, ref } = await setup();
    expect(m.revision).toBe(0);
    expect(await ref(live('A', 0))).toEqual({ revision: 1 });
    // Back-to-back taps chain on the answer: no false conflict.
    expect(await ref(live('AB', 1))).toEqual({ revision: 2 });
    expect(await ref(live('ABA', 2))).toEqual({ revision: 3 });
  });

  it('refuses a stale referee save after the desk changed the score, and keeps the desk’s score and rallies', async () => {
    const { ref, desk, current } = await setup();
    await ref(live('AA', 0));
    await desk(live('AB'));
    expect((await current()).revision).toBe(2);
    const err = await ref(live('AAA', 1)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StaleScoreError);
    expect(isStaleScoreError(err)).toBe(true);
    expect((err as StaleScoreError).message).toBe('The desk changed this score.');
    expect((err as StaleScoreError).current).toMatchObject({ revision: 2, status: 'live', games: [{ rallies: 'AB', a: 1, b: 1 }] });
    const now = await current();
    expect(now.games[0].rallies).toBe('AB');
    expect(now.revision).toBe(2);
    // A stale final result is refused too.
    await expect(ref({ games: [{ points: 'AAAAAAAAAAA', a: 11, b: 0 }], status: 'done', winner: 'A', revision: 1 })).rejects.toBeInstanceOf(StaleScoreError);
    expect((await current()).status).toBe('live');
    // After reloading, the referee carries on from the desk’s score.
    expect(await ref(live('ABA', 2))).toEqual({ revision: 3 });
  });

  it('the same score sent again (its answer was lost) is accepted without a new revision', async () => {
    const { ref } = await setup();
    await ref(live('A', 0));
    expect(await ref(live('A', 0))).toEqual({ revision: 1 });
  });

  it('an older pad that sends no revision is still accepted during rollout, and still bumps it', async () => {
    const { ref, desk, current } = await setup();
    await desk(live('B'));
    expect(await ref(live('BA'))).toEqual({ revision: 2 });
    expect((await current()).games[0].rallies).toBe('BA');
  });

  it('moving a match to another court doesn’t change its revision; a desk edit does', async () => {
    const { b, m, current, deskToken } = await setup();
    await b.deskPatchMatches(deskToken, '583920', [{ id: m.id, patch: { court: 2 } }]);
    expect((await current()).revision).toBe(0);
    await b.deskPatchMatches(deskToken, '583920', [{ id: m.id, patch: { games: live('A').games, status: 'live' } }]);
    expect((await current()).revision).toBe(1);
  });
});
