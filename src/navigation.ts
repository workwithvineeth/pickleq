import { flushSync } from 'react-dom';
import { useCallback, useEffect, useState } from 'react';

export type Tab = 'home' | 'matches' | 'events' | 'train' | 'stats' | 'coach';
export type RouteName = Tab | 'receipts' | 'log' | 'backfill' | 'settings' | 'trash' | 'backup' | 'ratings' | 'goals' | 'session-new' | 'session' | 'match' | 'edit' | 'details' | 'clips' | 'tournaments' | 'tournament-new' | 'tournament' | 'tournament-edit' | 'coach-task' | 'conversation' | 'coach-settings' | 'report' | 'help' | 'privacy'
  | 'club' | 'club-signin' | 'club-new' | 'club-join' | 'club-view' | 'club-player' | 'club-tournament' | 'club-tournament-new' | 'club-score' | 'club-sharing' | 'results'
  | 'club-desk' | 'club-streams' | 'club-scorers' | 'club-entries' | 'club-dupr' | 'club-results-dupr' | 'court' | 'helper' | 'desk'
  | 'event' | 'event-enter' | 'my-entries' | 'admin-listings' | 'admin-login' | 'demo' | 'admin' | 'admin-club' | 'events-post' | 'club-inbox'
  | 'club-tournaments' | 'club-results' | 'club-player-studio' | 'club-claim' | 'live' | 'public-player' | 'club-tv' | 'club-social' | 'overlay' | 'wall' | 'data-privacy' | 'players' | 'claim-status';
export interface Route { name: RouteName; id?: string }

const simple: RouteName[] = ['receipts', 'data-privacy', 'admin-login', 'demo', 'club-tournaments', 'club-results', 'my-entries', 'admin-listings', 'events-post', 'club', 'club-signin', 'club-new', 'home', 'train', 'stats', 'coach', 'tournaments', 'tournament-new', 'coach-settings', 'report', 'help', 'privacy', 'backfill', 'settings', 'trash', 'backup', 'ratings', 'goals', 'session-new'];
const withId: RouteName[] = ['claim-status','club-claim', 'admin-club', 'event', 'event-enter', 'club-inbox', 'club-desk', 'club-streams', 'club-scorers', 'club-entries', 'club-dupr', 'club-results-dupr', 'court', 'helper', 'desk', 'club-join', 'club-view', 'club-player', 'club-tournament', 'club-tournament-new', 'club-score', 'club-sharing', 'results', 'match', 'edit', 'details', 'session', 'tournament', 'tournament-edit', 'coach-task', 'conversation'];
const optionalId: RouteName[] = ['live','public-player','club-tv','club-social','club-player-studio', 'admin', 'events', 'matches', 'clips', 'log'];
/** The Events tab only exists in Club builds (until Club mode launches). */
export const TABS: Tab[] = ['home', 'matches', 'events', 'train', 'stats', 'coach'];

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  if(path==='players')return{name:'players'};
  const overlay = /^overlay(?:\/([^?]*))?(?:\?|$)/.exec(path);
  if (overlay) {
    try { return overlay[1] ? { name: 'overlay', id: decodeURIComponent(overlay[1]) } : { name: 'overlay' }; }
    catch { return { name: 'overlay' }; }
  }
  // LED wall: #/wall, #/wall/<event>, each with an optional ?v=…&scores=on (read by the page itself).
  const wall = /^wall(?:\/([^?]*))?(?:\?|$)/.exec(path);
  if (wall) {
    try { return wall[1] ? { name: 'wall', id: decodeURIComponent(wall[1]) } : { name: 'wall' }; }
    catch { return { name: 'wall' }; }
  }
  const [name, id] = path.split('/');
  let decodedId: string | undefined;
  try { decodedId = id ? decodeURIComponent(id) : undefined; }
  catch { return { name: 'home' }; }
  if ((optionalId as string[]).includes(name)) return decodedId ? { name: name as RouteName, id: decodedId } : { name: name as RouteName };
  if ((simple as string[]).includes(name)) return { name: name as RouteName };
  if ((withId as string[]).includes(name) && decodedId) return { name: name as RouteName, id: decodedId };
  return { name: 'home' };
}

export function routeHash(r: Route): string {
  if (r.name === 'overlay' && r.id) return `#/overlay/${r.id.split('/').map(encodeURIComponent).join('/')}`;
  return r.id ? `#/${r.name}/${encodeURIComponent(r.id)}` : `#/${r.name}`;
}

export type Go = (name: RouteName, id?: string, opts?: { replace?: boolean }) => void;

/** A short cross-fade between screens where the browser supports View Transitions; instant for reduced motion. */
function withTransition(update: () => void, instant = false) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (instant || !doc.startViewTransition || reduced) { update(); return; }
  // Safari can hold the transition's callback when it starts right after the page loads (no frame drawn yet), and the
  // screen never changed: a referee link opened from Referee links stayed on Events (robot, iPhone, 4–5 Dec). If the
  // cross-fade hasn't started within TRANSITION_FALLBACK_MS, change the screen without it.
  let done = false;
  const run = (sync: boolean) => { if (done) return; done = true; if (sync) flushSync(update); else update(); };
  const fallback = setTimeout(() => run(false), TRANSITION_FALLBACK_MS);
  try { doc.startViewTransition(() => { clearTimeout(fallback); run(true); }); }
  catch { clearTimeout(fallback); run(false); }
}

/** How long a screen change waits for the browser's cross-fade before changing without it. */
export const TRANSITION_FALLBACK_MS = 300;

/** Hash-based routes so the phone's back button and GitHub Pages both work. */
export function useRoute(): [Route, Go, () => void] {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onHash = () => {
      const next = parseRoute(window.location.hash);
      withTransition(() => setRoute(next), next.name === 'overlay');
    };
    window.addEventListener('hashchange', onHash);
    // A link opened between the first render and this listener (right after the page loads) fired its hashchange before
    // anyone was listening, and the screen stayed on the old page (iPhone robot and real taps, 5 Dec). Catch up now.
    const now = parseRoute(window.location.hash);
    setRoute((r) => (r.name === now.name && r.id === now.id ? r : now));
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = useCallback<Go>((name, id, opts) => {
    const next: Route = { name, id };
    const hash = routeHash(next);
    if (window.location.hash !== hash) {
      if (opts?.replace) window.history.replaceState(null, '', hash);
      else {
        const d = depth();
        window.location.hash = hash;
        try { window.history.replaceState({ ...(window.history.state ?? {}), rqDepth: d + 1 }, '', hash); } catch { /* history not available */ }
      }
    }
    withTransition(() => setRoute(next), name === 'overlay');
    window.scrollTo?.(0, 0);
  }, []);
  // Back goes to the previous RallyQ screen only when RallyQ itself opened this one (each entry RallyQ adds carries its depth).
  // Opened straight from a link (WhatsApp, Google, a QR code), the browser's history holds other sites, so Back goes to this
  // screen's parent instead of leaving RallyQ or landing on the home page.
  const back = useCallback(() => {
    if (depth() > 0) window.history.back();
    else go(parentRoute(parseRoute(window.location.hash).name), undefined, { replace: true });
  }, [go]);
  return [route, go, back];
}

function depth(): number { const st = window.history.state as { rqDepth?: number } | null; return typeof st?.rqDepth === 'number' ? st.rqDepth : 0; }

/** Where Back goes when there is no earlier RallyQ screen to return to. */
export function parentRoute(name: RouteName): RouteName {
  if (name === 'admin' || name.startsWith('admin-')) return 'admin';
  if (name === 'event' || name === 'event-enter' || name === 'results' || name === 'my-entries' || name === 'events-post') return 'events';
  if (name === 'club-player-studio' || name === 'club-claim') return 'club-player-studio';
  if (name.startsWith('club-') && name !== 'club-signin') return 'club';
  return 'home';
}
