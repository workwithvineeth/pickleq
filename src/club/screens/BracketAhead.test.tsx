import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { DivisionBody } from './Tournament';
import type { ClubMatch, Division, Entry } from '../types';

// Vineeth, 1 Dec: "quarter 1 finished, why weren't their names shown after the match?" The semi-final isn't made until
// both quarter-finals finish, so the bracket now shows the rounds ahead with whoever is already through.
it('a finished quarter-final puts its winner straight into the semi-final and final boxes', () => {
  const fmt = { pointsTo: 11, bestOf: 1, golden: false };
  const division = { id: 'd', tournamentId: 't', clubId: 'c', name: 'Open Singles', kind: 'singles', format: fmt, koFormat: fmt, pools: 4, advance: 2, sort: 0, rules: {} } as unknown as Division;
  const names = ['Asha', 'Bela', 'Chitra', 'Devi', 'Esha', 'Farah', 'Gita', 'Hema'];
  const entries: Entry[] = names.map((n) => ({ id: n, divisionId: 'd', clubId: 'c', playerIds: [n], status: 'active' }) as Entry);
  const qf = (pos: number, done: boolean): ClubMatch => ({
    id: `q${pos}`, clubId: 'c', tournamentId: 't', divisionId: 'd', stage: 'qf', round: 1, bracketPos: pos, slot: 0, court: pos + 1,
    entryA: names[pos * 2], entryB: names[pos * 2 + 1], sideA: [names[pos * 2]], sideB: [names[pos * 2 + 1]], format: fmt,
    games: done ? [{ a: 11, b: 6 }] : [], status: done ? 'done' : 'scheduled', winner: done ? 'A' : undefined, updatedAt: '',
  } as unknown as ClubMatch);
  const d = { divisions: [division], entries, matches: [qf(0, true), qf(1, false), qf(2, false), qf(3, false)], tournament: { startTime: '08:00', slotMinutes: 20 } };
  render(<DivisionBody d={d} divisionId="d" view="knockouts" label={(x) => x?.id ?? ''} />);
  expect(screen.getByRole('group', { name: 'Semi-final 1: Asha v Winner of Chitra v Devi' })).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Semi-final 2: Winner of Esha v Farah v Winner of Gita v Hema' })).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Final: Winner of Semi-final 1 v Winner of Semi-final 2' })).toBeInTheDocument();
});
