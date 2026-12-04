// Responsive layout check. Fails on page-level horizontal overflow.
// Usage: npm run test:responsive (server must be running)
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2] || 'http://localhost:8000';
const candidates = [
  process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);
const chrome = candidates.find(path => existsSync(path));
if (!chrome) throw Error('No Chromium browser found. Set CHROME_PATH.');
const routes = [
  ['dashboard', '#/dashboard'], ['gallery', '#/gallery'], ['runs', '#/runs?coverage=usage'],
  ['evaluation', '#/evaluation'], ['cohorts', '#/cohorts'], ['fit', '#/fit?task=rolex%20submariner'],
  ['research', '#/research'], ['sponsors', '#/sponsors'], ['leaderboard', '#/leaderboard'],
  ['models', '#/models'], ['method', '#/method'], ['export', '#/export?mode=data'],
  ['run', '#/run/' + encodeURIComponent('rolex submariner/Gemini 4 Hydrogen Extra High')],
  ['compare', '#/compare?runs=' + encodeURIComponent('airpods max/Chatgpt 6 luna') + '&runs=' + encodeURIComponent('airpods max/Chatgpt 6.1 sol')],
  ['settings', '#/settings'], ['prompts', '#/prompts'], ['journal', '#/journal']
];
const widths = [320, 360, 390, 480, 768, 900, 1024, 1280, 1440];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = await mkdtemp(join(tmpdir(), 'studio-responsive-'));
const port = 9900 + Math.floor(Math.random() * 80);
const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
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
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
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
const results = [];
for (const width of widths) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 700 });
  for (const [name, hash] of routes) {
    await send('Page.navigate', { url: base + '/' + hash });
    await wait(600);
    const data = await evaluate(`(() => {
      const vw = innerWidth;
      const overflow = document.documentElement.scrollWidth - vw;
      const outside = [...document.querySelectorAll('body *')].filter(el => {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        if (el.closest('.scroll')) return false;
        const r = el.getBoundingClientRect();
        return r.width > 1 && (r.right > vw + 1 || r.left < -1);
      }).slice(0, 5).map(el => {
        const r = el.getBoundingClientRect();
        return { tag: el.tagName.toLowerCase(), className: String(el.className || '').slice(0, 60), right: Math.round(r.right) };
      });
      return { overflow, outside, heading: document.querySelector('#content h1')?.textContent || '' };
    })()`);
    results.push({ width, name, ...data, ok: data.overflow <= 1 && data.outside.length === 0 });
  }
}
await mkdir(join(root, 'qa'), { recursive: true });
await writeFile(join(root, 'qa/responsive-smoke.json'), JSON.stringify({ generatedAt: new Date().toISOString(), base, widths, results }, null, 2) + '\n');
const failures = results.filter(row => !row.ok);
console.log(failures.length ? failures : 'All responsive checks passed (' + results.length + ' route/viewport combinations).');
socket.close();
browser.kill();
if (failures.length) process.exitCode = 1;
