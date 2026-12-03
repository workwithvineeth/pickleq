import { beforeEach, describe, expect, it } from 'vitest';
import { landingAfterSignIn, readChoice, writeChoice } from './landing';
import type { MyClub } from './backend';

const club = (role: MyClub['role']) => ({ club: { id: 'c1', name: 'Club' }, role }) as unknown as MyClub;
const b = (admin: boolean, clubs: MyClub[] | Error) => ({
  isPlatformAdmin: async () => admin,
  myClubs: async () => { if (clubs instanceof Error) throw clubs; return clubs; },
});

describe('where RallyQ opens after sign-in', () => {
  it('players (no club, or only a player in clubs) go to their Player Studio', async () => {
    expect(await landingAfterSignIn(b(false, []))).toBe('club-player-studio');
    expect(await landingAfterSignIn(b(false, [club('player')]))).toBe('club-player-studio');
  });
  it('organisers and coaches go to My clubs', async () => {
    expect(await landingAfterSignIn(b(false, [club('player'), club('owner')]))).toBe('club');
    expect(await landingAfterSignIn(b(false, [club('admin')]))).toBe('club');
    expect(await landingAfterSignIn(b(false, [club('coach')]))).toBe('club');
  });
  it('RallyQ admins go to the Admin dashboard, even if they run a club', async () => {
    expect(await landingAfterSignIn(b(true, []))).toBe('admin');
    expect(await landingAfterSignIn(b(true, [club('owner')]))).toBe('admin');
  });
  it('falls back to My clubs if the clubs list fails', async () => {
    expect(await landingAfterSignIn(b(false, new Error('offline')))).toBe('club');
  });
});

describe('the choice made after signing in', () => {
  beforeEach(() => localStorage.clear());
  it('does not apply another account’s saved choice on the same phone',async()=>{
    writeChoice('club','account-a');writeChoice('club-player-studio','account-b');
    expect(readChoice('account-a')).toBe('club');expect(readChoice('account-b')).toBe('club-player-studio');
    expect(await landingAfterSignIn({...b(false,[]),currentUser:async()=>({id:'account-a',email:'a@example.test'})})).toBe('club');
    expect(await landingAfterSignIn({...b(false,[club('owner')]),currentUser:async()=>({id:'account-b',email:'b@example.test'})})).toBe('club-player-studio');
    expect(await landingAfterSignIn({...b(false,[]),currentUser:async()=>({id:'account-c',email:'c@example.test'})})).toBe('club-player-studio');
  });
  it('is remembered and wins over the guess from the clubs list', async () => {
    expect(readChoice()).toBeNull();
    writeChoice('club-player-studio');
    expect(readChoice()).toBe('club-player-studio');
    expect(await landingAfterSignIn(b(false, [club('owner')]))).toBe('club-player-studio');
    writeChoice('club');
    expect(await landingAfterSignIn(b(false, []))).toBe('club');
  });
  it('never keeps a RallyQ admin away from the Admin dashboard', async () => {
    writeChoice('club-player-studio');
    expect(await landingAfterSignIn(b(true, [club('owner')]))).toBe('admin');
  });
  it('ignores a value it does not know', () => {
    localStorage.setItem('rq-landing-choice', 'somewhere-else');
    expect(readChoice()).toBeNull();
  });
});
