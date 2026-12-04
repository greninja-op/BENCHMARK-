# Benchmark Studio

Benchmark Studio publishes website runs and compares their live artifacts. Production: https://benchmark-fieldnotes.vercel.app/

The app is an evidence-first benchmark for AI-generated websites. It keeps discovery, runnable previews, captures, publisher telemetry, review state and qualification separate, and it never invents a value to fill a gap.

## Routes

| Route | Purpose |
|---|---|
| `#/dashboard` (`#/home`, `#/coverage`) | Coverage dashboard with sync status, per-task counts and drill-downs |
| `#/gallery` | Existing showcase, results and prompt views |
| `#/runs` | Filterable run index; every coverage count links here |
| `#/run/<id>` | Frozen preview, telemetry provenance, runtime evidence and qualification state |
| `#/compare` | Same-cohort side-by-side inspection |
| `#/leaderboard` | Personal ratings, plus published scores only inside a chosen cohort |
| `#/evaluation` | Rubric v2, deterministic checks, browser protocol and reviewer checklist |
| `#/cohorts` | Cohort definitions, comparability rules and available trade-off charts |
| `#/fit` | Transparent, complete-case model-fit sandbox with visible weights and budgets |
| `#/research` | Source-linked external benchmark directory; no imported third-party numbers |
| `#/sponsors` | Editorial independence and disclosure policy; no fabricated sponsor records |
| `#/changelog` | Shipped changes and the evidence contract |
| `#/method` | Methodology summary and limitations |
| `#/export` | Image/video composition plus machine-readable CSV/JSON evidence exports |

## Development

The frontend is a buildless ES-module application. `npm run dev` starts a local server on port 8000 (or `PORT=...`); `npm run serve` is an alias. `npm test` runs the Node test suite. Vercel serves `dist`.

- `dist/benchmarks.json` is a pinned fallback snapshot. It is refreshed by `npm run sync`, which fetches `greninja-op/Benchmarks`, writes the snapshot and regenerates the regression fixture under `tests/fixtures/`.
- The app checks the live source when opened and every two minutes while visible. A failed check is shown as stale data and preserves the last verified snapshot.
- `dist/evidence.json` contains reviewed model specs, prompts, journal entries, model histories, plan windows and community prompts.
- Hosted previews and captures come from `benchmark-fieldnotes-runs.vercel.app`. The two studio backfills are dated 1440x900 captures of the frozen hosted artifacts and live in `dist/studio-assets/captures/`.
- `benchmark-media.json` lists deployed media paths, SHA-1 digests and sizes for Vercel’s deployment API.
- `QA_REPORT.md` records the 2026-12-03 release checks, counts, screenshots and known gaps.

## Evidence contract

`dist/catalog.js` discovers submissions from `<benchmark>/<model>/` folders and accepts `index.html`, `dist/index.html`, `build/index.html`, `out/index.html` or a `package.json` for a source-only submission.

`dist/evidence-model.js` normalizes publisher root fields and legacy nested evidence.

- Root publisher fields (`runId`, `provider`, `configuredModel`, `resolvedModel`, `effort`, `usage`, `sourceRevision`, artifact evidence) win over legacy nested fields. Original values remain on `entry.publisher`.
- Telemetry records the provider, source (`publisher-manifest` or `legacy-evidence`) and per-field provenance. Zero is preserved as an observation.
- Cache-read counts that exceed the stored input count are preserved but marked `ambiguous-cache`. Totals, cache shares and price estimates are withheld until the provider semantics are verified.
- An unknown provider keeps raw counters but does not receive a derived total.
- Workspace and browser-QA durations are labelled separately from generation elapsed time.
- Captures are matched by source tree SHA. A capture from another tree is labelled as a previous revision. Ambiguous category aliases fail closed.
- A run is identified by its exact source path. Shared category keys and `slug(prompt)` never resolve to a run.

Cohort keys combine task, prompt revision, rubric revision, input mode, attempt protocol, effort and harness. Multi-attempt or repaired runs form a separate cohort. Scores from different cohorts are never merged into a default global rank.

## Publish evidence

The public catalog follows `greninja-op/Benchmarks` on `main`. Put each site's files in `<benchmark>/<model>/`. Commit a site entry point such as `index.html`, `dist/index.html`, `build/index.html` or `out/index.html`, or include a `package.json` for a source-only submission. The showcase checks GitHub when opened and every two minutes while visible. It uses the latest complete catalog it can read, including removals. Settings can temporarily switch this browser to a different source.

The Git-connected `benchmark-fieldnotes-previews` project builds previews on each push to the source repository's `main` branch. Submit a static site with an `index.html`, or a self-contained project whose `build` script produces an `index.html` in `dist`, `build`, or `out`. Include the lockfile for repeatable dependency installs. The preview project checks builds in Chromium and captures gallery images. Benchmark Studio matches them to the exact submission tree from GitHub. A committed screenshot such as `screenshots/hero.webp` takes priority.

For a submission that relies on a server, secrets, or a custom output layout, publish it on its own host and set its HTTPS URL as `preview` in the catalog metadata.

An optional root `benchmark.json` in the source repo follows the same sync. Its `briefs` object maps the benchmark folder name to title, summary, provenance, revision, and prompt. The `entries` array maps a source folder via `path` and may include `screenshot`, `preview`, `key` (a permanent URL identifier), `modelKey`, and `evidence`. Each entry refers to an existing source folder.

```json
{
  "briefs": {
    "example": {"title":"Example", "revision":"r1", "prompt":"Use the exact published prompt."}
  },
  "entries": [{
    "path":"example/model",
    "runId":"r1",
    "provider":"openai",
    "configuredModel":"Example High",
    "resolvedModel":"example-2026-12-01",
    "effort":"high",
    "sourceRevision":"sha256-of-artifact",
    "screenshot":"example/model/screenshots/hero.webp",
    "usage":{
      "inputTokens":1200,"outputTokens":450,"cacheReadTokens":0,
      "cacheWriteTokens":0,"elapsedMs":150000,"attempts":1,"toolCalls":2
    },
    "evidence":{
      "status":"qualified", "date":"2026-11-27", "apiId":"exact-provider-model-id",
      "promptRevision":"r1", "rubricRevision":"v2",
      "usageFormat":"normalized",
      "usage":{"input":1200,"output":450,"total":1650,"cached":0},
      "cost":{"amount":0.02,"currency":"USD","source":"invoice"},
      "source":"https://example.org/verified-record",
      "scores":{"adherence":85,"visual":80,"interaction":75,"responsive":80,"complete":90}
    }
  }]
}
```

The example numbers above are illustrative and are never loaded as published records. Input formats for the evidence tool include OpenAI Responses and Chat Completions, Claude Messages and Gemini usageMetadata. Omit unknown values. The “API rates” section describes the documented model family, independently of any run's identity or invoice.

## Evaluation and release gates

- `npm test` runs routing, pinned-source ingestion, legacy evidence, zero/ambiguity, cohort, coverage-reconciliation, model-fit and export tests.
- `npm run test:responsive` checks every route at nine widths from 320px to 1440px for page-level overflow.
- The pinned fixture is `tests/fixtures/source-31dad11e/` (28 runs at source revision `31dad11ee53fb53bd1d20569447cf820093d627c`).
- `QA_REPORT.md` records the release checks, counts and known gaps for this change.
- No AI-generation call is made by the app, tests or QA scripts.
- Source repository edits, production release and external writes are not part of this change.

## Publish research and community data

`dist/evidence.json` contains reviewed model specs, prompts, journal entries, model histories, plan windows and community prompts. A model history includes an id, name and measurements with date, score and source. Each plan has windows with label, unit and measurements with date, amount and source. Use stable ids for shared routes. Community entries can include id, author, title, summary, prompt, date, votes and the corresponding issue URL. Submit uses GitHub and asks the user to review the draft before publication. No user token, raw provider response, or account identifier is written by the evidence converter.

Published changes are source-controlled. Personal ratings and imported settings are local. Native account billing, sponsor payments, newsletter delivery and automated external measurement collection are outside this static application. The video compositor exports screenshots using the browser's supported encoder and prefers MP4 where available.
