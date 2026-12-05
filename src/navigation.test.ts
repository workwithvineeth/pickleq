import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { parentRoute, parseRoute, routeHash, TRANSITION_FALLBACK_MS, useRoute } from './navigation';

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
    const { result, unmount } = renderHook(() => useRoute());
    const historyBack = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    act(() => result.current[2]());
    expect(historyBack).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/club');
    act(() => result.current[1]('club-view', 'c1'));
    act(() => result.current[2]());
    expect(historyBack).toHaveBeenCalledTimes(1);
    historyBack.mockRestore();
    unmount();
  });
});

describe('screen changes never wait forever for the cross-fade', () => {
  it('a link opened right after the page loads still opens when Safari holds the transition', () => {
    vi.useFakeTimers();
    const doc = document as unknown as { startViewTransition?: (cb: () => void) => unknown };
    const held: (() => void)[] = [];
    doc.startViewTransition = (cb) => { held.push(cb); return {}; }; // never runs the callback, like the stuck iPhone robot
    try {
      window.history.replaceState(null, '', '#/events');
      const { result, unmount } = renderHook(() => useRoute());
      act(() => { window.history.replaceState(null, '', '#/court/tok1'); window.dispatchEvent(new HashChangeEvent('hashchange')); });
      expect(held).toHaveLength(1);
      act(() => { vi.advanceTimersByTime(TRANSITION_FALLBACK_MS); });
      expect(result.current[0]).toEqual({ name: 'court', id: 'tok1' });
      // A late callback after the fallback changes nothing.
      act(() => held[0]());
      expect(result.current[0]).toEqual({ name: 'court', id: 'tok1' });
      unmount();
    } finally { delete doc.startViewTransition; vi.useRealTimers(); }
  });

  it('when the cross-fade runs, the screen changes inside it and the fallback does nothing', () => {
    vi.useFakeTimers();
    const doc = document as unknown as { startViewTransition?: (cb: () => void) => unknown };
    let calls = 0;
    doc.startViewTransition = (cb) => { calls++; cb(); return {}; };
    try {
      window.history.replaceState(null, '', '#/events');
      const { result, unmount } = renderHook(() => useRoute());
      act(() => { window.history.replaceState(null, '', '#/court/tok2'); window.dispatchEvent(new HashChangeEvent('hashchange')); });
      expect(result.current[0]).toEqual({ name: 'court', id: 'tok2' });
      const before = calls;
      expect(before).toBeGreaterThan(0);
      act(() => { vi.advanceTimersByTime(TRANSITION_FALLBACK_MS * 2); });
      expect(calls).toBe(before);
      expect(result.current[0]).toEqual({ name: 'court', id: 'tok2' });
      unmount();
    } finally { delete doc.startViewTransition; vi.useRealTimers(); }
  });
});

describe('a link opened while the page is still starting is not missed', () => {
  it('a hash change between the first render and the listener still opens the new screen', () => {
    window.history.replaceState(null, '', '#/events');
    let first = true;
    const { result, unmount } = renderHook(() => {
      const r = useRoute();
      // The referee taps the court link after RallyQ drew Events but before it started listening for link changes.
      if (first) { first = false; window.history.replaceState(null, '', '#/court/tok3'); }
      return r;
    });
    expect(result.current[0]).toEqual({ name: 'court', id: 'tok3' });
    unmount();
  });
});
