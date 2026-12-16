import { canonicalProvider, publisherEvidence } from './evidence-model.js';

export const starter = 'greninja-op/Benchmarks';
export const providers = {
  openai: ['OpenAI', 'openai'], anthropic: ['Anthropic', 'anthropic'],
  google: ['Google', 'google-color'], meta: ['Meta', 'meta-color'],
  zai: ['Z.ai', 'zhipu-color'], qoder: ['Qoder', 'qoder-color'],
  xai: ['xAI', 'xai'], mistral: ['Mistral AI', 'mistral-color'],
  deepseek: ['DeepSeek', 'deepseek-color'], moonshot: ['Moonshot AI', 'moonshot'],
  alibaba: ['Alibaba', 'alibaba-color'], microsoft: ['Microsoft', 'microsoft-color'],
  other: ['Other', '']
};
const patterns = [
  ['openai', /chat\s*gpt|openai|codex|^o[134]\b|^gpt/i],
  ['anthropic', /claude|anthropic/i], ['google', /gemini|google|gemma/i],
  ['meta', /\bmuse\b|llama|meta\b/i], ['zai', /\bglm|zhipu|z\.ai/i],
  ['qoder', /qoder|hungerg/i], ['xai', /grok|^xai/i],
  ['mistral', /mistral|devstral|codestral/i], ['deepseek', /deepse[ea]k/i],
  ['moonshot', /kimi|moonshot/i], ['alibaba', /qwen|alibaba/i],
  ['microsoft', /copilot|microsoft|^phi\b/i]
];
export function providerKey(name) {
  return patterns.find(([, pattern]) => pattern.test(name))?.[0] || 'other';
}
export function displayName(value) {
  return value.replace(/_+/g, ' ').replace(/\b(?:chatgpt|deepse[ea]k|gemini|claude|opus|haiku|terra|luna|sol|glm|flash|spark|neon|carbon|hydrogen|max|high|medium|xhigh|agy|qoder|ai studio|stealth)\b/gi, word => ({
    chatgpt:'ChatGPT', deepseek:'DeepSeek', deepseak:'DeepSeek', glm:'GLM', agy:'AGY', 'ai studio':'AI Studio', xhigh:'XHigh'
  })[word.toLowerCase()] || word[0].toUpperCase() + word.slice(1).toLowerCase());
}
export function promptName(value) {
  if (/^airpods.max$/i.test(value)) return 'AirPods Max';
  return value.replace(/[_-]+/g,' ').replace(/\b[a-z]/g, letter => letter.toUpperCase());
}
export function repoPath(value) {
  const match = /^(?:https:\/\/(?:www\.)?github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(value.trim());
  if (!match || ['.', '..'].includes(match[2])) throw Error('Enter a GitHub repository as owner/repository or a github.com URL.');
  return match[1] + '/' + match[2];
}
export const pathEncode = value => value.split('/').map(encodeURIComponent).join('/');
export const segments = value => value.split('/').filter(Boolean);
export const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const starterHero = './assets/original-hero.jpg';

function screenshotPaths(files) {
  const candidates = [
    /^screenshots\/hero\.(?:webp|png|jpe?g|avif)$/i,
    /^(?:(?:screenshots?|previews?|captures|public\/stills)\/)?(?:hero|home|desktop|index)\.(?:webp|png|jpe?g|avif)$/i,
    /^(?:screenshots?|previews?|captures)\/(?:desktop[-_]\d+[-_]hero|01[-_].*)\.(?:webp|png|jpe?g|avif)$/i,
    /^qa\/(?:reports\/prod-verify-desktop|screenshots\/desktop\/[^/]*hero[^/]*)\.(?:webp|png|jpe?g|avif)$/i
  ];
  return [...new Set(candidates.flatMap(pattern => files.filter(path => pattern.test(path))))].slice(0, 8);
}

function artifactPath(key, value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const path = value.trim().replace(/^\.\//, '');
  const relative = path.startsWith(key + '/') ? path.slice(key.length + 1) : path;
  if (!relative || relative.startsWith('../') || relative.includes('/../') || relative.startsWith('/')) return '';
  return relative;
}

export function discover(tree, repo, ref, manifest = {}) {
  const blobs = tree.filter(item => item.type === 'blob');
  const folders = new Map(tree.filter(item => item.type === 'tree').map(item => [item.path,item.sha]));
  const directories = new Map();
  for (const {path} of blobs) {
    const parts = segments(path);
    if (parts.length < 3 || parts.slice(0, 2).some(part => part.startsWith('.'))) continue;
    const key = parts.slice(0, 2).join('/');
    if (!directories.has(key)) directories.set(key, []);
    directories.get(key).push(parts.slice(2).join('/'));
  }
  const entries = [];
  const configured = new Map((Array.isArray(manifest.entries) ? manifest.entries : []).map(item => [item?.path, item]));
  const raw = 'https://raw.githubusercontent.com/' + repo + '/' + encodeURIComponent(ref) + '/';
  const safeURL = value => {
    try { const u = new URL(value); if (u.protocol === 'https:' && !u.username && !u.password) return u.href; }
    catch {}
    return '';
  };
  for (const [key, files] of directories) {
    const option = configured.get(key) || {};
    const [prompt, model] = segments(key);
    const staticPath = ['dist/index.html','build/index.html','out/index.html','index.html'].find(path => files.includes(path));
    if (!staticPath && !files.includes('package.json') && !configured.has(key)) continue;
    const screenshots = screenshotPaths(files).map(path => raw + pathEncode(key + '/' + path));
    const configuredPath = typeof option.screenshot === 'string' ? option.screenshot.trim().replace(/^\.\//, '') : '';
    const relativePath = configuredPath.startsWith(key + '/') ? configuredPath.slice(key.length + 1) : configuredPath;
    const localScreenshot = files.includes(relativePath) && /\.(?:webp|png|jpe?g|avif)$/i.test(relativePath)
      ? raw + pathEncode(key + '/' + relativePath) : '';
    const modelProvider = providerKey(model);
    const provider = canonicalProvider(option.provider) !== 'other' ? canonicalProvider(option.provider) : modelProvider;
    const {evidence, publisher} = publisherEvidence(option, { provider });
    const ownRaw = value => value.startsWith('https://raw.githubusercontent.com/' + repo + '/' + encodeURIComponent(ref) + '/' + pathEncode(key + '/')) ? value : '';
    const configuredShot = ownRaw(safeURL(option.screenshot));
    const nestedHero = artifactPath(key, evidence.artifacts?.hero?.path);
    const nestedScreenshot = files.includes(nestedHero) && /\.(?:webp|png|jpe?g|avif)$/i.test(nestedHero)
      ? raw + pathEncode(key + '/' + nestedHero) : '';
    const nestedMobile = artifactPath(key, evidence.artifacts?.mobile?.path);
    const mobileScreenshot = files.includes(nestedMobile) && /\.(?:webp|png|jpe?g|avif)$/i.test(nestedMobile)
      ? raw + pathEncode(key + '/' + nestedMobile) : '';
    const reportPath = artifactPath(key, typeof evidence.artifacts?.report === 'string' ? evidence.artifacts.report : evidence.artifacts?.report?.path);
    const report = files.includes(reportPath) && /\.(?:md|txt|json)$/i.test(reportPath)
      ? 'https://github.com/' + repo + '/blob/' + encodeURIComponent(ref) + '/' + pathEncode(key + '/' + reportPath) : '';
    entries.push({
      id: key, prompt, treeSha:folders.get(key) || null, model: typeof option.model === 'string' && option.model.trim() ? option.model.trim() : displayName(model),
      provider,
      source: 'https://github.com/' + repo + '/tree/' + encodeURIComponent(ref) + '/' + pathEncode(key),
      screenshot: configuredShot || localScreenshot || nestedScreenshot || screenshots[0] || '',
      screenshotAlternates: [...new Set([mobileScreenshot, nestedScreenshot, ...screenshots].filter(Boolean))],
      live: safeURL(option.preview), staticPath: staticPath || '',
      hasBuild: files.includes('package.json') && staticPath === 'index.html',
      key: typeof option.key === 'string' ? option.key : undefined,
      modelKey: typeof option.modelKey === 'string' ? option.modelKey : undefined,
      runId: publisher.runId || undefined,
      configuredModel: publisher.configuredModel || undefined,
      resolvedModel: publisher.resolvedModel || undefined,
      effort: publisher.effort || undefined,
      sourceRevision: publisher.sourceRevision || undefined,
      publisher,
      evidence,
      report,
      logo: safeURL(option.logo), providerName: typeof option.providerName === 'string' ? option.providerName.trim() : ''
    });
  }
  return entries.sort((a,b) => a.model.localeCompare(b.model, undefined, {numeric:true}));
}

async function request(url, token, cache = 'default') {
  const headers = {Accept:'application/vnd.github+json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(url, {headers, cache, signal:AbortSignal.timeout(15000)});
  if (!response.ok) {
    const messages = {401:'GitHub rejected the token.', 403:'GitHub denied access or the API rate limit was reached.', 404:'GitHub could not find that repository or branch.', 429:'GitHub rate limit reached. Try again later.'};
    const error = Error(messages[response.status] || 'GitHub returned HTTP ' + response.status + '.');
    error.status = response.status;
    if ([403,429].includes(response.status)) {
      const retry = Number(response.headers.get('Retry-After'));
      const reset = Number(response.headers.get('X-RateLimit-Reset'));
      error.retryAt = retry > 0 ? Date.now() + retry * 1000 : reset * 1000;
    }
    throw error;
  }
  return response.json();
}

async function loadTree(api, revision, token) {
  const read = (sha, recursive) => request(api + '/git/trees/' + sha + (recursive ? '?recursive=1' : ''), token);
  const result = await read(revision, true);
  if (!result.truncated) return result.tree;

  // Walk individual trees when the recursive response exceeds GitHub's size limit.
  const entries = [];
  async function walk(sha, prefix) {
    const {tree, truncated} = await read(sha, false);
    if (truncated) throw Error('GitHub returned an incomplete tree.');
    for (const entry of tree) {
      const path = prefix + entry.path;
      if (prefix && entry.path.startsWith('.') && path.split('/').length <= 2) continue;
      entries.push({...entry, path});
      if (entry.type === 'tree' && !entry.path.startsWith('.')) await walk(entry.sha, path + '/');
    }
  }
  await walk(result.sha, '');
  return entries;
}

async function readCatalog(metadata, target, revision, token) {
  const api = 'https://api.github.com/repos/' + metadata.full_name;
  const tree = await loadTree(api, revision, token);
  let manifest = {};
  if (tree.some(file => file.type === 'blob' && file.path === 'benchmark.json')) {
    const file = await request(api + '/contents/benchmark.json?ref=' + encodeURIComponent(revision), token);
    try {
      manifest = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content), c => c.charCodeAt(0))));
      if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw Error();
    }
    catch { throw Error('The repository’s benchmark.json must contain valid JSON.'); }
  }
  const entries = discover(tree, metadata.full_name, revision, manifest);
  const website = 'https://' + metadata.owner.login.toLowerCase() + '.github.io/' + (metadata.name.toLowerCase() === metadata.owner.login.toLowerCase() + '.github.io' ? '' : encodeURIComponent(metadata.name) + '/');
  for (const entry of entries) {
    if (metadata.private) {
      if (entry.screenshot.startsWith('https://raw.githubusercontent.com/')) entry.screenshot = '';
      entry.screenshotAlternates = [];
    }
    if (!metadata.private && !entry.live && entry.staticPath && !entry.hasBuild) {
      entry.inline = 'https://cdn.jsdelivr.net/gh/' + metadata.full_name + '@' + revision + '/' + pathEncode(entry.id + '/' + entry.staticPath);
    }
    if (metadata.has_pages && !entry.live && entry.staticPath && !entry.hasBuild) {
      entry.full = website + pathEncode(entry.id + '/' + entry.staticPath);
    }
  }
  return {repo:metadata.full_name, branch:target, revision, private:metadata.private, briefs:manifest.briefs, manifestVersion:manifest.version ?? null, observedAt:new Date().toISOString(), entries};
}

export async function importRepository(repo, branch, token) {
  const api = 'https://api.github.com/repos/' + repo;
  const metadata = await request(api, token);
  const target = branch.trim() || metadata.default_branch;
  const commit = await request(api + '/commits/' + encodeURIComponent(target), token);
  const catalog = await readCatalog(metadata, target, commit.sha, token);
  if (!catalog.entries.length) throw Error('No submissions found. Use a Prompt name / Model name / website files folder structure.');
  return catalog;
}

export async function refreshPublishedCatalog(current) {
  const {repo, branch, revision} = current;
  const ref = await request('https://api.github.com/repos/' + repo + '/git/ref/heads/' + pathEncode(branch), '', 'no-cache');
  const head = ref.object?.sha;
  if (!/^[a-f0-9]{40}$/.test(head || '')) throw Error('GitHub did not return a branch revision.');
  if (head === revision && current.entries.every(entry => entry.evidence?.__normalized)) return current;
  const [owner, name] = segments(repo);
  return readCatalog({full_name:repo, owner:{login:owner}, name, private:false}, branch, head);
}

const unique = values => [...new Set(values.filter(Boolean))];
export function preservePublishedEntries(catalog, published) {
  if (catalog.repo.toLowerCase() !== published.repo.toLowerCase()) return catalog;
  const saved = new Map(published.entries.map(entry => [entry.id,entry]));
  return {...catalog, entries:catalog.entries.map(entry => {
    const old = saved.get(entry.id);
    if (!old) return entry;
    const key = entry.key || old.key;
    const legacyKey = entry.legacyKey || old.legacyKey || old.key;
    if (!entry.treeSha || entry.treeSha !== old.treeSha) {
      return {...entry, key, legacyKey,
        previousScreenshot:entry.previousScreenshot || old.screenshot || old.still || old.previousScreenshot,
        previousScreenshotRevision:old.treeSha || null,
        report:entry.report || old.report,
        publisher:entry.publisher || old.publisher,
        runId:entry.runId || old.runId,
        configuredModel:entry.configuredModel || old.configuredModel,
        resolvedModel:entry.resolvedModel || old.resolvedModel,
        effort:entry.effort || old.effort,
        sourceRevision:entry.sourceRevision || old.sourceRevision,
        screenshotAlternates:[...new Set([...(entry.screenshotAlternates || []), ...(old.screenshotAlternates || []), old.screenshot].filter(Boolean))]};
    }
    return {
      ...old, ...entry, key, legacyKey,
      screenshot:entry.screenshot || old.screenshot,
      still:old.still || entry.still,
      report:entry.report || old.report,
      screenshotAlternates:[...new Set([...(entry.screenshotAlternates || []), ...(old.screenshotAlternates || []), old.screenshot].filter(Boolean))],
      previousScreenshot:entry.previousScreenshot || old.previousScreenshot,
      previousScreenshotRevision:entry.previousScreenshotRevision || old.previousScreenshotRevision,
      full:entry.live || entry.full || (old.full?.startsWith('.') ? old.full : ''),
      inline:old.inline?.startsWith('.') ? old.inline : entry.inline || old.inline,
      evidence:entry.evidence
    };
  })};
}
