import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { ClubMatch, Division } from '../types';
import { FormatEditorCard } from './FormatEditorCard';

const format = { pointsTo: 11, bestOf: 1, golden: false, scoring: 'sideout' } as const;
const division: Division = {
  id: 'd', clubId: 'c', tournamentId: 't', name: 'Open Doubles', kind: 'doubles',
  format, koFormat: format, pools: 2, advance: 2, sort: 0,
};
const match = (id: string, stage: ClubMatch['stage'], status: ClubMatch['status']): ClubMatch => ({
  id, stage, status, divisionId: 'd', clubId: 'c', sideA: [], sideB: [], format, games: [], updatedAt: '',
});
const matches = [match('p1', 'pool', 'live'), match('p2', 'pool', 'scheduled'), match('s1', 'sf', 'scheduled'), match('s2', 'sf', 'scheduled')];

it('shows the lock to staff, lets them edit the semi-final, and previews the match count', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn(async () => ({ updated_matches: 2, locked_stages: [] }));
  render(<FormatEditorCard divisions={[division]} matches={matches} admin={false} onSave={onSave} onChanged={vi.fn()} />);
  expect(screen.getByText('Locked: this round has started')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Edit Open Doubles formats' }));
  const editor = within(screen.getByRole('group', { name: 'Edit Open Doubles formats' }));
  expect(editor.queryByRole('group', { name: 'Open Doubles group games to' })).toBeNull();
  expect(editor.queryByRole('button', { name: 'Override' })).toBeNull();
  await user.click(editor.getByText('Each knockout round'));
  await user.click(editor.getByText('Semi-finals', { exact: true }));
  await user.click(within(editor.getByRole('group', { name: 'Open Doubles Semi-finals games to' })).getByRole('button', { name: '15' }));
  expect(editor.getByText(/2 matches will update/)).toBeVisible();
  await user.click(editor.getByRole('button', { name: 'Save formats' }));
  expect(onSave).toHaveBeenCalledWith('d', expect.objectContaining({ stageFormats: { sf: { ...format, pointsTo: 15 } } }), false);
});

it('requires a separate confirmation before a RallyQ admin overrides a lock', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn(async () => ({ updated_matches: 1, locked_stages: [] }));
  render(<FormatEditorCard divisions={[division]} matches={matches} admin onSave={onSave} onChanged={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Edit Open Doubles formats' }));
  const editor = within(screen.getByRole('group', { name: 'Edit Open Doubles formats' }));
  await user.click(editor.getByText('Group matches', { exact: true }));
  await user.click(within(editor.getByRole('group', { name: 'Open Doubles group games to' })).getByRole('button', { name: '21' }));
  expect(editor.getByText(/1 match will update/)).toBeVisible();
  await user.click(editor.getByRole('button', { name: 'Override' }));
  expect(onSave).not.toHaveBeenCalled();
  await user.click(editor.getByRole('button', { name: 'Confirm override' }));
  expect(onSave).toHaveBeenCalledWith('d', expect.objectContaining({ format: { ...format, pointsTo: 21 } }), true);
});
