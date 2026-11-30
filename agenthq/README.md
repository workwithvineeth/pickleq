# RALLYQAGENTHQ v2

Open `index.html` directly in a browser. The sample fixture is embedded so the page works offline. You can also run `python3 -m http.server 8000` at the repository root and open `http://localhost:8000/agenthq/`. No install or build step is needed.

The Sample data badge identifies the fictional fixture. Commands, ticket moves, messages and approval actions are read-only in this mode. The sample includes the three division names supplied by the spec (RQ-01, RQ-02 and RQ-25). The other 22 names and their assignments to the specified RallyQ departments are illustrative pending an authoritative roster. Live mode reads the full roster and department assignments from the database.

The court is the default on phone and desktop. Use the scoreboard to filter by status, open pending decisions or enter the next event’s War Room. Use the ticket’s drag handle or its Move to… menu to queue a move. Press / for the command bar, D for decisions, W for the next War Room and Esc to close the active view.

Claude publishes the HTML as a private artifact. The artifact requests the database, then uses available Claude sampling, dictation and text-to-speech capabilities. Commands and decisions are records for Claude to act on. Event readiness is computed from ticket acceptance checks.

## Data shapes

Use ISO 8601 timestamps. For events, YYYY-MM-DD counts down to midnight IST. Provide an ISO 8601 timestamp when a start hour is known. References use collection document IDs. Use HTTPS links. A missing value can be omitted or set to null.

| Database path | Fields |
| --- | --- |
| `divisions/{code}` | `code, name, dept, mission, lead, challenger, claudeModel, chatgptModel, status, task, lastOutput, nextOwner, chatUrl, updatedAt`. Codes run from RQ-01 through RQ-25. Status is idle, working, waiting, blocked or done. |
| `tickets/{id}` | `id, code, title, status, owner, event, acceptance, links, updatedAt`. Status is Idea, Approved, In progress, In review, Ready for go or Live. Acceptance is an array of `{text, done}` with boolean `done`. The event is an event ID. Handoffs resolve an owner by division code or name first, then by lead. |
| `approvals/{id}` | `id, code, title, summary, agree, disagree, decision, versionRef, link, status, note, decidedAt`. Agreement and disagreement are string arrays. Status is pending, approved, changes or rejected. Advance the version reference and reset status to pending when a revised draft needs approval. |
| `commands/{id}` | `id, text, createdAt, status, plan`. Status is new, planned, saved or done. Plan is an array of `{code, title}`. Reassignment adds `kind: "reassign", ticketId, to` and queues a new command. |
| `feed/{id}` | `id, code, text, at, kind`. Kind is done, blocked, approved or update. Omitted kind is update. |
| `decisions/{id}` | `id, title, why, by, at, links`. |
| `events/{id}` | `id, name, date, venue, readiness, blockers, divisions`. Blockers are strings, divisions are division codes, and readiness is a fraction or null. The UI calculates its percentage from the related tickets. |
| `drafts/{id}` | `id, code, title, claude, chatgpt, agree, disagree, decision, links, updatedAt`. Agreement, disagreement and HTTPS file links are arrays. |
| `messages/{id}` | `id, code, from, text, at`. From is vineeth, claude or chatgpt. The waiting count includes Vineeth messages after the latest Claude reply in each division. |
| `meta/state` | `briefing, lastSync, liveVersion, freeze, codexRuns, planUsage`. Freeze is boolean. Update lastSync when publishing refreshed state. |
| `ais/{claude\|chatgpt\|codex}` | `assignment, lastActivity, status, updatedAt`. Status is connected or not connected. Activity is the last confirmed action. |

The JSON fixture groups collection rows in arrays and places the metadata under `meta.state` and `meta.ais`. If you edit the fixture, update the `fixture` JSON script in the HTML as well. Google Fonts styling is optional at runtime, with local system fallbacks for offline viewing.
