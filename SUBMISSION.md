# Devpost submission draft — Context Radar (Codegeist 2026)
Category: **Apps for Business Teams** (no bonus prize claimed in v1;
Teamwork Graph / MCP / Marketplace are stretch goals, see below)

## Title
Context Radar — Stale Work & Handover Brief for Jira

## Tagline
Business teams lose work when Jira issues go quiet. Context Radar surfaces
stale work, the last decision, and who is overloaded — right inside Jira.

## Description (Devpost text)
Support, ops, HR, finance and legal teams run on Jira, but an issue with no
update for two weeks is invisible until it becomes an escalation. Context
Radar adds two Forge surfaces: (1) a Project page "Stale Work Radar" listing
issues with no update for N days (default 14, configurable), grouped by
assignee with days-stale, subtask progress and link counts; (2) an Issue
Panel "Context Brief" per issue — days since last update, last comment,
assignee workload (open issues), handover checklist (description / due date /
linked issues), and a one-click Nudge that posts a polite @assignee comment
with a 7-day cooldown stored in Forge storage. No LLM, no external service,
no data leaves Atlassian.

## How it meets the technology requirement
Forge app (UI Kit 2, `jira:projectPage` + `jira:issuePanel` modules) using
Jira REST via `@forge/api` (`read:jira-work`, `write:jira-work`) and Forge
KVS via `@forge/kvs` (`storage:app`). Installable via Forge installation link for judges.

## Setup instructions for judges
1. Open the installation link provided in this submission.
2. Install on a Jira Cloud site (free developer site works).
3. Open any project → left nav "Context Radar" to see the stale list;
   open any issue → "Context Brief" panel. Create 1–2 issues, leave one
   untouched (or edit its updated date via test data), and use Nudge.
4. Settings (threshold/template) are stored per app in Forge storage;
   defaults work with no configuration.

## Bonus prizes
- v1 claims none. Stretch (only if time after a working install):
  Teamwork Graph integration (read related goals/decisions from TWG API)
  or Marketplace listing submission — both are $1,500 × 6 slots, but neither
  is promised until implemented and tested.

## Links to provide at submit time (need user accounts)
- Installation link (from `forge install` / Share app, after user login)
- Public YouTube demo video <5 min (see DEMO-SCRIPT.md)
- GitHub repo: https://github.com/wx123ai/context-radar (to be created by user/Lux — NOT created yet, no account invented)
