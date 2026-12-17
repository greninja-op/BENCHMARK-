import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { discover } from '../dist/catalog.js';
import { withHostedPreviews } from '../dist/hosted-previews.js';
import { coverage, cohorts, distinctConfigurations, runEvidence, publicScore, captureState, previewState, cohortKey } from '../dist/evidence-model.js';
import { resolveRun, runKey } from '../dist/data.js';
import { filterRuns, runFilterList } from '../dist/views.js';
import { buildExport } from '../dist/export.js';

const repo = 'greninja-op/Benchmarks';
const revision = '31dad11ee53fb53bd1d20569447cf820093d627c';
const base = new URL('./fixtures/source-31dad11e/', import.meta.url);
const [manifest, treeFile, hosted, expected] = await Promise.all([
  readFile(new URL('manifest.json', base), 'utf8').then(JSON.parse),
  readFile(new URL('tree.json', base), 'utf8').then(JSON.parse),
  readFile(new URL('preview-index.json', base), 'utf8').then(JSON.parse),
  readFile(new URL('expected.json', base), 'utf8').then(JSON.parse)
]);
const discovered = discover(treeFile.tree, repo, revision, manifest);
const catalog = withHostedPreviews({ repo, branch: 'main', revision, entries: discovered }, hosted);
const bundled = JSON.parse(await readFile(new URL('../dist/benchmarks.json', import.meta.url), 'utf8'));

test('the pinned source fixture discovers 28 runs across both tasks', () => {
  assert.equal(treeFile.revision, revision);
  assert.equal(discovered.length, expected.entryCount);
  assert.equal(discovered.filter(entry => entry.prompt === 'airpods max').length, 18);
  assert.equal(discovered.filter(entry => entry.prompt === 'rolex submariner').length, 10);
  assert.equal(new Set(discovered.map(runKey)).size, 28);
  assert.equal(distinctConfigurations(discovered), expected.configurations);
});

test('hosted previews attach only to the matching tree and preserve review states', () => {
  const states = coverage(catalog.entries);
  assert.equal(states.runnable, 26);
  assert.equal(states.ready, 26);
  assert.equal(states.review, 2);
  assert.equal(states.capture, 16);
  assert.equal(states.usage, 3);
  assert.equal(states.qualified, 0);
  assert.equal(states.scored, 0);
  for (const entry of catalog.entries) {
    if (entry.live) {
      assert.match(entry.live, /^https:\/\/benchmark-fieldnotes-runs\.vercel\.app\/runs\/[a-f0-9]{16}\/index\.html$/);
      assert.equal(entry.hosted.treeSha, entry.treeSha);
      assert.equal(entry.hosted.revision, revision);
    }
    assert.equal(previewState(entry) === 'review', entry.buildStatus === 'review', entry.id);
  }
});

test('a hosted preview for another tree never becomes a current runnable preview', () => {
  const source = catalog.entries.find(entry => entry.live);
  const stale = withHostedPreviews({ entries: [{ ...source, treeSha: 'f'.repeat(40), live: '', full: '', buildStatus: undefined }] }, hosted).entries[0];
  assert.equal(stale.live, '');
  assert.equal(stale.hosted.stale, true);
  assert.equal(previewState(stale), 'pending');
});

test('publisher root telemetry reaches normalized evidence without inventing totals', () => {
  const hydrogen = catalog.entries.find(entry => entry.id === 'rolex submariner/Gemini 4 Hydrogen Extra High');
  const evidence = runEvidence(hydrogen);
  assert.equal(evidence.usage.input, 14942300);
  assert.equal(evidence.usage.output, 2399337);
  assert.equal(evidence.usage.cached, 277609587);
  assert.equal(evidence.usage.cacheWrite, 0);
  assert.equal(evidence.usage.total, null);
  assert.equal(evidence.totalSource, null);
  assert.equal(evidence.usageSemantics, 'ambiguous-cache');
  assert.match(evidence.usageCaveat, /Cache-read tokens exceed/);
  assert.equal(evidence.elapsedMs, 44082000);
  assert.equal(evidence.elapsedSource, 'publisher-manifest');
  assert.equal(evidence.attempts, 15);
  assert.equal(evidence.toolCalls, 2857);
  assert.equal(evidence.provenance.input, 'publisher-manifest');
  assert.equal(evidence.provenance.attempts, 'publisher-manifest');
  assert.equal(hydrogen.publisher.providerRaw, 'gemini');
  assert.equal(hydrogen.publisher.resolvedModel, 'gemini-4-hydrogen-xhigh');
  assert.equal(hydrogen.effort, 'xhigh');
  assert.equal(hydrogen.sourceRevision, '12953c1440dd95e75a0147ebd0e16375d7b98ef484cb9dce7092aeb6821ca2da');
});

test('zero counters, runtime durations and nested artifacts stay distinguishable', () => {
  const glm = catalog.entries.find(entry => entry.id === 'rolex submariner/GLM 5.3 Max');
  const glmEvidence = runEvidence(glm);
  assert.equal(glmEvidence.usage.cacheWrite, 0);
  assert.equal(glmEvidence.attempts, 1);
  assert.equal(glmEvidence.usageSemantics, 'ambiguous-cache');
  assert.equal(glm.runId, 'glm53max-submariner-pub');
  assert.equal(glm.evidence.artifacts.hero.path, 'rolex submariner/GLM 5.3 Max/screenshots/hero.webp');
  assert.equal(glm.evidence.artifacts.hero.preserved, false);

  const chatgpt = catalog.entries.find(entry => entry.id === 'rolex submariner/Chatgpt 6.2 sol Medium');
  const chatgptEvidence = runEvidence(chatgpt);
  assert.equal(chatgptEvidence.usage, null);
  assert.equal(chatgptEvidence.elapsedMs, null);
  assert.equal(chatgptEvidence.runtime.workspaceElapsedMs, 1583421);
  assert.equal(chatgptEvidence.runtime.browserQaElapsedMs, 370587);
  assert.match(chatgptEvidence.runtime.usageSource, /Provider telemetry was not exposed/);
  assert.match(chatgpt.report, /qa\/reports\/acceptance\.md$/);
  assert.equal(chatgpt.evidence.artifacts.mobile.width, 540);
});

test('capture provenance separates hosted, repository and archive fallbacks', async () => {
  const fixtureStates = coverage(catalog.entries);
  assert.equal(fixtureStates.hostedCapture, 14);
  assert.equal(fixtureStates.repositoryCapture, 10);
  assert.equal(fixtureStates.archiveCapture, 0);
  assert.equal(fixtureStates.capture, 16);

  const states = coverage(bundled.entries);
  assert.equal(states.capture, bundled.snapshot.entryCount);
  assert.equal(states.studioCapture, bundled.snapshot.studioCaptures);
  assert.equal(states.captureGap, 0);
  const missing = bundled.entries.filter(entry => !entry.screenshot && !entry.previousScreenshot).map(entry => entry.id);
  assert.deepEqual(missing, []);
  for (const entry of bundled.entries) {
    for (const url of [entry.screenshot, entry.still, entry.previousScreenshot, ...entry.screenshotAlternates].filter(Boolean)) {
      if (!url.startsWith('https://')) await access(new URL(url, new URL('../dist/', import.meta.url)));
    }
  }
  for (const entry of catalog.entries) {
    if (captureState(entry) === 'repository') {
      assert.match(decodeURIComponent(entry.screenshot), new RegExp('/' + revision + '/'));
    }
  }
});

test('every dashboard coverage count reconciles to its drill-down filter', () => {
  const counts = coverage(bundled.entries);
  const field = {
    discovered: 'total', runnable: 'runnable', ready: 'ready', review: 'review', pending: 'pending', failed: 'failed',
    capture: 'capture', 'missing-capture': 'captureGap', 'hosted-capture': 'hostedCapture',
    'repository-capture': 'repositoryCapture', 'archive-capture': 'archiveCapture', 'studio-capture': 'studioCapture', usage: 'usage',
    'missing-usage': 'usageGap', qualified: 'qualified', scored: 'scored', reviewed: 'reviewed',
    ungraded: 'ungraded', unscored: 'unscored'
  };
  for (const [key] of runFilterList) {
    assert.equal(filterRuns(bundled.entries, { coverage: key }).length, counts[field[key]], key);
  }
  const task = filterRuns(bundled.entries, { task: 'rolex submariner' });
  assert.equal(task.length, bundled.entries.filter(entry => entry.prompt === 'rolex submariner').length);
  assert.equal(filterRuns(bundled.entries, { provider: 'google' }).length, bundled.entries.filter(entry => entry.provider === 'google').length);
  assert.equal(filterRuns(bundled.entries, { search: 'hydrogen' }).length, 2);
});

test('shared category keys never resolve to a run and stale aliases fail closed', () => {
  assert.equal(resolveRun(catalog.entries, 'airpods-max'), undefined);
  assert.equal(resolveRun(catalog.entries, 'rolex-submariner'), undefined);
  assert.equal(resolveRun(catalog.entries, catalog.entries[0].id), catalog.entries[0]);
});

test('cohorts separate multi-attempt and model effort variants', () => {
  const groups = cohorts(discovered);
  const hydrogen = discovered.find(entry => entry.id === 'rolex submariner/Gemini 4 Hydrogen Extra High');
  const glm = discovered.find(entry => entry.id === 'rolex submariner/GLM 5.3 Max');
  assert.match(cohortKey(hydrogen), /\|multi-attempt\|xhigh\|/);
  assert.match(cohortKey(glm), /\|single-attempt\|effort-unrecorded\|/);
  assert.notEqual(cohortKey(hydrogen), cohortKey(glm));
  assert.equal(groups.reduce((sum, group) => sum + group.entries.length, 0), discovered.length);
});

test('machine-readable export carries filters, provenance, units and missing fields', () => {
  const context = {
    entries: catalog.entries, catalog: { ...catalog, snapshot: { observedAt: expected.observedAt } }, rubric: 'v2',
    filterRuns, coverage
  };
  const table = buildExport(new URLSearchParams('mode=data&task=rolex%20submariner'), context);
  assert.equal(table.meta.filters.task, 'rolex submariner');
  assert.equal(table.meta.units.elapsed_ms, 'ms');
  assert.equal(table.meta.rubric, 'v2');
  assert.equal(table.meta.row_count, 10);
  assert.equal(table.rows.length, 10);
  assert.ok(table.columns.includes('usage_input_source'));
  assert.ok(table.columns.includes('missing_fields'));
  const hydrogen = table.rows.find(row => row.id === 'rolex submariner/Gemini 4 Hydrogen Extra High');
  assert.equal(hydrogen.usage_cache_read, 277609587);
  assert.equal(hydrogen.usage_total, '');
  assert.match(hydrogen.missing_fields, /usage_total/);
  assert.equal(hydrogen.usage_semantics, 'ambiguous-cache');
  assert.doesNotMatch(hydrogen.missing_fields, /(^|;)id(;|$)/);
  assert.match(hydrogen.missing_fields, /score_overall/);
});

test('public scores remain unavailable without a qualified reviewer record', () => {
  assert.equal(publicScore(discovered[0]), null);
  assert.equal(discovered.every(entry => runEvidence(entry).status === 'ungraded'), true);
});
