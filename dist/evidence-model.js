// Evidence normalization shared by the catalog, UI and tests.
// Publisher-declared values, legacy nested evidence and derived values stay distinguishable.
const finite = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const token = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const obj = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const add = (a, b) => a == null || b == null ? null : a + b;

export const axes = [['overall','Overall'],['adherence','Brief adherence'],['visual','Visual quality'],['interaction','Interaction'],['responsive','Responsiveness'],['complete','Completeness']];
export const cred = [['input','Input tokens'],['output','Output tokens'],['total','Total tokens'],['cached','Cache-read tokens'],['cacheWrite','Cache-write tokens'],['reasoning','Reasoning tokens'],['tool','Tool-prompt tokens']];
export const allowedStatus = ['ungraded','qualified','disqualified','failed','unattempted'];
export const labelStatus = value => ({qualified:'Qualified',disqualified:'Disqualified',failed:'Failed',unattempted:'Unattempted'}[value] || 'Ungraded');

export const CURRENT_RUBRIC = 'v2';
export const rubricVersions = {
  v1: {
    id: 'v1', label: 'Rubric v1', released: '2026-11-27', status: 'legacy',
    weights: { adherence: .2, visual: .2, interaction: .2, responsive: .2, complete: .2 },
    note: 'Five equally weighted criteria. Retained for runs that already cite v1; not used to qualify new runs.'
  },
  v2: {
    id: 'v2', label: 'Rubric v2', released: '2026-12-03', status: 'current',
    weights: { adherence: .25, visual: .25, interaction: .2, responsive: .15, complete: .15 },
    note: 'Adds deterministic r1 checks, artifact provenance and a separate multi-attempt cohort. Overall is a weighted mean of five reviewer scores.'
  }
};
export const rubric = rubricVersions[CURRENT_RUBRIC];

export const providerAliases = {
  gemini: 'google', google: 'google', codex: 'openai', openai: 'openai',
  anthropic: 'anthropic', claude: 'anthropic', 'z.ai': 'zai', zai: 'zai',
  meta: 'meta', qoder: 'qoder', xai: 'xai', mistral: 'mistral', deepseek: 'deepseek',
  moonshot: 'moonshot', alibaba: 'alibaba', microsoft: 'microsoft',
  manual: 'other', other: 'other'
};
export function canonicalProvider(value) {
  const key = String(value || '').trim().toLowerCase();
  return providerAliases[key] || 'other';
}

// Usage counters are publisher declarations. Camel-case manifest fields and
// vendor payloads use different names for the same observation.
export function publisherUsage(raw) {
  const u = obj(raw);
  const pick = (...keys) => {
    for (const key of keys) if (Object.hasOwn(u, key)) return token(u[key]);
    return null;
  };
  return {
    input: pick('inputTokens','input_tokens','promptTokens','prompt_tokens'),
    output: pick('outputTokens','output_tokens','completionTokens','completion_tokens'),
    cached: pick('cacheReadTokens','cachedTokens','cached_tokens','cache_read_input_tokens'),
    cacheWrite: pick('cacheWriteTokens','cacheWrite_tokens','cache_creation_input_tokens'),
    reasoning: pick('reasoningTokens','reasoning_tokens'),
    tool: pick('toolPromptTokens','tool_prompt_tokens'),
    total: pick('totalTokens','total_tokens'),
    elapsedMs: pick('elapsedMs','elapsed_ms','durationMs','duration_ms'),
    attempts: pick('attempts'),
    toolCalls: pick('toolCalls','tool_calls'),
    ttftMs: pick('ttftMs','ttft_ms','timeToFirstTokenMs')
  };
}

export function normalizeUsage(raw, vendor) {
  const root = obj(raw);
  const u = obj(root.usageMetadata ?? root.usage ?? root);
  let input, output, total, cached, cacheWrite, reasoning, tool;
  if (vendor === 'anthropic') {
    const net = token(u.input_tokens);
    cached = token(u.cache_read_input_tokens);
    cacheWrite = token(u.cache_creation_input_tokens);
    input = net == null ? null : net + (cached ?? 0) + (cacheWrite ?? 0);
    output = token(u.output_tokens);
    reasoning = null;
  } else if (vendor === 'google') {
    input = token(u.promptTokenCount);
    output = token(u.candidatesTokenCount);
    total = token(u.totalTokenCount);
    cached = token(u.cachedContentTokenCount);
    reasoning = token(u.thoughtsTokenCount);
    tool = token(u.toolUsePromptTokenCount);
  } else if (vendor === 'openai') {
    input = token(u.input_tokens ?? u.prompt_tokens);
    output = token(u.output_tokens ?? u.completion_tokens);
    total = token(u.total_tokens);
    cached = token((u.input_tokens_details ?? u.prompt_tokens_details)?.cached_tokens);
    reasoning = token((u.output_tokens_details ?? u.completion_tokens_details)?.reasoning_tokens);
    cacheWrite = token((u.input_tokens_details ?? u.prompt_tokens_details)?.cache_write_tokens);
  } else {
    ({ input, output, total, cached, cacheWrite, reasoning, tool } = Object.fromEntries(cred.map(([key]) => [key, token(u[key])])));
  }
  if (vendor !== 'google') total = total ?? add(input, output);
  return { input: input ?? null, output: output ?? null, total: total ?? null, cached: cached ?? null, cacheWrite: cacheWrite ?? null, reasoning: reasoning ?? null, tool: tool ?? null };
}

const artifactKeys = ['hero','mobile','desktop','report','reportUrl','runtime','screenshots','contact','final'];
function isLegacyEvidence(value) {
  const e = obj(value);
  return ['status','scores','usage','elapsedMs','ttftMs','apiId','promptRevision','rubricRevision','cost','checks','browserVerified','reviewedAt','source','notes','usageFormat','attempts','toolCalls','artifactHash'].some(key => Object.hasOwn(e, key));
}
function pickArtifacts(value) {
  const e = obj(value);
  const artifacts = {};
  for (const key of artifactKeys) if (e[key] !== undefined) artifacts[key] = e[key];
  return artifacts;
}
function sourceMap(pairs) {
  return Object.fromEntries(pairs.filter(([, value]) => value !== null && value !== undefined));
}
function costOf(value) {
  const c = obj(value);
  return finite(c.amount) && /^[A-Z]{3}$/.test(String(c.currency || '')) ? { amount: c.amount, currency: c.currency, source: c.source || 'publisher' } : null;
}

// Merge a manifest entry's root publisher fields with legacy nested evidence.
// Root publisher fields win; legacy values remain available with their source.
export function publisherEvidence(option = {}, hint = {}) {
  const raw = obj(option);
  const legacy = isLegacyEvidence(raw.evidence) ? obj(raw.evidence) : {};
  const nested = obj(raw.evidence);
  const rawUsage = raw.usage ?? raw.telemetry ?? raw;
  const usage = publisherUsage(rawUsage);
  const legacyUsage = legacy.usage && typeof legacy.usage === 'object'
    ? normalizeUsage(legacy.usage, legacy.usageFormat || 'normalized') : null;
  const observed = ['input','output','cached','cacheWrite','reasoning','tool','total'].some(key => usage[key] !== null);
  const merged = observed ? {
    input: usage.input, output: usage.output, total: usage.total,
    cached: usage.cached, cacheWrite: usage.cacheWrite,
    reasoning: usage.reasoning, tool: usage.tool
  } : legacyUsage;
  const declaredProvider = canonicalProvider(raw.provider);
  const provider = declaredProvider !== 'other' ? declaredProvider : canonicalProvider(hint.provider);
  const cacheAmbiguous = Boolean(merged && merged.cached != null && merged.input != null && merged.cached > merged.input);
  const semantics = !merged ? 'none' : provider === 'other' ? 'unknown-provider' : cacheAmbiguous ? 'ambiguous-cache' : 'verified';
  // Only derive a total when the cache semantics are clear. The total is still
  // marked derived so it never reads as a publisher-declared value.
  let total = merged?.total ?? null;
  let totalSource = total == null ? null : observed ? 'publisher' : 'legacy';
  if (total == null && merged && semantics === 'verified') {
    total = add(merged.input, merged.output);
    if (total != null) totalSource = 'derived';
  }
  const attempts = usage.attempts ?? token(legacy.attempts);
  const elapsedMs = usage.elapsedMs ?? (finite(legacy.elapsedMs) ? legacy.elapsedMs : null);
  const toolCalls = usage.toolCalls ?? token(legacy.toolCalls);
  const status = allowedStatus.includes(legacy.status) ? legacy.status : 'ungraded';
  const scores = {};
  for (const [key] of axes) if (finite(legacy.scores?.[key]) && legacy.scores[key] <= 100) scores[key] = legacy.scores[key];
  const evidence = {
    __normalized: true,
    status,
    scores,
    usage: merged ? { ...merged, total } : null,
    usageSource: merged ? (observed ? 'publisher-manifest' : 'legacy-evidence') : 'none',
    usageSemantics: semantics,
    usageCaveat: semantics === 'ambiguous-cache'
      ? 'Cache-read tokens exceed the stored input count. The counters are shown as published; cache shares, totals and price estimates are withheld until the provider semantics are verified.'
      : semantics === 'unknown-provider'
        ? 'The publisher did not identify a provider whose cache semantics are known. Only the raw counters are shown.'
        : '',
    totalSource,
    elapsedMs,
    elapsedSource: elapsedMs == null ? null : usage.elapsedMs != null ? 'publisher-manifest' : 'legacy-evidence',
    attempts,
    toolCalls,
    ttftMs: usage.ttftMs ?? (finite(legacy.ttftMs) ? legacy.ttftMs : null),
    cost: costOf(rawUsage.cost) ?? costOf(raw.cost) ?? costOf(legacy.cost),
    apiId: typeof legacy.apiId === 'string' ? legacy.apiId : '',
    harness: typeof legacy.harness === 'string' ? legacy.harness : '',
    effort: typeof legacy.effort === 'string' ? legacy.effort : (typeof raw.effort === 'string' ? raw.effort : ''),
    promptRevision: typeof legacy.promptRevision === 'string' ? legacy.promptRevision : 'unconfirmed',
    rubricRevision: typeof legacy.rubricRevision === 'string' ? legacy.rubricRevision : '',
    artifactHash: typeof legacy.artifactHash === 'string' ? legacy.artifactHash : '',
    source: typeof legacy.source === 'string' ? legacy.source : '',
    notes: typeof legacy.notes === 'string' ? legacy.notes : '',
    date: typeof legacy.date === 'string' ? legacy.date : '',
    promptText: typeof legacy.promptText === 'string' ? legacy.promptText : '',
    checks: Array.isArray(legacy.checks) ? legacy.checks : [],
    browserVerified: legacy.browserVerified === true,
    reviewedAt: typeof legacy.reviewedAt === 'string' ? legacy.reviewedAt : '',
    runtime: obj(nested.runtime),
    artifacts: pickArtifacts(nested),
    provenance: sourceMap([
      ['input', usage.input != null ? 'publisher-manifest' : legacyUsage?.input != null ? 'legacy-evidence' : null],
      ['output', usage.output != null ? 'publisher-manifest' : legacyUsage?.output != null ? 'legacy-evidence' : null],
      ['cached', usage.cached != null ? 'publisher-manifest' : legacyUsage?.cached != null ? 'legacy-evidence' : null],
      ['cacheWrite', usage.cacheWrite != null ? 'publisher-manifest' : legacyUsage?.cacheWrite != null ? 'legacy-evidence' : null],
      ['elapsedMs', usage.elapsedMs != null ? 'publisher-manifest' : finite(legacy.elapsedMs) ? 'legacy-evidence' : null],
      ['attempts', usage.attempts != null ? 'publisher-manifest' : token(legacy.attempts) != null ? 'legacy-evidence' : null],
      ['toolCalls', usage.toolCalls != null ? 'publisher-manifest' : token(legacy.toolCalls) != null ? 'legacy-evidence' : null]
    ])
  };
  return {
    evidence,
    publisher: {
      runId: typeof raw.runId === 'string' ? raw.runId : '',
      providerRaw: typeof raw.provider === 'string' ? raw.provider : '',
      configuredModel: typeof raw.configuredModel === 'string' ? raw.configuredModel : '',
      resolvedModel: typeof raw.resolvedModel === 'string' ? raw.resolvedModel : '',
      effort: typeof raw.effort === 'string' ? raw.effort : '',
      sourceRevision: typeof raw.sourceRevision === 'string' ? raw.sourceRevision : '',
      rawUsage: raw.usage ?? raw.telemetry ?? (raw.cost ? { cost: raw.cost } : null),
      rawEvidence: raw.evidence ?? null
    }
  };
}

// Compatibility path for catalogs saved before publisher normalization.
export function runEvidence(entry) {
  const stored = obj(entry?.evidence);
  if (stored.__normalized) {
    const rawUsage = obj(entry.publisher?.rawUsage);
    return { ...stored, cost: costOf(rawUsage.cost) ?? stored.cost,
      ttftMs: publisherUsage(rawUsage).ttftMs ?? stored.ttftMs };
  }
  const e = stored;
  const usage = e.usage && normalizeUsage(e.usage, e.usageFormat || 'normalized');
  return { ...e, usage, checks: Array.isArray(e.checks) ? e.checks : [], status: allowedStatus.includes(e.status) ? e.status : 'ungraded' };
}

const validScore = n => finite(n) && n <= 100;
export function publicScore(entry, axis = 'overall') {
  const e = runEvidence(entry);
  if (e.status !== 'qualified') return null;
  if (validScore(e.scores?.[axis])) return e.scores[axis];
  if (axis !== 'overall') return null;
  const values = axes.slice(1).map(([id]) => e.scores?.[id]);
  return values.every(validScore) ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

export function weightedScore(scores, weights) {
  let total = 0, weight = 0;
  for (const [key] of axes.slice(1)) {
    const value = scores?.[key];
    const w = Number(weights?.[key]);
    if (!validScore(value) || !Number.isFinite(w) || w <= 0) continue;
    total += value * w;
    weight += w;
  }
  return weight ? Math.round(total / weight * 10) / 10 : null;
}

export function usageFields(evidence) {
  const usage = obj(runEvidence(evidence).usage);
  return cred.filter(([key]) => key !== 'total' ? usage[key] != null : usage.total != null);
}

export function hasUsage(entry) {
  const e = runEvidence(entry);
  return Boolean(e.usage && cred.some(([key]) => e.usage[key] != null) || e.elapsedMs != null);
}

export function hasCaptures(entry) {
  return Boolean(entry.screenshot || entry.still || entry.previousScreenshot || entry.screenshotAlternates?.length);
}

export function previewState(entry) {
  const build = ['failed','built','ready','review'].includes(entry.buildStatus) ? entry.buildStatus : '';
  const preview = Boolean(entry.live || entry.inline || entry.full);
  if (build === 'review') return 'review';
  if (build === 'failed') return 'failed';
  if (preview) return build === 'ready' ? 'ready' : 'available';
  return build === 'built' ? 'built' : 'pending';
}

export function captureSources(entry) {
  const urls = [...new Set([entry.screenshot, ...(entry.screenshotAlternates || []), entry.still].filter(Boolean))];
  const sources = new Set();
  if (entry.capture?.source === 'studio') sources.add('studio');
  if (entry.hosted?.screenshot) sources.add('hosted');
  for (const url of urls) {
    if (url.startsWith('https://raw.githubusercontent.com/')) sources.add('repository');
    else if (url.startsWith('https://benchmark-fieldnotes-runs.vercel.app/captures/')) sources.add('hosted');
    else if (/^(?:\.{0,2}\/|\/)/.test(url)) sources.add(entry.capture?.source === 'studio' ? 'studio' : 'archive');
    else sources.add('external');
  }
  if (!urls.length && entry.previousScreenshot) sources.add('previous-revision');
  return sources;
}

export function captureState(entry) {
  if (entry.capture?.source === 'studio' && entry.screenshot) return 'studio';
  if (entry.previousScreenshot && !entry.screenshot) return 'previous-revision';
  if (entry.screenshot) {
    if (entry.screenshot.startsWith('https://raw.githubusercontent.com/')) return 'repository';
    if (entry.screenshot.startsWith('https://benchmark-fieldnotes-runs.vercel.app/captures/')) return 'hosted';
    if (/^(?:\.{0,2}\/|\/)/.test(entry.screenshot)) return 'archive';
    return 'external';
  }
  if (entry.still) return 'archive';
  if (entry.screenshotAlternates?.length) return 'alternate';
  return 'missing';
}

export function qualificationState(entry) {
  const e = runEvidence(entry);
  if (e.status === 'qualified') return publicScore(entry) != null ? 'qualified-scored' : 'qualified-unscored';
  if (['disqualified','failed','unattempted'].includes(e.status)) return e.status;
  return 'ungraded';
}

// A cohort is task + prompt revision + rubric + input mode + attempt protocol +
// the relevant model execution settings. Model identity stays inside the cohort.
export function cohortKey(entry) {
  const e = runEvidence(entry);
  const protocol = e.attempts == null ? 'attempts-unrecorded' : e.attempts > 1 ? 'multi-attempt' : 'single-attempt';
  const effort = String(e.effort || 'effort-unrecorded').toLowerCase();
  const harness = String(e.harness || 'harness-unrecorded').toLowerCase().replace(/\s+/g, '-');
  return [entry.prompt, e.promptRevision || 'prompt-unconfirmed', e.rubricRevision || 'rubric-unrecorded', 'input-standard', protocol, effort, harness].join('|');
}

export function cohortLabel(key) {
  const [task, prompt, rubricId, input, protocol, effort, harness] = String(key).split('|');
  return [task, prompt, rubricId, input, protocol, effort, harness].filter(Boolean).join(' · ');
}

export function cohortSummary(key) {
  const [task, , , , protocol, effort] = String(key).split('|');
  const short = value => String(value || '').replace(/-unrecorded$/, ' unrecorded').replace(/-unconfirmed$/, ' unconfirmed').replace(/-/g, ' ');
  return [task, short(protocol), short(effort)].filter(Boolean).join(' · ');
}

export function cohorts(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = cohortKey(entry);
    if (!groups.has(key)) groups.set(key, {
      key,
      task: entry.prompt,
      promptRevision: runEvidence(entry).promptRevision || 'prompt-unconfirmed',
      rubric: runEvidence(entry).rubricRevision || 'rubric-unrecorded',
      protocol: runEvidence(entry).attempts == null ? 'attempts-unrecorded' : runEvidence(entry).attempts > 1 ? 'multi-attempt' : 'single-attempt',
      effort: runEvidence(entry).effort || 'effort-unrecorded',
      harness: runEvidence(entry).harness || 'harness-unrecorded',
      entries: []
    });
    groups.get(key).entries.push(entry);
  }
  return [...groups.values()].map(group => ({
    ...group,
    runnable: group.entries.filter(entry => entry.live || entry.inline || entry.full).length,
    usage: group.entries.filter(hasUsage).length,
    scored: group.entries.filter(entry => publicScore(entry) != null).length,
    qualified: group.entries.filter(entry => runEvidence(entry).status === 'qualified').length,
    label: cohortLabel(group.key)
  })).sort((a, b) => a.label.localeCompare(b.label));
}

export function coverage(entries) {
  const total = entries.length;
  const state = { runnable: 0, ready: 0, available: 0, review: 0, pending: 0, failed: 0, capture: 0, hostedCapture: 0, repositoryCapture: 0, archiveCapture: 0, studioCapture: 0, externalCapture: 0, usage: 0, qualified: 0, scored: 0, reviewed: 0, ungraded: 0 };
  for (const entry of entries) {
    const preview = previewState(entry);
    if (preview === 'ready') { state.runnable += 1; state.ready += 1; }
    if (preview === 'available') { state.runnable += 1; state.available += 1; }
    if (preview === 'review') state.review += 1;
    if (preview === 'failed') state.failed += 1;
    if (preview === 'pending' || preview === 'built') state.pending += 1;
    if (hasCaptures(entry)) state.capture += 1;
    const sources = captureSources(entry);
    if (sources.has('hosted')) state.hostedCapture += 1;
    if (sources.has('repository')) state.repositoryCapture += 1;
    if (sources.has('archive')) state.archiveCapture += 1;
    if (sources.has('studio')) state.studioCapture += 1;
    if (sources.has('external')) state.externalCapture += 1;
    if (hasUsage(entry)) state.usage += 1;
    const evidence = runEvidence(entry);
    if (evidence.status === 'qualified') state.qualified += 1;
    if (publicScore(entry) != null) state.scored += 1;
    if (evidence.status !== 'ungraded') state.reviewed += 1;
    else state.ungraded += 1;
  }
  return { total, ...state, unscored: total - state.scored, captureGap: total - state.capture, usageGap: total - state.usage, runnableGap: total - state.runnable };
}

export function settingsKey(entry) {
  const e = runEvidence(entry);
  return [entry.provider, entry.modelKey || entry.model, e.effort || 'effort-unrecorded', e.harness || 'harness-unrecorded'].join('|');
}

export function distinctConfigurations(entries) {
  return new Set(entries.map(settingsKey)).size;
}

export function formatCoverage(entries) {
  const counts = coverage(entries);
  return [
    ['Discovered', counts.total],
    ['Previewable', counts.runnable + '/' + counts.total],
    ['Capture', counts.capture + '/' + counts.total],
    ['Usage', counts.usage + '/' + counts.total],
    ['Qualified', counts.qualified + '/' + counts.total],
    ['Scored', counts.scored + '/' + counts.total]
  ];
}
