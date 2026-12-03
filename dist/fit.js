import { axes, cohortKey, cohortLabel, cohortSummary, coverage, publicScore, runEvidence, weightedScore } from './evidence-model.js';

export const defaultWeights = { adherence: .25, visual: .25, interaction: .2, responsive: .15, complete: .15 };

export function parseWeights(source = {}) {
  const weights = {};
  for (const [key] of axes.slice(1)) {
    const value = Number(source[key]);
    weights[key] = Number.isFinite(value) && value >= 0 ? value : defaultWeights[key];
  }
  return weights;
}

export function weightFormula(weights) {
  const parts = axes.slice(1).filter(([key]) => weights[key] > 0).map(([key, label]) => label + ' x ' + weights[key]);
  return parts.length ? parts.join(' + ') + ' (normalised by the sum of active weights)' : 'No active criterion';
}

function pareto(rows, value, cost) {
  return rows.filter((row, index) => !rows.some((other, otherIndex) => {
    if (otherIndex === index) return false;
    const comparable = other[value] != null && row[value] != null && other[cost] != null && row[cost] != null;
    if (!comparable) return false;
    const dominates = other[value] >= row[value] && other[cost] <= row[cost] &&
      (other[value] > row[value] || other[cost] < row[cost]);
    return dominates;
  }));
}

// Complete-case weighted ordering. Excluded runs stay visible with a reason.
export function evaluateFit(entries, options = {}) {
  const weights = parseWeights(options.weights || {});
  const task = options.task || '';
  const requestedCohort = options.cohort || '';
  const maxElapsedMs = Number(options.maxElapsedMs) > 0 ? Number(options.maxElapsedMs) : null;
  const maxCost = Number(options.maxCost) > 0 ? Number(options.maxCost) : null;
  const candidates = entries.filter(entry => !task || entry.prompt === task);
  const rows = [];
  const excluded = [];
  if (!task) {
    return {
      task: '', cohort: '', autoCohort: false, weights, formula: weightFormula(weights), rows, excluded: candidates.map(entry => ({ entry, reason: 'Choose a task', detail: 'A weighted ordering is only produced inside one task cohort.' })),
      sampleSize: 0, cohortSize: 0, sufficientEvidence: false, descriptive: false,
      qualityElapsed: { rows: [], frontier: [] }, qualityCost: { rows: [], frontier: [] },
      coverage: coverage(candidates),
      note: 'Choose a task first. Studio does not combine unrelated tasks into one weighted score.'
    };
  }
  let cohort = requestedCohort;
  if (!cohort && candidates.length) {
    const counts = new Map();
    for (const entry of candidates) {
      const key = cohortKey(entry);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    cohort = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  }
  for (const entry of candidates) {
    if (cohort && cohortKey(entry) !== cohort) {
      excluded.push({ entry, reason: 'Different cohort', detail: cohortSummary(cohortKey(entry)) });
      continue;
    }
    const evidence = runEvidence(entry);
    if (evidence.status !== 'qualified') {
      excluded.push({ entry, reason: evidence.status === 'ungraded' ? 'Ungraded' : 'Not qualified', detail: 'Qualification requires a verified reviewer record.' });
      continue;
    }
    const missing = axes.slice(1).filter(([key]) => weights[key] > 0 && !(evidence.scores?.[key] >= 0)).map(([, label]) => label);
    if (missing.length) {
      excluded.push({ entry, reason: 'Incomplete criteria', detail: 'Missing ' + missing.join(', ') + '.' });
      continue;
    }
    const elapsedMs = evidence.elapsedMs;
    const cost = evidence.cost?.currency === 'USD' ? evidence.cost.amount : null;
    if (maxElapsedMs != null && !(elapsedMs != null && elapsedMs <= maxElapsedMs)) {
      excluded.push({ entry, reason: 'Over the time budget', detail: elapsedMs == null ? 'Elapsed time is not recorded.' : 'Recorded elapsed time exceeds the selected budget.' });
      continue;
    }
    if (maxCost != null && !(cost != null && cost <= maxCost)) {
      excluded.push({ entry, reason: 'Over the cost budget', detail: cost == null ? 'Recorded cost is not available.' : 'Recorded cost exceeds the selected budget.' });
      continue;
    }
    rows.push({
      entry,
      evidence,
      score: weightedScore(evidence.scores, weights),
      elapsedMs,
      cost,
      cohort: cohortKey(entry),
      cohortLabel: cohortLabel(cohortKey(entry)),
      cohortSummary: cohortSummary(cohortKey(entry))
    });
  }
  rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.entry.model.localeCompare(b.entry.model));
  const pairs = rows.filter(row => row.elapsedMs != null);
  const costPairs = rows.filter(row => row.cost != null);
  return {
    task,
    cohort,
    autoCohort: !requestedCohort && Boolean(cohort),
    weights,
    formula: weightFormula(weights),
    rows,
    excluded,
    sampleSize: rows.length,
    cohortSize: cohort ? candidates.filter(entry => cohortKey(entry) === cohort).length : candidates.length,
    sufficientEvidence: rows.length >= 2,
    descriptive: rows.length === 1,
    qualityElapsed: { rows: pairs, frontier: pareto(pairs, 'score', 'elapsedMs') },
    qualityCost: { rows: costPairs, frontier: pareto(costPairs, 'score', 'cost') },
    coverage: coverage(candidates),
    note: rows.length < 2
      ? 'At least two complete, comparable, qualified runs are needed before a weighted ordering is shown. Nothing is inferred from the remaining runs.'
      : 'Ordering uses complete cases only. Excluded runs remain listed with their reason. No confidence interval or winner claim is published.'
  };
}
