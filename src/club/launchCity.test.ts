import { describe, expect, it } from 'vitest';
import { inLaunchCity, LAUNCH_CITY } from './config';

describe('Hyderabad-only launch', () => {
  it('keeps Hyderabad (any case or spacing) and events with no city; drops other cities', () => {
    expect(LAUNCH_CITY).toBe('Hyderabad');
    for (const c of ['Hyderabad', ' hyderabad ', 'HYDERABAD', 'Secunderabad', undefined, null, '']) expect(inLaunchCity(c)).toBe(true);
    for (const c of ['Bengaluru', 'Pune', 'Mumbai', 'New Hyderabadi Town']) expect(inLaunchCity(c)).toBe(false);
  });
  it('keeps Hyderabad with an area added, as organisers type it (1 Dec: five December events were hidden)', () => {
    for (const c of ['Hyderabad (Uppal)', 'Hyderabad(Uppal)', 'Hyderabad ( Kompally)', 'Kompally, Hyderabad', 'Hyderabad - Narapally', 'Secunderabad (Bowenpally)']) expect(inLaunchCity(c)).toBe(true);
  });
});
