import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Text, Button, Stack, Box, SectionMessage, Heading, Label, Textfield, TextArea,
  RadioGroup, useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const THRESHOLD_OPTIONS = [
  { label: '0 days (demo)', value: '0' },
  { label: '7 days', value: '7' },
  { label: '14 days', value: '14' },
  { label: '30 days', value: '30' },
];

// Plain-text handover brief. Forge UI Kit has no clipboard API, so the brief
// is rendered as selectable text for the user to copy manually.
const buildBriefText = (b) => [
  `Handover brief — ${b.key}: ${b.summary}`,
  `Status: ${b.status} · Last update ${b.daysStale ?? '?'}d ago · Assignee: ${b.assignee} (${b.assigneeOpenIssues ?? '?'} open issues) · Due: ${b.dueDate || 'none'}`,
  `Last comment: ${b.lastComment ? `${b.lastComment.author} on ${b.lastComment.created}: ${b.lastComment.body}` : 'none yet'}`,
  `Subtasks: ${b.subtasksDone}/${b.subtasksTotal} done · Linked issues: ${b.linkedCount}`,
  `Checklist: description ${b.hasDescription ? 'done' : 'MISSING'} · due date ${b.dueDate ? 'set' : 'MISSING'} · linked issues: ${b.linkedCount}`,
].join('\n');

const groupByAssignee = (issues) => {
  const groups = {};
  (issues || []).forEach((i) => {
    const key = i.assignee || 'Unassigned';
    if (!groups[key]) groups[key] = [];
    groups[key].push(i);
  });
  // Overloaded owners first (most stale issues on top).
  return Object.entries(groups).sort((a, b) => b[1].length - a[1].length);
};

const App = () => {
  const context = useProductContext();
  const [stale, setStale] = useState(null);
  const [brief, setBrief] = useState(null);
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState(null);
  const [nudgeMsg, setNudgeMsg] = useState('');
  const [nudging, setNudging] = useState(false);
  const [showBrief, setShowBrief] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');
  // Settings form draft (controlled inputs; Form onSubmit carries no data
  // in this @forge/react version, so state + an explicit Save button it is).
  const [draftDays, setDraftDays] = useState('14');
  const [draftExcluded, setDraftExcluded] = useState('Done');
  const [draftTemplate, setDraftTemplate] = useState('');

  // Project page: radar. Issue panel: context.extension.issue.key is set.
  const projectKey = context?.extension?.project?.key;
  const issueKey = context?.extension?.issue?.key;

  const loadRadar = async () => {
    const [s, st] = await Promise.all([
      invoke('getSettings'),
      invoke('getStaleIssues', { projectKey }),
    ]);
    setSettings(s);
    setDraftDays(String(s.staleDays));
    setDraftExcluded((s.excludeStatuses || []).join(', '));
    setDraftTemplate(s.nudgeTemplate || '');
    setStale(st);
  };

  useEffect(() => {
    (async () => {
      try {
        if (issueKey) setBrief(await invoke('getIssueContext', { issueKey }));
        else if (projectKey) await loadRadar();
      } catch (e) { setError(String(e?.message || e)); }
    })();
  }, [projectKey, issueKey]);

  const saveSettings = async () => {
    setSettingsMsg('');
    try {
      const saved = await invoke('saveSettings', {
        staleDays: parseInt(draftDays, 10),
        excludeStatuses: draftExcluded,
        nudgeTemplate: draftTemplate,
      });
      setSettings(saved);
      setSettingsMsg('Settings saved.');
      setStale(await invoke('getStaleIssues', { projectKey }));
    } catch (e) { setSettingsMsg(`Save failed: ${e?.message || e}`); }
  };

  const nudge = async () => {
    setNudgeMsg('');
    setNudging(true);
    try {
      // Button stays clickable on purpose: a second click inside the
      // cooldown returns the cooldown message instead of spamming comments.
      const r = await invoke('postNudge', { issueKey, accountId: brief?.accountId });
      setNudgeMsg(
        r.ok
          ? 'Nudge posted as a comment.'
          : `Already nudged on ${r.lastNudgeAt || 'a recent date'} — cooldown is ${brief?.nudgeCooldownDays ?? 7} day(s), no duplicate posted.`
      );
      setBrief(await invoke('getIssueContext', { issueKey }));
    } catch (e) { setNudgeMsg(`Nudge failed: ${e?.message || e}`); }
    finally { setNudging(false); }
  };

  return (
    <Stack space="space.200">
      <Text>Context Radar — Stale Work &amp; Handover Brief</Text>
      {error && <SectionMessage title="Error" appearance="error"><Text>{error}</Text></SectionMessage>}
      {stale && settings && (
        <Stack space="space.200">
          <Stack space="space.100">
            <Text>No update for {stale.staleDays}+ days: {stale.issues.length} issue(s)</Text>
            {groupByAssignee(stale.issues).map(([assignee, list]) => (
              <Stack key={assignee} space="space.100">
                <Heading as="h3">{assignee} ({list.length})</Heading>
                {list.map((i) => (
                  <Box key={i.key} padding="space.100" backgroundColor="color.background.neutral">
                    <Text>{i.key} — {i.summary} · {i.status} · {i.daysStale ?? '?'}d stale · subtasks {i.subtasksDone}/{i.subtasksTotal} · links {i.linkedCount}</Text>
                  </Box>
                ))}
              </Stack>
            ))}
            {stale.issues.length === 0 && <Text>Nothing stale. Nice — the team is keeping work moving.</Text>}
          </Stack>
          <Stack space="space.100">
            <Heading as="h3">Settings</Heading>
            <Label labelFor="stale-days">Stale after</Label>
            <RadioGroup
              id="stale-days"
              name="staleDays"
              options={THRESHOLD_OPTIONS}
              value={draftDays}
              onChange={(e) => setDraftDays(e.target.value)}
            />
            <Label labelFor="exclude-statuses">Excluded statuses (comma-separated)</Label>
            <Textfield
              id="exclude-statuses"
              name="excludeStatuses"
              defaultValue={draftExcluded}
              onChange={(e) => setDraftExcluded(e.target.value)}
            />
            <Label labelFor="nudge-template">Nudge template</Label>
            <TextArea
              id="nudge-template"
              name="nudgeTemplate"
              defaultValue={draftTemplate}
              onChange={(e) => setDraftTemplate(e.target.value)}
            />
            <Button appearance="primary" onClick={saveSettings}>Save settings</Button>
            {settingsMsg && <Text>{settingsMsg}</Text>}
          </Stack>
        </Stack>
      )}
      {brief && (
        <Stack space="space.100">
          <Text>{brief.key} — {brief.summary} ({brief.status})</Text>
          <Text>Last update {brief.daysStale ?? '?'}d ago · Assignee: {brief.assignee} ({brief.assigneeOpenIssues ?? '?'} open issues) · Subtasks {brief.subtasksDone}/{brief.subtasksTotal} · Due: {brief.dueDate || 'none'}</Text>
          <Text>Last comment: {brief.lastComment ? `${brief.lastComment.author} (${brief.lastComment.created}) — ${brief.lastComment.body}` : 'none yet'}</Text>
          <Text>Handover checklist: description {brief.hasDescription ? '✓' : '✗ missing'} · due date {brief.dueDate ? '✓' : '✗ missing'} · linked issues {brief.linkedCount}</Text>
          <Button appearance="primary" onClick={nudge} isDisabled={nudging}>
            {nudging ? 'Posting…' : brief.canNudge ? 'Nudge assignee' : 'Nudge assignee (cooling down)'}
          </Button>
          {nudgeMsg && <Text>{nudgeMsg}</Text>}
          <Button onClick={() => setShowBrief(!showBrief)}>
            {showBrief ? 'Hide handover brief' : 'Show copyable handover brief'}
          </Button>
          {showBrief && (
            <Box padding="space.100" backgroundColor="color.background.neutral">
              <Text>{buildBriefText(brief)}</Text>
            </Box>
          )}
        </Stack>
      )}
      {!stale && !brief && !error && <Text>Loading…</Text>}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
