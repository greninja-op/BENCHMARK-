// Refresh the static fallback catalog and the pinned regression fixture.
// Run: node scripts/sync-catalog.mjs
import { access, readFile, writeFile, mkdir } from 'node:fs/promises';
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
const studioCaptures = JSON.parse(await readFile(join(root, 'scripts/studio-captures.json'), 'utf8'));
async function publishedImage(url) {
  if (!url || /^https:\/\//.test(url)) return url || '';
  try {
    await access(join(root, 'dist', url));
    return url;
  } catch {
    return '';
  }
}
let attachedStudioCaptures = 0;
for (const entry of catalog.entries) {
  const capture = studioCaptures[entry.id];
  if (capture?.treeSha === entry.treeSha && await publishedImage(capture.file)) {
    entry.screenshot = './' + capture.file;
    entry.capture = {
      source: 'studio',
      method: 'Headless Chrome, 1440 x 900, frozen hosted artifact',
      revision: capture.revision,
      capturedAt: capture.capturedAt,
      viewport: '1440x900',
      artifact: capture.artifact
    };
    attachedStudioCaptures++;
  }
  const [screenshot, still, previousScreenshot, ...alternates] = await Promise.all(
    [entry.screenshot, entry.still, entry.previousScreenshot, ...(entry.screenshotAlternates || [])].map(publishedImage)
  );
  entry.screenshot = screenshot || entry.hosted?.screenshot || still || alternates.find(Boolean) || '';
  if (entry.still && !still) delete entry.still;
  if (entry.previousScreenshot && !previousScreenshot) {
    delete entry.previousScreenshot;
    delete entry.previousScreenshotRevision;
  }
  entry.screenshotAlternates = [...new Set([entry.screenshot, ...alternates].filter(Boolean))];
}
catalog.snapshot = { revision, branch, observedAt, source: 'https://github.com/' + repo, entryCount: entries.length, previewRevision: hosted.revision, studioCaptures: attachedStudioCaptures };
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
