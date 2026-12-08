# Context Radar — Stale Work & Handover Brief for Jira
Codegeist 2026 · Category: **Apps for Business Teams** · Forge app (UI Kit 2, React)

## What it does
Business teams (support, ops, HR, finance, legal) lose work in Jira because
issues go quiet: no update for 2 weeks, owner overloaded, decision context
buried in linked pages/comments. Context Radar surfaces that context where
the work already lives — no LLM, no external service, no paid API.

## Features
1. **Project page — Stale Work Radar** (`jira:projectPage`)
   - Lists issues with no update for N days (default 14, configurable 7/14/30)
     in the current project, excluding Done, sorted oldest-first.
   - Each row: key, summary, status, assignee, days stale, last commenter/date,
     subtask progress, linked-issue count.
   - Grouped by assignee so a manager sees who is overloaded at a glance.
2. **Issue panel — Context Brief** (`jira:issuePanel`)
   - One screen per issue: age since last update, last comment, subtask
     completion, linked issues, assignee's current open-issue count
     (workload), and a generated handover checklist (what's done / what's
     missing: description, assignee, due date, linked issues).
   - "Show copyable handover brief" — plain-text brief rendered for
     select-and-copy (Forge UI Kit has no clipboard API).
3. **One-click Nudge** — posts a polite @assignee comment on the issue
   ("Still blocked? …"), records the nudge in Forge storage, and blocks a
   repeat nudge on the same issue within 7 days.
4. **Settings** (Forge storage, per project): stale threshold (7/14/30),
   nudge template, excluded statuses — editable in a form on the project
   page, validated and clamped server-side. No data leaves Atlassian.

## Tech
- Forge UI Kit 2 (`@forge/react`), resolver backend (`@forge/resolver`),
  Jira REST via `@forge/api` (`api.asApp()`), Forge KVS via `@forge/kvs`
  for settings/nudges. Note: the legacy `storage` export was removed from
  `@forge/api` in 8.0.0 (Atlassian CHANGE-3252, 2026-06-22); this app uses
  `@forge/kvs` (`kvs.get`/`kvs.set`, same call shape).
- Scopes: `read:jira-work`, `write:jira-work`, `storage:app`.
- No Forge LLM, no third-party API, no secrets.

## Status (2026-12-08)
- [x] Scaffold written locally (manifest, resolver, UI); Forge CLI 16.1.0
      installed; Node v24.22.1 (meets Forge requirement 22.23.4+/24.22.1+).
- [x] Offline review + fixes done 2026-12-08 (see "Fixes" below).
      `npm run check` (syntax) and `npm test` (23 resolver tests, stubbed
      Jira/KVS) pass. `forge lint` needs login, so it could not be run.
- [ ] BLOCKED on user login: `forge login` (Atlassian account + API token),
      `forge register` (app id), free developer site (go.atlassian.com/cloud-dev),
      then `forge deploy` + `forge install` + `forge tunnel` to test.
- [ ] BLOCKED on submission: free Devpost account + free Atlassian account
      (user registers); YouTube account for the <5 min public demo video.
- [ ] Then: test on a real Jira dev site, fix scopes/JQL, record demo,
      submit before 2026-12-22 12:00 PT (= 2026-12-23 04:00 CST).

## Fixes applied in the 2026-12-08 offline review
1. **Storage import was broken (would have failed deploy/run):**
   `@forge/api` 8.x removed the legacy `storage` export
   (CHANGE-3252). Migrated to `@forge/kvs` (`kvs.get`/`kvs.set`).
2. **Every Jira call would have thrown:** `route\`${path}\`` passes a full
   path as one interpolated value, and `route` rejects `/`, `?` in path-mode
   parameters ("Disallowing path manipulation attempt"). All calls now use
   proper `route` template literals.
3. **Workload JQL was broken:** unquoted `assignee = <accountId>` — account
   IDs contain `:` and must be quoted JQL string literals. Now quoted +
   escaped.
4. **Settings were half-wired:** `excludeStatuses` was stored but never used
   in the JQL; there was no settings UI and no nudge template setting.
   All three now work end-to-end (form on the project page).
5. **Missing advertised features:** stale list is now grouped by assignee
   (overloaded first); issue panel has a copyable handover brief.
6. **Robustness:** settings are validated/clamped server-side; project/issue
   keys validated before JQL; last-comment text is extracted recursively
   from ADF (was empty when a comment started with a @mention); `daysAgo`
   handles bad dates; empty states (no issues / no comments / unassigned)
   render without crashing.
7. **Nudge button stays clickable** so a second click inside the 7-day
   cooldown shows the cooldown message (as the demo script describes);
   the resolver still blocks the duplicate server-side.

## Local checks (no login needed)
```bash
npm install
npm run check   # syntax-check resolver + frontend (JSX)
npm test        # 23 offline resolver tests (stubbed Jira + KVS)
```

## Run (after login)
```bash
cd context-radar
npm install
forge register        # fills app.id in manifest.yml
forge deploy
forge install         # pick the free developer Jira site
forge tunnel          # live reload while testing
```

## Files
- `manifest.yml` — modules (project page + issue panel), scopes, runtime nodejs24.x
- `src/resolvers/index.js` — JQL stale search, issue context, nudge, settings
- `src/frontend/index.jsx` — UI Kit 2 UI (radar list + issue brief + settings)
- `scripts/` — offline checks: `check-syntax.mjs`, `test-resolver.mjs` (+ hooks/stub)
- `SUBMISSION.md` — Devpost submission draft (description, tech, setup steps)
- `DEMO-SCRIPT.md` — <5 min demo video script
