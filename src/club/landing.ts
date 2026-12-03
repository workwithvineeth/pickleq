import type { ClubBackend } from './backend';
import { isStaff } from './types';

/** Where RallyQ opens after sign-in: RallyQ admins get the Admin dashboard, people who run a club get My clubs,
 * players get their Player Studio. */
export type Landing = 'admin' | 'club' | 'club-player-studio';

const CHOICE_KEY = 'rq-landing-choice';

/** What this person picked on the "Where to?" screen after signing in (kept on this phone). */
export function readChoice(owner?: string): Landing | null {
  try { const v = localStorage.getItem(owner?CHOICE_KEY+':'+owner:CHOICE_KEY); return v === 'club' || v === 'club-player-studio' ? v : null; } catch { return null; }
}
export function writeChoice(l: Landing,owner?: string): void {
  try { localStorage.setItem(owner?CHOICE_KEY+':'+owner:CHOICE_KEY, l); } catch { /* A blocked store only means we ask again next time. */ }
}

/** Where this person opens after signing in. RallyQ admins always open the Admin dashboard (Vineeth, 30 Nov 2026);
 * everyone else goes where they picked on "Where to?", else our guess from their clubs. */
export async function landingAfterSignIn(b: Pick<ClubBackend, 'isPlatformAdmin' | 'myClubs'> & Partial<Pick<ClubBackend,'currentUser'>>): Promise<Landing> {
  if (await isAdmin(b)) return 'admin';
  const user=await b.currentUser?.();
  return readChoice(user?.id||user?.email) ?? guessLanding(b);
}

async function isAdmin(b: Pick<ClubBackend, 'isPlatformAdmin'>): Promise<boolean> {
  try { return await b.isPlatformAdmin(); } catch { return false; }
}

/** The guess alone: RallyQ admins get the Admin dashboard, people who run a club My clubs, everyone else their Player Studio. The header
 * uses this for its My clubs link, so picking "I'm a player" never hides a club you run. */
export async function guessLanding(b: Pick<ClubBackend, 'isPlatformAdmin' | 'myClubs'>): Promise<Landing> {
  try {
    if (await isAdmin(b)) return 'admin';
    const clubs = await b.myClubs();
    return clubs.some((c) => isStaff(c.role)) ? 'club' : 'club-player-studio';
  } catch {
    // If we can't tell, My clubs is the safe page: it works for everyone.
    return 'club';
  }
}
