import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ClubMatch, Division, Entry } from '../types';
import { crossPoolOrder, type StandingRow } from '../domain/engine';
import { DivisionBody, KnockoutPlan, formatWords } from './Tournament';

const div = (pools: number, advance: number): Division => ({
  id: 'd', tournamentId: 't', clubId: 'c', name: 'Open', kind: 'singles', pools, advance, sort: 0,
  format: { bestOf: 1, pointsTo: 11, golden: false, scoring: 'sideout' } as Division['format'],
  koFormat: { bestOf: 1, pointsTo: 11, golden: false, scoring: 'sideout' } as Division['format'],
  stageFormats: { sf: { bestOf: 1, pointsTo: 15, golden: false, scoring: 'sideout' } as Division['format'], final: { bestOf: 1, pointsTo: 15, golden: false, scoring: 'sideout' } as Division['format'] },
});

describe('KnockoutPlan', () => {
  it('shows the 4-pool crossover, later rounds and each round format before the groups finish', () => {
    render(<KnockoutPlan division={div(4, 2)} pools={[1, 2, 3, 4]} />);
    for (const g of ['A1 v D2', 'B1 v C2', 'C1 v B2', 'D1 v A2', 'Winner QF1 v Winner QF4', 'Winner QF2 v Winner QF3', 'Winner SF1 v Winner SF2']) expect(screen.getByText(g)).toBeInTheDocument();
    expect(screen.getAllByText('One game to 11, win by 2')).toHaveLength(1);
    expect(screen.getAllByText('One game to 15, win by 2')).toHaveLength(2);
    expect(screen.getByText(/Top 2 from each pool go through/)).toBeInTheDocument();
  });
  it('shows the 2-pool top-4 chart', () => {
    render(<KnockoutPlan division={div(2, 4)} pools={[1, 2]} />);
    for (const g of ['A1 v B4', 'A4 v B1', 'A2 v B3', 'A3 v B2', 'Winner QF1 v Winner QF4', 'Winner QF2 v Winner QF3']) expect(screen.getByText(g)).toBeInTheDocument();
    // Printed chart order: QF1 A1 v B4, QF2 A2 v B3, QF3 A3 v B2, QF4 A4 v B1.
    expect(screen.getAllByText(/^A\d v B\d$/).map((x) => x.textContent)).toEqual(['A1 v B4', 'A2 v B3', 'A3 v B2', 'A4 v B1']);
  });
  it('6 through (3 pools x 2): #1 and #2 wait in the semis, QF1 #3 v #6, QF2 #4 v #5', () => {
    render(<KnockoutPlan division={div(3, 2)} pools={[1, 2, 3]} />);
    for (const g of ['#3 v #6', '#4 v #5', '#1 v Winner QF2', '#2 v Winner QF1', 'Winner SF1 v Winner SF2']) expect(screen.getByText(g)).toBeInTheDocument();
    expect(screen.getByText(/#1 and #2 go straight to the semi-finals/)).toBeInTheDocument();
    expect(screen.getAllByText(/^#\d v #\d$/).map((x) => x.textContent)).toEqual(['#3 v #6', '#4 v #5']);
  });
  it('words the format', () => {
    expect(formatWords({ bestOf: 1, pointsTo: 11, golden: true })).toBe('One game to 11, golden point');
  });
  it('shows the full three-pool wildcard path before any results exist', () => {
    render(<KnockoutPlan division={{ ...div(3, 2), kind: 'doubles', extra: 2 }} pools={[1, 2, 3]} />);
    expect(screen.getByText(/Top 2 from each pool go through, plus the 2 best third-place teams: 8 qualifying teams/)).toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Extra qualification rules' })).toHaveTextContent('Most wins, then total points difference');
    for (const pairing of ['Seed 1 v Seed 8', 'Seed 2 v Seed 7', 'Seed 3 v Seed 6', 'Seed 4 v Seed 5', 'Winner QF1 v Winner QF4', 'Winner QF2 v Winner QF3', 'Winner SF1 v Winner SF2']) expect(screen.getByText(pairing)).toBeInTheDocument();
    expect(screen.getByText(/First-round opponents from the same pool may be swapped/)).toBeInTheDocument();
  });
  it('explains the normalized comparison when the groups are unequal', () => {
    render(<KnockoutPlan division={{ ...div(3, 2), extra: 2 }} pools={[1, 2, 3]} equalMatches={false} />);
    expect(screen.getByRole('note', { name: 'Extra qualification rules' })).toHaveTextContent('wins divided by matches played');
  });
  it('shows qualification and the whole knockout path on the published schedule', () => {
    const division = { ...div(3, 2), extra: 2 };
    const entries = Array.from({ length: 21 }, (_, i): Entry => ({ id: `e${i}`, divisionId: 'd', clubId: 'c', playerIds: [`p${i}`], pool: Math.floor(i / 7) + 1, seed: i + 1, status: 'active' }));
    const matches: ClubMatch[] = [{ id: 'm', clubId: 'c', updatedAt: '', divisionId: 'd', stage: 'pool', pool: 1, entryA: 'e0', entryB: 'e1', sideA: ['p0'], sideB: ['p1'], format: division.format, games: [], status: 'scheduled', slot: 0, court: 1 }];
    render(<DivisionBody d={{ tournament: { startTime: '17:00', slotMinutes: 15 }, divisions: [division], entries, matches }} divisionId="d" view="schedule" label={(e) => e?.id ?? ''} />);
    expect(screen.getByRole('region', { name: 'Qualification and knockout path' })).toHaveTextContent('Seed 1 v Seed 8');
    expect(screen.getByRole('region', { name: 'Qualification and knockout path' })).toHaveTextContent('Winner SF1 v Winner SF2');
    expect(screen.getByRole('table', { name: 'Schedule by court' })).toBeInTheDocument();
  });
  it('ranks equal-match third-place teams by wins before points difference', () => {
    const row = (entryId: string, wins: number, diff: number): StandingRow => ({ entryId, played: 6, wins, losses: 6 - wins, pointsFor: 50, pointsAgainst: 50 - diff, diff, rank: 3 });
    expect(crossPoolOrder([row('C', 3, 10), row('B', 3, 18), row('A', 4, 3)]).map((r) => r.entryId)).toEqual(['A', 'B', 'C']);
  });
});
