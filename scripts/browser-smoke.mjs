// Browser smoke check for the buildless app. No dependencies.
// Usage: node scripts/browser-smoke.mjs [baseURL]
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2] || 'http://localhost:8000';
const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);
const chrome = chromeCandidates.find(path => existsSync(path));
if (!chrome) throw Error('No Chromium browser found. Set CHROME_PATH.');

const routes = [
  ['dashboard', '#/dashboard'],
  ['gallery', '#/gallery'],
  ['gallery-results', '#/gallery?tab=results'],
  ['runs', '#/runs'],
  ['runs-filtered', '#/runs?coverage=usage'],
  ['evaluation', '#/evaluation'],
  ['cohorts', '#/cohorts'],
  ['fit', '#/fit?task=rolex%20submariner'],
  ['research', '#/research'],
  ['sponsors', '#/sponsors'],
  ['changelog', '#/changelog'],
  ['leaderboard', '#/leaderboard'],
  ['method', '#/method'],
  ['export-data', '#/export?mode=data&task=rolex%20submariner'],
  ['export-fit', '#/export?mode=fit&task=rolex%20submariner'],
  ['run', '#/run/' + encodeURIComponent('rolex submariner/Gemini 4 Hydrogen Extra High')]
];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = await mkdtemp(join(tmpdir(), 'studio-smoke-'));
const port = 9300 + Math.floor(Math.random() * 90);
const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
let pages;
for (let index = 0; index < 60; index++) {
  try { pages = await (await fetch('http://localhost:' + port + '/json/list')).json(); if (pages.length) break; } catch {}
  await wait(250);
}
const page = pages?.find(item => item.type === 'page');
if (!page) throw Error('Chrome did not open a debugging page.');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let sequence = 0;
const pending = new Map();
let exceptions = [];
const consoleErrors = [];
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
  if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text || 'Exception');
  if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') consoleErrors.push(message.params.entry.text);
};
const send = (method, params = {}) => new Promise(resolve => {
  const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return result.result?.result?.value;
};
await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
const results = [];
for (const [name, hash] of routes) {
  exceptions = [];
  consoleErrors.length = 0;
  await send('Page.navigate', { url: base + '/' + hash });
  let text = '';
  for (let index = 0; index < 40; index++) {
    await wait(250);
    text = (await evaluate(`document.querySelector('#content')?.textContent || ''`)) || '';
    if (text.length > 30 && !text.includes('Loading benchmark catalog')) break;
  }
  const metrics = await evaluate(`JSON.stringify({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,tables:document.querySelectorAll('table').length,iframes:document.querySelectorAll('iframe').length})`);
  results.push({
    name, hash, ok: text.length > 30 && !text.includes('Loading benchmark catalog') && exceptions.length === 0,
    heading: (await evaluate(`document.querySelector('#content h1')?.textContent || ''`)) || '',
    textLength: text.length, exceptions: [...exceptions], consoleErrors: [...consoleErrors], metrics: JSON.parse(metrics || '{}')
  });
}
await mkdir(join(root, 'qa'), { recursive: true });
const report = { generatedAt: new Date().toISOString(), base, chrome, routes: results };
await writeFile(join(root, 'qa/browser-smoke.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(results.map(row => ({ name: row.name, ok: row.ok, heading: row.heading, exceptions: row.exceptions.length })), null, 2));
socket.close();
browser.kill();
if (results.some(row => !row.ok)) process.exitCode = 1;

