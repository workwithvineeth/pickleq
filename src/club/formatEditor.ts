import type { Format } from '../domain/types';
import { diffFirst, formatFor } from './domain/engine';
import { KNOCKOUT_STAGES, type ClubMatch, type Division } from './types';

export type DivisionFormat = Pick<Division, 'format' | 'koFormat' | 'stageFormats' | 'tieBreak'>;
export const FORMAT_STAGES = ['pool', ...KNOCKOUT_STAGES] as const;
export type FormatStage = typeof FORMAT_STAGES[number];
export type FormatLock = FormatStage | 'tieBreak';
export interface FormatChangeResult {
  updated_matches: number;
  locked_stages: FormatLock[];
}

export const formatWords = (f: { bestOf?: number; pointsTo: number; golden?: boolean }) => `${f.bestOf === 3 ? 'Best of 3 games' : 'One game'} to ${f.pointsTo}${f.golden ? ', golden point' : ', win by 2'}`;

export function editableFormat(d: DivisionFormat & { id: string }): DivisionFormat {
  const normalize = (f: Format): Format => ({
    pointsTo: f.pointsTo, bestOf: f.bestOf, golden: !!f.golden, scoring: f.scoring ?? 'sideout',
  });
  return {
    format: normalize(d.format),
    koFormat: normalize(d.koFormat),
    stageFormats: Object.fromEntries(KNOCKOUT_STAGES.flatMap((stage) => {
      const f = d.stageFormats?.[stage];
      return f ? [[stage, normalize(f)]] : [];
    })),
    tieBreak: d.tieBreak ?? (diffFirst(d.id) ? 'diff' : 'h2h'),
  };
}

export const sameFormat = (a: Format, b: Format) =>
  a.pointsTo === b.pointsTo && a.bestOf === b.bestOf && !!a.golden === !!b.golden
  && (a.scoring ?? 'sideout') === (b.scoring ?? 'sideout');

export function sameDivisionFormat(a: DivisionFormat, b: DivisionFormat): boolean {
  return a.tieBreak === b.tieBreak && sameFormat(a.format, b.format) && sameFormat(a.koFormat, b.koFormat)
    && KNOCKOUT_STAGES.every((stage) => {
      const before = a.stageFormats?.[stage], after = b.stageFormats?.[stage];
      return before && after ? sameFormat(before, after) : !before && !after;
    });
}

export const matchStarted = (m: ClubMatch) => m.status === 'live' || m.status === 'done' || m.games.length > 0;
export const unplayed = (m: ClubMatch) => m.status === 'scheduled' && !matchStarted(m);

export function formatLocks(matches: ClubMatch[]): FormatLock[] {
  const stages: FormatLock[] = FORMAT_STAGES.filter((stage) => matches.some((m) => m.stage === stage && matchStarted(m)));
  if (matches.some((m) => FORMAT_STAGES.some((stage) => stage !== 'pool' && m.stage === stage))) stages.push('tieBreak');
  return stages;
}

export function changedFormats(before: DivisionFormat, after: DivisionFormat) {
  return FORMAT_STAGES.filter((stage) => !sameFormat(formatFor(before, stage), formatFor(after, stage)));
}

export function validDivisionFormat(input: DivisionFormat): boolean {
  const valid = (f: Format | null | undefined) => !!f
    && [11, 15, 21].includes(f.pointsTo) && [1, 3].includes(f.bestOf)
    && typeof f.golden === 'boolean' && (f.scoring === 'sideout' || f.scoring === 'rally');
  return !!input && valid(input.format) && valid(input.koFormat)
    && (input.tieBreak === undefined || input.tieBreak === 'h2h' || input.tieBreak === 'diff')
    && (input.stageFormats === undefined || (!!input.stageFormats && !Array.isArray(input.stageFormats)
      && typeof input.stageFormats === 'object' && Object.entries(input.stageFormats).every(
        ([stage, f]) => KNOCKOUT_STAGES.some((s) => s === stage) && valid(f),
      )));
}
