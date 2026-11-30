/** Club mode only appears in builds that switch it on (the Club test site). Live and Preview stay as they are. */
export function isClubEnabled(): boolean {
  return import.meta.env.VITE_CLUB === 'on';
}

export function clubServerConfig(): { url: string; key: string } | null {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_KEY;
  return url && key ? { url, key } : null;
}

export type ClubMode = 'demo' | 'server';
const MODE_KEY = 'pq-club-mode';

export function clubMode(): ClubMode | null {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'demo' || v === 'server' ? v : null;
  } catch { return null; }
}

export function setClubMode(m: ClubMode | null) {
  try { if (m) localStorage.setItem(MODE_KEY, m); else localStorage.removeItem(MODE_KEY); } catch { /* private mode */ }
}

/** The standalone RallyQ app (club screens only, no personal RallyQ). */
export function isClubApp(): boolean {
  return import.meta.env.VITE_CLUB_APP === 'on';
}

/** RallyQ launches in Hyderabad only (Vineeth, 8 Nov 2026): the events board and home page show Hyderabad events. Events with no city stay in. */
export const LAUNCH_CITY = 'Hyderabad';
const LAUNCH_AREA = ['hyderabad', 'secunderabad', 'cyberabad'];
// Organisers often add the area: "Hyderabad (Uppal)", "Hyderabad(Kompally)", "Kompally, Hyderabad". Any launch-area word counts.
export const inLaunchCity = (city?: string | null) => {
  if (!city?.trim()) return true;
  const words = city.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  return words.some((w) => LAUNCH_AREA.includes(w));
};
