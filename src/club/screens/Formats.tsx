import { useMemo } from 'react';
import { Chips, Field, Segmented } from '../../components/Controls';
import type { BestOf, Format, PointsTo, Scoring } from '../../domain/types';
import { clockText, estimateDay, eventMatches, fasterOptions, minutesOf, shapeText, type EventPlanInput, type ShapeChoice } from '../estimate';
import { diffFirst } from '../domain/engine';
import { checkShape } from '../plan';
import { KNOCKOUT_STAGES, STAGE_LABEL, type Division, type KnockoutStage } from '../types';

/** The organiser's choices for one event: its shape and the game format for pools and each knockout round. */
export interface FormatDraft extends ShapeChoice {
  scoring: Scoring;
  /** Golden point in pool games / in knockout games. */
  golden: boolean;
  koGolden: boolean;
  knockoutScoring?: Scoring;
  knockoutDefault?: Pick<Format, 'pointsTo' | 'bestOf'>;
  roundRules?: Partial<Record<KnockoutStage, Pick<Format, 'scoring' | 'golden'>>>;
  pool: { pointsTo: PointsTo; bestOf: BestOf };
  /** After wins, ties in a group are split by points difference first, or by head-to-head first. */
  tieBreak: 'diff' | 'h2h';
  stages: Record<KnockoutStage, { pointsTo: PointsTo; bestOf: BestOf }>;
}

const allStages = (pointsTo: PointsTo, bestOf: BestOf) => Object.fromEntries(KNOCKOUT_STAGES.map((s) => [s, { pointsTo, bestOf }])) as FormatDraft['stages'];
// New events (Vineeth, 1 Dec 2026): every match is one game to 11, win by 2, pools and knockouts alike; organisers can change it.
export const defaultFormatDraft = (): FormatDraft => ({ shape: 'pools-ko', pools: 2, advance: 2, extra: 0, scoring: 'sideout', golden: false, koGolden: false, pool: { pointsTo: 11, bestOf: 1 }, stages: allStages(11, 1), tieBreak: 'diff' });

/** What a draft means for the division: pools, places through, and the formats (per round only where they differ). */
export function draftToDivision(d: FormatDraft): Pick<Division, 'pools' | 'advance' | 'format' | 'koFormat' | 'shape' | 'extra' | 'stageFormats' | 'tieBreak'> {
  const ko = d.shape === 'ko', rr = d.shape === 'rr';
  const format: Format = { pointsTo: d.pool.pointsTo, bestOf: d.pool.bestOf, scoring: d.scoring, golden: d.golden };
  const koFormat: Format = { ...(d.knockoutDefault ?? d.stages.final), scoring: d.knockoutScoring ?? d.scoring, golden: d.koGolden };
  const stageFormats: Division['stageFormats'] = {};
  for (const s of KNOCKOUT_STAGES) {
    const f = { ...koFormat, ...d.stages[s], ...d.roundRules?.[s] };
    if (f.pointsTo !== koFormat.pointsTo || f.bestOf !== koFormat.bestOf || f.scoring !== koFormat.scoring || !!f.golden !== !!koFormat.golden) stageFormats[s] = f;
  }
  return {
    pools: ko || rr ? 1 : d.pools, advance: ko || rr ? 0 : d.advance, format, koFormat,
    ...(ko ? { shape: 'ko' as const } : {}), ...(!ko && !rr && d.extra ? { extra: d.extra } : {}),
    ...(Object.keys(stageFormats).length ? { stageFormats } : {}),
    ...(!ko ? { tieBreak: d.tieBreak ?? 'diff' } : {}),
  };
}

/** A division's current settings as a draft (for the draw screen). */
export function divisionToDraft(div: Division): FormatDraft {
  const stages = allStages(div.koFormat.pointsTo, div.koFormat.bestOf);
  for (const s of KNOCKOUT_STAGES) { const f = div.stageFormats?.[s]; if (f) stages[s] = { pointsTo: f.pointsTo, bestOf: f.bestOf }; }
  const shape = div.shape === 'ko' ? 'ko' : div.advance === 0 ? 'rr' : 'pools-ko';
  return {
    shape, pools: div.pools, advance: div.advance || 2, extra: div.extra ?? 0, scoring: div.format.scoring ?? 'sideout', golden: !!div.format.golden, koGolden: !!div.koFormat.golden,
    pool: { pointsTo: div.format.pointsTo, bestOf: div.format.bestOf }, stages,
    knockoutScoring: div.koFormat.scoring ?? 'sideout',
    knockoutDefault: div.stageFormats?.final ? { pointsTo: div.koFormat.pointsTo, bestOf: div.koFormat.bestOf } : undefined,
    roundRules: Object.fromEntries(KNOCKOUT_STAGES.flatMap((stage) => {
      const f = div.stageFormats?.[stage];
      return f ? [[stage, { scoring: f.scoring ?? 'sideout', golden: !!f.golden }]] : [];
    })),
    // Events made before the choice existed split ties by head-to-head first.
    tieBreak: div.tieBreak ?? (diffFirst(div.id) ? 'diff' : 'h2h'),
  };
}

const SCORING = [{ value: 'golden', label: 'Golden point' }, { value: 'win2', label: 'Win by 2' }];
const POINTS: PointsTo[] = [11, 15, 21];

const SCORING_MODES = [{ value: 'sideout', label: 'Side-out' }, { value: 'rally', label: 'Rally' }] as const;
const TIE_BREAKS = [{ value: 'diff', label: 'Points difference' }, { value: 'h2h', label: 'Head-to-head' }] as const;

export function TieBreakField({ label, value, onChange }: {
  label: string; value: 'diff' | 'h2h'; onChange: (value: 'diff' | 'h2h') => void;
}) {
  return <Field label="Level on wins in a group? Split by"><Segmented<'diff' | 'h2h'> label={`${label} tie-break`} value={value} options={[...TIE_BREAKS]} onChange={onChange} /></Field>;
}

export function MatchFormatFields({ label, value, onChange }: {
  label: string; value: Format; onChange: (value: Format) => void;
}) {
  const set = (patch: Partial<Format>) => onChange({ ...value, ...patch });
  return <div className="section">
    <Field label="Games to"><Chips label={`${label} games to`} value={value.pointsTo} options={POINTS.map((n) => ({ value: n, label: String(n) }))} onChange={(pointsTo) => set({ pointsTo })} /></Field>
    <Field label="Games per match"><Chips<BestOf> label={`${label} games per match`} value={value.bestOf} options={[{ value: 1, label: 'One game' }, { value: 3, label: 'Best of 3' }]} onChange={(bestOf) => set({ bestOf })} /></Field>
    <Field label="At level scores"><Segmented label={`${label} at level scores`} value={value.golden ? 'golden' : 'win2'} options={SCORING} onChange={(v) => set({ golden: v === 'golden' })} /></Field>
    <Field label="Scoring"><Segmented<Scoring> label={`${label} rally or side-out`} value={value.scoring} options={[...SCORING_MODES]} onChange={(scoring) => set({ scoring })} /></Field>
  </div>;
}

export interface ScoringDefaults { scoring: Scoring; golden: boolean; pointsTo: PointsTo }
/** The scoring choices made at creation, read back from a draft. */
export const scoringOf = (d: FormatDraft): ScoringDefaults => ({ scoring: d.scoring, golden: d.golden, pointsTo: d.pool.pointsTo });
/** Apply creation-time scoring defaults to a draft: side-out or rally, golden point or win by 2 (pools and knockouts), games to 11/15/21 (pools and every knockout round). The draw step starts from these. */
export function withScoring(d: FormatDraft, p: Partial<ScoringDefaults>): FormatDraft {
  const pointsTo = p.pointsTo ?? d.pool.pointsTo;
  const golden = p.golden ?? d.golden;
  return {
    ...d, scoring: p.scoring ?? d.scoring, golden, koGolden: p.golden === undefined ? d.koGolden : golden,
    pool: { ...d.pool, pointsTo },
    stages: p.pointsTo === undefined ? d.stages : Object.fromEntries(KNOCKOUT_STAGES.map((s) => [s, { ...d.stages[s], pointsTo }])) as FormatDraft['stages'],
  };
}

/** Scoring defaults for one event, set when the tournament is created (the draw step shows and can change them). */
export function ScoringDefaultsFields({ label, value, onChange }: { label: string; value: FormatDraft; onChange: (next: FormatDraft) => void }) {
  const set = (p: Partial<ScoringDefaults>) => onChange(withScoring(value, p));
  return (
    <div className="section" role="group" aria-label={`${label} scoring defaults`}>
      <Field label="Scoring"><Segmented<Scoring> label={`${label} rally or side-out`} value={value.scoring} options={[...SCORING_MODES]} onChange={(v) => set({ scoring: v })} /></Field>
      <Field label="At level scores (pools and knockouts)"><Segmented label={`${label} scoring`} value={value.golden ? 'golden' : 'win2'} options={SCORING} onChange={(v) => set({ golden: v === 'golden' })} /></Field>
      <Field label="Games to"><Chips label={`${label} games to`} value={value.pool.pointsTo} options={POINTS.map((n) => ({ value: n, label: String(n) }))} onChange={(v) => set({ pointsTo: v })} /></Field>
      <p className="small muted" style={{ margin: 0 }}>These are the starting rules. You still choose the shape (groups, round robin, knockout) when you make the draw, and can change the rules there.</p>
    </div>
  );
}

/** Format fields for one event. entries: how many entries it has now (for the knockout rounds shown and checks). */
export function FormatFields({ label, entries, value, onChange, showShape = true }: { label: string; entries: number; value: FormatDraft; onChange: (patch: Partial<FormatDraft>) => void; showShape?: boolean }) {
  const d = value;
  const counts = eventMatches({ ...d, name: label, entries: Math.max(entries, 2) });
  const firstIdx = counts.firstStage ? KNOCKOUT_STAGES.indexOf(counts.firstStage) : KNOCKOUT_STAGES.length;
  const rounds = KNOCKOUT_STAGES.slice(firstIdx);
  const problem = entries >= 2 ? checkShape(d, entries) : null;
  const hasKo = d.shape !== 'rr';
  const setStage = (s: KnockoutStage, patch: Partial<{ pointsTo: PointsTo; bestOf: BestOf }>) => onChange({ stages: { ...d.stages, [s]: { ...d.stages[s], ...patch } } });
  const allKoBestOf = rounds.length && rounds.every((s) => d.stages[s].bestOf === d.stages[rounds[0]].bestOf) ? d.stages[rounds[0]].bestOf : null;
  return (
    <div className="section">
      {showShape && <Field label="Format">
        <Segmented label={`${label} format`} value={d.shape} options={[{ value: 'pools-ko', label: 'Groups, then knockouts' }, { value: 'rr', label: 'Round robin only' }, { value: 'ko', label: 'Knockout only' }]} onChange={(v) => onChange({ shape: v, ...(v === 'pools-ko' ? { pools: Math.max(1, d.pools), advance: d.advance || 2 } : {}) })} />
      </Field>}
      {showShape && d.shape === 'pools-ko' && <>
        <Field label="Pools"><Chips label={`${label} pools`} value={d.pools} options={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: n, label: String(n) }))} onChange={(v) => onChange({ pools: v, extra: Math.min(d.extra, Math.max(0, v - 1)) })} /></Field>
        <Field label="Go through to knockouts, per pool"><Chips label={`${label} going through`} value={d.advance} options={[1, 2, 4].map((n) => ({ value: n, label: String(n) }))} onChange={(v) => onChange({ advance: v })} /></Field>
        {d.pools > 1 && <Field label={`Best ${d.advance === 1 ? 'runners-up' : 'next-placed'} also through`}>
          <Chips label={`${label} best runners-up`} value={d.extra} options={Array.from({ length: Math.min(d.pools, 8) }, (_, n) => ({ value: n, label: n === 0 ? 'None' : String(n) }))} onChange={(v) => onChange({ extra: v })} />
        </Field>}
      </>}
      {showShape && d.shape === 'rr' && <p className="msg small" role="note" style={{ margin: 0 }}>Round robin only: everyone plays everyone and the table decides the winner. <b>No knockouts are made.</b> Want semi-finals and a final? Choose “Groups, then knockouts” (one group is fine).</p>}
      {showShape && entries >= 2 && <p className="small muted" style={{ margin: 0 }} aria-label={`${label} plan`}>{shapeText({ ...d, name: label, entries })} · {counts.pool + counts.knockout} matches</p>}
      {showShape && problem && <div className="msg msg-bad small">{problem}</div>}
      {d.shape !== 'ko' && <>
        <Field label={d.shape === 'rr' ? 'Games to' : 'Pool games to'}><Chips label={`${label} games to`} value={d.pool.pointsTo} options={POINTS.map((n) => ({ value: n, label: String(n) }))} onChange={(v) => onChange({ pool: { ...d.pool, pointsTo: v } })} /></Field>
        <Field label={d.shape === 'rr' ? 'Matches' : 'Pool matches'}><Chips label={`${label} pool matches`} value={d.pool.bestOf} options={[{ value: 1 as BestOf, label: 'One game' }, { value: 3 as BestOf, label: 'Best of 3' }]} onChange={(v) => onChange({ pool: { ...d.pool, bestOf: v } })} /></Field>
        <Field label={d.shape === 'rr' ? 'At level scores' : 'Pool games, at level scores'}><Segmented label={`${label} scoring`} value={d.golden ? 'golden' : 'win2'} options={SCORING} onChange={(v) => onChange({ golden: v === 'golden' })} /></Field>
        <p className="small muted" style={{ margin: 0 }}>{d.golden ? `Golden point: at ${d.pool.pointsTo - 1}–${d.pool.pointsTo - 1} the next point wins.` : `Win by 2: play on past ${d.pool.pointsTo} until someone leads by 2.`}</p>
        <TieBreakField label={label} value={d.tieBreak ?? 'diff'} onChange={(tieBreak) => onChange({ tieBreak })} />
        <p className="small muted" style={{ margin: 0 }}>{(d.tieBreak ?? 'diff') === 'diff' ? 'Most wins, then points difference (+/−), then points scored, then head-to-head, then seed.' : 'Most wins, then head-to-head, then points difference (+/−), then points scored, then seed.'}</p>
      </>}
      {hasKo && <>
        <Field label="Knockout matches"><Chips label={`${label} knockout matches`} value={allKoBestOf} options={[{ value: 1 as BestOf, label: 'One game' }, { value: 3 as BestOf, label: 'Best of 3' }]} onChange={(v) => onChange({ stages: Object.fromEntries(KNOCKOUT_STAGES.map((s) => [s, { ...d.stages[s], bestOf: v }])) as FormatDraft['stages'], knockoutDefault: d.knockoutDefault && { ...d.knockoutDefault, bestOf: v } })} /></Field>
        <Field label="Knockout games, at level scores"><Segmented label={`${label} knockout scoring`} value={d.koGolden ? 'golden' : 'win2'} options={SCORING} onChange={(v) => onChange({ koGolden: v === 'golden', roundRules: Object.fromEntries(Object.entries(d.roundRules ?? {}).map(([stage, rules]) => [stage, { ...rules, golden: v === 'golden' }])) })} /></Field>
        <details className="card" style={{ padding: 10 }}>
          <summary>Each knockout round: games to and best of</summary>
          <table className="table" aria-label={`${label} knockout rounds`} style={{ marginTop: 8 }}>
            <thead><tr><th>Round</th><th>Games to</th><th>Best of</th></tr></thead>
            <tbody>
              {rounds.map((s) => (
                <tr key={s}>
                  <td>{STAGE_LABEL[s]}</td>
                  <td><select className="input" aria-label={`${label} ${STAGE_LABEL[s]} games to`} value={d.stages[s].pointsTo} onChange={(e) => setStage(s, { pointsTo: Number(e.target.value) as PointsTo })}>{POINTS.map((n) => <option key={n} value={n}>{n}</option>)}</select></td>
                  <td><select className="input" aria-label={`${label} ${STAGE_LABEL[s]} best of`} value={d.stages[s].bestOf} onChange={(e) => setStage(s, { bestOf: Number(e.target.value) as BestOf })}><option value={1}>1 game</option><option value={3}>Best of 3</option></select></td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </>}
      <Field label="Scoring"><Segmented<Scoring> label={`${label} rally or side-out`} value={d.scoring} options={[...SCORING_MODES]} onChange={(v) => onChange({ scoring: v, knockoutScoring: v, roundRules: Object.fromEntries(Object.entries(d.roundRules ?? {}).map(([stage, rules]) => [stage, { ...rules, scoring: v }])) })} /></Field>
    </div>
  );
}

export const SLOT_OPTIONS = [10, 12, 15, 20, 25, 30];

/**
 * The live time estimate for the day, and faster options when it runs past the time they want to finish by.
 * Only a guide: the organiser's choices are never changed unless they tap "Use this".
 */
export function DayEstimateBox({ events, courts, slotMinutes, startTime, finishBy, onFinishBy, onUse }: {
  events: EventPlanInput[]; courts: number; slotMinutes: number; startTime: string; finishBy: string; onFinishBy: (v: string) => void;
  onUse: (eventIndex: number, choice: ShapeChoice) => void;
}) {
  const usable = events.filter((e) => e.entries >= 2);
  const est = useMemo(() => estimateDay(usable, courts, slotMinutes, startTime), [usable, courts, slotMinutes, startTime]); // eslint-disable-line react-hooks/exhaustive-deps
  const target = finishBy ? minutesOf(finishBy) + (minutesOf(finishBy) < minutesOf(startTime) ? 1440 : 0) : undefined;
  const late = target !== undefined && est.endMinutes > target;
  const faster = useMemo(() => (late && target !== undefined ? fasterOptions(usable, courts, slotMinutes, startTime, target) : []), [late, target, usable, courts, slotMinutes, startTime]); // eslint-disable-line react-hooks/exhaustive-deps
  const longGames = events.some((e) => e.entries >= 2) && slotMinutes < 30 && usable.length > 0;
  if (!usable.length) return <p className="small muted" style={{ margin: 0 }}>The time estimate appears once an event has 2 or more entries.</p>;
  return (
    <section className={`card section`} aria-label="Time estimate" style={{ borderLeft: `4px solid ${late ? 'var(--pq-error-text)' : 'var(--pq-court)'}` }}>
      <b>About {est.matches} matches · finishes around {clockText(est.endMinutes)} on {courts} {courts === 1 ? 'court' : 'courts'}</b>
      <p className="small muted" style={{ margin: 0 }}>From {clockText(minutesOf(startTime))}, {slotMinutes} minutes a match. Only a guide: it assumes different players in each event and no delays.</p>
      <Field label="Finish by (optional)"><input className="input" type="time" aria-label="Finish by" value={finishBy} onChange={(e) => onFinishBy(e.target.value)} /></Field>
      {late && <div className="msg msg-bad small">That’s later than {clockText(target as number)}.{faster.length ? ' Faster options:' : ' Try more courts, shorter matches, or fewer matches per event.'}</div>}
      {faster.map((f) => (
        <div key={`${f.eventIndex}-${f.text}`} className="row" style={{ alignItems: 'flex-start', gap: 8 }}>
          <span className="small" style={{ flex: 1, minWidth: 0 }}>{f.text} → {f.estimate.matches} matches, finishes around {clockText(f.estimate.endMinutes)}</span>
          <button type="button" className="btn btn-outline" style={{ flex: 'none' }} aria-label={`Use: ${f.text}`} onClick={() => onUse(events.indexOf(usable[f.eventIndex]), f.choice)}>Use this</button>
        </div>
      ))}
      {longGames && <p className="small muted" style={{ margin: 0 }}>Tip: a game to 11 usually takes 12–20 minutes; best of 3, or games to 15 or 21, take longer. Choose the minutes per match to suit the longest matches.</p>}
    </section>
  );
}
