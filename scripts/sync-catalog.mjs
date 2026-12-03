// Refresh the static fallback catalog and the pinned regression fixture.
// Run: node scripts/sync-catalog.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover, preservePublishedEntries } from '../dist/catalog.js';
import { withHostedPreviews } from '../dist/hosted-previews.js';
import { coverage, cohorts, distinctConfigurations, hasUsage } from '../dist/evidence-model.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = 'greninja-op/Benchmarks';
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'benchmark-studio-sync' };

async function request(url) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error('GitHub returned HTTP ' + response.status + ' for ' + url);
  return response.json();
}

const meta = await request('https://api.github.com/repos/' + repo);
const branch = meta.default_branch;
const commit = await request('https://api.github.com/repos/' + repo + '/commits/' + encodeURIComponent(branch));
const revision = commit.sha;
const tree = await request('https://api.github.com/repos/' + repo + '/git/trees/' + revision + '?recursive=1');
if (tree.truncated) throw Error('The recursive tree was truncated. Refresh with the per-directory walker instead.');
const file = await request('https://api.github.com/repos/' + repo + '/contents/benchmark.json?ref=' + encodeURIComponent(revision));
const manifest = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
const entries = discover(tree.tree, repo, revision, manifest);
if (!entries.length) throw Error('No submissions discovered.');

let previous = { repo, entries: [] };
try { previous = JSON.parse(await readFile(join(root, 'dist/benchmarks.json'), 'utf8')); } catch {}
const observedAt = new Date().toISOString();
const discovered = preservePublishedEntries({
  repo, branch, revision, private: meta.private, briefs: manifest.briefs,
  manifestVersion: manifest.version ?? null, observedAt, entries
}, previous);
const hosted = await request('https://benchmark-fieldnotes-runs.vercel.app/preview-index.json');
const catalog = withHostedPreviews(discovered, hosted);
const capturedAt = new Date().toISOString();
const studioCaptures = {
  'airpods max/Amazon Ergo': 'studio-assets/captures/amazon-ergo-airpods.png',
  'rolex submariner/Chatgpt 6.1 terra high': 'studio-assets/captures/chatgpt-6-1-terra-high-rolex.png'
};
for (const entry of catalog.entries) {
  const file = studioCaptures[entry.id];
  if (!file) continue;
  entry.screenshot = './' + file;
  entry.capture = {
    source: 'studio',
    method: 'Headless Chrome, 1440 x 900, frozen hosted artifact',
    revision,
    capturedAt,
    viewport: '1440x900',
    artifact: hosted.entries.find(build => build.id === entry.id)?.path || ''
  };
  entry.screenshotAlternates = [...new Set([...(entry.screenshotAlternates || []), entry.screenshot].filter(Boolean))];
}
catalog.snapshot = { revision, branch, observedAt, source: 'https://github.com/' + repo, entryCount: entries.length, previewRevision: hosted.revision, studioCaptures: Object.keys(studioCaptures).length };
await writeFile(join(root, 'dist/benchmarks.json'), JSON.stringify(catalog, null, 2) + '\n');

const fixture = join(root, 'tests/fixtures/source-' + revision.slice(0, 8));
await mkdir(fixture, { recursive: true });
await writeFile(join(fixture, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(join(fixture, 'tree.json'), JSON.stringify({
  revision,
  tree: tree.tree.map(item => item.type === 'tree' ? { type: item.type, path: item.path, sha: item.sha } : { type: item.type, path: item.path })
}, null, 2) + '\n');
await writeFile(join(fixture, 'preview-index.json'), JSON.stringify(hosted, null, 2) + '\n');
const counts = coverage(catalog.entries);
const rawCounts = coverage(entries);
await writeFile(join(fixture, 'expected.json'), JSON.stringify({
  revision, branch, observedAt, entryCount: entries.length, counts, rawCounts,
  configurations: distinctConfigurations(entries), usageRuns: entries.filter(hasUsage).map(entry => entry.id),
  cohorts: cohorts(entries).map(group => ({ key: group.key, runs: group.entries.length }))
}, null, 2) + '\n');
console.log('Wrote ' + entries.length + ' entries at ' + revision);
console.log(rawCounts);
console.log('With hosted previews', counts);
