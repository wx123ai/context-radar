import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
// NOTE: the legacy `storage` export was removed from @forge/api in 8.0.0
// (Atlassian CHANGE-3252, 2026-06-22). Key-value storage now lives in
// @forge/kvs; `kvs.get`/`kvs.set` keep the same call shape we need.
import { kvs } from '@forge/kvs';

const resolver = new Resolver();

const DEFAULT_NUDGE_TEMPLATE =
  'Hi — this issue has had no update for a while. Are you still blocked, or can it move forward / be reassigned? (Posted by Context Radar.)';
const DEFAULT_SETTINGS = {
  staleDays: 14,
  nudgeCooldownDays: 7,
  excludeStatuses: ['Done'],
  nudgeTemplate: DEFAULT_NUDGE_TEMPLATE,
};
const SETTINGS_KEY = 'context-radar-settings';
const NUDGE_KEY_PREFIX = 'nudge:';
const DAY_MS = 86400000;
// Jira project keys are uppercase letters/digits, e.g. PROJ; issue keys add -123.
const PROJECT_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]{1,9}-\d+$/;

// --- Helpers ---

const daysAgo = (iso) => {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / DAY_MS));
};

// Escape a value for use inside a double-quoted JQL string literal.
const escapeJqlString = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

// Recursively collect plain text from an Atlassian Document Format (ADF) node.
// The old code only read content[0].content[0].text, which is empty when the
// first paragraph starts with a mention, emoji, or other non-text node.
const adfText = (node) => {
  if (!node) return '';
  if (node.type === 'text') return node.text || '';
  if (Array.isArray(node.content)) return node.content.map(adfText).join('');
  return '';
};

const clampInt = (v, fallback, min, max) => {
  const n = Number.parseInt(v, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

// Validate/normalise settings from storage or from a save request, so a bad
// stored value (or a crafted payload) can never break the JQL or the UI.
function sanitizeSettings(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const excludeStatuses = Array.isArray(raw.excludeStatuses)
    ? raw.excludeStatuses
    : typeof raw.excludeStatuses === 'string'
      ? raw.excludeStatuses.split(',').map((s) => s.trim()).filter(Boolean)
      : DEFAULT_SETTINGS.excludeStatuses;
  return {
    staleDays: clampInt(raw.staleDays, DEFAULT_SETTINGS.staleDays, 1, 90),
    nudgeCooldownDays: clampInt(raw.nudgeCooldownDays, DEFAULT_SETTINGS.nudgeCooldownDays, 0, 30),
    excludeStatuses: [...new Set(excludeStatuses.map((s) => String(s).slice(0, 100)))].slice(0, 20),
    nudgeTemplate:
      typeof raw.nudgeTemplate === 'string' && raw.nudgeTemplate.trim()
        ? raw.nudgeTemplate.slice(0, 500)
        : DEFAULT_SETTINGS.nudgeTemplate,
  };
}

async function getSettings() {
  return sanitizeSettings(await kvs.get(SETTINGS_KEY));
}

async function jiraRequest(routeObj, options = {}) {
  const res = await api.asApp().requestJira(routeObj, {
    headers: { Accept: 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) throw new Error(`Jira ${res.status} on ${routeObj.value}`);
  return res.json();
}

// --- Stale Work Radar: issues in a project with no update for N days ---
resolver.define('getStaleIssues', async ({ payload }) => {
  const settings = await getSettings();
  const days = clampInt(payload?.staleDays, settings.staleDays, 1, 90);
  const projectKey = payload?.projectKey;
  if (!projectKey || !PROJECT_KEY_RE.test(projectKey)) throw new Error('projectKey is required');
  const excludedJql =
    settings.excludeStatuses.length > 0
      ? ` AND status NOT IN (${settings.excludeStatuses.map((s) => `"${escapeJqlString(s)}"`).join(', ')})`
      : '';
  const jql = `project = ${projectKey} AND updated <= -${days}d AND statusCategory != Done${excludedJql} ORDER BY updated ASC`;
  const data = await jiraRequest(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=50&fields=summary,status,assignee,updated,issuetype,subtasks,issuelinks`
  );
  return {
    staleDays: days,
    issues: (data.issues || []).map((i) => ({
      key: i.key,
      summary: i.fields.summary,
      status: i.fields.status?.name,
      assignee: i.fields.assignee?.displayName || 'Unassigned',
      accountId: i.fields.assignee?.accountId || null,
      updated: i.fields.updated,
      daysStale: daysAgo(i.fields.updated),
      subtasksDone: (i.fields.subtasks || []).filter((s) => s.fields?.status?.statusCategory?.key === 'done').length,
      subtasksTotal: (i.fields.subtasks || []).length,
      linkedCount: (i.fields.issuelinks || []).length,
    })),
  };
});

// --- Issue Context Brief: last comment, workload, handover checklist ---
resolver.define('getIssueContext', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  if (!issueKey || !ISSUE_KEY_RE.test(issueKey)) throw new Error('issueKey is required');
  const issue = await jiraRequest(
    route`/rest/api/3/issue/${issueKey}?fields=summary,status,assignee,updated,created,description,duedate,subtasks,issuelinks,comment&expand=renderedFields`
  );
  const f = issue.fields || {};
  const comments = f.comment?.comments || [];
  const last = comments[comments.length - 1];
  let workload = null;
  if (f.assignee?.accountId) {
    // accountId contains ':' (e.g. 557058:xxxxxxxx-...), so it must be a
    // quoted JQL string literal — unquoted it breaks the query.
    const w = await jiraRequest(
      route`/rest/api/3/search/jql?jql=${`assignee = "${escapeJqlString(f.assignee.accountId)}" AND statusCategory != Done`}&maxResults=1&fields=summary`
    );
    workload = w.total ?? null;
  }
  const settings = await getSettings();
  const lastNudge = await kvs.get(`${NUDGE_KEY_PREFIX}${issueKey}`);
  return {
    key: issue.key,
    summary: f.summary,
    status: f.status?.name,
    assignee: f.assignee?.displayName || 'Unassigned',
    accountId: f.assignee?.accountId || null,
    updated: f.updated,
    daysStale: daysAgo(f.updated),
    lastComment: last
      ? {
          author: last.author?.displayName || 'Unknown',
          created: last.created,
          body: adfText(last.body).slice(0, 300),
        }
      : null,
    subtasksDone: (f.subtasks || []).filter((s) => s.fields?.status?.statusCategory?.key === 'done').length,
    subtasksTotal: (f.subtasks || []).length,
    linkedCount: (f.issuelinks || []).length,
    dueDate: f.duedate || null,
    hasDescription: !!(f.description?.content?.length),
    assigneeOpenIssues: workload,
    canNudge: !lastNudge || Date.now() - new Date(lastNudge).getTime() > settings.nudgeCooldownDays * DAY_MS,
    lastNudgeAt: lastNudge || null,
    nudgeCooldownDays: settings.nudgeCooldownDays,
  };
});

// --- One-click nudge: polite @assignee comment, cooldown-guarded ---
resolver.define('postNudge', async ({ payload }) => {
  const { issueKey, accountId, template } = payload || {};
  if (!issueKey || !ISSUE_KEY_RE.test(issueKey)) throw new Error('issueKey is required');
  const settings = await getSettings();
  const lastNudge = await kvs.get(`${NUDGE_KEY_PREFIX}${issueKey}`);
  if (lastNudge && Date.now() - new Date(lastNudge).getTime() <= settings.nudgeCooldownDays * DAY_MS) {
    return { ok: false, reason: 'cooldown', lastNudgeAt: lastNudge };
  }
  const text =
    typeof template === 'string' && template.trim() ? template.slice(0, 500) : settings.nudgeTemplate;
  const mention = accountId ? { type: 'mention', attrs: { id: accountId } } : null;
  const body = {
    body: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [...(mention ? [mention, { type: 'text', text: ' ' }] : []), { type: 'text', text }],
        },
      ],
    },
  };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Jira ${res.status} posting comment`);
  await kvs.set(`${NUDGE_KEY_PREFIX}${issueKey}`, new Date().toISOString());
  return { ok: true };
});

resolver.define('getSettings', async () => getSettings());
resolver.define('saveSettings', async ({ payload }) => {
  const next = sanitizeSettings(payload || {});
  await kvs.set(SETTINGS_KEY, next);
  return next;
});

export const handler = resolver.getDefinitions();
