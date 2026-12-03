import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateFit, parseWeights, weightFormula, defaultWeights } from '../dist/fit.js';

function entry(id, score, { status = 'qualified', elapsed = 1000, cost = 1, attempts = 1, missing = false } = {}) {
  return {
    id, prompt: 'task', model: id, modelKey: id,
    evidence: {
      __normalized: true, status,
      scores: missing ? { adherence: score, visual: score } : { adherence: score, visual: score, interaction: score, responsive: score, complete: score },
      usage: { input: 10, output: 5, total: 15, cached: 0, cacheWrite: 0, reasoning: null, tool: null },
      elapsedMs: elapsed, attempts, effort: 'high', harness: 'harness', promptRevision: 'prompt-r1', rubricRevision: 'v2',
      cost: { amount: cost, currency: 'USD' }, provenance: {}, runtime: {}
    }
  };
}

const entries = [
  entry('a', 90, { elapsed: 100, cost: 1 }),
  entry('b', 80, { elapsed: 200, cost: 2 }),
  entry('c', 95, { elapsed: 300, cost: 3 }),
  entry('d', 70, { status: 'ungraded' }),
  entry('e', 88, { missing: true }),
  entry('f', 85, { attempts: 15 })
];

test('weighted ordering uses complete cases and lists every exclusion reason', () => {
  const result = evaluateFit(entries, { task: 'task' });
  assert.deepEqual(result.rows.map(row => row.entry.id), ['c', 'a', 'b']);
  assert.equal(result.sampleSize, 3);
  assert.equal(result.sufficientEvidence, true);
  const reasons = Object.fromEntries(result.excluded.map(row => [row.entry.id, row.reason]));
  assert.equal(reasons.d, 'Ungraded');
  assert.equal(reasons.e, 'Incomplete criteria');
  assert.equal(reasons.f, 'Different cohort');
  assert.match(result.note, /complete cases only/i);
  assert.match(result.formula, /Brief adherence/);
});

test('time and cost budgets exclude runs instead of imputing them', () => {
  const byTime = evaluateFit(entries, { task: 'task', maxElapsedMs: 150 });
  assert.deepEqual(byTime.rows.map(row => row.entry.id), ['a']);
  assert.equal(byTime.descriptive, true);
  assert.equal(byTime.sufficientEvidence, false);
  const timeExcluded = Object.fromEntries(byTime.excluded.map(row => [row.entry.id, row.reason]));
  assert.equal(timeExcluded.b, 'Over the time budget');
  const byCost = evaluateFit(entries, { task: 'task', maxCost: 1.5 });
  assert.deepEqual(byCost.rows.map(row => row.entry.id), ['a']);
  assert.equal(Object.fromEntries(byCost.excluded.map(row => [row.entry.id, row.reason])).b, 'Over the cost budget');
});

test('pareto frontier keeps non-dominated quality and elapsed trade-offs', () => {
  const result = evaluateFit(entries, { task: 'task' });
  const frontier = result.qualityElapsed.frontier.map(row => row.entry.id).sort();
  assert.deepEqual(frontier, ['a', 'c']);
  assert.equal(result.qualityElapsed.rows.length, 3);
});

test('a cohort filter cannot compare unrelated attempts', () => {
  const single = evaluateFit(entries, { task: 'task', cohort: resultCohort(entries[0]) });
  assert.equal(single.rows.length, 3);
  assert.ok(single.excluded.some(row => row.entry.id === 'f' && row.reason === 'Different cohort'));
});

function resultCohort(value) {
  return [
    value.prompt, 'prompt-r1', 'v2', 'input-standard', 'single-attempt', 'high', 'harness'
  ].join('|');
}

test('weights are visible, normalised and reject invalid values', () => {
  const weights = parseWeights({ adherence: 1, visual: 0, interaction: 'bad', responsive: -1, complete: 0.5 });
  assert.equal(weights.adherence, 1);
  assert.equal(weights.visual, 0);
  assert.equal(weights.interaction, defaultWeights.interaction);
  assert.equal(weights.responsive, defaultWeights.responsive);
  assert.match(weightFormula(weights), /Brief adherence x 1/);
  const result = evaluateFit([entries[0]], { task: 'task', weights });
  assert.equal(result.rows[0].score, 90);
});
