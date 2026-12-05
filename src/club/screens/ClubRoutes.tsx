import type { Go, Route } from '../../navigation';
import {MyStudio} from '../../rallyq/studio/MyStudio';
import { LiveStreams } from '../../rallyq/organiser/LiveStreams';
import {RallyDesk} from '../../rallyq/desk/RallyDesk';
import {RallyAdmin} from '../../rallyq/admin/RallyAdmin';
import { AdminClubView, AdminDashboard, adminSectionOf } from './Admin';
import { ResultsDupr } from './ResultsDupr';
import { PrivacyNotice } from './PrivacyNotice';
import { PlayerStudio } from './studio/Studio';
import { Claim } from './studio/Claim';
import { ClubResultsTab, ClubTournamentsTab } from '../../clubApp/Tabs';
import { ClubView, PlayerView, Sharing } from './ClubView';
import { EnterEvent, EventPage, EventsBoard, MyEntries, PostEvent } from './Events';
import { DeskApp, OldDeskLink } from './DeskApp';
import { ClubHub, ClubJoin, ClubNew, ClubSignIn, DemoStart } from './Hub';
import { EntriesInbox } from './Inbox';
import { CourtScorer, DuprExport, Entries, ScorerLinks } from './Organiser';
import { ScoreMatch } from './Score';
import { Results, TournamentNew, TournamentView } from './Tournament';
import { RallyLive } from '../../rallyq/live/RallyLive';
import { serverBackend } from '..';
import { useLoad } from './common';

/** A shared results link shows the RallyQ Live board while the event is live (BigShots 5 Dec); groups and knockouts are one tap away. */
function ResultsOrLive({ id, go }: { id: string; go: Go }) {
  const [slug, query] = id.split('?');
  const tables = new URLSearchParams(query).has('tables') || new URLSearchParams(query).has('court');
  const t = useLoad(async () => (tables ? null : (await serverBackend()?.publicTournament(slug)) ?? null), [slug, tables]);
  if (!tables && t.loading) return null;
  if (!tables && t.data?.status === 'live') return <>
    <RallyLive go={go} slug={slug} />
    <a href={'#/results/' + slug + '?tables=1'} className="btn" style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 50, background: 'var(--ball, #D9F24A)', color: '#06140D', borderRadius: 999, padding: '12px 18px', fontWeight: 700, minHeight: 44 }}>Groups &amp; knockouts →</a>
  </>;
  return <Results key={id} slug={id} go={go} />;
}

/** All Club mode screens. Loaded only when Club mode is opened, so the personal app stays small. */
export default function ClubRoutes({ route, go, back }: { route: Route; go: Go; back: () => void }) {
  const id = route.id ?? '';
  switch (route.name) {
    case 'club': return <ClubHub go={go} onBack={() => go('home')} />;
    case 'club-signin': return <ClubSignIn key="signin" go={go} onBack={back} />;
    case 'demo': return <DemoStart go={go} onBack={back} />;
    case 'admin-login': return <ClubSignIn key="admin" admin go={go} onBack={() => go('events')} />;
    case 'club-new': return <ClubNew go={go} onBack={back} />;
    case 'club-join': return <ClubJoin key={id} code={id} go={go} onBack={() => go('club')} />;
    case 'club-tournaments': return <ClubTournamentsTab go={go} />;
    case 'club-results': return <ClubResultsTab go={go} />;
    case 'club-view': return <ClubView key={id} clubId={id} go={go} onBack={() => go('club')} />;
    case 'club-player': return <PlayerView key={id} playerId={id} go={go} onBack={back} />;
    case 'club-player-studio': return id === 'profile' ? <PlayerStudio section={id} go={go} /> : <MyStudio key={id} section={id} go={go} />;
    case 'club-claim': return <Claim key={id} id={id} go={go} />;
    case 'club-sharing': return <Sharing key={id} playerId={id} go={go} onBack={back} />;
    case 'club-tournament': return <TournamentView key={id} id={id} go={go} onBack={back} />;
    case 'club-tournament-new': return <TournamentNew key={id} clubId={id} go={go} onBack={back} />;
    case 'club-score': return <ScoreMatch key={id} matchId={id} go={go} onBack={back} />;
    case 'club-desk': return <RallyDesk key={id} id={id} go={go} onBack={back} />;
    case 'club-streams': return <LiveStreams key={id} id={id} go={go} />;
    case 'club-scorers': return <ScorerLinks key={id} id={id} go={go} onBack={back} />;
    case 'club-entries': return <Entries key={id} id={id} go={go} onBack={back} />;
    case 'club-results-dupr': return <ResultsDupr key={id} id={id} go={go} onBack={back} />;
    case 'club-dupr': return <DuprExport key={id} id={id} go={go} onBack={back} />;
    case 'court': return <CourtScorer key={id} token={id} />;
    case 'helper': return <OldDeskLink go={go} />;
    case 'desk': return <DeskApp key={id.split('~')[0]} id={id} go={go} />;
    case 'results': return <ResultsOrLive key={id} id={id} go={go} />;
    case 'data-privacy': return <PrivacyNotice go={go} />;
    case 'events': return <EventsBoard key={id} go={go} robot={id === 'robot'} focus={id && id !== 'robot' ? id : undefined} />;
    case 'event': return <EventPage key={id} slug={id} go={go} onBack={() => (window.history.length > 1 ? back() : go('events'))} />;
    case 'event-enter': return <EnterEvent key={id} id={id} go={go} onBack={back} />;
    case 'my-entries': return <MyEntries go={go} onBack={back} />;
    case 'events-post': return <PostEvent go={go} onBack={back} />;
    // Old link to the listings queue: now a section of the admin dashboard.
    case 'admin-listings': return <AdminDashboard section="approvals" go={go} onBack={() => go('events')} />;
    case 'admin': return !id ? <RallyAdmin go={go} /> : <AdminDashboard section={adminSectionOf(id) ?? 'overview'} go={go} onBack={() => go('events')} />;
    case 'admin-club': return <AdminClubView key={id} id={id} go={go} onBack={back} />;
    case 'club-inbox': return <EntriesInbox key={id} id={id} go={go} onBack={back} />;
    default: return null;
  }
}
