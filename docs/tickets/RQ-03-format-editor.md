# RQ-03 ticket: Format editor (organisers and RallyQ admins)

Approved by Vineeth, 1 Dec 2026, 04:51 IST. Builder: Codex. Reviewer (high-risk: migration, permissions, scoring): Claude.
Base branch: `fix/admin-landing` (this is what's live). Work on `feature/format-editor`. Read `CLAUDE.md` first: it is the rulebook.

## Why
Formats can only be chosen at the draw. After that, nobody can change them in the app, not even RallyQ. At the Central Open (28 Nov), the semi-final and final formats were changed by hand in the database, and the matches already made kept the old format. Organisers get their logins today and must be able to set formats themselves.

## What to build
A **Formats** card on the organiser's tournament page (`src/club/screens/Tournament.tsx`, staff only), one row per event (division). Each row shows its current settings in words, using `formatWords`:
- Group matches
- Knockouts
- Optional per round: R16, QF, SF, Final
- Tie-break: points difference or head-to-head

An **Edit** button opens the existing format controls (reuse `src/club/screens/Formats.tsx`: games to 11/15/21, best of 1/3, win by 2 or golden point, side-out or rally, per-round formats, tie-break).

### Rules (enforced on the server, mirrored in the UI)
1. **Before the event's first match has started:** everything about formats can change: group format, knockout format, per-round formats and tie-break. Changing groups or places through is NOT part of this ticket.
2. **During the event:** a stage's format can change only while **no match in that stage has started**.
   - Started means status `live` or `done`, or any games or rally points saved.
   - All `scheduled` matches of that stage, with no games, get the new format.
   - The group stage locks as soon as one group match starts.
   - Tie-break changes are allowed until the knockouts have been drawn.
3. **Locked stages** show a lock and the words "Locked: this round has started".
   - A RallyQ admin (`is_platform_admin()`) can still change it with an "Override" confirm.
   - Override changes unplayed matches only, never a match already played.
4. **Every change is logged:** who, when, division, old format and new format.
5. Use plain words in the UI, for example "Semi-finals: one game to 15, win by 2. 2 matches will update."

### Server (new migration file; never edit old ones)
- `public.division_set_format(p_division uuid, p_format jsonb, p_override boolean default false) returns jsonb`
  - Security definer, `set search_path = ''`.
  - Allowed only if `public.is_staff(club)` or the caller is a platform admin. `p_override` works only for platform admins.
  - Validates the JSON shape: `pool`/`ko`/`stages.{r32,r16,qf,sf,final}` each `{pointsTo in (11,15,21), bestOf in (1,3), golden bool, scoring in ('sideout','rally')}`, plus optional `tieBreak in ('diff','h2h')` and the existing `shape`/`extra` keys, which it keeps.
  - Applies the rules above. Updates `divisions.format`, then sets `club_matches.format` for unplayed matches of each changed stage, the same way the app computes it (`formatFor`: stage format, else ko, else pool).
  - Returns `{updated_matches, locked_stages}`.
  - Writes a row to an audit table: reuse `public.platform_audit` if its columns fit, else create `public.format_changes` with RLS (staff of the club and platform admins can read; no direct writes).
  - Grant execute to `authenticated` only. Revoke from `public` and `anon`.
- Add `supabase/tests/format_editor_check.sql`. Each step rolls back. It must cover:
  - staff can change a format before start
  - a non-member can't
  - a started stage is refused without override
  - an admin override updates only unplayed matches
  - played matches never change
  - the tie-break is refused after knockouts exist
  - an audit row is written

### App
- Add `setDivisionFormat(divisionId, format, override?)` to `ClubBackend` in `src/club/backend.ts`.
  - The server calls the RPC.
  - `src/club/demo.ts` must enforce the same rules (keep DemoBackend in parity).
  - After a change, refresh the tournament bundle and call `noteTieBreaks`.
- Unit tests for the demo rules, plus a component test for the Formats card: locked state, override only for admins, the "N matches will update" text.
- Robot (Playwright) test in `e2e/tests/` on the demo club:
  - change the knockout format before the draw
  - start a group match, check the group format is locked, change the semi-final format and see the unplayed semi use it
  - phone width 320 px, no overflow
- Accessible labels throughout. The robot finds things by role and label.

## Done means
- `npm run check` passes and the new DB check passes (`npm run db:test`, or the no-Docker steps in `CLAUDE.md`).
- The new robot test passes locally against the demo.
- A PR into `fix/admin-landing` titled "Format editor (RQ-03)", with screenshots at 390 and 1440 px and a list of what was tested. Don't merge, and don't deploy: Claude reviews and deploys.
