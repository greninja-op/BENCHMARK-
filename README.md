# Benchmark Studio

Benchmark Studio publishes website runs and compares their live artifacts. Production: https://benchmark-fieldnotes.vercel.app/

## Development

The frontend is a buildless ES-module application. Run `python3 -m http.server 8000 --directory dist` and open localhost:8000. Vercel serves `dist`. The production deployment serves the original submissions from the same origin. For a fresh deployment, include the existing captured files in dist/assets and dist/previews. benchmark-media.json lists their paths, SHA-1 digests and sizes for Vercel’s deployment API. The app repository contains the interface and catalog, and the captured media are reused from the original deployment. Source code for the model submissions lives in greninja-op/Benchmarks.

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
    "evidence":{
      "status":"qualified", "date":"2026-11-27", "apiId":"exact-provider-model-id",
      "promptRevision":"r1", "rubricRevision":"v1",
      "elapsedMs":150000, "ttftMs":700, "attempts":1, "toolCalls":2,
      "usageFormat":"normalized",
      "usage":{"input":1200,"output":450,"total":1650,"cached":0},
      "cost":{"amount":0.02,"currency":"USD"},
      "source":"https://example.org/verified-record",
      "scores":{"adherence":85,"visual":80,"interaction":75,"responsive":80,"complete":90}
    }
  }]
}
```

The example numbers above are illustrative and are never loaded as published records. Input formats for the evidence tool include OpenAI Responses and Chat Completions, Claude Messages and Gemini usageMetadata. Omit unknown values. The “API rates” section describes the documented model family, independently of any run's identity or invoice.

## Publish research and community data

`dist/evidence.json` contains reviewed model specs, prompts, journal entries, model histories, plan windows and community prompts. A model history includes an id, name and measurements with date, score and source. Each plan has windows with label, unit and measurements with date, amount and source. Use stable ids for shared routes. Community entries can include id, author, title, summary, prompt, date, votes and the corresponding issue URL. Submit uses GitHub and asks the user to review the draft before publication. No user token, raw provider response, or account identifier is written by the evidence converter.

Published changes are source-controlled. Personal ratings and imported settings are local. Native account billing, sponsor payments, newsletter delivery and automated external measurement collection are outside this static application. The video compositor exports screenshots using the browser's supported encoder and prefers MP4 where available.
