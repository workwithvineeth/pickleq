import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerBackend } from './server';

// A fake Supabase: each table answers from `tables`, and club_members changes once a support session starts.
const { state, rpc, from } = vi.hoisted(() => {
  const state = { admin: true, members: [] as { user_id: string; role: string; support_until: string | null }[] };
  const club = { id: 'c1', name: 'Fixture Club', slug: 'fixture' };
  const rows = (t: string): unknown => t === 'clubs' ? club : t === 'club_members' ? state.members : t === 'profiles' ? [{ id: 'me', display_name: 'Vineeth' }] : [];
  const chain = (t: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'in', 'order']) q[k] = () => q;
    q.single = () => Promise.resolve({ data: rows(t), error: null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows(t), error: null }).then(ok);
    return q;
  };
  const rpc = vi.fn(async (name: string) => {
    if (name === 'is_platform_admin') return { data: state.admin, error: null };
    if (name === 'admin_start_support') {
      const until = new Date(Date.now() + 16 * 3600_000).toISOString();
      state.members = [...state.members.filter((m) => m.user_id !== 'me'), { user_id: 'me', role: 'admin', support_until: until }];
      return { data: until, error: null };
    }
    return { data: null, error: null };
  });
  return { state, rpc, from: vi.fn(chain) };
});
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ rpc, from, auth: { getSession: async () => ({ data: { session: { user: { id: 'me', email: 'me@example.test' } } } }) } }),
}));

const backend = () => new ServerBackend('https://fixture.supabase.co', 'fixture');
const supportCalls = () => rpc.mock.calls.filter(([n]) => n === 'admin_start_support');

beforeEach(() => { rpc.mockClear(); state.admin = true; state.members = [{ user_id: 'owner', role: 'owner', support_until: null }]; });

describe('RallyQ admins open any club (support session)', () => {
  it('opens a logged support session when an admin opens a club they are not in', async () => {
    const b = await backend().clubBundle('c1');
    expect(supportCalls()).toEqual([['admin_start_support', { p_club: 'c1', p_reason: 'RallyQ admin opened the club' }]]);
    expect(b.role).toBe('admin');
  });

  it('renews a session that ends within 4 hours, and leaves a fresh one alone', async () => {
    state.members.push({ user_id: 'me', role: 'admin', support_until: new Date(Date.now() + 3600_000).toISOString() });
    await backend().clubBundle('c1');
    expect(supportCalls()).toEqual([['admin_start_support', { p_club: 'c1', p_reason: 'RallyQ admin: renewing the support session' }]]);
    rpc.mockClear();
    await backend().clubBundle('c1');
    expect(supportCalls()).toEqual([]);
  });

  it('never opens a session for a real member or someone who is not a RallyQ admin', async () => {
    state.members.push({ user_id: 'me', role: 'owner', support_until: null });
    await backend().clubBundle('c1');
    expect(supportCalls()).toEqual([]);
    state.admin = false; state.members = [{ user_id: 'owner', role: 'owner', support_until: null }];
    await expect(backend().clubBundle('c1')).rejects.toThrow('You are not in this club');
    expect(supportCalls()).toEqual([]);
  });
});
