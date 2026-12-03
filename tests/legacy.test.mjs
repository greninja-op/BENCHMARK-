import test from 'node:test';
import assert from 'node:assert/strict';
import { discover } from '../dist/catalog.js';
import { runEvidence, publicScore, coverage, cohortKey, captureState } from '../dist/evidence-model.js';

const repo = 'greninja-op/Benchmarks';
const ref = 'a'.repeat(40);
const tree = [
  { type: 'tree', path: 'task/model a', sha: 'tree-a' },
  { type: 'tree', path: 'task/model b', sha: 'tree-b' },
  { type: 'tree', path: 'task/model c', sha: 'tree-c' },
  { type: 'blob', path: 'task/model a/index.html' },
  { type: 'blob', path: 'task/model a/shot.webp' },
  { type: 'blob', path: 'task/model b/index.html' },
  { type: 'blob', path: 'task/model c/index.html' }
];
const manifest = {
  entries: [
    {
      path: 'task/model a', key: 'shared-task', provider: 'gemini', effort: 'high',
      configuredModel: 'Model A High', resolvedModel: 'model-a-high',
      screenshot: 'task/model a/shot.webp',
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 0, elapsedMs: 1200, attempts: 1, toolCalls: 3 },
      evidence: {
        status: 'qualified', apiId: 'model-a-high-2026-12-01', harness: 'AI Studio',
        promptRevision: 'prompt-r2', rubricRevision: 'v1', date: '2026-12-01',
        scores: { adherence: 80, visual: 90, interaction: 70, responsive: 85, complete: 75 },
        usage: { input: 999, output: 999 }, usageFormat: 'normalized'
      }
    },
    {
      path: 'task/model b', key: 'shared-task', provider: 'manual',
      usage: { inputTokens: 100, outputTokens: 10, cacheReadTokens: 200, cacheWriteTokens: 0 },
      screenshot: 'task/model b/missing.png'
    },
    {
      path: 'task/model c', key: 'shared-task',
      screenshot: 'https://raw.githubusercontent.com/other/repo/' + ref + '/task/model%20c/shot.webp'
    }
  ]
};
const entries = discover(tree, repo, ref, manifest);

test('publisher root fields take precedence over legacy nested values while legacy reviews survive', () => {
  const [a] = entries;
  const evidence = runEvidence(a);
  assert.equal(evidence.usage.input, 10);
  assert.equal(evidence.usage.output, 5);
  assert.equal(evidence.usage.cached, 2);
  assert.equal(evidence.usage.total, 15);
  assert.equal(evidence.totalSource, 'derived');
  assert.equal(evidence.usageSemantics, 'verified');
  assert.equal(evidence.status, 'qualified');
  assert.equal(publicScore(a), Math.round((80 + 90 + 70 + 85 + 75) / 5));
  assert.equal(evidence.apiId, 'model-a-high-2026-12-01');
  assert.equal(evidence.promptRevision, 'prompt-r2');
  assert.equal(evidence.rubricRevision, 'v1');
  assert.equal(a.provider, 'google');
  assert.equal(a.publisher.providerRaw, 'gemini');
  assert.equal(a.configuredModel, 'Model A High');
  assert.equal(a.resolvedModel, 'model-a-high');
});

test('ambiguous cache counters keep raw values, withhold totals and reject foreign screenshots', () => {
  const b = entries.find(entry => entry.id === 'task/model b');
  const evidence = runEvidence(b);
  assert.equal(evidence.usage.input, 100);
  assert.equal(evidence.usage.cached, 200);
  assert.equal(evidence.usage.total, null);
  assert.equal(evidence.usageSemantics, 'unknown-provider');
  assert.equal(b.screenshot, '');
  assert.equal(b.provider, 'other');

  const c = entries.find(entry => entry.id === 'task/model c');
  assert.equal(c.screenshot, '');
  assert.equal(captureState(c), 'missing');
  assert.equal(coverage(entries).capture, 1);
});

test('zero counters remain observations instead of missing values', () => {
  const zero = discover([{ type: 'tree', path: 'task/zero', sha: 'z' }, { type: 'blob', path: 'task/zero/index.html' }], repo, ref, {
    entries: [{ path: 'task/zero', provider: 'openai', usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, elapsedMs: 0, attempts: 0 } }]
  })[0];
  const evidence = runEvidence(zero);
  assert.equal(evidence.usage.input, 0);
  assert.equal(evidence.usage.output, 0);
  assert.equal(evidence.usage.total, 0);
  assert.equal(evidence.usageSemantics, 'verified');
  assert.equal(evidence.elapsedMs, 0);
  assert.equal(evidence.attempts, 0);
});

test('attempt protocol changes the cohort key and shared aliases stay ambiguous', () => {
  const [a, b] = entries;
  assert.match(cohortKey(a), /single-attempt/);
  assert.match(cohortKey(b), /attempts-unrecorded/);
  assert.notEqual(cohortKey(a), cohortKey(b));
  assert.equal(new Set(entries.map(entry => entry.key)).size, 1);
});
