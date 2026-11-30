import { useState } from 'react';
import type { ClubBackend } from '../backend';
import { formatFor } from '../domain/engine';
import { changedFormats, editableFormat, formatLocks, formatWords, sameDivisionFormat, unplayed, type DivisionFormat, type FormatLock } from '../formatEditor';
import { KNOCKOUT_STAGES, ROUND_LABEL, type ClubMatch, type Division } from '../types';
import { MatchFormatFields, TieBreakField } from './Formats';
import { errorText } from './common';
import './formatEditor.css';

const stageName = { ...ROUND_LABEL, pool: 'Group matches' };
const matchCount = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`;
const words = (f: Division['format']) => `${formatWords(f)} · ${f.scoring === 'rally' ? 'Rally' : 'Side-out'} scoring`;
const lockText = (stage: FormatLock) => stage === 'tieBreak' ? 'Locked: knockouts have been drawn' : 'Locked: this round has started';

type Save = ClubBackend['setDivisionFormat'];

export function FormatEditorCard({ divisions, matches, admin, onSave, onChanged }: {
  divisions: Division[]; matches: ClubMatch[]; admin: boolean; onSave: Save; onChanged: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  return <section className="card section pq-format-editor" aria-label="Formats">
    <h2 className="disp" style={{ fontSize: 24, margin: 0 }}>Formats</h2>
    {notice && <p role="status" className="note">{notice}</p>}
    {divisions.map((division) => {
      const eventMatches = matches.filter((m) => m.divisionId === division.id);
      const current = editableFormat(division);
      const locks = formatLocks(eventMatches);
      return <section className="section" key={division.id} aria-label={`${division.name} formats`}>
        <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>{division.name}</h3>
          {editing !== division.id && <button type="button" className="btn ghost" aria-label={`Edit ${division.name} formats`} onClick={() => { setNotice(''); setEditing(division.id); }}>Edit</button>}
        </div>
        <div className="section small pq-format-summary">
          {division.shape !== 'ko' && <p><b>Group matches</b> · {words(current.format)} {locks.includes('pool') && <Lock stage="pool" />}</p>}
          <p><b>Knockouts</b> · {words(current.koFormat)}</p>
          {KNOCKOUT_STAGES.filter((stage) => current.stageFormats?.[stage] || locks.includes(stage)).map((stage) => (
            <p key={stage}><b>{stageName[stage]}</b> · {words(formatFor(current, stage))} {locks.includes(stage) && <Lock stage={stage} />}</p>
          ))}
          {division.shape !== 'ko' && <p><b>Tie-break</b> · {current.tieBreak === 'diff' ? 'Points difference' : 'Head-to-head'} {locks.includes('tieBreak') && <Lock stage="tieBreak" />}</p>}
        </div>
        {editing === division.id && <EventEditor division={division} matches={eventMatches} current={current} locks={locks} admin={admin} onSave={onSave}
          onClose={() => setEditing(null)} onSaved={(n) => {
            setNotice(`${division.name} formats saved. ${matchCount(n)} updated.`);
            setEditing(null);
            onChanged();
          }} />}
      </section>;
    })}
  </section>;
}

function Lock({ stage }: { stage: FormatLock }) {
  return <span className="small"><span aria-hidden="true">🔒 </span>{lockText(stage)}</span>;
}

function EventEditor({ division, matches, current, locks, admin, onSave, onSaved, onClose }: {
  division: Division; matches: ClubMatch[]; current: DivisionFormat; locks: FormatLock[]; admin: boolean;
  onSave: Save; onSaved: (n: number) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(current);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const stages = changedFormats(current, draft);
  const tieChanged = draft.tieBreak !== current.tieBreak;
  const needsOverride = locks.some((stage) => stage === 'tieBreak' ? tieChanged : stages.includes(stage));
  const changed = !sameDivisionFormat(current, draft);
  const label = division.name;
  function setDefault(koFormat: Division['koFormat']) {
    setDraft((old) => {
      const stageFormats = { ...old.stageFormats };
      for (const stage of KNOCKOUT_STAGES) {
        if (!admin && locks.includes(stage)) stageFormats[stage] = formatFor(current, stage);
      }
      return { ...old, koFormat, stageFormats };
    });
  }
  async function save(override: boolean) {
    setSaving(true);
    setError('');
    try { onSaved((await onSave(division.id, draft, override)).updated_matches); }
    catch (e) { setError(errorText(e)); setConfirm(false); }
    finally { setSaving(false); }
  }
  return <div className="section" role="group" aria-label={`Edit ${label} formats`}>
    <fieldset className="section" disabled={saving || confirm} style={{ padding: 0, border: 0, margin: 0, minInlineSize: 0 }}>
      {division.shape !== 'ko' && <>
        <details>
          <summary>Group matches</summary>
          {locks.includes('pool') && <p><Lock stage="pool" /></p>}
          {(!locks.includes('pool') || admin) && <MatchFormatFields label={`${label} group`} value={draft.format} onChange={(format) => setDraft({ ...draft, format })} />}
        </details>
        {locks.includes('tieBreak') && <p><Lock stage="tieBreak" /></p>}
        {(!locks.includes('tieBreak') || admin) && <TieBreakField label={label} value={draft.tieBreak ?? 'h2h'} onChange={(tieBreak) => setDraft({ ...draft, tieBreak })} />}
      </>}
      <details open>
        <summary>Knockout default</summary>
        <MatchFormatFields label={`${label} knockout`} value={draft.koFormat} onChange={setDefault} />
      </details>
      <details>
        <summary>Each knockout round</summary>
        {KNOCKOUT_STAGES.map((stage) => <details key={stage} style={{ marginInlineStart: 8 }}>
          <summary>{stageName[stage]}</summary>
          {locks.includes(stage) && <p><Lock stage={stage} /></p>}
          {(!locks.includes(stage) || admin) && <>
            <MatchFormatFields label={`${label} ${stageName[stage]}`} value={formatFor(draft, stage)} onChange={(format) => setDraft({ ...draft, stageFormats: { ...draft.stageFormats, [stage]: format } })} />
            {draft.stageFormats?.[stage] && <button type="button" className="btn ghost" onClick={() => {
              const stageFormats = { ...draft.stageFormats };
              delete stageFormats[stage];
              setDraft({ ...draft, stageFormats });
            }}>Use knockout default</button>}
          </>}
        </details>)}
      </details>
    </fieldset>
    {changed && <div aria-live="polite">
      {stages.map((stage) => {
        const n = matches.filter((m) => m.stage === stage && unplayed(m)).length;
        return <p key={stage} className="small"><b>{stageName[stage]}</b> · {words(formatFor(draft, stage))}. {matchCount(n)} will update.</p>;
      })}
    </div>}
    {error && <p role="alert" className="msg msg-bad">{error}</p>}
    {confirm && <div role="group" aria-label="Confirm override" className="section">
      <p>Override the lock? Only unplayed matches will update.</p>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn" disabled={saving} onClick={() => void save(true)}>Confirm override</button>
        <button type="button" className="btn ghost" disabled={saving} onClick={() => setConfirm(false)}>Keep editing</button>
      </div>
    </div>}
    {!confirm && <div className="row" style={{ flexWrap: 'wrap' }}>
      <button type="button" className="btn" disabled={saving || !changed || (needsOverride && !admin)}
        onClick={() => needsOverride ? setConfirm(true) : void save(false)}>{needsOverride && admin ? 'Override' : 'Save formats'}</button>
      <button type="button" className="btn ghost" disabled={saving} onClick={onClose}>Cancel</button>
    </div>}
  </div>;
}
