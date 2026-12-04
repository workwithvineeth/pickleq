import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { parentRoute, parseRoute, routeHash, useRoute } from './navigation';

describe('overlay navigation', () => {
  it('keeps the full court path and leaves hash options out of the ID', () => {
    const route = parseRoute('#/overlay/sample%2Dopen/2?bar=top&scale=1.1');
    expect(route).toEqual({ name: 'overlay', id: 'sample-open/2' });
    expect(routeHash(route)).toBe('#/overlay/sample-open/2');
  });

  it('keeps existing routes on their first ID segment', () => {
    expect(parseRoute('#/live/sample-open/2')).toEqual({ name: 'live', id: 'sample-open' });
  });
  it('recovers from a damaged shared profile, claim or result link instead of crashing the app', () => {
    for (const route of ['public-player', 'club-claim', 'results', 'admin-club']) {
      expect(parseRoute('#/' + route + '/%')).toEqual({ name: 'home' });
    }
    expect(parseRoute('#/public-player/Player%20One')).toEqual({ name: 'public-player', id: 'Player One' });
  });
});

describe('Back never leaves RallyQ', () => {
  it('opened straight from a link, Back goes to the screen’s parent, not the browser’s previous site', () => {
    expect(parentRoute('club-tournament')).toBe('club');
    expect(parentRoute('club-inbox')).toBe('club');
    expect(parentRoute('event')).toBe('events');
    expect(parentRoute('results')).toBe('events');
    expect(parentRoute('admin-club')).toBe('admin');
    expect(parentRoute('club-claim')).toBe('club-player-studio');
    expect(parentRoute('club-signin')).toBe('home');
  });

  it('uses the browser’s Back only for screens RallyQ itself opened', () => {
    window.history.replaceState(null, '', '#/club-tournament/t1');
    const { result } = renderHook(() => useRoute());
    const historyBack = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    act(() => result.current[2]());
    expect(historyBack).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/club');
    act(() => result.current[1]('club-view', 'c1'));
    act(() => result.current[2]());
    expect(historyBack).toHaveBeenCalledTimes(1);
    historyBack.mockRestore();
  });
});
