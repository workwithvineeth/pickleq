import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClubError, StaleScoreError, type CurrentScore, type ScorePatch, type ScoreSaved } from '../backend';
import { flushLinkUnsent, readStale, readUnsent, writeUnsent } from '../matchdaySafety';
import type { ClubGame } from '../types';
import { ScorePad } from './ScorePad';

const fmt = { bestOf: 1, pointsTo: 11, golden: false, scoring: 'rally' } as const;
const rally = (r: string): ClubGame => {
  const a = [...r].filter((x) => x === 'A').length;
  return { points: r, a, b: r.length - a, rallies: r, mode: 'rally' };
};

const sorted = (g: ClubGame[]) => JSON.stringify(g.map((x) => Object.fromEntries(Object.entries(x).sort())));

/** A club server holding one match, with the revision guard (same rules as scorer_save and the demo). */
function fakeServer(start: CurrentScore = { revision: 0, games: [], status: 'live' }) {
  let state: CurrentScore = start;
  const save = vi.fn(async (p: ScorePatch): Promise<ScoreSaved> => {
    if (p.revision !== undefined && p.revision !== state.revision) {
      if (sorted(p.games) === sorted(state.games) && p.status === state.status) return { revision: state.revision };
      throw new StaleScoreError('The desk changed this score.', { ...state });
    }
    // Stored like jsonb: keys come back in another order than the phone sent them.
    const stored = p.games.map((g) => Object.fromEntries(Object.entries(g).reverse()) as ClubGame);
    state = { revision: state.revision + 1, games: stored, status: p.status, winner: p.winner };
    return { revision: state.revision };
  });
  return {
    save,
    get state() { return state; },
    desk(games: ClubGame[]) { state = { ...state, revision: state.revision + 1, games }; },
  };
}

function pad(send: (p: ScorePatch) => Promise<ScoreSaved | void>, opts: { revision?: number; initialGames?: ClubGame[]; reload?: () => Promise<CurrentScore | null>; matchKey?: string } = {}) {
  const props = { matchKey: opts.matchKey ?? 'link:t:m1', format: fmt, nameA: 'Asha / Lata', nameB: 'Gita / Rekha', onFinished: () => undefined, canScore: true, send, reload: opts.reload };
  const r = render(<ScorePad {...props} initialGames={opts.initialGames ?? []} revision={opts.revision} />);
  return { rerender: (revision: number, initialGames: ClubGame[]) => r.rerender(<ScorePad {...props} initialGames={initialGames} revision={revision} />) };
}
const tapA = () => userEvent.setup().click(screen.getByRole('button', { name: 'Point to Asha / Lata' }));
const tapB = () => userEvent.setup().click(screen.getByRole('button', { name: 'Point to Gita / Rekha' }));

describe('referee pad: score revisions', () => {
  beforeEach(() => localStorage.clear());

  it('rapid taps chain on each answer’s revision and never clash with themselves', async () => {
    const server = fakeServer();
    let release: () => void = () => undefined;
    const send = vi.fn(async (p: ScorePatch) => {
      if (send.mock.calls.length === 1) await new Promise<void>((r) => { release = r; }); // the first save is slow
      return server.save(p);
    });
    pad(send, { revision: 0 });
    await tapA();
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await tapB(); await tapA(); // tapped while the first save is still out
    release();
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument());
    expect(send.mock.calls.map(([p]) => p.revision)).toEqual([0, 1]);
    expect(server.state).toMatchObject({ revision: 2, games: [rally('ABA')] });
    expect(screen.queryByText('The desk changed this score')).toBeNull();
    // And the next tap builds on revision 2.
    await tapA();
    await waitFor(() => expect(server.state.revision).toBe(3));
  });

  it('after the desk changes the score, the next tap is refused, the referee is told and the desk’s score loads', async () => {
    const server = fakeServer();
    const reload = vi.fn(async () => ({ ...server.state }));
    pad(server.save, { revision: 0, reload });
    await tapA(); await tapA();
    await waitFor(() => expect(server.state.revision).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument());
    server.desk([rally('AB')]); // the desk corrects it: one rally went to Gita / Rekha
    await tapA(); // the pad still shows 2–0 and makes it 3–0
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The desk changed this score');
    expect(alert).toHaveTextContent('Now showing the desk’s score: 1–1');
    expect(alert).toHaveTextContent('This phone had 3–0. It was not sent.');
    expect(reload).toHaveBeenCalledTimes(1);
    // The desk's score and rallies are untouched, and nothing stale is waiting to be sent or retried.
    expect(server.state.games).toEqual([rally('AB')]);
    expect(readUnsent()).toEqual({});
    expect(screen.getByRole('button', { name: 'Point to Asha / Lata' })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Point to Gita / Rekha' })).toHaveTextContent('1');
    const calls = server.save.mock.calls.length;
    await new Promise((r) => setTimeout(r, 800));
    expect(server.save.mock.calls.length).toBe(calls);
    // The referee carries on from the desk's score.
    await tapA();
    await waitFor(() => expect(server.state.games).toEqual([rally('ABA')]));
    expect(screen.queryByText('The desk changed this score')).toBeNull();
  });

  it('falls back to the score sent back with the refusal when the reload fails', async () => {
    const server = fakeServer();
    pad(server.save, { revision: 0, reload: async () => { throw new ClubError('No connection to the club server.'); } });
    server.desk([rally('BB')]);
    await tapA();
    expect(await screen.findByRole('alert')).toHaveTextContent('Now showing the desk’s score: 0–2');
    await tapA();
    await waitFor(() => expect(server.state.games).toEqual([rally('BBA')]));
  });

  it('a save that landed but whose answer was lost is not mistaken for a desk change', async () => {
    const server = fakeServer();
    let lose = true;
    const send = vi.fn(async (p: ScorePatch) => {
      const r = await server.save(p);
      if (lose) { lose = false; throw new Error('Failed to fetch'); } // it reached the server; the answer didn't come back
      return r;
    });
    pad(send, { revision: 0 });
    await tapA();
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await tapA(); // still based on revision 0 as far as the pad knows
    await waitFor(() => expect(server.state.games).toEqual([rally('AA')]));
    expect(screen.queryByText('The desk changed this score')).toBeNull();
  });

  it('a newer revision from the server (a refreshed list or live push) is taken over when nothing is waiting', async () => {
    const server = fakeServer();
    const { rerender } = pad(server.save, { revision: 0 });
    server.desk([rally('B')]);
    rerender(server.state.revision, server.state.games);
    expect(screen.getByRole('button', { name: 'Point to Gita / Rekha' })).toHaveTextContent('1');
    await tapA();
    await waitFor(() => expect(server.state.games).toEqual([rally('BA')]));
    expect(screen.queryByText('The desk changed this score')).toBeNull();
  });

  it('older revisions arriving late never roll the pad back', async () => {
    const server = fakeServer();
    const { rerender } = pad(server.save, { revision: 0 });
    await tapA();
    await waitFor(() => expect(server.state.revision).toBe(1));
    await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument());
    rerender(0, []);
    expect(screen.getByRole('button', { name: 'Point to Asha / Lata' })).toHaveTextContent('1');
  });
});

describe('scores kept offline on the court phone', () => {
  beforeEach(() => localStorage.clear());

  it('a queued score is never sent over a desk edit; the pad says so when it opens', async () => {
    const server = fakeServer();
    writeUnsent({ 'link:t:m1': { games: [rally('AAA')], status: 'live', revision: 0 } });
    server.desk([rally('AB')]);
    const r = await flushLinkUnsent('t', (_id, p) => server.save(p));
    expect(r).toEqual({ sent: 0, blocked: 0, offline: false, stale: 1 });
    expect(server.state.games).toEqual([rally('AB')]);
    expect(readUnsent()).toEqual({});
    expect(readStale()['link:t:m1']).toMatchObject({ reason: 'The desk changed this score.', refused: { games: [rally('AAA')] } });
    // The referee opens the match from the refreshed list.
    pad(server.save, { revision: server.state.revision, initialGames: server.state.games });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The desk changed this score');
    expect(alert).toHaveTextContent('This phone had 3–0. It was not sent.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(readStale()).toEqual({});
  });

  it('a queued score based on the current revision is sent, and a newer one builds on its answer', async () => {
    const server = fakeServer({ revision: 4, games: [rally('A')], status: 'live' });
    writeUnsent({ 'link:t:m1': { games: [rally('AB')], status: 'live', revision: 4 } });
    expect(await flushLinkUnsent('t', (_id, p) => server.save(p))).toEqual({ sent: 1, blocked: 0, offline: false, stale: 0 });
    expect(server.state).toMatchObject({ revision: 5, games: [rally('AB')] });
  });

  it('an older pad’s queued score (no revision) is still sent during rollout', async () => {
    const server = fakeServer({ revision: 2, games: [rally('B')], status: 'live' });
    writeUnsent({ 'link:t:m1': { games: [rally('BA')], status: 'live' } });
    expect(await flushLinkUnsent('t', (_id, p) => server.save(p))).toMatchObject({ sent: 1, stale: 0 });
  });
});

describe('a final result based on an old score', () => {
  beforeEach(() => localStorage.clear());

  it('is refused, not kept as “no connection”, and the desk’s score shows', async () => {
    const near: CurrentScore = { revision: 7, games: [rally('AAAAAAAAAA')], status: 'live' };
    const server = fakeServer(near);
    pad(server.save, { revision: 7, initialGames: near.games, reload: async () => ({ ...server.state }) });
    server.desk([rally('AAAAAAAAAB')]); // the desk gave the last rally to Gita / Rekha: 9–1
    await tapA(); // the pad thinks this is 11–0
    // Either the tap's own save or the final result meets the refusal; both end on the desk's score.
    const confirm = screen.queryByRole('button', { name: 'Confirm final score' });
    if (confirm) await userEvent.setup().click(confirm);
    expect(await screen.findByText('The desk changed this score')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Point to Asha / Lata' })).toHaveTextContent('9'));
    expect(screen.queryByText(/No connection/)).toBeNull();
    expect(server.state).toMatchObject({ status: 'live', games: [rally('AAAAAAAAAB')] });
    expect(readUnsent()).toEqual({});
  });
});
