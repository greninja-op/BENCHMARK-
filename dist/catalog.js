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
  ['mistral', /mistral|devstral|codestral/i], ['deepseek', /deepseek/i],
  ['moonshot', /kimi|moonshot/i], ['alibaba', /qwen|alibaba/i],
  ['microsoft', /copilot|microsoft|^phi\b/i]
];
export function providerKey(name) {
  return patterns.find(([, pattern]) => pattern.test(name))?.[0] || 'other';
}
export function displayName(value) {
  return value.replace(/_+/g, ' ').replace(/\b(?:chatgpt|gemini|claude|opus|haiku|terra|luna|sol|glm|flash|spark|neon|carbon|hydrogen|max|high|medium|xhigh|agy|qoder|ai studio|stealth)\b/gi, word => ({
    chatgpt:'ChatGPT', glm:'GLM', agy:'AGY', 'ai studio':'AI Studio', xhigh:'XHigh'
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
    const thumbnail = files.find(path => /^(?:screenshots?|previews?)\/(?:hero|home|desktop|index|01[-_].*)\.(?:webp|png|jpe?g)$/i.test(path));
    entries.push({
      id: key, prompt, treeSha:folders.get(key) || null, model: typeof option.model === 'string' && option.model.trim() ? option.model.trim() : displayName(model),
      provider: Object.hasOwn(providers, option.provider) ? option.provider : providerKey(model),
      source: 'https://github.com/' + repo + '/tree/' + encodeURIComponent(ref) + '/' + pathEncode(key),
      screenshot: safeURL(option.screenshot) || (thumbnail ? raw + pathEncode(key + '/' + thumbnail) : ''),
      live: safeURL(option.preview), staticPath: staticPath || '',
      hasBuild: files.includes('package.json') && staticPath === 'index.html',
      key: typeof option.key === 'string' ? option.key : undefined,
      modelKey: typeof option.modelKey === 'string' ? option.modelKey : undefined,
      evidence: option.evidence && typeof option.evidence === 'object' && !Array.isArray(option.evidence) ? option.evidence : undefined,
      logo: safeURL(option.logo), providerName: typeof option.providerName === 'string' ? option.providerName.trim() : ''
    });
  }
  return entries.sort((a,b) => a.model.localeCompare(b.model, undefined, {numeric:true}));
}

async function request(url, token) {
  const headers = {Accept:'application/vnd.github+json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(url, {headers, signal:AbortSignal.timeout(20000)});
  if (!response.ok) {
    const messages = {401:'GitHub rejected the token.', 403:'GitHub denied access or the API rate limit was reached.', 404:'GitHub could not find that repository or branch.', 429:'GitHub rate limit reached. Try again later.'};
    const error = Error(messages[response.status] || 'GitHub returned HTTP ' + response.status + '.');
    error.status = response.status;
    throw error;
  }
  return response.json();
}
export async function importRepository(repo, branch, token) {
  const api = 'https://api.github.com/repos/' + repo;
  const metadata = await request(api, token);
  const target = branch.trim() || metadata.default_branch;
  const commit = await request(api + '/commits/' + encodeURIComponent(target), token);
  const tree = await request(api + '/git/trees/' + encodeURIComponent(commit.sha) + '?recursive=1', token);
  if (tree.truncated) throw Error('GitHub returned an incomplete tree. Import a smaller repository or branch.');
  let manifest = {};
  if (tree.tree.some(file => file.path === 'benchmark.json')) {
    const file = await request(api + '/contents/benchmark.json?ref=' + encodeURIComponent(target), token);
    try { manifest = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content), c => c.charCodeAt(0)))) || {}; }
    catch { throw Error('The repository’s benchmark.json must contain valid JSON.'); }
  }
  const entries = discover(tree.tree, metadata.full_name, commit.sha, manifest);
  if (!entries.length) throw Error('No submissions found. Use a Prompt name / Model name / website files folder structure.');
  const website = 'https://' + metadata.owner.login.toLowerCase() + '.github.io/' + (metadata.name.toLowerCase() === metadata.owner.login.toLowerCase() + '.github.io' ? '' : encodeURIComponent(metadata.name) + '/');
  for (const entry of entries) {
    if (metadata.private && entry.screenshot.startsWith('https://raw.githubusercontent.com/')) entry.screenshot = '';
    if (!metadata.private && !entry.live && entry.staticPath && !entry.hasBuild) {
      entry.inline = 'https://cdn.jsdelivr.net/gh/' + metadata.full_name + '@' + commit.sha + '/' + pathEncode(entry.id + '/' + entry.staticPath);
    }
    if (metadata.has_pages && !entry.live && entry.staticPath && !entry.hasBuild) {
      entry.full = website + pathEncode(entry.id + '/' + entry.staticPath);
    }
  }
  return {repo:metadata.full_name, branch:target, revision:commit.sha, private:metadata.private, briefs:manifest.briefs, entries};
}
