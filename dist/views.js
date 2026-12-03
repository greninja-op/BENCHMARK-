import {
  axes, coverage, cohorts, captureState, captureSources, previewState, hasUsage, hasCaptures,
  runEvidence, publicScore, qualificationState, distinctConfigurations, formatCoverage,
  settingsKey, cohortKey, cohortLabel, cohortSummary
} from './evidence-model.js';
import { rubric, rubricVersions, benchmarkBriefs, browserProfiles, eligibility, reviewerChecklist, samplePolicy } from './rubric.js';
import { evaluateFit, defaultWeights, parseWeights } from './fit.js';
import { scatterChart, coverageBar } from './charts.js';
import { externalBenchmarks, sourceLabels, sponsorPolicy, sponsors, sponsorStatus, releases } from './program.js';

const map = (items, fn) => items.map(fn).join('');
const mapJoin = (items, fn, separator = ', ') => items.map(fn).join(separator);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const pct = (value, total) => total ? Math.round(value / total * 100) + '%' : '0%';
const dateLabel = value => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isFinite(+date) ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date) : String(value);
};
const shortRevision = value => typeof value === 'string' && value.length > 12 ? value.slice(0, 12) : value || 'Not recorded';
const external = (label, url, note = '') => url ? '<a class="text-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a>' + (note ? ' <span class="muted">' + esc(note) + '</span>' : '') : '';

export const runFilterList = [
  ['discovered', 'Discovered runs'],
  ['runnable', 'Previewable'],
  ['ready', 'Preview ready'],
  ['review', 'Preview flagged for review'],
  ['pending', 'Preview pending'],
  ['failed', 'Preview failed'],
  ['capture', 'Any capture'],
  ['missing-capture', 'Capture missing'],
  ['hosted-capture', 'Hosted capture'],
  ['repository-capture', 'Repository capture'],
  ['archive-capture', 'Archive capture'],
  ['studio-capture', 'Studio capture'],
  ['usage', 'Published telemetry'],
  ['missing-usage', 'Telemetry missing'],
  ['qualified', 'Qualified'],
  ['scored', 'Published score'],
  ['reviewed', 'Reviewed by a human'],
  ['ungraded', 'Ungraded'],
  ['unscored', 'Unscored']
];

const filterTests = {
  discovered: () => true,
  runnable: entry => ['ready', 'available'].includes(previewState(entry)),
  ready: entry => previewState(entry) === 'ready',
  review: entry => previewState(entry) === 'review',
  pending: entry => ['pending', 'built'].includes(previewState(entry)),
  failed: entry => previewState(entry) === 'failed',
  capture: entry => hasCaptures(entry),
  'missing-capture': entry => !hasCaptures(entry),
  'hosted-capture': entry => captureSources(entry).has('hosted'),
  'repository-capture': entry => captureSources(entry).has('repository'),
  'archive-capture': entry => captureSources(entry).has('archive'),
  'studio-capture': entry => captureSources(entry).has('studio'),
  usage: entry => hasUsage(entry),
  'missing-usage': entry => !hasUsage(entry),
  qualified: entry => runEvidence(entry).status === 'qualified',
  scored: entry => publicScore(entry) != null,
  reviewed: entry => runEvidence(entry).status !== 'ungraded',
  ungraded: entry => runEvidence(entry).status === 'ungraded',
  unscored: entry => publicScore(entry) == null
};

export function filterRuns(entries, filters = {}) {
  const test = filterTests[filters.coverage] || filterTests.discovered;
  const term = String(filters.search || '').trim().toLowerCase();
  return entries.filter(entry =>
    test(entry) &&
    (!filters.task || entry.prompt === filters.task) &&
    (!filters.provider || entry.provider === filters.provider) &&
    (!term || [entry.model, entry.configuredModel, entry.resolvedModel, entry.prompt, entry.id].join(' ').toLowerCase().includes(term))
  );
}

const countFor = (entries, key) => coverage(entries)[key] ?? 0;

function syncPanel(ctx) {
  const { sync } = ctx;
  const state = sync?.state || 'snapshot';
  const labels = { live: 'Live source checked', snapshot: 'Pinned snapshot', stale: 'Stale — last verified snapshot', loading: 'Checking source', custom: 'Custom repository', error: 'Source unavailable' };
  const kind = state === 'live' ? 'good' : state === 'stale' || state === 'error' ? 'bad' : '';
  return '<section class="panel coverage-status"><div class="row spread"><h2>Snapshot status</h2><div class="row">' + ctx.pill(labels[state] || state, kind) + '<button class="btn" type="button" data-action="sync-now">Retry live check</button></div></div>' +
    '<div class="tiles">' +
    [['Source revision', shortRevision(ctx.catalog.revision)], ['Snapshot observed', dateLabel(ctx.catalog.snapshot?.observedAt || ctx.catalog.observedAt)],
      ['Last successful sync', dateLabel(sync?.lastSuccess)], ['Hosted preview revision', shortRevision(ctx.catalog.snapshot?.previewRevision || ctx.previewRevision)]]
      .map(([label, value]) => '<div class="tile"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>').join('') +
    '</div>' +
    (state === 'stale' || state === 'error' ? '<div class="notice" role="status"><p>' + esc(sync?.message || 'The live source could not be checked. Counts come from the last verified snapshot and are marked stale.') + '</p></div>' : '') +
    '<p class="muted">A pinned snapshot is a dated observation, not a live claim. Hosted preview and capture counts describe the same source revision only when the revisions match.</p></section>';
}

function metricTile(ctx, label, value, coverageKey, note = '') {
  return '<a class="tile metric" href="' + esc(ctx.href('runs', '', { coverage: coverageKey })) + '"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</a>';
}

export function dashboardView(ctx) {
  const { entries } = ctx;
  const counts = coverage(entries);
  const groups = [...new Set(entries.map(entry => entry.prompt))].sort();
  const configurations = distinctConfigurations(entries);
  const taskRows = groups.map(task => {
    const taskEntries = entries.filter(entry => entry.prompt === task);
    const taskCounts = coverage(taskEntries);
    return [
      '<a class="text-link" href="' + esc(ctx.href('runs', '', { task })) + '">' + esc(ctx.brief(task).title) + '</a>',
      String(taskCounts.total),
      taskCounts.runnable + ' / ' + taskCounts.total,
      taskCounts.capture + ' / ' + taskCounts.total,
      taskCounts.usage + ' / ' + taskCounts.total,
      taskCounts.qualified + ' / ' + taskCounts.total,
      taskCounts.scored + ' / ' + taskCounts.total
    ];
  });
  const missingCaptures = entries.filter(entry => !hasCaptures(entry));
  const usageEntries = entries.filter(hasUsage);
  const reviewEntries = entries.filter(entry => previewState(entry) === 'review');
  const qualified = entries.filter(entry => runEvidence(entry).status === 'qualified');
  const scored = entries.filter(entry => publicScore(entry) != null);
  const caveats = usageEntries.filter(entry => runEvidence(entry).usageSemantics !== 'verified');
  return ctx.intro('Benchmark coverage', 'Evidence coverage for ' + ctx.brief(groups[0]).title + ' and ' + (groups.length - 1) + ' other tasks. Counts drill through to the exact matching runs.') +
    '<div class="row">' + ctx.link('Browse showcase', ctx.href('gallery'), 'primary') + ctx.link('Evaluation status', ctx.href('evaluation')) + ctx.link('Model fit', ctx.href('fit')) + ctx.link('Export data', ctx.href('export', '', { mode: 'data' })) + '</div>' +
    '<div class="tiles metric-grid">' +
    metricTile(ctx, 'Discovered runs', counts.total, 'discovered', groups.length + ' tasks') +
    metricTile(ctx, 'Previewable', counts.runnable + ' / ' + counts.total, 'runnable', pct(counts.runnable, counts.total) + ' of discovered') +
    metricTile(ctx, 'Capture coverage', counts.capture + ' / ' + counts.total, 'capture', counts.captureGap + ' missing · ' + counts.studioCapture + ' studio backfills') +
    metricTile(ctx, 'Published telemetry', counts.usage + ' / ' + counts.total, 'usage', counts.usageGap + ' without usage') +
    metricTile(ctx, 'Evaluated', counts.reviewed + ' / ' + counts.total, 'reviewed', 'with a reviewer status') +
    metricTile(ctx, 'Qualified', counts.qualified + ' / ' + counts.total, 'qualified', counts.scored + ' with a public score') +
    metricTile(ctx, 'Unscored', counts.unscored + ' / ' + counts.total, 'unscored', 'still discoverable') +
    metricTile(ctx, 'Distinct configurations', String(configurations), 'discovered', 'model, effort and harness') +
    '</div>' +
    syncPanel(ctx) +
    '<section class="panel"><h2>Per-task breakdown</h2><p>Run, preview, capture, telemetry, qualification and score counts use the same predicates as the drill-down pages.</p>' +
    ctx.table(['Task', 'Runs', 'Previewable', 'Capture', 'Telemetry', 'Qualified', 'Scored'], taskRows, 'No benchmarks are loaded.') + '</section>' +
    '<div class="grid two">' + ctx.group('Capture provenance', coverageBar('Hosted preview capture', counts.hostedCapture, counts.total) + coverageBar('Repository screenshot', counts.repositoryCapture, counts.total) + coverageBar('Studio backfill', counts.studioCapture, counts.total) + coverageBar('Archive fallback', counts.archiveCapture, counts.total) + '<p>Categories can overlap because a run may have a repository screenshot and a hosted capture. <strong>' + counts.capture + ' of ' + counts.total + '</strong> runs have at least one current-or-labelled capture; studio backfills are dated captures of the frozen hosted artifact.</p>') +
    ctx.group('Preview states', coverageBar('Ready', counts.ready, counts.total) + coverageBar('Flagged for review', counts.review, counts.total) + coverageBar('Pending or failed', counts.pending + counts.failed, counts.total) + '<p>A ready preview is not a qualification. Browser verification is a separate reviewer state.</p>') + '</div>' +
    '<div class="grid two">' +
    ctx.group('Evidence gaps', '<ul>' +
      (missingCaptures.length ? '<li>' + missingCaptures.length + ' runs have no resolved capture: ' + mapJoin(missingCaptures, entry => '<a href="' + esc(ctx.href('run', entry.id)) + '">' + esc(entry.model) + '</a>') + '.</li>' : '<li>Every discovered run has a capture candidate.</li>') +
      (reviewEntries.length ? '<li>' + reviewEntries.length + ' hosted previews are flagged for review: ' + mapJoin(reviewEntries, entry => esc(entry.model)) + '.</li>' : '') +
      (scored.length ? '' : '<li>No run has a published rubric score, so rankings and quality trade-off charts stay in an insufficient-evidence state.</li>') +
      (qualified.length ? '' : '<li>No run is qualified. Qualification requires a verified brief revision, reviewer checklist and raw browser evidence.</li>') +
      '<li>Rolex prompt revision is unconfirmed. The canonical brief must be verified before grading either category.</li>' +
      '</ul>') +
    ctx.group('Telemetry semantics', usageEntries.length
      ? '<p>' + usageEntries.length + ' publisher records carry usage. Values are shown with per-field provenance; zero is preserved as a real observation.</p>' +
        (caveats.length ? '<div class="notice"><p>' + caveats.length + ' records have ambiguous cache-read semantics (the cache-read counter exceeds the stored input count). Totals, cache shares and price estimates are withheld for those records; the raw counters remain visible.</p><ul>' + map(caveats, entry => '<li>' + esc(entry.model) + ' · ' + esc(entry.prompt) + '</li>') + '</ul></div>' : '') +
        '<p>Workspace and browser-QA durations are labelled separately from generation elapsed time. They are not treated as model latency.</p>'
      : '<p>No publisher telemetry reaches the catalog in this snapshot.</p>') +
    '</div>';
}

function coverageOptions(active) {
  return map(runFilterList, ([value, label]) => '<option value="' + esc(value) + '" ' + (value === active ? 'selected' : '') + '>' + esc(label) + '</option>');
}

export function runsView(ctx, q) {
  const filters = { coverage: q.get('coverage') || 'discovered', task: q.get('task') || '', provider: q.get('provider') || '', search: q.get('q') || '' };
  const rows = filterRuns(ctx.entries, filters);
  const options = [
    ['discovered', 'All discovered runs'], ['runnable', 'Previewable'], ['capture', 'Has a capture'], ['usage', 'Has telemetry'],
    ['qualified', 'Qualified'], ['scored', 'Scored'], ['ungraded', 'Ungraded'], ['missing-capture', 'Missing capture']
  ].map(([value, label]) => ctx.opt(value, label, filters.coverage)).join('');
  const providers = [...new Map(ctx.entries.map(entry => [entry.provider, ctx.provider(entry)])).values()].sort();
  return ctx.intro('Runs and evidence', 'Every discovered run, with the state of its preview, capture, telemetry and review. Filters are shareable.') +
    '<form class="toolbar" id="runs-filters" role="search">' +
    '<label>Coverage <select name="coverage" id="run-coverage">' + options + '</select></label>' +
    '<label>Task <select name="task" id="run-task"><option value="">All tasks</option>' + map([...new Set(ctx.entries.map(entry => entry.prompt))].sort(), task => ctx.opt(task, ctx.brief(task).title, filters.task)) + '</select></label>' +
    '<label>Provider <select name="provider" id="run-provider"><option value="">All providers</option>' + map([...new Map(ctx.entries.map(entry => [entry.provider, ctx.provider(entry)]))].sort((a, b) => a[1].localeCompare(b[1])), ([id, label]) => ctx.opt(id, label, filters.provider)) + '</select></label>' +
    '<label>Search <input name="q" id="run-search" type="search" value="' + esc(filters.search) + '" placeholder="Model or run path"></label>' +
    '<button class="btn primary" type="submit">Apply</button><a class="btn" href="' + esc(ctx.href('runs')) + '">Reset</a></form>' +
    '<div class="section-heading"><div><h2>' + esc(runFilterList.find(([key]) => key === filters.coverage)?.[1] || 'Runs') + '</h2><p>' + rows.length + ' of ' + ctx.entries.length + ' discovered runs match. Counts include runs without a score.</p></div>' +
    '<div class="row">' + ctx.link('CSV', ctx.href('export', '', { mode: 'data', format: 'csv', ...filters })) + ctx.link('JSON', ctx.href('export', '', { mode: 'data', format: 'json', ...filters })) + '</div></div>' +
    ctx.table(['Run', 'Task', 'Provider', 'Preview', 'Capture', 'Telemetry', 'Review', 'Score'], rows.map(entry => {
      const evidence = runEvidence(entry);
      const capture = captureState(entry);
      return [
        '<a class="text-link" href="' + esc(ctx.href('run', entry.id)) + '">' + esc(entry.model) + '</a><br><span class="muted mono">' + esc(shortRevision(entry.treeSha)) + '</span>',
        esc(ctx.brief(entry.prompt).title),
        esc(ctx.provider(entry)),
        ctx.pill(previewState(entry)),
        ctx.pill(capture, capture === 'missing' ? 'bad' : ''),
        evidence.usage ? ctx.pill(evidence.usageSemantics === 'verified' ? 'usage verified' : 'usage caveat', evidence.usageSemantics === 'verified' ? 'good' : '') : 'Not published',
        ctx.pill(ctx.labelStatus(evidence.status), evidence.status === 'qualified' ? 'good' : ''),
        esc(ctx.numerical(publicScore(entry)))
      ];
    }), 'No runs match these filters.');
}

export function evaluationView(ctx) {
  const counts = coverage(ctx.entries);
  const checks = Object.entries(benchmarkBriefs).map(([task, brief]) => {
    const taskCounts = coverage(ctx.entries.filter(entry => entry.prompt === task));
    return ctx.group(brief.title + ' · ' + brief.checks.length + ' checks', '<div class="row">' + ctx.pill('Brief ' + brief.briefStatus) + ctx.pill(taskCounts.qualified + ' qualified', taskCounts.qualified ? 'good' : '') + ctx.pill(taskCounts.scored + ' scored') + '</div>' +
      '<p>' + esc(brief.provenance) + '</p><p>' + external('Open brief provenance', brief.source) + '</p>' +
      '<ul>' + map(brief.requirements, item => '<li>' + esc(item) + '</li>') + '</ul>' +
      ctx.table(['Check', 'Type', 'Passes when', 'Fails when', 'Evidence'], brief.checks.map(check => [
        '<strong>' + esc(check.id) + '</strong> ' + esc(check.label), esc(check.type), esc(check.pass), esc(check.fail), esc(check.evidence)
      ])) + '</div>');
  }).join('');
  const eligible = ctx.entries.filter(entry => eligibility(entry).publishable);
  return ctx.intro('Evaluation and qualification', 'A versioned rubric, deterministic checks and an honest account of what the current evidence can support.') +
    '<div class="row">' + ctx.link('Reviewer checklist', '#evaluation-checklist') + ctx.link('Cohorts', ctx.href('cohorts')) + ctx.link('Model fit', ctx.href('fit')) + ctx.link('Methodology', ctx.href('method')) + '</div>' +
    '<div class="tiles">' +
    [['Current rubric', rubric.label + ' · ' + rubric.id], ['Rubric v1 record', rubricVersions.v1.label + ' retained'],
      ['Qualified', counts.qualified + ' / ' + counts.total], ['Scored', counts.scored + ' / ' + counts.total],
      ['Publishable evidence', eligible.length + ' / ' + counts.total], ['Browser profiles', String(browserProfiles.length)]]
      .map(([label, value]) => '<div class="tile"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>').join('') + '</div>' +
    '<div class="grid two">' + ctx.group('Rubric v2 weights', '<ul>' + map(axes.slice(1), ([key, label]) => '<li>' + esc(label) + ' · ' + Math.round((rubric.weights[key] || 0) * 100) + '%</li>') + '</ul><p>' + esc(rubric.note) + '</p><p>The overall score is the weighted mean of the five reviewer scores. A single measured run supports a descriptive result only.</p>') +
    ctx.group('Qualification rule', '<p>A run qualifies only when all of the following are true:</p><ol><li>The frozen preview renders without a blocking exception.</li><li>The prompt revision and rubric revision are identified.</li><li>A reviewer records every deterministic check and the supporting screenshots.</li><li>The run is not silently regenerated or repaired inside the same cohort.</li><li>Captures belong to the same source tree and revision.</li></ol><p>' + esc(counts.qualified) + ' of ' + esc(counts.total) + ' runs currently satisfy the public qualification rule. No score is inferred from code presence.</p>') + '</div>' +
    '<section class="panel" id="evaluation-checklist"><h2>Reviewer checklist</h2><ol>' + map(reviewerChecklist, item => '<li>' + esc(item) + '</li>') + '</ol></section>' +
    '<div class="grid two">' + ctx.group('Browser protocol', ctx.table(['Profile', 'Viewport', 'DPR', 'Input', 'Notes'], browserProfiles.map(profile => [esc(profile.name), esc(profile.viewport), String(profile.dpr), esc(profile.input), esc(profile.notes)])) + '<p>Measurements are lab evidence unless explicitly labelled as field observations. Lighthouse TBT is not field INP.</p>') +
    ctx.group('Sample policy', '<p>' + esc(samplePolicy.note) + '</p><ul><li>Descriptive result: ' + samplePolicy.descriptive + ' run.</li><li>Descriptive comparison: ' + samplePolicy.comparison + ' comparable runs, sample size shown.</li><li>Repeated measurement protocol: ' + samplePolicy.repeatedMeasurement + ' runs, median and range.</li><li>Confidence intervals: ' + samplePolicy.interval + '.</li></ul>') + '</div>' +
    '<div class="grid two">' + ctx.group('Community voting — gated', '<p>Blind same-cohort pairwise voting is designed but not enabled. It needs durable persistence, server-side deduplication, moderation, published ranking rules and abuse handling. No votes are seeded and no vote is blended into a rubric score.</p>') +
    ctx.group('Forecasts — gated', '<p>No public forecasts are open. A future pilot must preregister a binary question, outcome source, threshold, lock time and resolution rule. Probabilities lock before reveal; only resolved outcomes, sample size and a descriptive Brier baseline are reported. Predictions stay separate from grades and sponsors.</p>') + '</div>' +
    '<section class="panel"><h2>Benchmark checks</h2><p>These are the published pass/fail examples. They are checks, not results.</p>' + checks + '</section>';
}

export function cohortsView(ctx) {
  const groups = cohorts(ctx.entries);
  const rows = groups.map(group => {
    const groupCoverage = coverage(group.entries);
    return [
      '<a class="text-link" href="' + esc(ctx.href('fit', '', { task: group.task, cohort: group.key })) + '">' + esc(group.label) + '</a>',
      String(group.entries.length), String(groupCoverage.runnable), String(groupCoverage.usage), String(groupCoverage.scored), String(groupCoverage.qualified)
    ];
  });
  const scoredEntries = ctx.entries.filter(entry => publicScore(entry) != null);
  return ctx.intro('Cohorts and comparability', 'Cohorts group the same task, prompt revision, rubric, input mode, attempt protocol, effort and harness. Model identity stays inside the cohort.') +
    '<div class="notice"><p>A score from one cohort is not compared with a score from another. Multi-attempt or repaired runs form their own cohort. An unconfirmed prompt revision cannot be treated as the same task revision.</p></div>' +
    ctx.table(['Cohort', 'Runs', 'Previewable', 'Telemetry', 'Scored', 'Qualified'], rows, 'No cohorts are available.') +
    (scoredEntries.length < 2
      ? '<div class="notice"><p>Quality versus elapsed and quality versus cost charts need at least two complete, qualified, scored pairs in one cohort. This snapshot has ' + scoredEntries.length + ' scored run' + (scoredEntries.length === 1 ? '' : 's') + ', so no trade-off chart is drawn.</p></div>'
      : '<section class="panel"><h2>Quality versus elapsed</h2>' + scatterChart(scoredEntries.map(entry => ({ entry, score: publicScore(entry), elapsedMs: runEvidence(entry).elapsedMs })), { x: 'elapsedMs', xLabel: 'Elapsed', yLabel: 'Published score', format: ctx.duration }) + '</section>') +
    '<div class="grid two">' +
    ctx.group('What is comparable', '<ul><li>Same task and verified prompt revision.</li><li>Same rubric revision and scoring method.</li><li>Same input and reference mode.</li><li>Same attempt protocol: single attempt stays apart from repaired or multi-attempt runs.</li><li>Same effort and harness where they can change the result.</li></ul>') +
    ctx.group('What is not comparable', '<ul><li>Browser elapsed time, model wall-clock, TTFT and time to first answer token are different measures.</li><li>Workspace duration and browser-QA duration are not generation latency.</li><li>Recorded charges, API-rate estimates and subscription access are different cost concepts.</li><li>Runs with an unrecorded cache semantics do not get a derived total or price.</li></ul>') + '</div>';
}

export function fitView(ctx, q) {
  const task = q.get('task') || '';
  const cohort = q.get('cohort') || '';
  const weights = parseWeights(Object.fromEntries(axes.slice(1).map(([key]) => [key, q.get('w_' + key) ?? defaultWeights[key]])));
  const result = evaluateFit(ctx.entries, { task, cohort, weights, maxElapsedMs: q.get('maxElapsed'), maxCost: q.get('maxCost') });
  const cohortsList = cohorts(ctx.entries);
  const tasks = [...new Set(ctx.entries.map(entry => entry.prompt))].sort();
  const weightFields = axes.slice(1).map(([key, label]) => '<label class="field">' + esc(label) + '<input name="w_' + key + '" type="number" min="0" max="1" step="0.05" value="' + esc(weights[key]) + '"></label>').join('');
  const form = '<form id="fit-form" class="panel stack"><div class="fields">' +
    '<label class="field">Task<select name="task"><option value="">Choose a task</option>' + map(tasks, value => ctx.opt(value, ctx.brief(value).title, task)) + '</select></label>' +
    '<label class="field">Evidence cohort<select name="cohort"><option value="">Largest cohort (selected automatically)</option>' + map(cohortsList, group => ctx.opt(group.key, group.label + ' · ' + group.entries.length + ' runs', cohort)) + '</select></label>' +
    '<label class="field">Maximum elapsed (seconds)<input name="maxElapsed" type="number" min="0" step="1" value="' + esc(q.get('maxElapsed') || '') + '" placeholder="No limit"></label>' +
    '<label class="field">Maximum recorded cost (USD)<input name="maxCost" type="number" min="0" step="0.01" value="' + esc(q.get('maxCost') || '') + '" placeholder="No limit"></label>' +
    '</div><p>Scoring priorities. The formula and active weights stay visible.</p><div class="fields">' + weightFields + '</div>' +
    '<div class="row"><button class="btn primary" type="submit">Apply fit</button><a class="btn" href="' + esc(ctx.href('fit')) + '">Reset</a></div></form>';
  const rowTable = result.rows.length ? ctx.table(['Rank', 'Run', 'Weighted score', 'Elapsed', 'Recorded cost', 'Cohort'], result.rows.map((row, index) => [
    String(index + 1), '<a class="text-link" href="' + esc(ctx.href('run', row.entry.id)) + '">' + esc(row.entry.model) + '</a>',
    esc(String(row.score)), esc(ctx.duration(row.elapsedMs)), esc(row.cost == null ? 'Not recorded' : ctx.money(row.cost)), esc(row.cohortSummary)
  ])) : '<div class="notice"><p>Insufficient evidence for a weighted ordering. ' + esc(result.note) + '</p></div>';
  const excludedTable = result.excluded.length ? ctx.table(['Run', 'Excluded because', 'Detail'], result.excluded.map(row => [
    '<a class="text-link" href="' + esc(ctx.href('run', row.entry.id)) + '">' + esc(row.entry.model) + '</a>', esc(row.reason), esc(row.detail)
  ])) : '<p>No runs were excluded by these filters.</p>';
  return ctx.intro('Model fit', 'Choose a task, evidence cohort and budget, then set the scoring priorities. The result is a transparent, complete-case ordering — never a forecast.') +
    '<div class="row">' + ctx.link('Read comparability rules', ctx.href('cohorts')) + ctx.link('External benchmark directory', ctx.href('research')) + ctx.link('Export fit', ctx.href('export', '', { mode: 'fit', task, cohort: result.cohort, ...Object.fromEntries(axes.slice(1).map(([key]) => ['w_' + key, weights[key]])) })) + '</div>' + form +
    (result.autoCohort ? '<div class="notice"><p>No cohort was chosen, so Studio selected the largest cohort for this task: <strong>' + ctx.esc(cohortSummary(result.cohort)) + '</strong> (' + result.cohortSize + ' runs). Runs outside it are listed as excluded.</p></div>' : '') +
    '<section class="panel"><h2>Visible weighting formula</h2><p class="mono">' + esc(result.formula) + '</p><p>Complete cases only. A run with a missing weighted criterion is excluded rather than imputed.</p></section>' +
    '<section class="panel"><h2>Fit result</h2><p>Sample size: <strong>' + result.sampleSize + '</strong> · Excluded: <strong>' + result.excluded.length + '</strong> · ' + esc(result.note) + '</p>' + rowTable + '</section>' +
    (result.qualityElapsed.rows.length >= 2 ? '<section class="panel"><h2>Quality versus elapsed</h2>' + scatterChart(result.qualityElapsed.rows, { x: 'elapsedMs', xLabel: 'Elapsed', yLabel: 'Weighted quality', format: ctx.duration, frontier: result.qualityElapsed.frontier }) + '</section>' : '') +
    (result.qualityCost.rows.length >= 2 ? '<section class="panel"><h2>Quality versus recorded cost</h2>' + scatterChart(result.qualityCost.rows, { x: 'cost', xLabel: 'Recorded USD cost', yLabel: 'Weighted quality', format: value => ctx.money(value), frontier: result.qualityCost.frontier }) + '</section>' : '') +
    '<section class="panel"><h2>Excluded runs</h2>' + excludedTable + '</section>';
}

export function researchView(ctx) {
  return ctx.intro('External research directory', 'Primary sources that shaped the Studio method. External results are linked, not merged into first-party rankings.') +
    '<div class="notice"><p>Redistribution permission has not been verified for these sources, so Studio imports no third-party numbers at scale. Use the links to read each source at its published version.</p></div>' +
    ctx.table(['Source', 'Type', 'Scope', 'Method', 'Reuse', 'Retrieved'], externalBenchmarks.map(item => [
      external(item.name, item.url), esc(sourceLabels[item.label] || item.label), esc(item.scope), esc(item.method), esc(item.reuse), esc(item.retrieved)
    ])) +
    '<div class="grid two">' + ctx.group('Label policy', '<ul><li><strong>First-party Studio result</strong> — reviewed here with raw browser evidence and a Studio rubric revision.</li><li><strong>Independent third-party evaluation</strong> — published elsewhere; linked with version and method.</li><li><strong>Provider-reported result</strong> — disclosed by the model provider; never presented as a Studio review.</li></ul><p>These labels never merge into one global rank.</p>') +
    ctx.group('Why link instead of import', '<p>A numeric import needs the benchmark version, source URL, retrieval date and redistribution permission. Until each is recorded, a link is more honest than a copied table.</p><p>External benchmarks do not receive sponsorship placement inside result tables.</p>') + '</div>';
}

export function sponsorsView(ctx) {
  return ctx.intro('Sponsors and independence', 'Commercial support is labelled and kept outside scores, ranks, reviews, votes and recommendations.') +
    '<div class="tiles">' + [['Approved sponsor records', String(sponsors.length)], ['Active placements', '0'], ['Payment collection', 'Disabled'], ['Lead collection', 'Disabled']].map(([label, value]) => '<div class="tile"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>').join('') + '</div>' +
    '<div class="notice"><p>' + esc(sponsorStatus) + ' No sponsor names, logos, prices or commitments are fabricated.</p></div>' +
    ctx.group('Editorial independence policy', '<ol>' + map(sponsorPolicy, item => '<li>' + esc(item) + '</li>') + '</ol>') +
    '<div class="grid two">' + ctx.group('Sponsor inquiry', '<p>Use the public project discussion channel to ask about a labelled placement. Include the proposed term, disclosure and the exact surfaces involved. A sponsor that is also a model provider must disclose that relationship.</p>' + ctx.external('Open project discussions', 'https://github.com/greninja-op/BENCHMARK-/discussions')) +
    ctx.group('What stays out of sponsorship', '<ul><li>Rubric scores and qualification decisions.</li><li>Rank order and model-fit output.</li><li>Reviewer assignment and raw browser evidence.</li><li>Community votes and forecasts.</li><li>Recommendations and comparisons.</li></ul>') + '</div>';
}

export function changelogView(ctx) {
  return ctx.intro('Changelog', 'Source changes and the evidence contract that shipped with them.') +
    '<div class="stack">' + map(releases, release => ctx.group(release.title + ' · ' + release.date, '<div class="row">' + ctx.pill(release.status) + '</div><ul>' + map(release.changes, change => '<li>' + esc(change) + '</li>') + '</ul>')) + '</div>' +
    '<div class="notice"><p>Source repository edits are separate from this website change. Submissions are never regenerated to improve a grade.</p></div>';
}
