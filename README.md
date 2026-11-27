# Benchmark Studio

A website evaluation workspace for browsing, comparing, and scoring AI-generated submissions against the same brief. The initial gallery uses real submissions from [greninja-op/Benchmarks](https://github.com/greninja-op/Benchmarks).

## Implementation plan

| Stage | Implementation |
| --- | --- |
| Inventory | Read the GitHub repository tree and map each benchmark folder to its model submissions. |
| Publish previews | Compile supported frontend projects to static bundles and serve each submitted site inside a sandboxed frame. |
| Review | Provide a searchable gallery, side-by-side comparison, and manual 0–100 ratings. |
| Rank | Rank submissions within each benchmark. Equal scores share a rank. Unrated submissions stay visible and unranked. |
| Verify | Check source discovery, rating and ranking updates, preview rendering, and responsive layouts. |

## Architecture

- **Studio** uses JavaScript ES modules, semantic HTML, and responsive CSS. The app shell and the generated previews can be served by any static host.
- **Repository sync** reads GitHub's REST API from the browser. Repository, branch, and commit identify the catalog snapshot. Optional private-repository credentials go directly to GitHub and are used only for that sync.
- **Live previews** use isolated iframes. The initial catalog contains prebuilt copies of the supported AirPods Max submissions. Subsequent imports can use a committed static site, a compatible GitHub Pages build, or a hosted preview supplied in the manifest.
- **Ratings** use local storage, keyed by repository and submission. The leaderboard shows one browser's review scores. Settings also stay on the device.
- **Design** uses warm neutral surfaces, a red accent, system-compatible variable type, and screenshots or project stills from the submissions. The visual hierarchy draws from [Apple’s typography guidance](https://developer.apple.com/design/human-interface-guidelines/typography) and [its GitHub reference](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/typography.md). [The frontend design catalog](https://github.com/nattergabriel/unslop/blob/main/catalog/frontend.md) informed the use of flat surfaces and content-led layout. Provider marks come from [Lobe Icons](https://github.com/lobehub/lobe-icons).

## Connect a repository

In **Settings**, enter **owner/repository** or its GitHub URL and select **Sync repository**. Specify a branch to override the default. Organize folders as **benchmark/model/website files**. Build output can live under **dist**, **build**, or **out**.

For projects that need their own build or server, publish the result independently and supply the URL in a repository-root **benchmark.json**. A destination must allow framing for an embedded preview. The full preview link can still open it independently.

```json
{
  "entries": [
    {
      "path": "airpods max/Gemini 4 Neon (high)",
      "model": "Gemini 4 Neon (High)",
      "provider": "google",
      "preview": "https://your-preview.example/",
      "screenshot": "https://your-preview.example/screenshot.webp"
    }
  ]
}
```

For a provider outside the built-in list, add **providerName** and a HTTPS **logo** URL. Names and paths are case-sensitive where GitHub paths are involved.

## Run and rebuild

Serve **dist** using a static file server. For example, run `python3 -m http.server 8000 --directory dist` and open **http://localhost:8000**.

The repository includes the built studio and seed previews. To rebuild a supported source repo locally, use Node 24 or later.

```sh
npm ci
git clone https://github.com/greninja-op/Benchmarks.git .benchmark-cache/source
git -C .benchmark-cache/source rev-parse HEAD
npm run build:benchmarks -- .benchmark-cache/source greninja-op/Benchmarks main COMMIT_SHA
```

Replace **COMMIT_SHA** with the preceding Git output. The builder supports frontend projects that can compile with the workspace dependencies. It ignores submitted Vite configuration and package scripts. Use a hosted preview for submissions that require backend services, custom plugins, or unsupported dependencies. Browser imports discover these entries immediately and show their source while a preview is unavailable.
