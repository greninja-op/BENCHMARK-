import test from 'node:test';
import assert from 'node:assert/strict';
import { scatterChart, coverageBar } from '../dist/charts.js';
import { duration } from '../dist/data.js';

const rows = [
  { entry: { id: 'a', model: 'Alpha' }, score: 90, elapsedMs: 100, cost: 1 },
  { entry: { id: 'b', model: 'Beta' }, score: 80, elapsedMs: 200, cost: 2 },
  { entry: { id: 'c', model: 'Gamma' }, score: 95, elapsedMs: 300, cost: 3 }
];

test('scatter chart draws complete pairs and marks the frontier', () => {
  const html = scatterChart(rows, { x: 'elapsedMs', xLabel: 'Elapsed', yLabel: 'Quality', format: duration, frontier: [rows[0], rows[2]] });
  assert.match(html, /role="img"/);
  assert.match(html, /Alpha/);
  assert.match(html, /class="chart-point is-frontier"/);
  assert.match(html, /Complete pairs only/);
  assert.equal((html.match(/<circle/g) || []).length, 3);
});

test('charts stay empty when the sample cannot support a comparison', () => {
  assert.equal(scatterChart([rows[0]]), '');
  assert.equal(scatterChart([]), '');
  assert.equal(scatterChart([{ entry: { id: 'x', model: 'X' }, score: 80 }]), '');
});

test('coverage bars expose their value and denominator', () => {
  const html = coverageBar('Hosted capture', 14, 28);
  assert.match(html, /Hosted capture/);
  assert.match(html, /14 \/ 28/);
  assert.match(html, /width:50%/);
});

test('long durations use hours instead of raw minutes', () => {
  assert.equal(duration(44_082_000), '12h 14m');
  assert.equal(duration(90_000), '1m 30s');
  assert.equal(duration(0), '0 ms');
});
