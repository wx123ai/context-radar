// Offline test harness for src/resolvers/index.js — no Forge login needed.
// Stubs @forge/api (requestJira) and @forge/kvs (storage) and drives the real
// resolver dispatch function.
// Run: node --import ./scripts/register-hooks.mjs scripts/test-resolver.mjs
import api from '@forge/api';
import { kvs } from '@forge/kvs';
import { handler } from '../src/resolvers/index.js';

const store = new Map();
const calls = [];
let fail = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + extra}`);
  if (!cond) fail++;
};

// --- stubs ---
kvs.get = async (k) => (store.has(k) ? store.get(k) : undefined);
kvs.set = async (k, v) => { store.set(k, v); };

const now = new Date('2026-12-08T12:00:00Z').getTime();
const realNow = Date.now;
Date.now = () => now;

const issueFields = (over = {}) => ({
  summary: 'Fix login bug', status: { name: 'In Progress' },
  assignee: { displayName: 'Alice', accountId: '557058:abc-123' },
  updated: '2026-11-20T10:00:00.000Z', created: '2026-11-01T10:00:00.000Z',
  description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'desc' }] }] },
  duedate: '2026-12-20', subtasks: [], issuelinks: [{ id: '1' }],
  comment: { comments: [] }, ...over,
});

api.asApp = () => ({
  requestJira: async (routeObj, options = {}) => {
    calls.push({ url: routeObj.value, method: options.method || 'GET', body: options.body });
    const url = routeObj.value;
    if (url.includes('/search/jql')) {
      if (url.includes('assignee%20%3D')) return { ok: true, json: async () => ({ total: 3, issues: [] }) };
      return { ok: true, json: async () => ({ total: 1, issues: [{ key: 'PROJ-1', fields: issueFields() }] }) };
    }
    if (url.includes('/issue/PROJ-1/comment')) return { ok: true, json: async () => ({ id: '100' }) };
    if (url.includes('/issue/PROJ-1')) return { ok: true, json: async () => ({ key: 'PROJ-1', fields: issueFields() }) };
    if (url.includes('/issue/PROJ-2')) {
      return { ok: true, json: async () => ({ key: 'PROJ-2', fields: issueFields({
        assignee: null,
        comment: { comments: [{ author: { displayName: 'Bob' }, created: '2026-12-01T09:00:00.000Z',
          body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
            { type: 'mention', attrs: { id: 'x' } },
            { type: 'text', text: ' please review the fix' },
          ] }] } }] },
      }) }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  },
});

const call = (functionKey, payload = {}, context = {}) =>
  handler({ call: { functionKey, payload }, context }, {});

// --- tests ---
// 1. getStaleIssues: route must not throw (old route`${path}` did) and JQL
//    must honour excludeStatuses + quote nothing weird.
let r = await call('getStaleIssues', { projectKey: 'PROJ' });
check('stale: returns 1 issue', r.issues.length === 1 && r.issues[0].key === 'PROJ-1', JSON.stringify(r));
check('stale: daysStale = 18', r.issues[0].daysStale === 18, String(r.issues[0].daysStale));
check('stale: JQL excludes Done status', decodeURIComponent(calls[0].url).includes('status NOT IN ("Done")'), calls[0].url);
check('stale: JQL has updated <= -14d', calls[0].url.includes('updated%20%3C%3D%20-14d') || calls[0].url.includes('updated <= -14d'), calls[0].url);

// 2. invalid project key rejected
try { await call('getStaleIssues', { projectKey: 'proj; DROP' }); check('stale: bad key rejected', false); }
catch (e) { check('stale: bad key rejected', /projectKey/.test(e.message), e.message); }

// 3. getIssueContext: workload JQL quotes the accountId (contains ':')
calls.length = 0;
r = await call('getIssueContext', { issueKey: 'PROJ-1' });
const wCall = calls.find((c) => c.url.includes('assignee%20%3D'));
check('brief: workload query quotes accountId', !!wCall && wCall.url.includes('assignee%20%3D%20%22557058%3Aabc-123%22'), wCall?.url || 'no call');
check('brief: workload = 3', r.assigneeOpenIssues === 3, String(r.assigneeOpenIssues));
check('brief: no comments -> lastComment null', r.lastComment === null);
check('brief: canNudge true initially', r.canNudge === true);

// 4. ADF text extraction when first node is a mention, no assignee
r = await call('getIssueContext', { issueKey: 'PROJ-2' });
check('brief: mention-first comment text extracted', r.lastComment?.body === ' please review the fix', JSON.stringify(r.lastComment));
check('brief: unassigned -> workload null', r.assigneeOpenIssues === null && r.assignee === 'Unassigned');

// 5. Nudge: posts with mention, then cooldown blocks the second nudge
calls.length = 0;
r = await call('postNudge', { issueKey: 'PROJ-1', accountId: '557058:abc-123' });
check('nudge: first posts ok', r.ok === true, JSON.stringify(r));
const post = calls.find((c) => c.method === 'POST');
const postedBody = JSON.parse(post.body);
check('nudge: @mention in ADF body', postedBody.body.content[0].content[0].type === 'mention');
r = await call('postNudge', { issueKey: 'PROJ-1', accountId: '557058:abc-123' });
check('nudge: second blocked by cooldown', r.ok === false && r.reason === 'cooldown', JSON.stringify(r));
r = await call('getIssueContext', { issueKey: 'PROJ-1' });
check('brief: canNudge false after nudge', r.canNudge === false);

// 6. Nudge without assignee still posts (no mention node)
r = await call('postNudge', { issueKey: 'PROJ-2' });
check('nudge: unassigned posts ok', r.ok === true, JSON.stringify(r));

// 7. Settings: sanitise bad input
r = await call('saveSettings', { staleDays: 'abc', nudgeCooldownDays: 99, excludeStatuses: 'Done, In Review', nudgeTemplate: 'x'.repeat(600) });
check('settings: bad staleDays -> default 14', r.staleDays === 14, String(r.staleDays));
check('settings: cooldown clamped to 30', r.nudgeCooldownDays === 30, String(r.nudgeCooldownDays));
check('settings: string statuses split', JSON.stringify(r.excludeStatuses) === '["Done","In Review"]', JSON.stringify(r.excludeStatuses));
check('settings: template truncated to 500', r.nudgeTemplate.length === 500, String(r.nudgeTemplate.length));
r = await call('getSettings');
check('settings: round-trip persists', r.staleDays === 14 && r.excludeStatuses.length === 2);

// 8. Defaults when storage is empty
store.clear();
r = await call('getSettings');
check('settings: empty storage -> defaults', r.staleDays === 14 && r.nudgeCooldownDays === 7 && r.excludeStatuses[0] === 'Done');

Date.now = realNow;
console.log(fail === 0 ? 'ALL PASS' : `${fail} FAILURES`);
process.exit(fail === 0 ? 0 : 1);
