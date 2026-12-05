import { NOTICE_VERSION, type ConsentPurpose } from './privacy';
import { formatFor, matchResult, nextStage, noteTieBreaks } from './domain/engine';
import { newId } from '../db/ids';
import { weekStart, weeklyCounts } from './adminStats';
import { ClubError, StaleScoreError, type ScoreSaved, type AuditRow, type SupportSession, type AdminClub, type AdminClubDetail, type AdminMember, type AdminOverview, type AdminTournament, type ClubBackend, type LatePerson, type LatePayment, type EntryPatch, type ListingReview, type ApprovalRequest, type NewTestimonial, type MatchPatch, type ClubBundle, type ClubUser, type MatchBundle, type MyClub, type MyClubMatches, type MyEntry, type ImportEntryRow, type ImportResult, type OfflineEntry, type PublicEvent, type PublicTournament, type RegistrationPatch, type ScorePatch, type DeskLabel, type TournamentAccess, type TournamentBundle, type TournamentDetails } from './backend';
import { buildSampleClub, SAMPLE_CLUB_NAME, SAMPLE_TOURNAMENT_NAME } from './domain/sample';
import { buildSampleEvents, SAMPLE_EVENTS_VERSION } from './domain/sampleEvents';
import { broadcastDemoScore, demoScoreStream } from './live/demoScoreStream';
import { publicScoreGame } from './live/scoreStream';
import { pinProblem, randomPin as randomPinOf } from './pins';
import { blobToDataUrl } from './poster';
import type { CourtStream, PublicCourtStream } from './backend';
import { isYouTubeVideoId } from './live/youtubeLink';
import { buildTournamentRows, checkDivisionSetup, knockoutMatchesToAdd, type NewMatchRow, type NewTournamentInput } from './plan';
import { cleanEmail, digits, entryProblem, isActive, personKey, type DrawPlan } from './registration';
import { hasContactDetails, TESTIMONIAL_MAX, type Testimonial, type TestimonialStatus, isAdmin, isApproved, isStaff, NOT_APPROVED, PICK_NEEDS_TRUST, type Approval, type Club, type ClubMatch, type ClubPlayer, type ClubTournament, type Division, type Entry, type EntryPerson, type Listing, type ListingStatus, type Member, type Registration, type Role, type ScorerLink, type ScorerView, type Share, type SharedSummary, type SummaryData } from './types';

interface DemoState {
  v: 1;
  user: ClubUser | null;
  clubs: Club[];
  members: (Member & { clubId: string })[];
  players: ClubPlayer[];
  tournaments: ClubTournament[];
  divisions: Division[];
  entries: Entry[];
  matches: ClubMatch[];
  courtStreams?: Record<string, CourtStream[]>;
  summaries: (SharedSummary & { clubId: string })[];
  scorerLinks?: (ScorerLink & { failed: number; lockedUntil?: number })[];
  /** One referee PIN per tournament for every court link. */
  eventPins?: Record<string, string>;
  /** Each tournament's desk link and desk PIN (never the referee PIN). */
  desks?: Record<string, { token: string; pin: string; failed: number; lockedUntil?: number }>;
  /** Module 2 (added later, so older demos don't have them yet). */
  registrations?: Registration[];
  testimonials?: Testimonial[];
  /** Version 1 was a boolean; later sample sets bump SAMPLE_EVENTS_VERSION. */
  eventsSeeded?: boolean | number;
  /** Emails of people a RallyQ admin added to a club (the demo has no accounts, so it keeps them here by user id). */
  emails?: Record<string, string>;
}

const KEY = 'pq-club-demo-v1';
const empty = (): DemoState => ({ v: 1, user: null, clubs: [], members: [], players: [], tournaments: [], divisions: [], entries: [], matches: [], summaries: [], scorerLinks: [] });
const randomToken = () => (newId() + newId()).replace(/-/g, '').slice(0, 40);
const randomPin = () => randomPinOf(4);
const SCORE_SHAPE = /^[AB]*$/;
/** Same shape check as the server (score_problem): at most 5 games, each 0–99, point order as A/B letters; optional rallies (A/B, at most 600), mode and first server. */
const badRallies = (g: ClubMatch['games'][number]) => (g.rallies !== undefined && (typeof g.rallies !== 'string' || g.rallies.length > 600 || !SCORE_SHAPE.test(g.rallies)))
  || (g.mode !== undefined && g.mode !== 'sideout' && g.mode !== 'rally') || (g.serve !== undefined && g.serve !== 'A' && g.serve !== 'B');
const badGames = (games: ClubMatch['games']) => !Array.isArray(games) || games.length > 5
  || games.some((g) => !Number.isInteger(g.a) || !Number.isInteger(g.b) || g.a < 0 || g.b < 0 || g.a > 99 || g.b > 99 || (g.points ?? '').length > 250 || !SCORE_SHAPE.test(g.points ?? '') || badRallies(g));

/** Demos made before 29 Oct 2026 used a name a real business has. Rename it in place so nothing else changes. */
function renameLegacyDemo(s: DemoState): DemoState {
  for (const c of s.clubs) if (c.name === 'Pickleball Central') c.name = SAMPLE_CLUB_NAME;
  for (const t of s.tournaments) if (t.name === 'Pickleball Central Open') t.name = SAMPLE_TOURNAMENT_NAME;
  return s;
}

/**
 * Club mode kept entirely on this phone, for trying it out. It follows the same rules as the club server
 * (who can see and change what), so it behaves the same. Nothing is sent anywhere.
 */
export class DemoBackend implements ClubBackend {
  readonly kind = 'demo' as const;
  private s: DemoState;
  private storage: Storage | null;
  private storedState: string | null = null;

  constructor(storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null) {
    this.storage = storage;
    this.s = this.load();
    noteTieBreaks(this.s.divisions);
    // Demos started before the events board existed get its sample events too.
    const club = this.s.user ? this.s.clubs.find((c) => c.name === SAMPLE_CLUB_NAME) : undefined;
    // PQ Demo Club is trusted (like The Pickle Club on the server), so its tournaments skip approval.
    if (club && club.trusted === undefined) { club.trusted = true; this.save(); }
    if (club && this.seededVersion() < SAMPLE_EVENTS_VERSION) { this.seedEvents(club.id); this.save(); }
  }

  private seededVersion(): number { const v = this.s.eventsSeeded; return typeof v === 'number' ? v : v ? 1 : 0; }

  /** Puts in the current sample events, replacing earlier sample ones. Anything made in the demo by hand stays. */
  private seedEvents(clubId: string) {
    const oldClubs = new Set(this.s.clubs.filter((c) => c.name === 'PQ Demo Friends Club' || c.name === 'PQ Demo New Club' || c.name === 'PQ Demo Riverside Club' || c.name === 'PQ Demo Courtyard Club').map((c) => c.id));
    const oldT = new Set(this.s.tournaments.filter((t) => oldClubs.has(t.clubId) || (/^pq-demo-/.test(t.publicSlug) && t.publicSlug !== 'pq-demo-open')).map((t) => t.id));
    const oldD = new Set(this.s.divisions.filter((d) => oldT.has(d.tournamentId)).map((d) => d.id));
    this.s.clubs = this.s.clubs.filter((c) => !oldClubs.has(c.id));
    this.s.tournaments = this.s.tournaments.filter((t) => !oldT.has(t.id));
    this.s.divisions = this.s.divisions.filter((d) => !oldD.has(d.id));
    this.s.entries = this.s.entries.filter((e) => !oldD.has(e.divisionId));
    this.s.matches = this.s.matches.filter((m) => !m.tournamentId || !oldT.has(m.tournamentId));
    if (this.s.courtStreams) for (const id of oldT) delete this.s.courtStreams[id];
    this.s.registrations = (this.s.registrations ?? []).filter((r) => !oldT.has(r.tournamentId));
    const ev = buildSampleEvents(clubId, newId, this.s.players.filter((p) => p.clubId === clubId && p.sample));
    this.s.clubs.push(...ev.clubs);
    this.s.tournaments.push(...ev.tournaments);
    this.s.divisions.push(...ev.divisions);
    this.s.entries.push(...ev.entries);
    this.s.matches.push(...ev.matches);
    this.s.registrations.push(...ev.registrations);
    const open = this.s.tournaments.find((t) => t.clubId === clubId && t.name === SAMPLE_TOURNAMENT_NAME);
    if (open && !open.posterUrl) open.posterUrl = ev.openPoster;
    const mine = this.s.clubs.find((c) => c.id === clubId);
    if (mine && !mine.logoUrl) mine.logoUrl = ev.demoLogo;
    this.s.eventsSeeded = SAMPLE_EVENTS_VERSION;
  }

  private load(fallback = empty()): DemoState {
    try {
      const raw = this.storage?.getItem(KEY);
      if (raw && raw !== this.storedState) {
        const v = JSON.parse(raw) as DemoState;
        if (v.v === 1) {
          this.storedState = raw;
          return renameLegacyDemo({ ...v, scorerLinks: v.scorerLinks ?? [] });
        }
      }
    } catch { /* Keep the in-memory demo. */ }
    return fallback;
  }
  private save() {
    noteTieBreaks(this.s.divisions);
    try {
      if (!this.storage) return;
      const raw = JSON.stringify(this.s);
      this.storage.setItem(KEY, raw);
      this.storedState = raw;
    } catch { /* storage full or blocked: keep in memory */ }
  }

  liveScores() { return demoScoreStream; }

  private broadcastScore(m: ClubMatch) {
    const t = this.s.tournaments.find(t => t.id === m.tournamentId);
    if (!t?.isPublic || !t.publicSlug || !isApproved(t)) return;
    const { id, court, slot, status, winner, entryA, entryB } = m;
    broadcastDemoScore(t.publicSlug, { id, court, slot, status, winner, entryA, entryB, revision: m.revision ?? 0, games: m.games.map(g => publicScoreGame({ ...g })), at: Date.now() });
  }

  private saveMatches(changes: { match: ClubMatch; patch: Partial<ClubMatch> }[]) {
    const updated = new Set<ClubMatch>();
    for (const { match, patch } of changes) {
      const { games, court, slot, status, winner, entryA, entryB } = match;
      const revision = match.revision ?? 0;
      Object.assign(match, patch);
      // Same as the server's revision trigger (20261205120000): only the server moves it, and only when the score changes.
      match.revision = status !== match.status || winner !== match.winner
        || (games !== match.games && JSON.stringify(games) !== JSON.stringify(match.games)) ? revision + 1 : revision;
      if (court !== match.court || slot !== match.slot || status !== match.status || winner !== match.winner
        || entryA !== match.entryA || entryB !== match.entryB
        || (games !== match.games && JSON.stringify(games) !== JSON.stringify(match.games))) updated.add(match);
    }
    // Same as the server (migration 20261130190000): a finished knockout match whose partner match is finished too makes the next round.
    for (const m of updated) this.nextKnockoutRound(m);
    // Same as the server (migration 20261205100000): the last pool match finishing makes the first knockout round.
    for (const m of updated) this.firstKnockoutRound(m);
    this.save();
    updated.forEach(m => this.broadcastScore(m));
  }

  private firstKnockoutRound(m: ClubMatch) {
    if (m.stage !== 'pool' || !m.divisionId || (m.status !== 'done' && m.status !== 'void')) return;
    const div = this.s.divisions.find((d) => d.id === m.divisionId);
    const t = this.s.tournaments.find((x) => x.id === m.tournamentId);
    if (!div || !t) return;
    const matches = this.s.matches.filter((x) => x.tournamentId === t.id);
    const rows = knockoutMatchesToAdd(t, [div], this.s.entries.filter((e) => e.divisionId === div.id), matches, newId);
    const at = new Date().toISOString();
    for (const r of rows) if (r.round === 1) this.s.matches.push({ ...r, updatedAt: at });
  }

  private nextKnockoutRound(m: ClubMatch) {
    const nxt = nextStage(m.stage);
    if (m.status !== 'done' || !m.divisionId || m.bracketPos === undefined || !nxt || (m.winner !== 'A' && m.winner !== 'B')) return;
    const round = m.round ?? 1;
    const sib = this.s.matches.find((x) => x.divisionId === m.divisionId && x.stage === m.stage && (x.round ?? 1) === round
      && x.bracketPos === (m.bracketPos! ^ 1) && x.status !== 'void' && x.id !== m.id);
    if (!sib || sib.status !== 'done' || (sib.winner !== 'A' && sib.winner !== 'B')) return;
    const pos = Math.floor(m.bracketPos / 2);
    if (this.s.matches.some((x) => x.divisionId === m.divisionId && x.stage === nxt && x.bracketPos === pos && x.status !== 'void')) return;
    const [ev, od] = m.bracketPos % 2 === 0 ? [m, sib] : [sib, m];
    const wa = ev.winner === 'A' ? ev.entryA : ev.entryB, wb = od.winner === 'A' ? od.entryA : od.entryB;
    const div = this.s.divisions.find((d) => d.id === m.divisionId);
    const ea = this.s.entries.find((e) => e.id === wa), eb = this.s.entries.find((e) => e.id === wb);
    if (!div || !ea || !eb) return;
    this.s.matches.push({
      id: newId(), clubId: m.clubId, tournamentId: m.tournamentId, divisionId: m.divisionId, stage: nxt, round: round + 1, bracketPos: pos,
      // A fresh time slot after everything already booked, so no court or player is ever double-booked.
      slot: Math.max(0, ...this.s.matches.filter((x) => x.tournamentId === m.tournamentId && x.status !== 'void').map((x) => x.slot ?? 0)) + 1, court: m.court ?? ev.court ?? od.court, entryA: ea.id, entryB: eb.id,
      sideA: ea.playerIds, sideB: eb.playerIds, format: formatFor(div, nxt), games: [], status: 'scheduled', playedOn: m.playedOn, updatedAt: new Date().toISOString(),
    });
  }

  /** Signs in as you and creates PQ Demo Club with its sample tournament (only the first time). */
  async start(name: string): Promise<string> {
    if (!this.s.user) this.s.user = { id: 'demo-you', email: 'demo (on this phone)' };
    let club = this.s.clubs.find((c) => c.name === SAMPLE_CLUB_NAME);
    if (!club) {
      const d = buildSampleClub(this.s.user.id, name.trim() || 'You');
      d.club.trusted = true;
      club = d.club;
      this.s.clubs.push(d.club);
      this.s.members.push(...d.members.map((m) => ({ ...m, clubId: d.club.id })));
      this.s.players.push(...d.players);
      this.s.tournaments.push(d.tournament);
      this.s.divisions.push(...d.divisions);
      this.s.entries.push(...d.entries);
      this.s.matches.push(...d.matches);
    }
    if (this.seededVersion() < SAMPLE_EVENTS_VERSION) this.seedEvents(club.id);
    this.save();
    return club.id;
  }

  /** Removes the demo completely. */
  reset() { this.s = empty(); this.save(); }

  private me(): ClubUser {
    if (!this.s.user) throw new ClubError('Sign in first');
    return this.s.user;
  }
  private role(clubId: string): Role | null {
    const u = this.s.user;
    return u ? this.s.members.find((m) => m.clubId === clubId && m.userId === u.id)?.role ?? null : null;
  }
  private need(clubId: string, ok: (r: Role | null) => boolean, msg: string) { if (!ok(this.role(clubId))) throw new ClubError(msg); }
  private club(id: string): Club { const c = this.s.clubs.find((x) => x.id === id); if (!c) throw new ClubError('Club not found'); return c; }
  /** Same as the server (club_mode_19): the owner's phone and note only for the club's owner and admins. */
  private clubFor(id: string, role: Role | null): Club {
    const c = this.club(id);
    if (isAdmin(role)) return c;
    const { hostingPhone: _p, hostingNote: _n, ...rest } = c;
    return rest;
  }

  async currentUser() { return this.s.user; }
  async sendCode() { throw new ClubError('The demo signs you in without a code'); }
  async verifyCode() { throw new ClubError('The demo signs you in without a code'); }
  async signOut() { this.s.user = null; this.save(); }

  async myClubs(): Promise<MyClub[]> {
    const u = this.s.user;
    if (!u) return [];
    return this.s.members.filter((m) => m.userId === u.id).map((m) => ({
      club: this.club(m.clubId), role: m.role, myPlayerId: this.s.players.find((p) => p.clubId === m.clubId && p.userId === u.id)?.id,
    }));
  }

  async createClub(name: string, city: string, myName: string) {
    const u = this.me();
    if (name.trim().length < 2) throw new ClubError('Give the club a name');
    const club: Club = { id: newId(), name: name.trim(), city: city.trim() || undefined, inviteCode: newId().replace(/-/g, '').slice(0, 10), settings: {}, trusted: false };
    this.s.clubs.push(club);
    this.s.members.push({ clubId: club.id, userId: u.id, role: 'owner', name: myName.trim() || 'Me' });
    this.s.players.push({ id: newId(), clubId: club.id, name: myName.trim() || 'Me', userId: u.id, share: {} });
    this.save();
    return club.id;
  }

  async joinClub(code: string) {
    const club = this.s.clubs.find((c) => c.inviteCode === code.trim());
    if (!club) throw new ClubError('That invite link is not valid');
    if (!this.role(club.id)) throw new ClubError('In the demo you are already in PQ Demo Club');
    return club.id;
  }

  async clubBundle(clubId: string): Promise<ClubBundle> {
    const role = this.role(clubId);
    if (!role) throw new ClubError('You are not in this club');
    const u = this.me();
    const players = this.s.players.filter((p) => p.clubId === clubId);
    const myPlayerId = players.find((p) => p.userId === u.id)?.id;
    return {
      club: this.clubFor(clubId, role), role, myPlayerId,
      members: this.s.members.filter((m) => m.clubId === clubId).map(({ clubId: _c, ...m }) => m),
      players,
      tournaments: this.s.tournaments.filter((t) => t.clubId === clubId).sort((a, b) => b.startDate.localeCompare(a.startDate)),
      matches: this.s.matches.filter((m) => m.clubId === clubId),
      summaries: this.s.summaries.filter((x) => x.clubId === clubId && (isStaff(role) || x.playerId === myPlayerId)).map(({ clubId: _c, ...x }) => x),
    };
  }

  async addPlayer(clubId: string, p: { name: string; duprSingles?: number; duprDoubles?: number }) {
    this.need(clubId, isStaff, 'Only coaches and admins can add players');
    if (!p.name.trim()) throw new ClubError('Enter the player’s name');
    const row: ClubPlayer = { id: newId(), clubId, name: p.name.trim(), duprSingles: p.duprSingles, duprDoubles: p.duprDoubles, share: {} };
    this.s.players.push(row);
    this.save();
    return row;
  }

  async updatePlayer(id: string, patch: { name?: string; duprSingles?: number | null; duprDoubles?: number | null; duprId?: string | null }) {
    const p = this.s.players.find((x) => x.id === id);
    if (!p) throw new ClubError('Player not found');
    this.need(p.clubId, isStaff, 'Only coaches and admins can edit players');
    if (patch.name !== undefined) p.name = patch.name.trim() || p.name;
    if (patch.duprSingles !== undefined) p.duprSingles = patch.duprSingles ?? undefined;
    if (patch.duprDoubles !== undefined) p.duprDoubles = patch.duprDoubles ?? undefined;
    if (patch.duprId !== undefined) {
      const v = patch.duprId?.trim().toUpperCase() || undefined;
      if (v && !/^[A-Za-z0-9-]{3,20}$/.test(v)) throw new ClubError('A DUPR ID is letters and numbers only');
      if(p.userId&&v!==p.duprId?.trim().toUpperCase())throw new ClubError('This player is already claimed. Ask RallyQ to verify a DUPR ID correction.');
      if(p.userId&&v&&this.s.players.some(x=>x.id!==p.id&&x.duprId?.trim().toUpperCase()===v&&x.userId&&x.userId!==p.userId))throw new ClubError('This DUPR ID already has a claimed Player Studio.');
      p.duprId = v;
    }
    this.save();
  }

  async setRole(clubId: string, userId: string, role: Role) {
    this.need(clubId, isAdmin, 'Only club admins can change roles');
    const m = this.s.members.find((x) => x.clubId === clubId && x.userId === userId);
    if (!m) throw new ClubError('Member not found');
    if (m.role === 'owner' || role === 'owner') throw new ClubError('The owner’s role can’t be changed');
    if (role === 'admin' && this.role(clubId) !== 'owner') throw new ClubError('Only the owner can make admins');
    m.role = role;
    this.save();
  }

  async removeMember(clubId: string, userId: string) {
    this.need(clubId, isAdmin, 'Only club admins can remove members');
    const m = this.s.members.find((x) => x.clubId === clubId && x.userId === userId);
    if (!m || m.role === 'owner') throw new ClubError('The owner can’t be removed');
    this.s.members = this.s.members.filter((x) => x !== m);
    this.save();
  }

  async leaveClub(clubId: string) {
    const u = this.me();
    if (this.role(clubId) === 'owner') throw new ClubError('The owner can’t leave. Hand over the club or delete it.');
    const mine = this.s.players.filter((p) => p.clubId === clubId && p.userId === u.id);
    this.s.summaries = this.s.summaries.filter((x) => !mine.some((p) => p.id === x.playerId));
    for (const p of mine) { p.userId = undefined; p.share = {}; }
    this.s.members = this.s.members.filter((m) => !(m.clubId === clubId && m.userId === u.id));
    this.save();
  }

  async createTournament(input: NewTournamentInput) {
    if (input.platformDraft) {
      this.me();
      if (input.entryMode !== 'registration' || input.divisions.some((division) => division.entries.length)) throw new ClubError('Platform admins can create registration drafts only');
    } else this.need(input.clubId, isStaff, 'Only coaches and admins can create tournaments');
    if (input.name.trim().length < 2) throw new ClubError('Give the tournament a name');
    for (const d of input.divisions) { const e = checkDivisionSetup(d, input.listingOnly ? 'registration' : input.entryMode ?? 'roster'); if (e) throw new ClubError(e); }
    const players = new Map(this.s.players.filter((p) => p.clubId === input.clubId).map((p) => [p.id, p]));
    const rows = buildTournamentRows(input, players, newId);
    const trusted = this.trusted(input.clubId);
    // Same rule as the server: picking the players makes the draw at once, which needs RallyQ's approval.
    if (!trusted && rows.matches.length) throw new ClubError(PICK_NEEDS_TRUST);
    rows.tournament.approval = trusted ? 'approved' : 'draft';
    const now = new Date().toISOString();
    this.s.tournaments.push(rows.tournament);
    this.s.divisions.push(...rows.divisions);
    this.s.entries.push(...rows.entries);
    this.s.matches.push(...rows.matches.map((m) => ({ ...m, updatedAt: now })));
    this.save();
    return rows.tournament.id;
  }

  async resultsBundle(id: string): Promise<TournamentBundle> { return this.tournamentBundle(id); }

  async adminUpdateTournamentDupr(tournamentId: string, playerId: string, patch: { duprSingles?: number; duprDoubles?: number; duprId?: string }) {
    this.me();
    const t = this.s.tournaments.find((x) => x.id === tournamentId);
    const p = this.s.players.find((x) => x.id === playerId && x.clubId === t?.clubId);
    const kinds = this.s.divisions.filter((d) => d.tournamentId === tournamentId && (
      this.s.entries.some((e) => e.divisionId === d.id && e.playerIds.includes(playerId)) ||
      this.s.matches.some((m) => m.tournamentId === tournamentId && m.divisionId === d.id && [...m.sideA, ...m.sideB].includes(playerId))
    )).map((d) => d.kind);
    if (!p || !kinds.length) throw new ClubError('Player not found in this tournament');
    if (Object.keys(patch).some((k) => !['duprSingles', 'duprDoubles', 'duprId'].includes(k)) || !Object.keys(patch).length) throw new ClubError('Only DUPR details can be changed');
    for (const [key, kind] of [['duprSingles', 'singles'], ['duprDoubles', 'doubles']] as const) {
      const value = patch[key];
      if (value !== undefined && (!kinds.includes(kind) || !Number.isFinite(value) || value < 1 || value > 8)) throw new ClubError('Enter a rating from 1 to 8 for a format this player entered');
    }
    if (patch.duprId !== undefined && !/^[A-Za-z0-9-]{3,20}$/.test(patch.duprId.trim())) throw new ClubError('A DUPR ID is 3 to 20 letters or numbers');
    Object.assign(p, patch, patch.duprId === undefined ? {} : { duprId: patch.duprId.trim().toUpperCase() });
    this.save();
  }

  async tournamentBundle(id: string): Promise<TournamentBundle> {
    const t = this.s.tournaments.find((x) => x.id === id);
    if (!t) throw new ClubError('Tournament not found');
    const role = this.role(t.clubId);
    if (!role) throw new ClubError('You are not in this club');
    return {
      club: this.clubFor(t.clubId, role), role, tournament: t,
      divisions: this.s.divisions.filter((d) => d.tournamentId === id).sort((a, b) => a.sort - b.sort),
      entries: this.s.entries.filter((e) => this.s.divisions.some((d) => d.id === e.divisionId && d.tournamentId === id)),
      matches: this.s.matches.filter((m) => m.tournamentId === id),
      players: this.s.players.filter((p) => p.clubId === t.clubId),
    };
  }

  async updateTournament(id: string, patch: Partial<Pick<ClubTournament, 'status' | 'isPublic'>>) {
    const t = this.s.tournaments.find((x) => x.id === id);
    if (!t) throw new ClubError('Tournament not found');
    this.need(t.clubId, isStaff, 'Only coaches and admins can change the tournament');
    Object.assign(t, patch);
    this.save();
  }

  async addMatches(rows: NewMatchRow[]) {
    for (const r of rows) this.need(r.clubId, isStaff, 'Only coaches and admins can add matches');
    this.pushMatches(rows);
    this.save();
  }

  /** Same as the server: a knockout match already drawn (same event, stage and bracket position, not cancelled) isn't added twice. */
  private pushMatches(rows: NewMatchRow[]) {
    for (const r of rows) if (r.tournamentId) this.mustBeApproved(r.tournamentId);
    const now = new Date().toISOString();
    for (const r of rows) {
      const ko = r.stage !== 'pool' && r.stage !== 'friendly' && r.divisionId && r.bracketPos !== undefined && r.status !== 'void';
      if (ko && this.s.matches.some((m) => m.divisionId === r.divisionId && m.stage === r.stage && m.bracketPos === r.bracketPos && m.status !== 'void')) continue;
      if (this.s.matches.some((m) => m.id === r.id)) continue;
      this.s.matches.push({ ...r, updatedAt: now });
    }
  }

  /** A trusted club's tournaments skip approval. PQ Demo Club (the sample) counts as trusted, like The Pickle Club on the server. */
  private trusted(clubId: string): boolean { const c = this.club(clubId); return c.trusted ?? c.name === SAMPLE_CLUB_NAME; }
  private approvedId(tournamentId: string | undefined): boolean {
    const t = tournamentId ? this.s.tournaments.find((x) => x.id === tournamentId) : undefined;
    return !t || isApproved(t);
  }
  private mustBeApproved(tournamentId: string | undefined) { if (!this.approvedId(tournamentId)) throw new ClubError(NOT_APPROVED); }

  async matchBundle(matchId: string): Promise<MatchBundle> {
    const m = this.s.matches.find((x) => x.id === matchId);
    if (!m) throw new ClubError('Match not found');
    const role = this.role(m.clubId);
    if (!role) throw new ClubError('You are not in this club');
    return {
      club: this.clubFor(m.clubId, role), role, match: m, players: this.s.players.filter((p) => p.clubId === m.clubId),
      tournament: this.s.tournaments.find((t) => t.id === m.tournamentId), divisionName: this.s.divisions.find((d) => d.id === m.divisionId)?.name,
    };
  }

  async correctMatch(match: ClubMatch, games: ClubMatch['games'], reason: string) {
    const current = this.s.matches.find((m) => m.id === match.id);
    if (!current || current.status !== 'done' || current.updatedAt !== match.updatedAt) throw new ClubError('This result changed. Reload before correcting it.');
    this.need(current.clubId, isStaff, 'Only organisers can correct results');
    if (reason.trim().length < 3 || reason.trim().length > 300) throw new ClubError('Enter a reason of 3 to 300 characters');
    const division = this.s.divisions.find((d) => d.id === current.divisionId);
    const fixtures = this.s.matches.filter((m) => m.divisionId === current.divisionId);
    if (current.stage === 'pool' && (fixtures.some((m) => !['pool', 'friendly'].includes(m.stage) && m.status !== 'void')
      || ((division?.advance ?? 0) > 0 && !fixtures.some((m) => m.stage === 'pool' && ['scheduled', 'live'].includes(m.status)))))
      throw new ClubError('Pool results are locked for the knockout draw');
    const { winner } = matchResult({ games, format: current.format });
    if (!winner) throw new ClubError('Enter enough games to decide the match');
    if (!['pool', 'friendly'].includes(current.stage) && winner !== current.winner) throw new ClubError('A knockout winner cannot change through score correction');
    const next = { ...current, games, winner, updatedAt: new Date().toISOString(), revision: (current.revision ?? 0) + 1 };
    this.s.matches = this.s.matches.map((m) => m.id === current.id ? next : m);
    this.save();
    this.broadcastScore(next);
  }

  async saveScore(matchId: string, patch: ScorePatch) {
    const m = this.s.matches.find((x) => x.id === matchId);
    if (!m) throw new ClubError('Match not found');
    this.need(m.clubId, isStaff, 'Only coaches and admins can score matches');
    this.mustBeApproved(m.tournamentId);
    this.saveMatches([{ match: m, patch: { ...patch, winner: patch.winner, updatedAt: new Date().toISOString() } }]);
  }

  async patchMatches(changes: { id: string; patch: MatchPatch }[]) {
    for (const { id } of changes) {
      const m = this.s.matches.find((x) => x.id === id);
      this.mustBeApproved(m?.tournamentId);
      if (!m) throw new ClubError('Match not found');
      this.need(m.clubId, isStaff, 'Only coaches and admins can change matches');
    }
    const now = new Date().toISOString();
    this.saveMatches(changes.map(({ id, patch }) => {
      const match = this.s.matches.find((x) => x.id === id) as ClubMatch;
      const { winner, ...rest } = patch;
      return { match, patch: { ...rest, ...(winner !== undefined ? { winner: winner ?? undefined } : {}), updatedAt: now } };
    }));
  }

  async addLatePoolEntry(entry: Entry, matches: NewMatchRow[]) {
    this.need(entry.clubId, isStaff, 'Only club staff can add entries');
    this.saveLatePoolEntry(entry, matches);
  }

  async addLateTeam(people: LatePerson[], payment: LatePayment, entry: Entry, matches: NewMatchRow[]) {
    this.need(entry.clubId, isStaff, 'Only club staff can add entries');
    this.saveLateTeam(people, payment, entry, matches);
  }

  /** Same rules as the server's late_team_internal: check the people like any entry, then roster rows, the registration and the entry. */
  private saveLateTeam(people: LatePerson[], payment: LatePayment, entry: Entry, matches: NewMatchRow[]) {
    const division = this.s.divisions.find((d) => d.id === entry.divisionId && d.clubId === entry.clubId);
    if (!division) throw new ClubError('Event not found');
    if (!['paid', 'venue', 'unpaid'].includes(payment)) throw new ClubError('Choose a payment status');
    const problem = entryProblem(division.kind, division.rules, people, false);
    if (problem) throw new ClubError(problem);
    if (people.some((p, i) => p.id !== entry.playerIds[i] || this.s.players.some((x) => x.id === p.id))) throw new ClubError('The draw changed. Reload and try again.');
    const added = people.map((p): ClubPlayer => ({ id: p.id, clubId: entry.clubId, name: p.name.trim(), duprSingles: division.kind === 'singles' ? p.dupr : undefined, duprDoubles: division.kind === 'doubles' ? p.dupr : undefined, duprId: p.duprId?.trim().toUpperCase() || undefined, ...(cleanEmail(p.email) ? { email: cleanEmail(p.email) } : {}), share: {} }));
    this.s.players.push(...added);
    try { this.saveLatePoolEntry(entry, matches, true); } catch (e) { this.s.players = this.s.players.filter((x) => !added.includes(x)); throw e; }
    const t = this.s.tournaments.find((x) => x.id === division.tournamentId)!;
    this.regs().push({ id: newId(), tournamentId: t.id, divisionId: division.id, clubId: division.clubId, source: 'offline', players: people.map(({ id: _id, ...p }) => ({ ...p, name: p.name.trim(), email: cleanEmail(p.email) })), status: 'accepted', payment, entryId: entry.id, createdAt: new Date().toISOString() });
    this.save();
  }

  private saveLatePoolEntry(entry: Entry, matches: NewMatchRow[], verified = false) {
    const division = this.s.divisions.find((d) => d.id === entry.divisionId && d.clubId === entry.clubId);
    const tournament = this.s.tournaments.find((t) => t.id === division?.tournamentId);
    if (!division || !tournament || tournament.status === 'done' || !isApproved(tournament)) throw new ClubError('This tournament cannot accept entries');
    if (tournament.entryMode === 'registration' && !tournament.drawnAt) throw new ClubError('Use the entries inbox before the draw');
    if (this.s.matches.some((m) => m.divisionId === division.id && m.stage !== 'pool' && m.status !== 'void')) throw new ClubError('Knockouts have started, so new entries can’t join');
    const active = this.s.entries.filter((e) => e.divisionId === division.id && e.status !== 'withdrawn');
    if (active.some((e) => e.playerIds.some((p) => entry.playerIds.includes(p)))) throw new ClubError('A player is already entered in this event');
    if (division.rules?.cap && active.length >= division.rules.cap) throw new ClubError('This event is full');
    if (!verified && (division.rules?.fee || division.rules?.minAge || (division.rules?.gender && division.rules.gender !== 'open'))) throw new ClubError('This event needs each player’s details. Use “New team” in late entry.');
    const players = entry.playerIds.map((id) => this.s.players.find((p) => p.id === id && p.clubId === entry.clubId));
    if (players.some((p) => !p) || new Set(entry.playerIds).size !== (division.kind === 'doubles' ? 2 : 1)) throw new ClubError('Choose eligible players from this club');
    const ratings = players.map((p) => division.kind === 'doubles' ? p?.duprDoubles : p?.duprSingles);
    const cap = division.rules?.maxDupr;
    if (cap !== undefined) {
      const values = ratings.filter((r): r is number => r !== undefined);
      const rating = division.rules?.duprCap === 'average' ? values.reduce((a, b) => a + b, 0) / values.length : Math.max(...values);
      if (values.length !== players.length || rating > cap) throw new ClubError('Player ratings do not meet this event’s DUPR limit');
    }
    this.s.entries.push({ ...entry });
    const updatedAt = new Date().toISOString();
    this.s.matches.push(...matches.map((m) => ({ ...m, updatedAt })));
    this.save();
  }

  async addEntry(entry: Entry) {
    this.need(entry.clubId, isStaff, 'Only coaches and admins can add entries');
    this.s.entries.push({ ...entry });
    this.save();
  }

  async updateEntry(id: string, patch: EntryPatch) {
    const e = this.s.entries.find((x) => x.id === id);
    if (!e) throw new ClubError('Entry not found');
    this.need(e.clubId, isStaff, 'Only coaches and admins can change entries');
    Object.assign(e, patch);
    this.save();
  }

  async scorerLinks(tournamentId: string): Promise<ScorerLink[]> {
    const t = this.s.tournaments.find((x) => x.id === tournamentId);
    if (!t) throw new ClubError('Tournament not found');
    this.need(t.clubId, isStaff, 'Only coaches and admins can see referee links');
    return (this.s.scorerLinks ?? []).filter((l) => l.tournamentId === tournamentId).map(({ failed: _f, lockedUntil: _l, ...l }) => l)
      .sort((a, b) => (a.court ?? 999) - (b.court ?? 999));
  }

  async createScorerLinks(tournamentId: string, clubId: string, courts: (number | null)[]) {
    this.need(clubId, isStaff, 'Only coaches and admins can make referee links');
    const pin = this.pinOf(tournamentId);
    const made = courts.map((c) => ({ id: newId(), tournamentId, clubId, court: c ?? undefined, token: randomToken(), pin, revoked: false, failed: 0 }));
    this.s.scorerLinks = [...(this.s.scorerLinks ?? []), ...made];
    this.save();
    return made.map(({ failed: _f, ...l }) => l);
  }

  async updateScorerLink(id: string, patch: { revoked?: boolean; pin?: string }) {
    const l = (this.s.scorerLinks ?? []).find((x) => x.id === id);
    if (!l) throw new ClubError('Link not found');
    this.need(l.clubId, isStaff, 'Only coaches and admins can change referee links');
    if (patch.pin !== undefined && !/^\d{4,6}$/.test(patch.pin)) throw new ClubError('A PIN is 4 to 6 digits');
    Object.assign(l, patch, { failed: 0, lockedUntil: undefined });
    // Same as the server: one PIN for every link of the tournament.
    if (patch.pin !== undefined) this.applyPin(l.tournamentId, patch.pin);
    this.save();
  }

  private pinOf(tournamentId: string): string {
    const pins = (this.s.eventPins ??= {});
    if (!pins[tournamentId]) {
      const first = (this.s.scorerLinks ?? []).find((x) => x.tournamentId === tournamentId && !x.revoked);
      pins[tournamentId] = first?.pin ?? randomPin();
    }
    return pins[tournamentId];
  }

  private applyPin(tournamentId: string, pin: string) {
    (this.s.eventPins ??= {})[tournamentId] = pin;
    for (const x of this.s.scorerLinks ?? []) if (x.tournamentId === tournamentId) Object.assign(x, { pin, failed: 0, lockedUntil: undefined });
  }

  async eventPin(tournamentId: string) {
    const t = this.tournament(tournamentId);
    this.need(t.clubId, isStaff, 'Only coaches and admins can see the PIN');
    const p = this.pinOf(tournamentId);
    this.save();
    return p;
  }

  async setEventPin(tournamentId: string, pin?: string) {
    const t = this.tournament(tournamentId);
    this.canRun(t, 'Only the club’s organisers can change the referee PIN');
    const desk = this.deskOf(tournamentId).pin;
    if (pin !== undefined) { const bad = pinProblem(pin, desk, 'referee'); if (bad) throw new ClubError(bad); }
    const p = pin ?? randomPinOf(4, desk);
    this.applyPin(tournamentId, p);
    this.save();
    return p;
  }

  /** Organisers (staff of the club) and RallyQ admins. In the demo, whoever is signed in is a RallyQ admin. */
  private canRun(t: ClubTournament, msg: string) {
    if (!isStaff(this.role(t.clubId)) && !this.s.user) throw new ClubError(msg);
  }

  private deskOf(tournamentId: string) {
    const desks = (this.s.desks ??= {});
    if (!desks[tournamentId]) desks[tournamentId] = { token: randomToken(), pin: randomPinOf(6, this.s.eventPins?.[tournamentId]), failed: 0 };
    return desks[tournamentId];
  }

  async tournamentAccess(tournamentId: string): Promise<TournamentAccess> {
    const t = this.tournament(tournamentId);
    this.canRun(t, 'Only the club’s organisers can see the PINs');
    const refereePin = this.pinOf(tournamentId);
    const d = this.deskOf(tournamentId);
    this.save();
    return { refereePin, deskPin: d.pin, deskToken: d.token };
  }

  async setDeskPin(tournamentId: string, pin?: string) {
    const t = this.tournament(tournamentId);
    this.canRun(t, 'Only the club’s organisers can change the desk PIN');
    const ref = this.pinOf(tournamentId);
    if (pin !== undefined) { const bad = pinProblem(pin, ref, 'desk'); if (bad) throw new ClubError(bad); }
    Object.assign(this.deskOf(tournamentId), { pin: pin ?? randomPinOf(6, ref), failed: 0, lockedUntil: undefined });
    this.save();
    return this.deskOf(tournamentId).pin;
  }

  async newDeskLink(tournamentId: string) {
    const t = this.tournament(tournamentId);
    this.canRun(t, 'Only the club’s organisers can change the desk link');
    Object.assign(this.deskOf(tournamentId), { token: randomToken(), failed: 0, lockedUntil: undefined });
    this.save();
    return this.deskOf(tournamentId).token;
  }

  // ---------- The desk: its own link and desk PIN, this one tournament only ----------

  private deskByToken(token: string) {
    const hit = Object.entries(this.s.desks ?? {}).find(([, d]) => d.token === token);
    return hit ? { tid: hit[0], d: hit[1] } : null;
  }

  async deskLabel(token: string): Promise<DeskLabel | null> {
    const hit = this.deskByToken(token);
    const t = hit && this.s.tournaments.find((x) => x.id === hit.tid);
    const c = t && this.s.clubs.find((x) => x.id === t.clubId);
    return t && c ? { club: c.name, logoUrl: c.logoUrl, tournament: t.name } : null;
  }

  /** Same rules as the server: unknown link, finished tournament, lockout on every 5th wrong PIN (2, 4, 8 … up to 30 minutes). */
  private checkDesk(token: string, pin: string): ClubTournament {
    const hit = this.deskByToken(token);
    if (!hit) throw new ClubError('This desk link isn’t valid. Ask the organiser for the desk link again.');
    const t = this.tournament(hit.tid);
    if (t.status === 'done') throw new ClubError('This tournament is finished, so the desk link no longer works.');
    if (!isApproved(t)) throw new ClubError('RallyQ hasn’t approved this tournament yet, so the desk link doesn’t work yet.');
    const d = hit.d;
    if (d.lockedUntil && d.lockedUntil > Date.now()) throw new ClubError('Too many wrong PINs. Wait a few minutes, then try again.');
    if (pin !== d.pin) {
      d.failed += 1;
      if (d.failed % 5 === 0) d.lockedUntil = Date.now() + Math.min(30, 2 ** (d.failed / 5)) * 60_000;
      this.save();
      throw new ClubError('Wrong desk PIN');
    }
    if (d.failed || d.lockedUntil) { d.failed = 0; d.lockedUntil = undefined; this.save(); }
    return t;
  }

  async deskOpen(token: string, pin: string): Promise<TournamentBundle> {
    const t = this.checkDesk(token, pin);
    const c = this.club(t.clubId);
    return {
      club: { id: c.id, name: c.name, city: c.city, inviteCode: '', settings: c.settings.thresholds ? { thresholds: c.settings.thresholds } : {}, logoUrl: c.logoUrl },
      role: 'coach', desk: true, tournament: t,
      divisions: this.s.divisions.filter((d) => d.tournamentId === t.id).sort((a, b) => a.sort - b.sort),
      entries: this.s.entries.filter((e) => this.s.divisions.some((d) => d.id === e.divisionId && d.tournamentId === t.id)),
      matches: this.s.matches.filter((m) => m.tournamentId === t.id),
      players: this.s.players.filter((p) => p.clubId === t.clubId)
        .map((p) => ({ id: p.id, clubId: p.clubId, name: p.name, duprSingles: p.duprSingles, duprDoubles: p.duprDoubles, share: {}, sample: p.sample }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  private deskMatch(t: ClubTournament, matchId: string): ClubMatch {
    const m = this.s.matches.find((x) => x.id === matchId);
    if (!m || m.tournamentId !== t.id) throw new ClubError('This match isn’t in your tournament.');
    return m;
  }

  /** One or two of the club's players, all different; null if not. */
  private deskPeople(clubId: string, ids: string[]): string[] | null {
    if (ids.length < 1 || ids.length > 2 || new Set(ids).size !== ids.length) return null;
    return ids.every((id) => this.s.players.some((p) => p.id === id && p.clubId === clubId)) ? ids : null;
  }

  async deskSaveScore(token: string, pin: string, matchId: string, patch: ScorePatch) {
    const t = this.checkDesk(token, pin);
    const m = this.deskMatch(t, matchId);
    if (m.status === 'void') throw new ClubError('This match was cancelled.');
    if (m.status === 'done' && patch.status === 'live') throw new ClubError('This match is already finished.');
    if (patch.status !== 'live' && patch.status !== 'done') throw new ClubError('Unknown match status');
    if (patch.status === 'done' && patch.winner !== 'A' && patch.winner !== 'B') throw new ClubError('A finished match needs a winner');
    if (badGames(patch.games)) throw new ClubError('Scores aren’t in the right shape');
    this.saveMatches([{ match: m, patch: { games: patch.games, status: patch.status, winner: patch.status === 'done' ? patch.winner : undefined, playedOn: patch.playedOn ?? m.playedOn, updatedAt: new Date().toISOString() } }]);
  }

  async deskPatchMatches(token: string, pin: string, changes: { id: string; patch: MatchPatch }[]) {
    const t = this.checkDesk(token, pin);
    // Check everything first: all or nothing, like the server.
    for (const { id, patch } of changes) {
      const m = this.deskMatch(t, id);
      if (patch.status !== undefined && !['scheduled', 'live', 'done', 'void'].includes(patch.status)) throw new ClubError('Unknown match status');
      if (patch.winner !== undefined && patch.winner !== null && patch.winner !== 'A' && patch.winner !== 'B') throw new ClubError('The winner is A or B');
      if (patch.games !== undefined && badGames(patch.games)) throw new ClubError('Scores aren’t in the right shape');
      if (patch.court !== undefined && (!Number.isInteger(patch.court) || patch.court < 1 || patch.court > Math.max(t.courts, 1))) throw new ClubError(`Choose a court from 1 to ${t.courts}`);
      if (patch.slot !== undefined && (!Number.isInteger(patch.slot) || patch.slot < 0 || patch.slot > 2000)) throw new ClubError('That time slot isn’t valid');
      const sa = patch.sideA !== undefined ? this.deskPeople(t.clubId, patch.sideA) : m.sideA;
      const sb = patch.sideB !== undefined ? this.deskPeople(t.clubId, patch.sideB) : m.sideB;
      if (!sa || !sb) throw new ClubError('Choose players from the club');
      if (sa.some((p) => sb.includes(p))) throw new ClubError('A player can’t be on both sides');
    }
    const now = new Date().toISOString();
    this.saveMatches(changes.map(({ id, patch }) => {
      const match = this.deskMatch(t, id);
      const { winner, ...rest } = patch;
      return { match, patch: { ...rest, ...(winner !== undefined ? { winner: winner ?? undefined } : {}), updatedAt: now } };
    }));
  }

  async deskAddLateTeam(token: string, pin: string, people: LatePerson[], payment: LatePayment, entry: Entry, matches: NewMatchRow[]) {
    const t = this.checkDesk(token, pin);
    if (!this.s.divisions.some((d) => d.id === entry.divisionId && d.tournamentId === t.id)) throw new ClubError('That event isn’t in your tournament');
    this.saveLateTeam(people, payment, entry, matches);
  }

  async deskAddLatePoolEntry(token: string, pin: string, entry: Entry, matches: NewMatchRow[]) {
    const t = this.checkDesk(token, pin);
    if (!this.s.divisions.some((d) => d.id === entry.divisionId && d.tournamentId === t.id)) throw new ClubError('That event isn’t in your tournament');
    this.saveLatePoolEntry(entry, matches);
  }

  async deskAddEntry(token: string, pin: string, entry: Entry) {
    const t = this.checkDesk(token, pin);
    const d = this.s.divisions.find((x) => x.id === entry.divisionId);
    if (!d || d.tournamentId !== t.id) throw new ClubError('That event isn’t in your tournament.');
    const need = d.kind === 'doubles' ? 2 : 1;
    const ids = this.deskPeople(t.clubId, entry.playerIds);
    if (!ids || ids.length !== need) throw new ClubError(`Choose ${need === 2 ? 'two players' : 'one player'} from the club`);
    if (this.s.entries.some((e) => e.divisionId === d.id && e.status !== 'withdrawn' && e.playerIds.some((p) => ids.includes(p)))) throw new ClubError('That player is already in this event');
    this.s.entries.push({ ...entry, clubId: t.clubId, status: 'active' });
    this.save();
  }

  async deskUpdateEntry(token: string, pin: string, id: string, patch: EntryPatch) {
    const t = this.checkDesk(token, pin);
    const e = this.s.entries.find((x) => x.id === id);
    const d = e && this.s.divisions.find((x) => x.id === e.divisionId);
    if (!e || !d || d.tournamentId !== t.id) throw new ClubError('That entry isn’t in your tournament.');
    if (patch.status !== undefined && patch.status !== 'active' && patch.status !== 'withdrawn') throw new ClubError('Unknown entry status');
    if (patch.playerIds && (!this.deskPeople(t.clubId, patch.playerIds) || patch.playerIds.length !== e.playerIds.length)) throw new ClubError('Choose players from the club');
    if (patch.pool !== undefined && (!Number.isInteger(patch.pool) || patch.pool < 1 || patch.pool > 16)) throw new ClubError('That pool isn’t valid');
    Object.assign(e, patch);
    this.save();
  }

  async deskAddMatches(token: string, pin: string, rows: NewMatchRow[]) {
    const t = this.checkDesk(token, pin);
    for (const r of rows) {
      const d = this.s.divisions.find((x) => x.id === r.divisionId);
      if (!d || d.tournamentId !== t.id) throw new ClubError('That event isn’t in your tournament.');
      if (!['pool', 'r32', 'r16', 'qf', 'sf', 'final'].includes(r.stage)) throw new ClubError('Unknown stage');
      if (!['scheduled', 'done', 'void'].includes(r.status)) throw new ClubError('Unknown match status');
      if (badGames(r.games)) throw new ClubError('Scores aren’t in the right shape');
      for (const e of [r.entryA, r.entryB]) if (e && !this.s.entries.some((x) => x.id === e && x.divisionId === d.id)) throw new ClubError('That entry isn’t in this event.');
      if ((r.sideA.length && !this.deskPeople(t.clubId, r.sideA)) || (r.sideB.length && !this.deskPeople(t.clubId, r.sideB))) throw new ClubError('Choose players from the club');
    }
    this.pushMatches(rows.map((r) => ({ ...r, clubId: t.clubId, tournamentId: t.id })));
    this.save();
  }

  async deskAddPlayer(token: string, pin: string, p: { name: string; dupr?: number }) {
    const t = this.checkDesk(token, pin);
    const name = p.name.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) throw new ClubError('Enter their name');
    if (p.dupr !== undefined && (!Number.isFinite(p.dupr) || p.dupr < 1 || p.dupr > 8)) throw new ClubError('DUPR is a number between 1 and 8, or leave it empty');
    const player: ClubPlayer = { id: newId(), clubId: t.clubId, name, duprSingles: p.dupr, duprDoubles: p.dupr, share: {}, sample: false };
    this.s.players.push(player);
    this.save();
    return { id: player.id, clubId: player.clubId, name, duprSingles: p.dupr, duprDoubles: p.dupr, share: {}, sample: false };
  }

  async deskStart(token: string, pin: string) {
    const t = this.checkDesk(token, pin);
    if (t.status === 'draft') { t.status = 'live'; this.save(); }
  }

  async setClubLogo(clubId: string, image: Blob) {
    this.need(clubId, isStaff, 'Only the club’s coaches and admins can change the logo');
    if (image.size > 600_000) throw new ClubError('That picture is too big for the demo');
    const c = this.s.clubs.find((x) => x.id === clubId);
    if (!c) throw new ClubError('Club not found');
    c.logoUrl = await blobToDataUrl(image);
    this.save();
    return c.logoUrl;
  }

  async publicClubLogo(slug: string) {
    const t = this.s.tournaments.find((x) => x.publicSlug === slug);
    const c = t && this.s.clubs.find((x) => x.id === t.clubId);
    return c ? { club: c.name, logoUrl: c.logoUrl } : null;
  }

  /** Same rules as the server: unknown or cancelled link, finished event, lockout after 8 wrong PINs. */
  private checkLink(token: string, pin: string) {
    const l = (this.s.scorerLinks ?? []).find((x) => x.token === token);
    if (!l || l.revoked) throw new ClubError('This referee link isn’t valid. Ask the organiser for a new one.');
    const t = this.s.tournaments.find((x) => x.id === l.tournamentId);
    if (!t || t.status === 'done') throw new ClubError('This event has finished, so the referee link no longer works.');
    if (!isApproved(t)) throw new ClubError('RallyQ hasn’t approved this tournament yet, so referee links don’t work yet.');
    if (l.lockedUntil && l.lockedUntil > Date.now()) throw new ClubError('Too many wrong PINs. Try again in 15 minutes, or ask the organiser.');
    if (pin !== l.pin) {
      l.failed += 1;
      if (l.failed >= 8) l.lockedUntil = Date.now() + 15 * 60 * 1000;
      this.save();
      throw new ClubError('Wrong PIN');
    }
    l.failed = 0; l.lockedUntil = undefined; l.lastUsedAt = new Date().toISOString();
    this.save();
    return { l, t };
  }

  async scorerOpen(token: string, pin: string): Promise<ScorerView> {
    const { l, t } = this.checkLink(token, pin);
    const name = new Map(this.s.players.map((p) => [p.id, p.name]));
    const divs = new Map(this.s.divisions.map((d) => [d.id, d.name]));
    return {
      court: l.court, label: l.label, club: this.club(t.clubId).name,
      tournament: { name: t.name, startDate: t.startDate, startTime: t.startTime, slotMinutes: t.slotMinutes, courts: t.courts, status: t.status },
      matches: this.s.matches.filter((m) => m.tournamentId === t.id && m.status !== 'void' && (l.court === undefined || m.court === l.court))
        .sort((a, b) => (a.slot ?? 1e9) - (b.slot ?? 1e9) || (a.court ?? 0) - (b.court ?? 0))
        .map((m) => ({
          id: m.id, stage: m.stage, pool: m.pool, round: m.round, slot: m.slot, court: m.court, division: m.divisionId ? divs.get(m.divisionId) : undefined,
          format: m.format, games: m.games, status: m.status, winner: m.winner, playedOn: m.playedOn,
          namesA: m.sideA.map((p) => name.get(p) ?? ''), namesB: m.sideB.map((p) => name.get(p) ?? ''), revision: m.revision ?? 0,
        })),
    };
  }

  async scorerSave(token: string, pin: string, matchId: string, patch: ScorePatch): Promise<ScoreSaved> {
    const { l, t } = this.checkLink(token, pin);
    const m = this.s.matches.find((x) => x.id === matchId);
    if (!m || m.tournamentId !== t.id || (l.court !== undefined && m.court !== l.court)) throw new ClubError('This match isn’t on your court. Ask the organiser.');
    if (m.status === 'void') throw new ClubError('The organiser cancelled this match.');
    // Same as the server (20261205120000): a save based on an older revision can't overwrite the desk. The same score
    // again (an answer lost on the way back) is fine. No revision = an older pad during rollout: accepted.
    const revision = m.revision ?? 0;
    if (patch.revision !== undefined && patch.revision !== revision) {
      const winner = patch.status === 'done' ? patch.winner : undefined;
      if (JSON.stringify(m.games) === JSON.stringify(patch.games) && m.status === patch.status && m.winner === winner) return { revision };
      throw new StaleScoreError('The desk changed this score.', { revision, games: m.games, status: m.status, winner: m.winner });
    }
    if (m.status === 'done' && patch.status === 'live') throw new ClubError('This match is already finished.');
    if (patch.status !== 'live' && patch.status !== 'done') throw new ClubError('Unknown match status');
    if (patch.status === 'done' && patch.winner !== 'A' && patch.winner !== 'B') throw new ClubError('A finished match needs a winner');
    if (badGames(patch.games)) {
      throw new ClubError('Scores aren’t in the right shape');
    }
    this.saveMatches([{ match: m, patch: { games: patch.games, status: patch.status, winner: patch.status === 'done' ? patch.winner : undefined, playedOn: patch.playedOn ?? m.playedOn, updatedAt: new Date().toISOString() } }]);
    return { revision: m.revision ?? 0 };
  }

  async setMySharing(playerId: string, share: Share) {
    const u = this.me();
    const p = this.s.players.find((x) => x.id === playerId && x.userId === u.id);
    if (!p) throw new ClubError('You can only change your own sharing');
    p.share = { record: !!share.record, tags: !!share.tags, training: !!share.training };
    if (!share.record && !share.tags && !share.training) this.s.summaries = this.s.summaries.filter((x) => x.playerId !== playerId);
    this.save();
  }

  async shareMySummary(playerId: string, data: SummaryData) {
    const u = this.me();
    const p = this.s.players.find((x) => x.id === playerId && x.userId === u.id);
    if (!p) throw new ClubError('You can only share your own summary');
    this.s.summaries = this.s.summaries.filter((x) => x.playerId !== playerId);
    this.s.summaries.push({ playerId, clubId: p.clubId, data, updatedAt: new Date().toISOString() });
    this.save();
  }

  private async organiserStreams(tournamentId: string): Promise<CourtStream[]> {
    const t = this.tournament(tournamentId);
    if (!isAdmin(this.role(t.clubId)) && !(await this.isPlatformAdmin())) {
      throw new ClubError('Only the club’s owner and admins can manage live streams');
    }
    const streams = this.s.courtStreams ??= {};
    return streams[tournamentId] ??= [];
  }

  async courtStreams(tournamentId: string): Promise<CourtStream[]> {
    return (await this.organiserStreams(tournamentId)).map(s => ({ ...s })).sort((a, b) => a.court - b.court);
  }

  async setCourtStream(tournamentId: string, court: number, videoId: string): Promise<CourtStream> {
    const streams = await this.organiserStreams(tournamentId);
    if (!Number.isInteger(court) || court < 1 || court > 64) throw new ClubError('Court must be between 1 and 64');
    if (!isYouTubeVideoId(videoId)) throw new ClubError('Enter a valid YouTube video ID');
    const index = streams.findIndex(s => s.court === court);
    const old = streams[index];
    const stream: CourtStream = old?.videoId === videoId
      ? old
      : { court, videoId, visible: old?.visible ?? false, status: 'unknown' };
    if (index < 0) streams.push(stream);
    else streams[index] = stream;
    this.save();
    return { ...stream };
  }

  async setCourtStreamVisible(tournamentId: string, court: number, visible: boolean): Promise<CourtStream> {
    const stream = (await this.organiserStreams(tournamentId)).find(s => s.court === court);
    if (!stream) throw new ClubError('Save a YouTube link for this court first');
    stream.visible = visible;
    this.save();
    return { ...stream };
  }

  async clearCourtStream(tournamentId: string, court: number): Promise<void> {
    const streams = await this.organiserStreams(tournamentId);
    const index = streams.findIndex(s => s.court === court);
    if (index >= 0) { streams.splice(index, 1); this.save(); }
  }

  async publicCourtStreams(slug: string): Promise<PublicCourtStream[]> {
    const t = this.s.tournaments.find(x => x.publicSlug === slug && x.isPublic && isApproved(x));
    if (!t) return [];
    return (this.s.courtStreams?.[t.id] ?? []).filter(s => s.visible)
      .map(({ court, videoId, status, embeddable, checkedAt }) => ({ court, videoId, status, embeddable, checkedAt }))
      .sort((a, b) => a.court - b.court);
  }

  async publicTournamentRev(slug: string): Promise<string | null> {
    const t = await this.publicTournament(slug);
    return t ? JSON.stringify(t) : null;
  }

  async publicTournament(slug: string): Promise<PublicTournament | null> {
    // The confirming read can follow a score saved in another demo tab.
    this.s = this.load(this.s);
    noteTieBreaks(this.s.divisions);
    const t = this.s.tournaments.find((x) => x.publicSlug === slug && x.isPublic && isApproved(x));
    if (!t) return null;
    const names = new Map(this.s.players.map((p) => [p.id, p.name]));
    const byId = new Map(this.s.players.map((p) => [p.id, p]));
    const divs = this.s.divisions.filter((d) => d.tournamentId === t.id).sort((a, b) => a.sort - b.sort);
    const kindOf = new Map(divs.map((d) => [d.id, d.kind]));
    return {
      name: t.name, startDate: t.startDate, startTime: t.startTime, slotMinutes: t.slotMinutes, status: t.status, club: this.club(t.clubId).name,
      divisions: divs.map(({ id, name, kind, pools, advance, format, koFormat, shape, extra, stageFormats, tieBreak }) => ({ id, name, kind, pools, advance, format, koFormat, shape, extra, stageFormats, tieBreak })),
      entries: this.s.entries.filter((e) => divs.some((d) => d.id === e.divisionId)).map((e) => ({ id: e.id, divisionId: e.divisionId, seed: e.seed, pool: e.pool, ...(e.status === 'withdrawn' ? { status: 'withdrawn' as const } : {}), names: e.playerIds.map((p) => names.get(p) ?? ''), duprs: e.playerIds.map((p) => (kindOf.get(e.divisionId) === 'singles' ? byId.get(p)?.duprSingles : byId.get(p)?.duprDoubles)) })),
      matches: this.s.matches.filter((m) => m.tournamentId === t.id).map((m) => ({
        id: m.id, divisionId: m.divisionId, stage: m.stage, pool: m.pool, round: m.round, bracketPos: m.bracketPos, slot: m.slot, court: m.court,
        entryA: m.entryA, entryB: m.entryB, games: m.games.map(g => publicScoreGame({ ...g })), status: m.status, winner: m.winner,
      })),
    };
  }

  async myClubMatches(): Promise<MyClubMatches[]> {
    const u = this.s.user;
    if (!u) return [];
    return this.s.players.filter((p) => p.userId === u.id && this.role(p.clubId)).map((p) => ({
      club: this.club(p.clubId), playerId: p.id,
      players: this.s.players.filter((x) => x.clubId === p.clubId),
      tournaments: this.s.tournaments.filter((t) => t.clubId === p.clubId),
      matches: this.s.matches.filter((m) => m.clubId === p.clubId && (m.sideA.includes(p.id) || m.sideB.includes(p.id))),
    }));
  }

  // ---------- Module 2: events board, registration, entries inbox, approval ----------
  // The demo user is also a RallyQ admin, so the approval queue can be tried.

  private regs(): Registration[] { return (this.s.registrations ??= []); }
  private tournament(id: string): ClubTournament { const t = this.s.tournaments.find((x) => x.id === id); if (!t) throw new ClubError('Tournament not found'); return t; }
  private today(): string { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  async updateTournamentDetails(id: string, patch: TournamentDetails) {
    const t = this.tournament(id);
    this.need(t.clubId, isStaff, 'Only coaches and admins can change the tournament');
    if (patch.name !== undefined && patch.name.trim().length < 2) throw new ClubError('Give the tournament a name');
    if (patch.link?.trim() && !/^https:\/\/[^\s<>"]+$/.test(patch.link.trim())) throw new ClubError('A link starts with https://');
    if (patch.upiId?.trim() && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$/.test(patch.upiId.trim())) throw new ClubError('A UPI ID looks like name@bank');
    for (const [k, v] of Object.entries(patch)) (t as unknown as Record<string, unknown>)[k] = typeof v === 'string' ? (v.trim() || undefined) : v;
    this.save();
  }

  async submitListing(id: string, listing: Listing): Promise<ListingStatus> {
    const t = this.tournament(id);
    this.need(t.clubId, isAdmin, 'Only club admins can post to the events board');
    if (listing !== 'none' && (!t.city || !t.venue)) throw new ClubError('Add the city and venue first');
    if (listing === 'listed' && !t.contact && !t.link) throw new ClubError('Add a contact number or a link so players can enter');
    // The listing goes on the board when RallyQ approves the tournament.
    t.listing = listing;
    t.listingStatus = listing === 'none' ? 'none' : isApproved(t) ? 'approved' : 'pending';
    t.rejectReason = undefined;
    this.save();
    return t.listingStatus;
  }

  private eventOf(t: ClubTournament, detail: boolean): PublicEvent {
    const open = !!t.registrationOpen && !t.drawnAt && t.listing !== 'listed' && (!t.entriesClose || this.today() <= t.entriesClose);
    return {
      slug: t.publicSlug, name: t.name, startDate: t.startDate, startTime: t.startTime, city: t.city, venue: t.venue, club: this.club(t.clubId).name,
      listing: t.listing ?? 'none', status: t.status, entryMode: t.entryMode ?? 'roster', registrationOpen: open && (t.entryMode === 'registration'), entriesClose: t.entriesClose,
      results: t.isPublic, drawn: !!t.drawnAt, contact: t.listing === 'listed' ? t.contact : undefined, link: t.listing === 'listed' ? t.link : undefined,
      about: detail ? t.about : undefined, upiId: detail ? t.upiId : undefined, posterUrl: t.posterUrl,
      divisions: this.s.divisions.filter((d) => d.tournamentId === t.id).sort((a, b) => a.sort - b.sort).map((d) => ({
        id: d.id, name: d.name, kind: d.kind, rules: d.rules ?? {}, taken: this.regs().filter((r) => r.divisionId === d.id && (r.status === 'pending' || r.status === 'accepted')).length,
      })),
    };
  }

  async publicEvents(): Promise<PublicEvent[]> {
    const from = new Date(); from.setDate(from.getDate() - 1);
    const min = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
    return this.s.tournaments.filter((t) => (t.listing ?? 'none') !== 'none' && t.listingStatus === 'approved' && t.startDate >= min && t.status !== 'done')
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.startTime.localeCompare(b.startTime) || a.name.localeCompare(b.name))
      .map((t) => this.eventOf(t, false));
  }

  async recentResults(): Promise<PublicEvent[]> {
    const from = new Date(); from.setDate(from.getDate() - 30);
    const min = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
    return this.s.tournaments.filter((t) => (t.listing ?? 'none') !== 'none' && t.listingStatus === 'approved' && t.status === 'done' && t.isPublic && t.startDate >= min)
      .sort((a, b) => b.startDate.localeCompare(a.startDate)).map((t) => this.eventOf(t, false));
  }

  async setPoster(t: ClubTournament, image: Blob): Promise<string> {
    const x = this.tournament(t.id);
    this.need(x.clubId, isStaff, 'Only the club’s coaches and admins can change the poster');
    if (image.size > 1_200_000) throw new ClubError('That picture is too big for the demo');
    x.posterUrl = await blobToDataUrl(image);
    this.save();
    return x.posterUrl;
  }

  async publicEvent(slug: string): Promise<PublicEvent | null> {
    const t = this.s.tournaments.find((x) => x.publicSlug === slug && x.listingStatus !== 'rejected' && isApproved(x)
      && (((x.listing ?? 'none') !== 'none' && x.listingStatus === 'approved') || x.entryMode === 'registration'));
    return t ? this.eventOf(t, true) : null;
  }

  private entryTaken(divisionId: string, players: EntryPerson[], except?: string): boolean {
    const phones = new Set(this.regs().filter((r) => r.divisionId === divisionId && isActive(r) && r.id !== except).flatMap((r) => r.players.map((p) => digits(p.phone)).filter(Boolean)));
    return players.some((p) => p.phone.trim() && phones.has(digits(p.phone)));
  }

  async registerEntry(divisionId: string, players: EntryPerson[], payment: 'unpaid' | 'venue' | 'claimed', paymentRef?: string) {
    const u = this.me();
    const d = this.s.divisions.find((x) => x.id === divisionId);
    if (!d) throw new ClubError('That event doesn’t exist');
    const t = this.tournament(d.tournamentId);
    if (!isApproved(t)) throw new ClubError('This tournament isn’t taking entries yet.');
    if (!this.eventOf(t, false).registrationOpen) throw new ClubError('Entries for this tournament are closed');
    const problem = entryProblem(d.kind, d.rules, players, true);
    if (problem) throw new ClubError(problem);
    if (this.regs().some((r) => r.divisionId === d.id && r.userId === u.id && isActive(r))) throw new ClubError('You already have an entry in this event. You can withdraw it and enter again.');
    if (this.entryTaken(d.id, players)) throw new ClubError('Someone with that phone number is already entered in this event');
    if (payment === 'claimed' && ((paymentRef ?? '').trim().length < 4)) throw new ClubError('Add the UPI reference number from your payment');
    const taken = this.regs().filter((r) => r.divisionId === d.id && (r.status === 'pending' || r.status === 'accepted')).length;
    const status = d.rules?.cap !== undefined && taken >= d.rules.cap ? 'waitlist' : 'pending';
    const r: Registration = { id: newId(), tournamentId: t.id, divisionId: d.id, clubId: d.clubId, userId: u.id, source: 'online', players: players.map((p) => ({ ...p, name: p.name.trim(), phone: p.phone.trim(), email: cleanEmail(p.email), duprId: p.duprId?.trim().toUpperCase() || undefined })), status, payment, paymentRef: paymentRef?.trim() || undefined, createdAt: new Date().toISOString() };
    this.regs().push(r);
    this.save();
    return { id: r.id, status: r.status };
  }

  async myEntries(): Promise<MyEntry[]> {
    const u = this.s.user;
    if (!u) return [];
    return this.regs().filter((r) => r.userId === u.id).map((r) => {
      const d = this.s.divisions.find((x) => x.id === r.divisionId) as Division;
      const t = this.tournament(r.tournamentId);
      return {
        id: r.id, status: r.status, payment: r.payment, paymentRef: r.paymentRef, note: r.note, players: r.players, division: d.name, kind: d.kind, fee: d.rules?.fee,
        slug: t.publicSlug, tournament: t.name, startDate: t.startDate, startTime: t.startTime, city: t.city, venue: t.venue, club: this.club(t.clubId).name,
        upiId: t.upiId, drawn: !!t.drawnAt, results: t.isPublic,
      };
    }).sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  /** Same rule as the server: signed in only. The demo keeps consents in memory (nothing leaves the phone). */
  readonly consents: { userId: string; purpose: ConsentPurpose; version: string; at: string }[] = [];
  async recordConsent(purpose: ConsentPurpose) {
    const u = this.me();
    this.consents.push({ userId: u.id, purpose, version: NOTICE_VERSION, at: new Date().toISOString() });
  }

  async withdrawMyEntry(id: string) {
    const u = this.me();
    const r = this.regs().find((x) => x.id === id && x.userId === u.id);
    if (!r) throw new ClubError('Entry not found');
    if (r.entryId) throw new ClubError('The draw is made. Ask the organiser to withdraw you.');
    if (isActive(r)) r.status = 'withdrawn';
    this.save();
  }

  async registrations(tournamentId: string): Promise<Registration[]> {
    const t = this.tournament(tournamentId);
    this.need(t.clubId, isStaff, 'Only coaches and admins can see entries');
    return this.regs().filter((r) => r.tournamentId === tournamentId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((r) => ({ ...r, players: r.players.map((p) => ({ ...p })) }));
  }

  /** Same acceptance association as the server; this never links an account. */
  private linkAcceptedStudio(r:Registration){
    if(r.status!=='accepted')return;
    const entry=r.entryId&&this.s.entries.find(e=>e.id===r.entryId);
    if(entry){r.studioPlayerIds=[...entry.playerIds];return;}
    const kind=this.s.divisions.find(d=>d.id===r.divisionId)?.kind;
    r.studioPlayerIds=r.players.map((person,i)=>{
      const key=person.duprId?.trim().toUpperCase();
      const previous=this.s.players.find(p=>p.id===r.studioPlayerIds?.[i]&&p.clubId===r.clubId&&!p.sample);
      const known=previous&&(previous.duprId?.trim().toUpperCase()||undefined)===key&&(key||previous.name===person.name.trim())?previous:key?this.s.players.find(p=>p.clubId===r.clubId&&!p.sample&&p.duprId?.trim().toUpperCase()===key):undefined;
      if(known)return known.id;
      const player:ClubPlayer={id:newId(),clubId:r.clubId,name:person.name.trim(),duprId:key,duprSingles:kind==='singles'?person.dupr:undefined,duprDoubles:kind==='doubles'?person.dupr:undefined,email:cleanEmail(person.email),share:{}};
      this.s.players.push(player);return player.id;
    });
  }

  async updateRegistration(id: string, patch: RegistrationPatch) {
    const r = this.regs().find((x) => x.id === id);
    if (!r) throw new ClubError('Entry not found');
    this.need(r.clubId, isStaff, 'Only coaches and admins can change entries');
    if (patch.players || patch.divisionId) {
      const d = this.s.divisions.find((x) => x.id === (patch.divisionId ?? r.divisionId));
      if (!d || d.tournamentId !== r.tournamentId) throw new ClubError('That event isn’t part of this tournament');
      const problem = entryProblem(d.kind, d.rules, patch.players ?? r.players, r.source === 'online');
      if (problem) throw new ClubError(problem);
    }
    // Same rule as the server (accept_within_cap): accepting can't take a category past its limit.
    if (patch.status === 'accepted' && r.status !== 'accepted') {
      const d = this.s.divisions.find((x) => x.id === (patch.divisionId ?? r.divisionId));
      const cap = d?.rules?.cap;
      const taken = this.regs().filter((x) => x.divisionId === d?.id && x.status === 'accepted' && x.id !== r.id).length;
      if (d && typeof cap === 'number' && taken >= cap) throw new ClubError(`${d.name} is full (${taken} of ${cap} accepted). Raise the limit in the tournament settings, or move someone out first.`);
    }
    if (patch.status) r.status = patch.status;
    if (patch.payment) r.payment = patch.payment;
    if (patch.note !== undefined) r.note = patch.note?.trim() || undefined;
    if (patch.players) r.players = patch.players.map((p) => ({ ...p, email: cleanEmail(p.email) }));
    if (patch.divisionId) r.divisionId = patch.divisionId;
    this.linkAcceptedStudio(r);
    this.save();
  }

  async addOfflineEntry(e: OfflineEntry) {
    this.need(e.clubId, isStaff, 'Only coaches and admins can add entries');
    const d = this.s.divisions.find((x) => x.id === e.divisionId);
    if (!d) throw new ClubError('That event doesn’t exist');
    const problem = entryProblem(d.kind, d.rules, e.players, false);
    if (problem) throw new ClubError(problem);
    const registration:Registration={ id: newId(), tournamentId: e.tournamentId, divisionId: e.divisionId, clubId: e.clubId, source: 'offline', players: e.players.map((p) => ({ ...p, email: cleanEmail(p.email) })), status: e.status, payment: e.payment, createdAt: new Date().toISOString() };
    this.regs().push(registration);this.linkAcceptedStudio(registration);
    this.save();
  }

  async importEntries(tournamentId: string, rows: ImportEntryRow[]): Promise<ImportResult> {
    const t = this.tournament(tournamentId);
    this.need(t.clubId, isStaff, 'Only the organiser can import entries');
    if (t.entryMode !== 'registration') throw new ClubError('Importing is for tournaments where players register');
    if (t.drawnAt) throw new ClubError('The draw is made. Add new players as late entries.');
    if (rows.length > 400) throw new ClubError('Import up to 400 rows at a time');
    const out: ImportResult = { added: 0, waitlisted: 0, skipped: 0, problems: [] };
    rows.forEach((x, i) => {
      const d = this.s.divisions.find((y) => y.id === x.divisionId && y.tournamentId === t.id);
      if (!d) { out.problems.push({ row: i + 1, error: 'That event isn’t part of this tournament' }); return; }
      // Same rule as the server: anyone already entered in this event (any status) is skipped.
      const known = new Set(this.regs().filter((r) => r.divisionId === d.id).flatMap((r) => r.players.map(personKey)));
      if (x.players.some((p) => known.has(personKey(p)))) { out.skipped++; return; }
      const problem = entryProblem(d.kind, d.rules, x.players, false);
      if (problem) { out.problems.push({ row: i + 1, error: problem }); return; }
      const taken = this.regs().filter((r) => r.divisionId === d.id && (r.status === 'pending' || r.status === 'accepted')).length;
      const status = d.rules?.cap !== undefined && taken >= d.rules.cap ? 'waitlist' : x.status;
      this.regs().push({ id: newId(), tournamentId: t.id, divisionId: d.id, clubId: d.clubId, source: 'offline', players: x.players.map((p) => ({ ...p, name: p.name.trim(), phone: p.phone.trim(), email: cleanEmail(p.email) })), status, payment: x.payment, createdAt: new Date().toISOString() });
      this.linkAcceptedStudio(this.regs().at(-1)!);
      out.added++;
      if (status === 'waitlist') out.waitlisted++;
    });
    this.save();
    return out;
  }

  async checkEntry(divisionId: string, players: EntryPerson[], exceptId?: string): Promise<string | null> {
    const d = this.s.divisions.find((x) => x.id === divisionId);
    if (!d) return 'That event doesn’t exist';
    if (!isStaff(this.role(d.clubId))) return 'Only the organiser can do this';
    return entryProblem(d.kind, d.rules, players, false) ?? (this.entryTaken(d.id, players, exceptId) ? 'Someone with that phone number is already entered in this event' : null);
  }

  // Support sessions: the demo admin already belongs to the demo clubs, so these only record the reason.
  private audit: AuditRow[] = [];
  async startSupport(clubId: string, reason: string) {
    if (reason.trim().length < 3) throw new ClubError('Say why you are opening this club (3+ characters)');
    this.audit.unshift({ at: new Date().toISOString(), action: 'support_start', detail: reason.trim(), clubId });
    return null;
  }
  async endSupport(clubId: string) { this.audit.unshift({ at: new Date().toISOString(), action: 'support_end', detail: '', clubId }); }
  async supportSessions(): Promise<SupportSession[]> { return []; }
  async deleteTournament(id: string, confirmName: string) {
    const t = this.tournament(id);
    this.need(t.clubId, isAdmin, 'Only the club’s owner and admins (or RallyQ admins) can delete a tournament');
    const divs = new Set(this.s.divisions.filter((d) => d.tournamentId === id).map((d) => d.id));
    if (this.s.entries.some((e) => divs.has(e.divisionId)) || this.s.matches.some((m) => m.tournamentId === id && m.status !== 'void') || (this.s.registrations ?? []).some((r) => divs.has(r.divisionId))) throw new ClubError('People have entered this tournament. Cancel it instead, so nothing is lost.');
    if (confirmName.trim() !== t.name.trim()) throw new ClubError('Type the tournament name exactly to confirm');
    this.s.divisions = this.s.divisions.filter((d) => d.tournamentId !== id);
    this.s.tournaments = this.s.tournaments.filter((x) => x.id !== id);
    if (this.s.courtStreams) delete this.s.courtStreams[id];
    this.audit.unshift({ at: new Date().toISOString(), action: 'tournament_delete', detail: t.name, clubId: t.clubId, tournamentId: id });
    this.save();
  }
  async cancelTournament(id: string, reason: string) {
    const t = this.tournament(id);
    this.need(t.clubId, isAdmin, 'Only the club’s owner and admins (or RallyQ admins) can cancel a tournament');
    if (t.status === 'done') throw new ClubError('It has finished. Archive it instead.');
    if (t.cancelledAt) throw new ClubError('It is already cancelled');
    if (reason.trim().length < 4) throw new ClubError('Give players a reason (4+ characters)');
    Object.assign(t, { cancelledAt: new Date().toISOString(), cancelReason: reason.trim(), registrationOpen: false, listing: 'none' });
    this.audit.unshift({ at: new Date().toISOString(), action: 'tournament_cancel', detail: `${t.name} · ${reason.trim()}`, clubId: t.clubId, tournamentId: id });
    this.save();
  }
  async archiveTournament(id: string, archive: boolean) {
    const t = this.tournament(id);
    this.need(t.clubId, isAdmin, 'Only the club’s owner and admins (or RallyQ admins) can archive a tournament');
    if (archive && t.status !== 'done' && !t.cancelledAt) throw new ClubError('Only finished or cancelled tournaments can be archived');
    t.archivedAt = archive ? new Date().toISOString() : undefined;
    this.audit.unshift({ at: new Date().toISOString(), action: archive ? 'tournament_archive' : 'tournament_unarchive', detail: t.name, clubId: t.clubId, tournamentId: id });
    this.save();
  }
  async platformAudit() { return [...this.audit]; }

  async addKnockoutStage(division: Division, advance: number) {
    const d = this.s.divisions.find((x) => x.id === division.id);
    if (!d) throw new ClubError('Event not found');
    this.need(d.clubId, isStaff, 'Only coaches and admins can change the format');
    if (d.shape === 'ko' || d.advance > 0) throw new ClubError('This event already has knockouts');
    d.advance = advance; d.extra = 0; this.save();
  }

  async applyDraw(tournamentId: string, plan: DrawPlan) {
    const t = this.tournament(tournamentId);
    this.need(t.clubId, isStaff, 'Only coaches and admins can make the draw');
    if (t.drawnAt) throw new ClubError('The draw is already made');
    if (!isApproved(t)) throw new ClubError(NOT_APPROVED);
    const now = new Date().toISOString();
    const existing=new Set(this.s.players.map(p=>p.id));
    this.s.players.push(...plan.players.filter(p=>!existing.has(p.id)));
    if (plan.timing) Object.assign(t, plan.timing);
    for (const d of plan.divisions) {
      const i = this.s.divisions.findIndex((y) => y.id === d.id);
      if (i >= 0) this.s.divisions[i] = { ...d };
    }
    this.s.entries.push(...plan.entries);
    this.s.matches.push(...plan.matches.map((m) => ({ ...m, updatedAt: now })));
    for (const l of plan.links) { const r = this.regs().find((x) => x.id === l.registrationId); if (r) r.entryId = l.entryId; }
    t.drawnAt = now;
    t.registrationOpen = false;
    this.save();
  }

  async isPlatformAdmin() { return !!this.s.user; }

  async listingQueue(): Promise<ListingReview[]> {
    this.me();
    const month = Date.now() - 30 * 86400_000;
    return this.s.tournaments.filter((t) => (t.listing ?? 'none') !== 'none' && (t.listingStatus === 'pending' || (t.reviewedAt && Date.parse(t.reviewedAt) > month)))
      .sort((a, b) => Number(b.listingStatus === 'pending') - Number(a.listingStatus === 'pending') || a.startDate.localeCompare(b.startDate))
      .map((t) => {
        const c = this.club(t.clubId);
        return {
          id: t.id, name: t.name, startDate: t.startDate, startTime: t.startTime, city: t.city, venue: t.venue, about: t.about, contact: t.contact, link: t.link,
          listing: t.listing ?? 'none', listingStatus: t.listingStatus ?? 'none', rejectReason: t.rejectReason, reviewedAt: t.reviewedAt, slug: t.publicSlug, club: c.name,
          verified: !!c.verified, postedBy: 'organiser (demo)', posterUrl: t.posterUrl,
          divisions: this.s.divisions.filter((d) => d.tournamentId === t.id).map((d) => ({ name: d.name, kind: d.kind, rules: d.rules ?? {} })),
        };
      });
  }

  async reviewListing(id: string, approve: boolean, reason?: string) {
    this.me();
    const t = this.tournament(id);
    if (!approve && (reason ?? '').trim().length < 3) throw new ClubError('Give the organiser a reason');
    t.listingStatus = approve && isApproved(t) ? 'approved' : approve ? 'pending' : 'rejected';
    t.rejectReason = approve ? undefined : reason?.trim();
    t.reviewedAt = new Date().toISOString();
    if (approve) this.club(t.clubId).verified = true;
    this.save();
  }

  async addPlatformAdmin(): Promise<void> { throw new ClubError('In the demo you’re the only RallyQ admin. Add admins on the real server.'); }
  async platformAdmins() { return this.s.user ? [{ email: this.s.user.email, addedAt: new Date().toISOString() }] : []; }

  // ---------- Admin dashboard: the same answers as the server, from the demo on this phone ----------
  async adminOverview(): Promise<AdminOverview> {
    this.me();
    const today = new Date().toISOString().slice(0, 10);
    const thisWeek = weekStart(today);
    const done = this.s.matches.filter((m) => m.status === 'done');
    const ts = this.s.tournaments;
    return {
      clubs: this.s.clubs.length, verifiedClubs: this.s.clubs.filter((c) => c.verified).length,
      upcoming: ts.filter((t) => t.status !== 'done' && t.startDate > today).length,
      live: ts.filter((t) => t.status === 'live' && t.startDate <= today).length,
      finished: ts.filter((t) => t.status === 'done').length,
      toReview: ts.filter((t) => (t.listing ?? 'none') !== 'none' && t.listingStatus === 'pending').length,
      entriesWeek: (this.s.registrations ?? []).filter((r) => r.createdAt.slice(0, 10) >= thisWeek).length,
      matchesWeek: done.filter((m) => m.updatedAt.slice(0, 10) >= thisWeek).length,
      accounts: 1, accountsWeek: 0,
      weeks: weeklyCounts(done.map((m) => m.updatedAt), today),
    };
  }

  async adminClubs(): Promise<AdminClub[]> {
    const u = this.me();
    return this.s.clubs.map((c) => {
      const ts = this.s.tournaments.filter((t) => t.clubId === c.id);
      const owners = this.s.members.filter((m) => m.clubId === c.id && m.role === 'owner').map((m) => (m.userId === u.id ? u.email : `${m.name} (demo)`));
      return {
        id: c.id, name: c.name, city: c.city, verified: !!c.verified, isTest: false, trusted: this.trusted(c.id), hosting: c.hosting ?? 'approved', logoUrl: c.logoUrl, hostingPhone: c.hostingPhone, hostingNote: c.hostingNote, hostingReason: c.hostingReason, owners,
        members: this.s.members.filter((m) => m.clubId === c.id).length, tournaments: ts.length,
        lastEvent: ts.map((t) => t.startDate).sort().pop(),
      };
    });
  }

  async adminClub(id: string): Promise<AdminClubDetail> {
    const u = this.me();
    const c = this.club(id);
    const order: Role[] = ['owner', 'admin', 'coach', 'player'];
    return {
      id: c.id, name: c.name, city: c.city, verified: !!c.verified, isTest: false, hosting: c.hosting ?? 'approved', logoUrl: c.logoUrl, hostingPhone: c.hostingPhone, hostingNote: c.hostingNote, hostingReason: c.hostingReason,
      people: this.s.members.filter((m) => m.clubId === id).sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))
        .map((m) => ({ name: m.name, email: m.userId === u.id ? u.email : undefined, role: m.role, helper: false })),
      tournaments: this.s.tournaments.filter((t) => t.clubId === id).sort((a, b) => b.startDate.localeCompare(a.startDate))
        .map((t) => ({ id: t.id, name: t.name, startDate: t.startDate, status: t.status })),
    };
  }

  async setClubHosting(id: string, approve: boolean, reason?: string) {
    this.me();
    if (!approve && (reason ?? '').trim().length < 3) throw new ClubError('Give the organiser a reason');
    const c = this.club(id);
    c.hosting = approve ? 'approved' : 'rejected'; c.hostingReason = approve ? undefined : reason!.trim().slice(0, 300);
    this.save();
  }
  async requestHosting(clubId: string, phone: string, note: string) {
    this.need(clubId, isAdmin, 'Only the club’s owner and admins can add the club’s contact number');
    const c = this.club(clubId);
    if (phone.replace(/\D/g, '').length < 10) throw new ClubError('Add a phone number RallyQ can call (10 digits)');
    c.hostingPhone = phone.trim().slice(0, 20); c.hostingNote = note.trim().slice(0, 500) || undefined; c.hostingReason = undefined;
    this.save();
  }
  async setClubVerified(id: string, verified: boolean) { this.me(); this.club(id).verified = verified; this.save(); }

  // ---------- Tournament approval: the same rules as the server ----------
  async submitTournament(id: string, expectedPlayers?: number): Promise<Approval> {
    const t = this.tournament(id);
    this.need(t.clubId, isStaff, 'Only the club’s organisers can submit this tournament');
    if (isApproved(t)) return 'approved';
    if (t.status === 'done') throw new ClubError('This tournament is finished');
    if (!this.s.divisions.some((d) => d.tournamentId === id)) throw new ClubError('Add at least one event first');
    if (expectedPlayers !== undefined && (!Number.isInteger(expectedPlayers) || expectedPlayers < 0 || expectedPlayers > 2000)) throw new ClubError('Expected players should be between 0 and 2000');
    const trusted = this.trusted(t.clubId);
    t.approval = trusted ? 'approved' : 'submitted';
    t.approvalReason = undefined; t.approvalRequestedAt = new Date().toISOString();
    if (expectedPlayers !== undefined) t.approvalExpected = expectedPlayers;
    if (trusted && (t.listing ?? 'none') !== 'none') t.listingStatus = 'approved';
    this.save();
    return t.approval;
  }

  async approvalQueue(): Promise<ApprovalRequest[]> {
    this.me();
    const month = Date.now() - 30 * 86400_000;
    return this.s.tournaments.filter((t) => t.approval === 'submitted' || (t.approvalRequestedAt && t.approval && t.approval !== 'draft' && Date.parse(t.approvalRequestedAt) > month))
      .sort((a, b) => Number(b.approval === 'submitted') - Number(a.approval === 'submitted') || (b.approvalRequestedAt ?? '').localeCompare(a.approvalRequestedAt ?? ''))
      .map((t) => {
        const c = this.club(t.clubId);
        return {
          id: t.id, name: t.name, startDate: t.startDate, startTime: t.startTime, city: t.city, venue: t.venue, club: c.name, clubId: c.id, trusted: this.trusted(c.id),
          upiId: t.upiId, entryMode: t.entryMode ?? 'roster', listing: t.listing ?? 'none', approval: t.approval ?? 'approved', reason: t.approvalReason,
          expected: t.approvalExpected, requestedAt: t.approvalRequestedAt, courts: t.courts, mine: false,
          entries: this.regs().filter((r) => r.tournamentId === t.id && (r.status === 'pending' || r.status === 'accepted')).length,
          divisions: this.s.divisions.filter((d) => d.tournamentId === t.id).sort((a, b) => a.sort - b.sort).map((d) => ({ name: d.name, kind: d.kind, fee: d.rules?.fee, cap: d.rules?.cap })),
        };
      });
  }

  /** In the demo you organise every club, so the server's "not your own club" rule is left out here (the SQL check covers it). */
  async decideTournament(id: string, approve: boolean, reason?: string) {
    this.me();
    const t = this.tournament(id);
    if (isApproved(t)) throw new ClubError('This tournament is already approved');
    if (!approve && (reason ?? '').trim().length < 3) throw new ClubError('Give the club a reason');
    t.approval = approve ? 'approved' : 'rejected';
    t.approvalReason = approve ? undefined : reason!.trim().slice(0, 300);
    if (approve && (t.listing ?? 'none') !== 'none') { t.listingStatus = 'approved'; t.reviewedAt = new Date().toISOString(); }
    this.save();
  }

  async setClubTrusted(id: string, trusted: boolean) {
    this.me();
    this.club(id).trusted = trusted;
    if (trusted) {
      for (const t of this.s.tournaments) {
        if (t.clubId !== id || isApproved(t) || t.status === 'done') continue;
        t.approval = 'approved'; t.approvalReason = undefined;
        if ((t.listing ?? 'none') !== 'none') t.listingStatus = 'approved';
      }
    }
    this.save();
  }

  // ---------- Testimonials ----------
  private testimonials(): Testimonial[] { return (this.s.testimonials ??= []); }

  async clubTestimonials(clubId: string): Promise<Testimonial[]> {
    this.need(clubId, isAdmin, 'Only the club’s owner and admins can see testimonials');
    return this.testimonials().filter((t) => t.clubId === clubId && t.status !== 'withdrawn').sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((t) => ({ ...t, photoUrl: t.photoPath }));
  }

  async submitTestimonial(input: NewTestimonial) {
    this.need(input.clubId, isAdmin, 'Only the club’s owner and admins can share a testimonial');
    if (!this.s.tournaments.some((t) => t.clubId === input.clubId && t.status === 'done')) throw new ClubError('Share your experience after your first finished tournament');
    const quote = input.quote.trim(); const name = input.personName.trim(); const role = input.personRole.trim();
    if (!input.consent) throw new ClubError('Tick the box to let RallyQ use it');
    if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) throw new ClubError('Pick a rating from 1 to 5');
    if (quote.length < 10) throw new ClubError('Write a few words (at least 10 characters)');
    if (quote.length > TESTIMONIAL_MAX) throw new ClubError('Keep it to 400 characters');
    if (name.length < 2 || role.length < 2) throw new ClubError('Add your name and role');
    if (hasContactDetails(quote) || hasContactDetails(name) || hasContactDetails(role)) throw new ClubError('Please leave out phone numbers and email addresses');
    if (this.testimonials().filter((t) => t.clubId === input.clubId && t.status === 'pending').length >= 5) throw new ClubError('You already have 5 waiting for RallyQ. Withdraw one first.');
    if (input.photo && input.photo.size > 1_000_000) throw new ClubError('That photo is too big');
    const photo = input.photo ? await blobToDataUrl(input.photo) : undefined;
    this.testimonials().push({ id: newId(), clubId: input.clubId, rating: input.rating, quote, personName: name.slice(0, 80), personRole: role.slice(0, 80), photoPath: photo, status: 'pending', featured: false, createdAt: new Date().toISOString() });
    this.save();
  }

  async withdrawTestimonial(id: string) {
    const t = this.testimonials().find((x) => x.id === id);
    if (!t) throw new ClubError('Testimonial not found');
    this.need(t.clubId, isAdmin, 'Testimonial not found');
    Object.assign(t, { status: 'withdrawn' as TestimonialStatus, featured: false, quote: '', photoPath: undefined });
    this.save();
  }

  async adminTestimonials(): Promise<Testimonial[]> {
    this.me();
    return this.testimonials().filter((t) => t.status !== 'withdrawn')
      .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || Number(b.featured) - Number(a.featured) || b.createdAt.localeCompare(a.createdAt))
      .map((t) => ({ ...t, club: this.club(t.clubId).name, photoUrl: t.photoPath }));
  }

  async setTestimonial(id: string, status: 'approved' | 'hidden', featured: boolean) {
    this.me();
    const t = this.testimonials().find((x) => x.id === id);
    if (!t || t.status === 'withdrawn') throw new ClubError('Testimonial not found (the club may have withdrawn it)');
    if (featured && status !== 'approved') throw new ClubError('Only an approved testimonial can be featured');
    t.status = status; t.featured = featured;
    this.save();
  }

  async adminTournaments(): Promise<AdminTournament[]> {
    this.me();
    return [...this.s.tournaments].sort((a, b) => b.startDate.localeCompare(a.startDate)).map((t) => {
      const ms = this.s.matches.filter((m) => m.tournamentId === t.id && m.status !== 'void');
      return {
        id: t.id, name: t.name, club: this.club(t.clubId).name, clubId: t.clubId, isTest: false, startDate: t.startDate, startTime: t.startTime, status: t.status,
        listing: t.listing ?? 'none', listingStatus: t.listingStatus ?? 'none', slug: t.publicSlug, results: t.isPublic,
        registrations: (this.s.registrations ?? []).filter((r) => r.tournamentId === t.id && ['pending', 'accepted', 'waitlist'].includes(r.status)).length,
        matches: ms.length, matchesDone: ms.filter((m) => m.status === 'done').length, eventPin: this.s.eventPins?.[t.id], deskPin: this.s.desks?.[t.id]?.pin, deskToken: this.s.desks?.[t.id]?.token,
      };
    });
  }

  async adminSetTournamentStatus(id: string, status: 'live' | 'done') {
    this.me();
    if (status !== 'live' && status !== 'done') throw new ClubError('Choose live or finished');
    this.tournament(id).status = status;
    this.save();
  }

  // ---------- Admin command centre (same rules as migration 20261114100000) ----------
  private adminOnly() { this.me(); }
  private purgeTournaments(ids: Set<string>) {
    const divs = new Set(this.s.divisions.filter((d) => ids.has(d.tournamentId)).map((d) => d.id));
    this.s.matches = this.s.matches.filter((m) => !(m.tournamentId && ids.has(m.tournamentId)));
    this.s.entries = this.s.entries.filter((e) => !divs.has(e.divisionId));
    this.s.divisions = this.s.divisions.filter((d) => !ids.has(d.tournamentId));
    this.s.registrations = (this.s.registrations ?? []).filter((r) => !ids.has(r.tournamentId));
    this.s.scorerLinks = (this.s.scorerLinks ?? []).filter((l) => !ids.has(l.tournamentId));
    for (const id of ids) { delete this.s.eventPins?.[id]; delete this.s.desks?.[id]; }
    this.s.tournaments = this.s.tournaments.filter((t) => !ids.has(t.id));
  }
  async adminDeleteTournament(tournamentId: string, confirmName: string) {
    this.adminOnly();
    const t = this.tournament(tournamentId);
    if (t.status === 'live') throw new ClubError('This tournament is live. Mark it finished first, then delete it.');
    if (confirmName.trim() !== t.name.trim()) throw new ClubError('Type the tournament name exactly to confirm');
    const matches = this.s.matches.filter((m) => m.tournamentId === t.id).length;
    this.audit.unshift({ at: new Date().toISOString(), action: 'admin_tournament_delete', detail: `${t.name} (${t.startDate}): ${matches} match(es), status ${t.status}`, clubId: t.clubId, tournamentId: t.id });
    this.purgeTournaments(new Set([t.id]));
    this.save();
  }
  async adminDeleteClub(clubId: string, confirmName: string) {
    this.adminOnly();
    const c = this.club(clubId);
    const mine = this.s.tournaments.filter((t) => t.clubId === c.id);
    if (mine.some((t) => t.status === 'live')) throw new ClubError('This club has a live tournament. Mark it finished first, then delete the club.');
    if (confirmName.trim() !== c.name.trim()) throw new ClubError('Type the club name exactly to confirm');
    this.audit.unshift({ at: new Date().toISOString(), action: 'admin_club_delete', detail: `${c.name} (${c.city ?? 'no city'}): ${mine.length} tournament(s)`, clubId: c.id });
    this.purgeTournaments(new Set(mine.map((t) => t.id)));
    const keep = (x: { clubId: string }) => x.clubId !== c.id;
    this.s.matches = this.s.matches.filter(keep); this.s.players = this.s.players.filter(keep); this.s.members = this.s.members.filter(keep);
    this.s.summaries = this.s.summaries.filter(keep); this.s.testimonials = (this.s.testimonials ?? []).filter(keep);
    this.s.clubs = this.s.clubs.filter((x) => x.id !== c.id);
    this.save();
  }
  async adminEditMatchResult(match: ClubMatch, games: ClubMatch['games'], reason: string) {
    this.adminOnly();
    const current = this.s.matches.find((m) => m.id === match.id);
    if (!current || current.status !== 'done' || current.updatedAt !== match.updatedAt) throw new ClubError('This result changed. Reload before editing it.');
    if (reason.trim().length < 3 || reason.trim().length > 300) throw new ClubError('Enter a reason of 3 to 300 characters');
    const { winner } = matchResult({ games, format: current.format });
    if (!winner) throw new ClubError('Enter enough games to decide the match');
    if (!['pool', 'friendly'].includes(current.stage) && winner !== current.winner) throw new ClubError('A knockout winner cannot change here, because the bracket depends on it');
    const next = { ...current, games, winner, updatedAt: new Date().toISOString(), revision: (current.revision ?? 0) + 1 };
    this.s.matches = this.s.matches.map((m) => m.id === current.id ? next : m);
    this.audit.unshift({ at: new Date().toISOString(), action: 'admin_result_edit', detail: `match ${current.id}: ${reason.trim()}`, clubId: current.clubId, tournamentId: current.tournamentId });
    this.save();
    this.broadcastScore(next);
  }
  async adminClubMembers(clubId: string): Promise<AdminMember[]> {
    const u = this.me(); this.club(clubId);
    const order: Role[] = ['owner', 'admin', 'coach', 'player'];
    return this.s.members.filter((m) => m.clubId === clubId).sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))
      .map((m) => ({ userId: m.userId, name: m.name, email: m.userId === u.id ? u.email : this.s.emails?.[m.userId], role: m.role, helper: false }));
  }
  private owners(clubId: string) { return this.s.members.filter((m) => m.clubId === clubId && m.role === 'owner').length; }
  async adminSetMemberRole(clubId: string, userId: string, role: Role) {
    this.adminOnly();
    const m = this.s.members.find((x) => x.clubId === clubId && x.userId === userId);
    if (!m) throw new ClubError('That person is not in this club');
    if (m.role === 'owner' && role !== 'owner' && this.owners(clubId) < 2) throw new ClubError('A club needs an owner. Make someone else an owner first.');
    this.audit.unshift({ at: new Date().toISOString(), action: 'admin_role_set', detail: `${userId}: ${m.role} to ${role}`, clubId });
    m.role = role;
    this.save();
  }
  async adminAddClubMember(clubId: string, email: string, role: Role): Promise<'added' | 'invited'> {
    const u = this.me(); this.club(clubId);
    const em = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) || em.length > 200) throw new ClubError('Enter a valid email');
    // The demo has no other accounts: yourself joins as that role; anyone else is a person on this phone, kept by email.
    const userId = em === u.email.toLowerCase() ? u.id : `demo-${em}`;
    const existing = this.s.members.find((x) => x.clubId === clubId && x.userId === userId);
    if (existing) existing.role = role;
    else this.s.members.push({ clubId, userId, role, name: em.split('@')[0] });
    if (userId !== u.id) (this.s.emails ??= {})[userId] = em;
    this.audit.unshift({ at: new Date().toISOString(), action: 'admin_role_add', detail: `${em} as ${role}`, clubId });
    this.save();
    return 'added';
  }
  async adminRemoveClubMember(clubId: string, userId: string) {
    this.adminOnly();
    const m = this.s.members.find((x) => x.clubId === clubId && x.userId === userId);
    if (!m) throw new ClubError('That person is not in this club');
    if (m.role === 'owner' && this.owners(clubId) < 2) throw new ClubError('A club needs an owner. Make someone else an owner first.');
    this.audit.unshift({ at: new Date().toISOString(), action: 'admin_role_remove', detail: `${userId} (was ${m.role})`, clubId });
    this.s.members = this.s.members.filter((x) => x !== m);
    this.save();
  }

  async removePlatformAdmin(email: string) {
    const u = this.me();
    if (email.trim().toLowerCase() !== u.email.toLowerCase()) throw new ClubError('That email isn’t an admin');
    throw new ClubError('You can’t remove the last admin');
  }
}
