# RALLYQAGENTHQ v2: RallyQ-branded, interactive Mission Control

Approved by Vineeth on 1 Dec 2026, 04:25 IST ("all go ahead"). Agent: RQ-25 · AgentHQ Build. Builder: Codex. Reviewer and publisher: Claude.
It stays a **private Claude artifact**: one self-contained `agenthq/index.html`, no build step, no CDN.
**Start from v1:** branch `agenthq/rallyqagenthq-v1` (PR #17). Keep everything in `agenthq/SPEC.md` (rules, data, Decision integrity, operating states, release gate) unless this file changes it.

## 0. Fixes to v1 first
- **AI status cards:** read `ais/{claude|chatgpt|codex}`, not `meta/ais/...`. A doc path needs an even number of segments. The published page already does this.
- **Departments come from the data,** not the sample. Group by `divisions/{code}.dept`. The real departments are: Leadership, Product, Engineering, Delivery, Events, Growth, Creative Studio, Channels, Content, Insights, Service.
- `divisions()` must use the live rows (any number of them, sorted by code), not the sample list.

## 1. RallyQ branding (the first thing Vineeth asked for)
It must look like RallyQ at a top sports-tech level. Today v1 looks like a generic dark dashboard.
- **Type:** load Archivo (700/800/900) for display, DM Sans (400/500/700) for text and JetBrains Mono (500) for small labels, from `fonts.googleapis.com` (allowed). Headings are big and condensed in Archivo 900 at about 62–66% width (`font-stretch`), tight leading. Keep monospace to small data labels only.
- **Colour:**
  - Night `#06140D` ground, Court Green `#2B6E4B` surfaces and court, Chalk `#F1F4EA` text and court lines.
  - Ball Lime `#D9F24A` only for live, now and the primary action. Gold `#E8C35A` only for wins and confirmed decisions. Coral `#FF655C` only for blocked and urgent.
  - **No blue anywhere.** Courts are never blue.
- **The Q mark:** a lime ring with a short tail at 4–5 o'clock (the RallyQ "Q"). It sits in the top bar next to "RALLYQAGENTHQ", set in Archivo 900 with "HQ" in lime.
- **Surfaces:** flat Court Green and Night fields with chalk hairlines, like court markings. No glassy cards, no purple, no gradients except a soft floodlight glow behind the hero.

## 2. The HQ is a court (Mission Control redesign)
- **Hero:** a top-down pickleball court in SVG, filling the main panel. Court Green surface, chalk lines (baselines, sidelines, kitchen lines, centre service lines) and a net line across the middle.
- **Departments are court zones:**
  - Leadership sits at the net, centre.
  - Engineering and Delivery hold the left service boxes; Events and Growth the right.
  - Creative Studio and Channels hold the far baseline; Product, Content, Insights and Service the near baseline.
  - Each zone is labelled in small chalk caps.
- **Each division is a ball** with its two-digit code:
  - working: lime with a slow glow
  - waiting for Vineeth: gold ring
  - blocked: coral ring with a gentle pulse
  - idle: chalk at 40%
  - done: Court Green fill with a chalk ring
- **Handoffs:** a ball-flight arc (a dashed parabola) from one ball to another when a ticket's owner differs from its division's lead. The arc animates a small ball along it once on load; with reduced motion, no animation.
- **Living Q:** the top-bar Q mark draws one stroke segment per completed task today (`feed` items with `kind:"done"` today), up to 12 segments. A full ring means a full day.
- **Scoreboard bar:** a sticky top strip styled like a TV score bug: "DECISIONS 3 · BLOCKED 1 · WORKING 4 · NEXT BIGSHOTS 4D". Each number is a button that filters the view.
- **On phones:** the court rotates to portrait and stays the hero. The list view is one tap away.

## 3. Division Match DNA
- Every division row and console shows a **DNA strip**: one bar per `feed` item for that division, oldest to newest, last 30 items.
  - Up (lime) = done or delivered. Down (coral) = blocked or failed. Small gold up = approved by Vineeth. Short grey = update.
  - Uses `feed.kind` (`"done"|"blocked"|"approved"|"update"`; missing means update).
- The **team DNA** for the day sits under the court: all feed items in time order, coloured by division.

## 4. Division console (deeper)
Tabs: Overview · Timeline · Drafts · Files · Chat.
- **Overview:** mission, lead and challenger with models, status and when it was last updated, current task, next owner, open tickets with their acceptance checks.
- **Timeline:** every feed item for the division, newest first, with time.
- **Drafts:** `drafts/{id}` `{id, code, title, claude, chatgpt, agree[], disagree[], decision, updatedAt}` shown side by side as two columns, with an Agreement / Disagreement / Decision strip on top.
- **Files:** `links` from the division's tickets and drafts. Show `https://` only.
- **Chat:** messages to this division, `messages/{id}` `{id, code, from:"vineeth"|"claude"|"chatgpt", text, at}`. Vineeth can type one; it saves with `from:"vineeth"` and Claude picks it up. Show "Claude reads these at the stand-up" under the box.
- "Open ChatGPT chat" stays.

## 5. Event War Room
- Tap an event on the timeline, or the scoreboard's NEXT, and the court re-arranges.
  - That event's divisions move to the centre court with a countdown (days, hours) and the venue.
  - All other balls dim to 20%.
  - A checklist panel lists every acceptance check from that event's tickets, grouped by division, with done ticks.
  - Readiness % is shown large, in gold when 100%.
- The Esc key or an "Exit War Room" button returns to the normal court.

## 6. Real interactions
- **Drag to reassign:** drag a ticket card (from the console or the Needs-your-attention strip) onto another division's ball. This writes a `commands/{id}` row: `{text:"Move ticket <id> to <code>", status:"new", kind:"reassign", ticketId, to}`. Never edit the ticket directly; Claude does that.
- **Quick approve:** the scoreboard's DECISIONS opens a sheet listing the pending approvals, with the same Approve / Change / Reject and the same version check as the Decision Inbox.
- **Voice:**
  - The mic in the command bar uses `dictation`.
  - Spoken commands follow the same save-then-plan flow.
  - A "Brief me" button speaks the daily briefing and then the top 3 pending decisions (`tts`).
- **Keyboard:** `/` focuses the command bar, `D` opens decisions, `W` opens the War Room for the next event and `Esc` closes. Show these in a small "Keys" popover.
- **Search:** the Brain search also finds divisions, tickets and drafts.

## 7. More detail
- **Health strip:** live app version, freeze, Codex runs, plan usage (text from `meta/state.planUsage`), last sync, and how many messages are waiting for Claude.
- **Workload bar** per department: counts of working, waiting and blocked.
- **"Today" panel:** what shipped today, from feed `kind:"done"`, with times.

## Data (additions to SPEC.md)
- `feed/{id}` gains `kind`.
- New collections:
  - `drafts/{id}`: as in section 4.
  - `messages/{id}`: as in section 4.
- `ais/{name}` replaces `meta/ais/{name}`.
- `sample-data.json` and the inline fixture: fictional, covering every new field. Use the real division names and departments from section 0, and fictional tasks.

## Done means
Everything in SPEC.md's "Done means" and release gate, plus:
- Screenshots at 320, 390 and 1440 px of the court, the War Room, a division console on each tab, and the decisions sheet.
- Drag-to-reassign works by mouse and touch, and has a keyboard alternative: a "Move to…" menu.
- Reduced motion is respected, contrast is ≥ 4.5:1, every control has a name, and there is no overflow at 320 px.
- No console errors in Sample mode or with a simulated `window.claude`.
- PR into `agenthq/v1` titled "RALLYQAGENTHQ v2", based on `agenthq/rallyqagenthq-v1`. Do not merge.
