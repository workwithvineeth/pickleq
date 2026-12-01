import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { db } from './db/db';
import { resetClubBackendsForTests } from './club';
import { setClubMode } from './club/config';

beforeEach(async () => {
  for (const t of [db.matches, db.players, db.sessions]) await t.clear();
  localStorage.clear();
  sessionStorage.clear();
  resetClubBackendsForTests();
  window.location.hash = '';
  vi.stubEnv('VITE_CLUB', 'on');
});
afterEach(() => { vi.unstubAllEnvs(); });

type User = ReturnType<typeof userEvent.setup>;

async function openDemo(user: User) {
  window.location.hash = '#/club';
  render(<App />);
  await user.type(await screen.findByLabelText('Your name in the demo'), 'Robot');
  await user.click(screen.getByRole('button', { name: 'Open PQ Demo Club' }));
  await screen.findByRole('heading', { name: 'PQ Demo Club' });
}

async function goTab(user: User, name: string) {
  await user.click(within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('button', { name }));
}

async function fillPerson(user: User, label: string, p: { name: string; phone: string; dupr?: string; age: string; gender: 'Man' | 'Woman' }) {
  const box = screen.getByRole('group', { name: label });
  await user.clear(within(box).getByLabelText(`${label} name`));
  await user.type(within(box).getByLabelText(`${label} name`), p.name);
  await user.clear(within(box).getByLabelText(`${label} phone`));
  if (p.phone) await user.type(within(box).getByLabelText(`${label} phone`), p.phone);
  if (p.dupr) { await user.clear(within(box).getByLabelText(`${label} DUPR rating`)); await user.type(within(box).getByLabelText(`${label} DUPR rating`), p.dupr); }
  await user.clear(within(box).getByLabelText(`${label} age`));
  await user.type(within(box).getByLabelText(`${label} age`), p.age);
  await user.click(within(within(box).getByRole('group', { name: `${label} gender` })).getByRole('button', { name: p.gender }));
}

describe('Events tab (Club builds only)', () => {
  it('is not in Live or Preview builds', async () => {
    vi.stubEnv('VITE_CLUB', '');
    window.location.hash = '#/home';
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).queryByRole('button', { name: 'Events' })).not.toBeInTheDocument();
    expect(within(nav).getAllByRole('button')).toHaveLength(5);
  });

  it('shows the board with posters: upcoming events, recent results, and pending listings kept off until approved', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    window.location.hash = '#/home';
    await goTab(user, 'Events');
    expect(await screen.findByRole('heading', { name: 'Find your next main event.' })).toBeInTheDocument();
    for (const name of ['PQ Demo Night', 'PQ Demo Sunday Social', 'PQ Demo Women’s Open']) {
      const card = await screen.findByRole('button', { name });
      expect(within(card).getByRole('img', { name: `Poster for ${name}` })).toBeInTheDocument();
    }
    for (const name of ['PQ Demo Ladder Cup', 'PQ Demo Corporate Cup']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    const recent = screen.getByRole('region', { name: 'Recent results' });
    expect(within(recent).getByRole('link', { name: 'PQ Demo Diwali Doubles results' })).toBeInTheDocument();
    expect(within(recent).getByRole('link', { name: 'PQ Demo Monsoon Singles results' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name: 'Entries open' }));
    expect(screen.queryByRole('button', { name: 'PQ Demo Sunday Social' })).not.toBeInTheDocument();

    // The demo user is a RallyQ admin: three tournaments wait for approval. Approving one puts its listing (and poster) on the board.
    await user.click(screen.getByRole('button', { name: /3 tournaments to approve/ }));
    await screen.findByRole('heading', { name: 'Tournament approvals' });
    const ladder = await screen.findByRole('region', { name: 'PQ Demo Ladder Cup approval' });
    expect(ladder).toHaveTextContent('ladder@demo');
    expect(ladder).toHaveTextContent('PQ Demo New Club');
    await user.click(within(ladder).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('PQ Demo Ladder Cup is approved. PQ Demo New Club can now make the draw and share links.')).toBeInTheDocument();
    window.location.hash = '#/events';
    const card = await screen.findByRole('button', { name: 'PQ Demo Ladder Cup' });
    expect(within(card).getByRole('img', { name: 'Poster for PQ Demo Ladder Cup' })).toBeInTheDocument();
  });

  it('with no signal to the club server, the demo’s events still show, with a note', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://club-server.invalid');
    vi.stubEnv('VITE_SUPABASE_KEY', 'test-key');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    try {
      const user = userEvent.setup();
      await openDemo(user);
      window.location.hash = '#/events';
      expect(await screen.findByRole('button', { name: 'PQ Demo Night' })).toBeInTheDocument();
      expect(screen.getByText(/Can’t reach the club server right now/)).toBeInTheDocument();
    } finally { vi.unstubAllGlobals(); }
  });

  it('a finished event opens its results; the event page shows the poster', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    window.location.hash = '#/events';
    await user.click(await screen.findByRole('link', { name: 'PQ Demo Diwali Doubles results' }));
    expect(await screen.findByRole('heading', { name: 'PQ Demo Diwali Doubles' })).toBeInTheDocument();
    expect(screen.getByText(/Finished/)).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Pool A' })).getAllByRole('row')).toHaveLength(7);
    // Round robin only, so there is no final: no gold champion frame and no winners' posters.
    expect(screen.queryByRole('region', { name: /^Champions · / })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Posters for the winners' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Share results' })).toHaveLength(1);
    window.location.hash = '#/event/pq-demo-night';
    expect(await screen.findByRole('img', { name: 'Poster for PQ Demo Night' })).toBeInTheDocument();
  });

  it('a listed-only event shows how to contact the organiser, with no entry form', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    window.location.hash = '#/event/pq-demo-social';
    expect(await screen.findByRole('heading', { name: 'PQ Demo Sunday Social' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /WhatsApp 90000 00000/ })).toHaveAttribute('href', 'https://wa.me/919000000000');
    expect(screen.queryByRole('button', { name: /^Enter / })).not.toBeInTheDocument();
  });
});

describe('Entering a tournament', () => {
  it('checks the rules, sends the entry, and shows it in My entries, where it can be withdrawn', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    window.location.hash = '#/event/pq-demo-night';
    expect(await screen.findByRole('heading', { name: 'PQ Demo Night' })).toBeInTheDocument();
    const men = screen.getByRole('region', { name: 'Men’s Doubles 3.5' });
    expect(within(men).getByText('Men · Doubles · DUPR 3.5 and under · ₹600')).toBeInTheDocument();
    expect(within(men).getByText('3 of 8 left')).toBeInTheDocument();
    await user.click(within(men).getByRole('button', { name: 'Enter Men’s Doubles 3.5' }));
    await screen.findByRole('heading', { name: 'Who’s your partner?' });
    expect(screen.getByRole('complementary', { name: 'Your entry' })).toHaveTextContent('Men’s Doubles 3.5');
    await fillPerson(user, 'You', { name: 'Robot Player', phone: '98111 11111', dupr: '3.62', age: '30', gender: 'Man' });
    await fillPerson(user, 'Partner', { name: 'Robot Partner', phone: '98111 11112', dupr: '3.1', age: '17', gender: 'Man' });
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Robot Player: rating 3.62 is above this event’s cap of 3.5');
    await fillPerson(user, 'You', { name: 'Robot Player', phone: '98111 11111', dupr: '3.42', age: '30', gender: 'Man' });
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('18 or over');
    await fillPerson(user, 'Partner', { name: 'Robot Partner', phone: '98111 11112', dupr: '3.1', age: '27', gender: 'Man' });
    // The partner's details need the partner's OK: no tick, no payment step.
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Tick the box to confirm your partner agrees');
    await user.click(screen.getByRole('checkbox', { name: /My partner agrees/ }));
    // DPDP: the player's own consent to the privacy notice is needed too.
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Tick the box to agree to the privacy notice');
    expect(screen.getByRole('link', { name: 'privacy notice' })).toHaveAttribute('href', '#/data-privacy');
    await user.click(screen.getByRole('checkbox', { name: /I agree to RallyQ using these details/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Pay the club.' });
    expect(screen.getByText(/RallyQ never holds money/)).toBeInTheDocument();
    // UPI is the only way to pay: no desk or pay-later options, and the reference is needed before the entry can go.
    expect(screen.queryByRole('group', { name: 'How you’ll pay' })).toBeNull();
    expect(screen.queryByText('Pay at the desk')).toBeNull();
    expect(screen.queryByText('Pay later')).toBeNull();
    expect(screen.getByRole('img', { name: 'Scan to pay ₹600 to pqdemo@upi' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send my entry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Add the UPI reference number');
    expect(screen.getByRole('link', { name: 'Pay ₹600 by UPI to pqdemo@upi' }).getAttribute('href')).toMatch(/^upi:\/\/pay\?pa=pqdemo%40upi&.*am=600/);
    await user.type(screen.getByLabelText('UPI reference number'), '412398765432');
    await user.click(screen.getByRole('button', { name: 'Send my entry' }));
    expect(await screen.findByText(/Your request for Men’s Doubles 3.5 has been sent/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'See my entries' }));
    const entry = await screen.findByRole('region', { name: 'PQ Demo Night: Men’s Doubles 3.5' });
    expect(within(entry).getByText('Waiting for the organiser')).toBeInTheDocument();
    expect(within(entry).getByText('Paid by UPI · not checked yet')).toBeInTheDocument();
    // After sending a UPI reference there is no second Pay button, and a note says not to pay again.
    expect(within(entry).queryByRole('link', { name: /^Pay ₹600 by UPI/ })).toBeNull();
    expect(screen.getByText(/please don’t pay again/)).toBeInTheDocument();
    await user.click(within(entry).getByRole('button', { name: 'Withdraw…' }));
    await user.click(within(entry).getByRole('button', { name: 'Yes, withdraw' }));
    expect(await screen.findByText('Withdrawn from Men’s Doubles 3.5')).toBeInTheDocument();
    // The details are remembered for next time (on this phone only).
    expect(JSON.parse(localStorage.getItem('pq-entry-me') ?? '{}').name).toBe('Robot Player');
  });
});

describe('Organiser: entries inbox and draw', () => {
  it('accepts, marks paid, adds an offline entry, closes entries and makes the draw', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    await user.click(screen.getByRole('button', { name: /PQ Demo Night/ }));
    await screen.findByRole('heading', { name: 'PQ Demo Night' });
    expect(screen.getByRole('region', { name: 'Events board' })).toHaveTextContent('On the board');
    await user.click(screen.getByRole('button', { name: 'Entries and draw' }));
    await screen.findByRole('heading', { name: 'Entries & UPI' });
    const counts = screen.getByRole('region', { name: 'Men’s Doubles 3.5 entries' });
    expect(counts).toHaveTextContent('Accepted3of 8 team spots');
    expect(counts).toHaveTextContent('To decide2');
    const imran = screen.getByRole('row', { name: 'Imran Khan / Tarun Bose' });
    await user.click(within(imran).getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('Imran Khan / Tarun Bose: accepted')).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Show entries' })).getByRole('button', { name: 'Accepted' }));
    const imran2 = await screen.findByRole('row', { name: 'Imran Khan / Tarun Bose' });
    await user.click(within(imran2).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText('Imran Khan / Tarun Bose: paid')).toBeInTheDocument();
    const aditya = (await screen.findAllByRole('row')).find((r) => r.getAttribute('aria-label') === 'Aditya Kulkarni / Pranav Joshi');
    expect(aditya).toBeUndefined(); // still to decide, so not in the Accepted list

    // Offline entry: adults only; phone optional.
    await user.click(screen.getByRole('button', { name: '+ Add' }));
    await fillPerson(user, 'Player 1', { name: 'Desk One', phone: '', dupr: '3.2', age: '44', gender: 'Man' });
    await fillPerson(user, 'Player 2', { name: 'Desk Two', phone: '', dupr: '3.0', age: '16', gender: 'Man' });
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('18 or over');
    await fillPerson(user, 'Player 2', { name: 'Desk Two', phone: '', dupr: '3.0', age: '46', gender: 'Man' });
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    expect(await screen.findByText('Desk One / Desk Two added')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Men’s Doubles 3.5 entries' })).toHaveTextContent('Accepted5of 8 team spots');

    await user.click(screen.getByRole('button', { name: 'Close entries' }));
    expect(await screen.findByText(/Entries closed\./)).toBeInTheDocument();
    const draw = screen.getByRole('region', { name: 'Draw' });
    expect(within(draw).getByText('Men’s Doubles 3.5 · 5 teams')).toBeInTheDocument();
    await user.click(within(draw).getByRole('button', { name: 'Make the draw' }));
    await user.click(within(draw).getByRole('button', { name: 'Yes, make the draw' }));
    expect(await screen.findByText('Draw made. Pools and the schedule are ready.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'See the draw' }));
    await screen.findByRole('heading', { name: 'PQ Demo Night' });
    await user.click(within(screen.getByRole('group', { name: 'Tournament view' })).getByRole('button', { name: 'Pools' }));
    const pool = await screen.findByRole('table', { name: 'Pool A' });
    expect(within(pool).getAllByRole('row')).toHaveLength(6);
    expect(within(pool).getByText('Desk One / Desk Two')).toBeInTheDocument();
    // The event page now says the draw is made and takes no more entries.
    window.location.hash = '#/event/pq-demo-night';
    await screen.findByRole('heading', { name: 'PQ Demo Night' });
    expect(screen.queryByRole('button', { name: /^Enter / })).not.toBeInTheDocument();
  });
});

describe('Posting a tournament and approving it', () => {
  it('a trusted club can publish explicitly while entries stay closed', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    const clubId = window.location.hash.split('/')[2];
    window.location.hash = `#/club-tournament-new/${clubId}`;
    await screen.findByRole('heading', { name: 'Create tournament' });
    await user.click(within(screen.getByRole('group', { name: 'How do players enter?' })).getByRole('button', { name: 'Players request entry' }));
    await user.type(screen.getByLabelText('Tournament name'), 'Robot Mixed Cup');
    await user.type(screen.getByLabelText('City'), 'Hyderabad');
    await user.type(screen.getByLabelText('Venue'), 'Robot Courts');
    await user.type(screen.getByLabelText('Your UPI ID'), 'not-a-upi');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('A UPI ID looks like name@bank')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Your UPI ID'));
    await user.type(screen.getByLabelText('Your UPI ID'), 'robot@bank');
    await user.click(within(screen.getByRole('group', { name: 'Event 1 type' })).getByRole('button', { name: 'Doubles' }));
    await user.click(within(screen.getByRole('group', { name: 'Event 1 gender' })).getByRole('button', { name: 'Mixed' }));
    await user.type(screen.getByLabelText('Event 1 entry fee'), '700');
    expect(screen.queryByLabelText('Event 1 find player')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByRole('heading', { name: 'Robot Mixed Cup' });
    const card = screen.getByRole('region', { name: 'Events board' });
    expect(card).toHaveTextContent('Not on the RallyQ events board');
    expect(card).toHaveTextContent('Robot Courts, Hyderabad');
    expect(screen.queryByRole('region', { name: 'RallyQ approval' })).not.toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Publish on events board' }));
    expect(await within(card).findByText('On the board', { exact: true })).toBeInTheDocument();
    window.location.hash = '#/events';
    expect(await screen.findByRole('button', { name: 'Robot Mixed Cup' })).toBeInTheDocument();
  });

  it('a listing-only post needs a contact, and skips courts and formats', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    const clubId = window.location.hash.split('/')[2];
    window.location.hash = `#/club-tournament-new/${clubId}`;
    await screen.findByRole('heading', { name: 'Create tournament' });
    await user.click(within(screen.getByRole('group', { name: 'How do players enter?' })).getByRole('button', { name: 'Listing only' }));
    expect(screen.queryByRole('group', { name: 'Courts' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Tournament name'), 'Robot Listed Open');
    await user.type(screen.getByLabelText('City'), 'Hyderabad');
    await user.type(screen.getByLabelText('Venue'), 'Robot Park');
    await user.click(screen.getByRole('button', { name: 'Submit listing for approval' }));
    expect(await screen.findByText('Add a contact number or a link so players can enter')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Contact number for entries'), '90000 11111');
    await user.click(screen.getByRole('button', { name: 'Submit listing for approval' }));
    await screen.findByRole('heading', { name: 'Robot Listed Open' });
    expect(screen.getByRole('region', { name: 'Events board' })).toHaveTextContent('Listed');
    expect(screen.queryByRole('button', { name: 'Entries and draw' })).not.toBeInTheDocument();
  });
});

describe('Signing in to enter (real server)', () => {
  it('remembers the entry form to come back to after the email link', async () => {
    setClubMode(null);
    const { rememberReturn, takeReturn } = await import('./club');
    rememberReturn('#/event-enter/abc~def');
    expect(JSON.parse(localStorage.getItem('pq-club-return') ?? '{}').h).toBe('#/event-enter/abc~def');
    expect(takeReturn()).toBe('#/event-enter/abc~def');
    expect(takeReturn()).toBeNull();
  });
});

describe('Create freely, go live with approval', () => {
  it('a new club sets up a tournament, submits it, is rejected with a reason, then approved; trust skips it', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    window.location.hash = '#/club-new';
    await screen.findByRole('heading', { name: 'Create a club' });
    await user.type(screen.getByLabelText('Club name'), 'Smash Yard');
    await user.type(screen.getByLabelText('Your name'), 'Robot');
    await user.type(screen.getByLabelText('Phone number'), '98765 43210');
    await user.click(screen.getByRole('button', { name: 'Create club' }));
    await user.click(within(await screen.findByRole('region',{name:'Your tournaments'})).getByRole('button', { name: 'Create tournament' }));
    await screen.findByRole('heading', { name: 'Create tournament' });
    // Picking players makes the draw at once, so a club that isn't trusted only gets "They register" and "List only".
    expect(within(screen.getByRole('group', { name: 'How do players enter?' })).queryByRole('button', { name: 'I add the players' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Tournament name'), 'Smash Yard Open');
    await user.type(screen.getByLabelText('City'), 'Pune');
    await user.type(screen.getByLabelText('Venue'), 'Yard Courts');
    await user.type(screen.getByLabelText('Your UPI ID'), 'yard@bank');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByRole('heading', { name: 'Smash Yard Open' });
    const card = screen.getByRole('region', { name: 'RallyQ approval' });
    expect(card).toHaveTextContent('Not submitted');
    expect(card).toHaveTextContent('Submit at least 24 hours before your event.');
    expect(screen.queryByRole('button', { name: 'Referee links' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Desk view' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /results link/ })).not.toBeInTheDocument();
    await user.type(within(card).getByLabelText('Expected players'), '20');
    await user.click(within(card).getByRole('button', { name: 'Submit for approval' }));
    expect(await screen.findByText(/Sent to RallyQ/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('region', { name: 'RallyQ approval' })).toHaveTextContent('Waiting for RallyQ'));

    window.location.hash = '#/admin/approvals';
    const req = await screen.findByRole('region', { name: 'Smash Yard Open approval' });
    expect(req).toHaveTextContent('yard@bank');
    expect(req).toHaveTextContent('about 20 expected');
    await user.click(within(req).getByRole('button', { name: 'Reject…' }));
    await user.type(within(req).getByLabelText('Reason for rejecting'), 'Add the start time');
    await user.click(within(req).getByRole('button', { name: 'Reject with this reason' }));
    expect(await screen.findByText('Smash Yard Open: the club was told why')).toBeInTheDocument();

    window.history.back();
    await waitFor(() => expect(window.location.hash).toMatch(/club-tournament\//));
    const back = await screen.findByRole('region', { name: 'RallyQ approval' });
    expect(back).toHaveTextContent('RallyQ’s note: Add the start time');
    await user.click(within(back).getByRole('button', { name: 'Submit again' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'RallyQ approval' })).toHaveTextContent('Waiting for RallyQ'));

    window.location.hash = '#/admin/approvals';
    await user.click(within(await screen.findByRole('region', { name: 'Smash Yard Open approval' })).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/Smash Yard Open is approved/)).toBeInTheDocument();
    window.history.back();
    await waitFor(() => expect(window.location.hash).toMatch(/club-tournament\//));
    expect(await screen.findByRole('button', { name: 'Referee links' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'RallyQ approval' })).not.toBeInTheDocument();

    // Trusted: the admin switches it on, and the club can pick players (approved at once); switching it off again is allowed.
    window.location.hash = '#/admin/clubs';
    await user.click(await screen.findByRole('button', { name: 'Make trusted: Smash Yard' }));
    expect(await screen.findByText(/Smash Yard is trusted: its tournaments skip approval/)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Remove trust: Smash Yard' }));
    expect(await screen.findByText(/Smash Yard is no longer trusted/)).toBeInTheDocument();
  });
});

describe('RallyQ admin dashboard', () => {
  it('shows the numbers, clubs, tournaments (reopen with a confirm), listings and admins', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    window.location.hash = '#/events';
    await user.click(await screen.findByRole('button', { name: /3 tournaments to approve/ }));
    await screen.findByRole('heading', { name: 'Tournament approvals' });
    const sections = screen.getByRole('group', { name: 'Admin sections' });

    await user.click(within(sections).getByRole('button', { name: 'Overview' }));
    expect(await screen.findByRole('region', { name: 'Matches scored this week' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Matches scored per week' })).getAllByRole('listitem')).toHaveLength(8);
    expect(await screen.findByRole('button', { name: 'To approve: 3' })).toBeInTheDocument();

    await user.click(within(sections).getByRole('button', { name: 'Clubs' }));
    const demo = await screen.findByRole('region', { name: 'PQ Demo Club' });
    expect(demo).toHaveTextContent('Owner: demo (on this phone)');
    await user.click(within(demo).getByRole('button', { name: 'People and events' }));
    expect(await screen.findByRole('heading', { name: 'PQ Demo Club' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tournaments' })).toHaveTextContent('PQ Demo Open');
    await user.click(screen.getByRole('button', { name: 'Back' }));

    await user.click(within(await screen.findByRole('group', { name: 'Admin sections' })).getByRole('button', { name: 'Events' }));
    const diwali = await screen.findByRole('region', { name: 'PQ Demo Diwali Doubles' });
    expect(diwali).toHaveTextContent('Finished');
    await user.click(within(diwali).getByRole('button', { name: 'Reopen' }));
    await user.click(within(diwali).getByRole('button', { name: 'Yes, reopen it' }));
    expect(await screen.findByText('PQ Demo Diwali Doubles is live again')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('region', { name: 'PQ Demo Diwali Doubles' })).toHaveTextContent('Live'));

    await user.click(within(screen.getByRole('group', { name: 'Admin sections' })).getByRole('button', { name: 'Admins' }));
    await user.click(await screen.findByRole('button', { name: 'Remove demo (on this phone)' }));
    await user.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(await screen.findByText('You can’t remove the last admin')).toBeInTheDocument();
  });
});

describe('Results and DUPR (organiser)', () => {
  it('shows groups with DUPR boxes; the organiser saves a missing rating', async () => {
    const user = userEvent.setup();
    await openDemo(user);
    const clubId = window.location.hash.split('/')[2];
    const { demoBackend } = await import('./club');
    const t = (await demoBackend().clubBundle(clubId)).tournaments.find((x) => x.name === 'PQ Demo Diwali Doubles')!;
    window.location.hash = `#/club-results-dupr/${t.id}`;
    await screen.findByRole('heading', { name: 'Results & DUPR' });
    expect(await screen.findByRole('button', { name: 'Download results (CSV)' })).toBeInTheDocument();
    const box = (await screen.findAllByLabelText(/DUPR doubles rating/))[0] as HTMLInputElement;
    await user.clear(box); await user.type(box, '3.45');
    await user.click(screen.getByRole('button', { name: 'Save DUPR details' }));
    expect(await screen.findByText('DUPR details saved.')).toBeInTheDocument();
  });
});
