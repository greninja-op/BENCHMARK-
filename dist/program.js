// Static research and programme content. Links are provided for reading; no
// third-party numbers are imported without documented redistribution permission.
export const sourceLabels = {
  firstParty: 'First-party Studio result',
  thirdParty: 'Independent third-party evaluation',
  provider: 'Provider-reported result'
};

export const externalBenchmarks = [
  {
    id: 'bridgebench', name: 'BridgeBench', url: 'https://www.bridgebench.ai/', label: 'thirdParty',
    scope: 'Runnable website tasks with task-level outputs, rank qualification and cost/time beside results.',
    method: 'Each task is rendered and reviewed. Use the gallery as a reference for pairing a runnable artifact with its underlying record.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Studio replicates the evidence pattern, not the task set or scores.'
  },
  {
    id: 'artificial-analysis', name: 'Artificial Analysis', url: 'https://artificialanalysis.ai/methodology', label: 'thirdParty',
    scope: 'Model quality, task time, pricing and token breakdown with documented derivations.',
    method: 'Publishes derivations and separates measured from estimated values.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Useful for the cost/quality and elapsed/quality views, which Studio limits to compatible cohorts.'
  },
  {
    id: 'cursorbench', name: 'CursorBench', url: 'https://cursor.com/cursorbench', label: 'thirdParty',
    scope: 'Agent configuration and effort variants with score, cost, tokens and steps.',
    method: 'Keeps harness, model and effort visible and records methodology revisions.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Directly informs Studio’s model, effort and harness labels.'
  },
  {
    id: 'webdev-arena', name: 'WebDev Arena', url: 'https://arena.ai/leaderboard/code/webdev', label: 'thirdParty',
    scope: 'Human preference on generated websites with uncertainty and a cost frontier.',
    method: 'Blind pairwise votes with ties and poor outcomes; methodology published separately.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Community voting is designed but disabled until durable storage and moderation exist.'
  },
  {
    id: 'designarena', name: 'DesignArena', url: 'https://www.designarena.ai/leaderboard?board=webapps&section=website', label: 'thirdParty',
    scope: 'Website tasks segmented by prompt and input mode.',
    method: 'Board filters expose task and input segments.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Informs visible prompt-revision and reference-mode filters.'
  },
  {
    id: 'deepseek-r1', name: 'DeepSeek R1 evaluation', url: 'https://github.com/deepseek-ai/DeepSeek-R1', label: 'provider',
    scope: 'Provider-reported sampling configuration and repetitions.',
    method: 'The provider discloses protocol details alongside reported results.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Provider-reported numbers remain labelled and separate from Studio reviews.'
  },
  {
    id: 'terminal-bench', name: 'Terminal-Bench', url: 'https://www.tbench.ai/?version=2.1', label: 'thirdParty',
    scope: 'Versioned test suites and agent/model pairings.',
    method: 'Tasks resolve against explicit versions and functional checks.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Informs version labels and the requirement for functional task verification.'
  },
  {
    id: 'swe-bench', name: 'SWE-bench', url: 'https://www.swebench.com/', label: 'thirdParty',
    scope: 'Versioned task sets and agent/model resolution.',
    method: 'Public task versions and reproducible evaluation harnesses.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'A reference for naming versions explicitly in every comparison.'
  },
  {
    id: 'epoch-ai', name: 'Epoch AI benchmarks', url: 'https://epoch.ai/benchmarks/about', label: 'thirdParty',
    scope: 'Source-linked external results alongside standardized evaluations.',
    method: 'Stores benchmark version, source, retrieval date and permission with numeric imports.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Studio stores external results as links only until reuse permission is verified.'
  },
  {
    id: 'playwright-vitals', name: 'Playwright visual comparisons and Web Vitals', url: 'https://playwright.dev/docs/test-snapshots', label: 'thirdParty',
    scope: 'Stable screenshot environments and field/lab performance definitions.',
    method: 'Deterministic snapshots; field INP is kept distinct from lab Lighthouse TBT.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Studio publishes its browser profiles and labels emulation as lab evidence.'
  },
  {
    id: 'metaculus', name: 'Metaculus scoring reference', url: 'https://www.metaculus.com/notebooks/16708/exploring-metaculuss-ai-track-record/', label: 'thirdParty',
    scope: 'Proper scoring for predefined, resolved outcomes.',
    method: 'Probabilities lock before resolution; resolved outcomes are reported with sample size.',
    reuse: 'link-only', retrieved: '2026-12-03',
    note: 'Forecasting remains gated until there are enough independent resolved targets.'
  }
];

export const sponsorPolicy = [
  'Sponsorship never changes a score, a rank, a review outcome, a vote or a recommendation.',
  'Active and past sponsors are listed with dates and the relationship disclosed.',
  'A sponsor that is also a model provider is identified as such wherever its models appear.',
  'Placements are visually distinct from results and labelled. No native advertising is inserted into result tables.',
  'No sponsor names, logos, prices or commitments are published without a real signed record.',
  'Payment collection and lead collection stay disabled unless separately approved.'
];

export const sponsors = [];
export const sponsorStatus = 'No sponsor records are approved for publication.';

export const releases = [
  {
    id: 'evidence-first-r1',
    date: '2026-12-03',
    title: 'Evidence-first coverage and ingestion',
    status: 'current',
    changes: [
      'Publisher manifest telemetry now reaches the UI with per-field provenance, zero preservation and ambiguous-cache caveats.',
      'A pinned 28-run snapshot at source revision 31dad11 is bundled as the offline fallback and as the regression fixture.',
      'New coverage dashboard, run drill-downs, cohort views and explicit preview/capture/usage states.',
      'Rubric v2, benchmark checks and reviewer checklist published beside the legacy v1 record.',
      'Model-fit sandbox, external research directory, sponsorship policy and machine-readable exports added behind honest empty states.'
    ]
  },
  {
    id: 'preview-routing-r1',
    date: '2026-12-02',
    title: 'Preview routing and screenshot recovery',
    status: 'shipped',
    changes: [
      'Previews resolve by exact submission path and tree SHA.',
      'Repository screenshots and hosted captures are matched to the same run revision.',
      'Ambiguous category aliases fail closed.'
    ]
  }
];
