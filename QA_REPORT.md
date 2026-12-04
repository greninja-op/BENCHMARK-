# Benchmark Studio upgrade · QA report

Date: 2026-12-03  
Branch: `feat/evidence-first-studio`  
Source dataset: `greninja-op/Benchmarks` at `31dad11ee53fb53bd1d20569447cf820093d627c` (pinned)  
Website: buildless app served from `dist`; no production release was performed.  
Local review: `http://localhost:8000/#/dashboard` (`npm run serve`).

## Snapshot counts

| Check | Result |
|---|---|
| Discovered runs | 28 (18 AirPods Max, 10 Rolex Submariner) |
| Distinct configurations | 24 |
| Previewable | 26 / 28 (26 ready, 2 flagged for review) |
| Capture candidates | 28 / 28 after backfill (14 hosted, 10 repository, 15 archive fallback, 2 studio captures; categories overlap) |
| Publisher telemetry | 3 / 28 |
| Ambiguous cache-read records | 3 / 3 telemetry records keep raw counters; totals and prices withheld |
| Qualified | 0 / 28 |
| Published scores | 0 / 28 |
| Unscored, still discoverable | 28 / 28 |

The two missing capture candidates in the source-only view were backfilled from their frozen hosted artifacts:

- `airpods max/Amazon Ergo` → `dist/studio-assets/captures/amazon-ergo-airpods.png`
- `rolex submariner/Chatgpt 6.1 terra high` → `dist/studio-assets/captures/chatgpt-6-1-terra-high-rolex.png`

Both are labelled **Studio capture**, dated, viewport-recorded (`1440x900`) and tied to source revision `31dad11…`. They are captures of the frozen hosted artifact, not regenerated submissions.

## What was verified

- The three original routing tests still pass.
- 27/27 Node tests pass (`npm test`), covering:
  - pinned-source discovery and counts;
  - hosted preview/tree matching, including a wrong-tree preview failing closed;
  - publisher root telemetry precedence and provenance;
  - zero values and ambiguous cache counters;
  - missing/foreign screenshots;
  - shared category aliases failing closed;
  - cohort separation for multi-attempt and effort variants;
  - every dashboard coverage count reconciling to its drill-down filter;
  - complete-case model-fit exclusions, budgets and Pareto frontier;
  - chart rendering, empty-chart states, coverage bars and duration units;
  - CSV/JSON export metadata, units, provenance and missing fields.
- 16/16 browser smoke routes pass with zero uncaught exceptions (`npm run test:browser`; results in `qa/browser-smoke.json`).
- 153/153 responsive route/viewport checks pass at 320, 360, 390, 480, 768, 900, 1024, 1280 and 1440px with no page-level horizontal overflow (`npm run test:responsive`; results in `qa/responsive-smoke.json`).
- Interaction spot checks passed: retry sync, runs coverage filter, fit submit, quick-preview dialog and iframe, leaderboard scope change.
- The captured dashboard shows the stale-source state because the audit exhausted the unauthenticated GitHub API rate limit. Counts and captures remain from the pinned snapshot; the retry action is present and returns without errors.
- CSV and JSON downloads produced a 10-row filtered export with metadata, units, rubric and per-field provenance.
- Desktop and mobile screenshots are in `qa/screenshots/`.

## New routes and views

`#/dashboard` (aliases `#/home`, `#/coverage`), `#/runs`, `#/evaluation`, `#/cohorts`, `#/fit`, `#/research`, `#/sponsors`, `#/changelog`, plus the existing gallery, run, compare, leaderboard, model, prompt, journal, method, settings and export routes.

The dashboard includes last successful sync, stale-source handling, per-task breakdown, capture provenance, preview states and drill-down links. The fit view shows the visible weighting formula, complete-case sample size, excluded runs and budget/time/cost states. The export view adds machine-readable CSV/JSON.

## Known gaps / evidence limitations

- Zero runs are qualified or scored. The current source has no reviewer status, rubric revision, prompt revision or checks. Public rankings therefore remain unranked, and quality-vs-elapsed/cost charts show an insufficient-evidence state.
- Both canonical briefs are unconfirmed. AirPods Max has a verified opening and a seven-stage summary; the Rolex Submariner task text is committed in one submission and references an 18-page PDF that is not in the repository. Grading is withheld until a reviewer verifies the canonical brief.
- Both prompt revisions are unconfirmed for the published runs. Cohorts therefore remain split at `prompt-unconfirmed`.
- The three telemetry records have cache-read counters larger than their stored input counts. Raw counters are displayed; totals, cache shares and price estimates are withheld. This is intentional.
- Two hosted previews are flagged `review`: Rolex ChatGPT 6.1 Terra High and Rolex DeepSeek v4.1 Flash 1017 Max. They remain discoverable and are not shown as clean previews.
- No independent reviewer, browser QA run or reproduced performance measurement was completed for the 28 submissions in this change. The report defines the checks and runner paths but does not fabricate evidence.
- External benchmark reuse permission is unverified; the directory links only and imports no third-party numbers.
- No sponsor records are approved. No votes or forecasts are enabled. No payment or lead collection is configured.
- No preview deployment URL is available because no Vercel token or project write access was provided. The local server is the review environment.
- Source repository edits and production release are intentionally excluded.

## Changed files

See `git status` / the handoff commit. Core additions: `dist/evidence-model.js`, `dist/views.js`, `dist/rubric.js`, `dist/fit.js`, `dist/charts.js`, `dist/program.js`, `scripts/sync-catalog.mjs`, `scripts/browser-smoke.mjs`, `scripts/capture-view.mjs`, `scripts/serve.mjs`, and the pinned fixture/tests.

## Reproduction

```bash
npm test
npm run dev            # http://localhost:8000 (npm run serve is an alias)
npm run test:browser   # requires Chrome/Chromium; set CHROME_PATH if needed
npm run sync           # refreshes dist/benchmarks.json and the pinned fixture
```
