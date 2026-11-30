import test from 'node:test';
import assert from 'node:assert/strict';
import { discover, preservePublishedEntries } from '../dist/catalog.js';
import { runKey, resolveRun } from '../dist/data.js';
import { withHostedPreviews } from '../dist/hosted-previews.js';

const repo = 'greninja-op/Benchmarks';
const prompt = 'rolex submariner';
const models = ['DeepSeek', 'Gemini 3.8 Flash High', 'GLM 5.3 Flash Max', 'Muse Spark'];
const screenshot = 'qa/screenshots/desktop/p0000-final.png';
const tree = models.flatMap(model => {
  const folder = `${prompt}/${model}`;
  return [
    { type: 'tree', sha: model, path: folder },
    { type: 'blob', path: `${folder}/index.html` },
    { type: 'blob', path: `${folder}/${screenshot}` }
  ];
});
const manifest = {
  entries: models.map(model => ({
    path: `${prompt}/${model}`, key: 'rolex-submariner', screenshot: `${prompt}/${model}/${screenshot}`
  }))
};

test('each run opens only its own preview under a shared category key', () => {
  const entries = discover(tree, repo, 'abc', manifest);
  const paths = new Map(entries.map((entry, index) => [entry.id, `runs/${String(index).padStart(16, '0')}/index.html`]));
  const catalog = withHostedPreviews({ entries }, { entries: entries.map(entry => ({
    id: entry.id, treeSha: entry.treeSha, status: 'ready', path: paths.get(entry.id)
  })) });
  assert.equal(new Set(catalog.entries.map(runKey)).size, models.length);
  for (const entry of catalog.entries) {
    assert.equal(resolveRun(catalog.entries, runKey(entry)).live, 'https://benchmark-fieldnotes-runs.vercel.app/' + paths.get(entry.id));
  }
  assert.equal(resolveRun(catalog.entries, 'rolex-submariner'), undefined);
  assert.equal(resolveRun([catalog.entries[0]], 'rolex-submariner'), undefined);
});

test('unique old links still open and any ambiguous alias fails closed', () => {
  const entries = discover(tree, repo, 'abc', manifest);
  const original = { repo, entries: entries.map(entry => ({ ...entry, key: entry.model.toLowerCase() })) };
  const catalog = preservePublishedEntries({ repo, entries }, original);
  assert.equal(resolveRun(catalog.entries, 'deepseek')?.model, 'DeepSeek');
  assert.equal(resolveRun(catalog.entries.map(entry => ({ ...entry, key: 'shared' })), 'shared'), undefined);
});

test('configured relative screenshots stay on the same run and revision', () => {
  const entries = discover(tree, repo, 'abc', manifest);
  for (const entry of entries) {
    assert.equal(decodeURIComponent(entry.screenshot), `https://raw.githubusercontent.com/${repo}/abc/${entry.id}/${screenshot}`);
  }
  const entry = manifest.entries[0];
  for (const path of [manifest.entries[1].screenshot, '../other.png', 'missing.png']) {
    const [run] = discover(tree, repo, 'abc', { entries: [{ ...entry, screenshot: path }] });
    assert.equal(run.screenshot, '');
  }
  const [run] = discover(tree, repo, 'abc', { entries: [{ ...entry, screenshot: './' + screenshot }] });
  assert.equal(decodeURIComponent(run.screenshot), `https://raw.githubusercontent.com/${repo}/abc/${entry.path}/${screenshot}`);
});
