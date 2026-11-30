# RALLYQAGENTHQ v1: build spec

Owner: Vineeth (RallyQ founder). Agent: RQ-25 · AgentHQ Build (ChatGPT, writes Codex tickets). Builder: Codex. Reviewer and publisher: Claude (Chief of Staff).
Written 1 Dec 2026 by Claude, from ideation with ChatGPT (RQ-01 Chief of Staff, RQ-02 Product & UX).

## What it is
A private **Mission Control** for RallyQ HQ. From it, Vineeth sees and directs the 24 divisions and the three AIs (Claude, ChatGPT, Codex). It is not a cartoon office: think a sports broadcast control room crossed with mission control. It should be calm, precise, cinematic and fast.

It runs as a **Claude artifact**: one hosted web page, private to Vineeth, that opens on phone and laptop. Claude publishes it and keeps its data current.

## Hard rules
- Nothing is posted, sent or published from this page. An approval only tells Claude to go ahead.
- Never show fake activity. A division shows "working" only if its row says so. Every status shows its `updatedAt` as "updated 12 min ago". Missing data shows "Not connected".
- Approvals are tied to an exact version (`versionRef`). If the draft changes, the old approval no longer counts.
- Brand:
  - Colours: Night `#06140D` (background), Court Green `#2B6E4B`, Ball Lime `#D9F24A` (live/now/primary action), Chalk `#F1F4EA` (text), Gold `#E8C35A` (wins and confirmed only), Coral `#FF655C` (blocked/urgent only).
  - Courts are never blue, and there is no blue anywhere.
  - Fonts: Archivo (display), DM Sans (text), JetBrains Mono (labels), with system fallbacks. Load no external fonts or scripts; system fallbacks are fine.
- Accessibility: tap targets ≥ 44 px, contrast ≥ 4.5:1, works at 320 px wide, every control has a label, honours `prefers-reduced-motion`.
- Values from the database are never markup. Set them with `textContent`. Only link URLs that start with `https://`.

## Files (Codex builds these, nothing else)
- `agenthq/index.html`: the whole app in **one self-contained file** (HTML + CSS + JS inline). No build step, no frameworks, no CDN. It must run when opened directly in a browser.
- `agenthq/sample-data.json`: fictional sample data in the shape below, used only when the live database is missing (preview mode, with a visible "Sample data" badge).
- `agenthq/README.md`: how to preview, plus the data shapes.

## Runtime (Claude artifact platform)
- `const db = await claude.use("db")` resolves to the database, or `null`. If `window.claude` is missing, or `use` resolves `null`, or 10 s pass, fall back to `sample-data.json`, loaded with `fetch` or inlined as a JSON script. Show the "Sample data" badge.
  - `db.doc("path/id")`: `.get()`, `.set(obj)`, `.update(obj)`, `.delete()`.
  - `db.collection("path")`: `.where(...)`, `.orderBy(...)`, `.limit(n)`, `.onSnapshot(cb)`.
  - Subscribe once per query, never inside render. One write at a time per doc.
- `const sample = await claude.use("sample")` asks Claude from the page:
  - `await sample(input, {onText, signal, modelTier:"default"})` returns `{text}`, and `sample.json(input)` returns a parsed value.
  - Call it only on a click. If it rejects with `not_granted`, hide the AI parts. On `rate_limited`, back off and never loop.
- `const dictation = await claude.use("dictation")`: voice to text for the command bar (a mic button). Hide it if `null`.
- `const tts = await claude.use("tts")`: reads the Daily Briefing aloud. Hide it if `null`.
- Design every capability so the page still works without it.

## Data (database paths)
- `divisions/{code}` (code `RQ-01`…`RQ-25`): `{code, name, dept, mission, lead, challenger, claudeModel, chatgptModel, status: "idle"|"working"|"waiting"|"blocked"|"done", task, lastOutput, nextOwner, chatUrl, updatedAt}`
- `tickets/{id}`: `{id, code, title, status: "Idea"|"Approved"|"In progress"|"In review"|"Ready for go"|"Live", owner, event, acceptance:[{text, done}], links:[url], updatedAt}`
- `approvals/{id}`: `{id, code, title, summary, agree:[...], disagree:[...], decision, versionRef, link, status: "pending"|"approved"|"changes"|"rejected", note, decidedAt}`
- `commands/{id}`: `{id, text, createdAt, status: "new"|"planned"|"saved"|"done", plan:[{code, title}]}` (Vineeth's instructions to Claude)
- `feed/{id}`: `{id, code, text, at}` (what actually happened, newest first)
- `decisions/{id}`: `{id, title, why, by, at, links:[url]}`
- `events/{id}`: `{id, name, date, venue, readiness, blockers:[...], divisions:[code]}`. `readiness` = done acceptance checks ÷ all checks for that event's tickets; show "No checks yet" when zero.
- `meta/state`: `{briefing, lastSync, liveVersion, freeze, codexRuns, planUsage}`

## Screens (v1)
1. **Top bar**
   - "RALLYQAGENTHQ" wordmark, a live clock in IST and the last sync time.
   - Health chips: live app version, freeze on or off, Codex runs, plan usage. Each shows "Not connected" when empty.
2. **Command bar** (always visible)
   - "Tell HQ what to do", with a mic button and Send.
   - On Send:
     1. The page saves `commands/{id}` with status `new`.
     2. If `sample` is available, Claude turns the text into a plan, `[{code, title}]` routed to divisions, which the page shows as a preview with "Save plan" and "Edit".
     3. Save writes the plan into the command row with status `planned`.
   - The page never creates tickets itself; Claude turns saved plans into tickets.
3. **Daily Briefing**
   - Shows `meta/state.briefing` text, with a Play button (tts).
   - Below it, 4 counters: awaiting your decision, blocked, divisions updated today (x/25), and the next event with days left.
4. **Mission Control (main view)**
   - A live constellation of 9 department clusters and 25 division nodes, drawn in SVG or canvas.
   - Node ring colour shows status:
     - working = lime, with a slow pulse
     - waiting for Vineeth = gold outline
     - blocked = coral
     - idle = dim chalk
     - done = court green
   - Brightness fades with time since `updatedAt`.
   - Lines between nodes show handoffs in flight: a ticket whose owner differs from its code's lead.
   - Selecting an event on the timeline highlights its divisions (**War Room lite**).
   - On phone, the default is a compact grouped list of the same 25 nodes, with the constellation one tap away.
5. **Division console** (opens on tap; a side panel on laptop, full screen on phone)
   - Mission, lead and challenger with models, status and when it was last updated, current task, last output, next owner, open tickets with their acceptance checks, and "Open ChatGPT chat" (`chatUrl`).
   - An "Ask this division" box, using `sample` with that division's row as context. The answer is shown in the page only.
6. **Decision Inbox**
   - Pending approvals, each showing: Agreement, Disagreement, Decision needed, link, and versionRef.
   - Approve, Change or Reject, with an optional note. The choice writes status, note and decidedAt.
   - Confirm before writing. Decided items move to a "Decided" tab.
7. **Mission Timeline**
   - A horizontal strip to the next events: BigShots 5 Dec, Central Community Night 6 Dec, Founders Cup 13 Dec, Central December Open 20 Dec, Leap Open 26 Jan.
   - Each shows date, days left, readiness % or "No checks yet", and its blockers.
8. **The Brain**
   - A searchable decisions log and feed.
   - "Ask HQ", using `sample` with the decisions and feed as context. Answers must cite the decision or feed ids they used.

## v1 additions from RQ-25 (agreed 1 Dec)
1. **AI Command Deck:** three cards, Claude, ChatGPT and Codex. Each shows its current assignment, last confirmed activity and connection status. Data comes from `meta/ais/{claude|chatgpt|codex}`: `{assignment, lastActivity, status: "connected"|"not connected", updatedAt}`. Never simulate activity.
2. **Decision integrity:** before writing an approval, re-read the row. If `versionRef` has changed or the status is no longer `pending`, show "This draft changed, review again" and don't write. Disable the buttons while a write is in flight, so nothing is sent twice.
3. **"Needs your attention" first:** above the constellation, a strip with pending decisions, blocked divisions and events within 7 days, most urgent first.
4. **Operating states:** a clear badge showing one of these:
   - **Live**: database connected and synced in the last 5 min.
   - **Stale**: connected, but no update for more than 30 min.
   - **Disconnected**: the database dropped. Retry with back-off, never in a loop.
   - **Sample**: no database. Sample mode must never write anywhere.
5. **Release gate:** the PR shows evidence for each of these: database reconnects, two quick approvals on the same item (only one write), stale approval refused, offline load in Sample mode, and 320, 390 and 1440 px screenshots.

## Later (not v1)
- **Ripple Engine:** before approving, show the affected divisions, deadlines and deliverables.
- **Full War Room** for event days.
- **Decision Replay:** what was proposed, challenged, approved and delivered.
- Desktop app install, animated handoffs, live usage integrations.

## Done means
- `index.html` opens offline in a browser, with sample data at 320, 390 and 1440 px, in light ambient and dark rooms. Night is the default theme; no light theme is needed in v1.
- No console errors. Keyboard works throughout, and every button has an accessible name.
- With `window.claude` absent, every AI, voice and database feature hides or falls back cleanly.
- The PR lists what was tested and includes screenshots at 390 and 1440 px.
