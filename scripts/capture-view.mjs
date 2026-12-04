// Capture a page at an explicit CSS viewport using Chrome DevTools Protocol.
// Usage: node scripts/capture-view.mjs <url> <out.png> [width] [height] [mobile]
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, out, width = '1440', height = '1500', mobile = 'false', full = 'true'] = process.argv.slice(2);
if (!url || !out) throw Error('Usage: node scripts/capture-view.mjs <url> <out.png> [width] [height] [mobile]');
const candidates = [
  process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);
const chrome = candidates.find(path => existsSync(path));
if (!chrome) throw Error('No Chromium browser found. Set CHROME_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'studio-shot-'));
const port = 9400 + Math.floor(Math.random() * 80);
const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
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
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: Number(width), height: Number(height), deviceScaleFactor: mobile === 'true' ? 2 : 1, mobile: mobile === 'true'
});
await send('Page.navigate', { url });
await wait(5000);
const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full === 'true' });
await writeFile(out, Buffer.from(shot.result.data, 'base64'));
console.log(out);
socket.close();
browser.kill();
