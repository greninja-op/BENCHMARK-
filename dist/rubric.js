import { rubric, rubricVersions, runEvidence, publicScore, hasCaptures } from './evidence-model.js';

export { rubric, rubricVersions };

export const browserProfiles = [
  { id: 'desktop-chromium', name: 'Desktop Chromium', viewport: '1440 x 900', dpr: 1, input: 'mouse and keyboard', engine: 'Chromium stable, isolated profile', notes: 'First-render artifact, no cache warm-up, reduced extensions.' },
  { id: 'mobile-chromium', name: 'Mobile Chromium', viewport: '390 x 844', dpr: 3, input: 'touch emulation', engine: 'Chromium stable, isolated profile', notes: 'Portrait. Device-pixel ratio is recorded; emulation is labelled as lab evidence.' }
];

// The rubric has weights and deterministic checks, but no published scores are
// inferred from the presence of code alone.
export const benchmarkBriefs = {
  'airpods max': {
    title: 'AirPods Max',
    briefId: 'airpods-code-only-r1',
    briefStatus: 'partial',
    provenance: 'The verified opening and the seven-stage summary are published. The full original prompt and per-run revisions are not attached to the source manifest.',
    source: 'https://github.com/greninja-op/Benchmarks/tree/31dad11ee53fb53bd1d20569447cf820093d627c/airpods%20max',
    requirements: [
      'Model the hardware, materials and finishes in code with no external 3D embed or Spline dependency.',
      'Provide seven inspectable scroll chapters: hero entrance, colourways, controls macro, acoustic knit and canopy, magnetic cushions, engineering explosion and Smart Case finale.',
      'Keep the composition responsive and the preview usable at desktop and phone widths.'
    ],
    checks: [
      { id: 'ap-01', label: 'Runnable first render', type: 'functional', pass: 'A frozen artifact renders a non-blank hero without a console exception.', fail: 'Blank canvas, uncaught exception or a page that requires a build server.', evidence: 'Desktop screenshot, console log, first-render artifact hash.' },
      { id: 'ap-02', label: 'Identifiable hardware', type: 'editorial', pass: 'The headband, earcups, canopy, cushions and controls read as AirPods Max at hero scale.', fail: 'Generic headphones or geometry that cannot be identified as the product.', evidence: 'Desktop and phone hero screenshots.' },
      { id: 'ap-03', label: 'Seven-stage scroll', type: 'functional', pass: 'Every stage is reachable by scrolling forward and backward without losing the timeline.', fail: 'A stage is skipped, scroll reversibility breaks, or the page traps scroll.', evidence: 'Reviewer-selected stage screenshots and a short screen recording.' },
      { id: 'ap-04', label: 'Controls and colourways', type: 'functional', pass: 'The crown/button detail and the advertised finishes can be reached and inspected.', fail: 'Controls are decorative only, labels never update, or colourway changes do not apply.', evidence: 'Before/after screenshots for each interaction.' },
      { id: 'ap-05', label: 'Material fidelity', type: 'editorial', pass: 'Metal, knit mesh, silicone and canopy surfaces remain coherent at macro distance.', fail: 'Flat colours, stretched textures or visible seams at macro distance.', evidence: 'Macro screenshots at the same camera position.' },
      { id: 'ap-06', label: 'Cushion and engineering views', type: 'functional', pass: 'The magnetic detachment and exploded view expose distinct, labelled parts.', fail: 'Parts clip through each other, remain fused, or the view resets unexpectedly.', evidence: 'Stage screenshots and reviewer notes.' },
      { id: 'ap-07', label: 'Smart Case finale', type: 'editorial', pass: 'The finale lands on the case with readable copy and a stable resting frame.', fail: 'The page ends mid-transition, the case is missing, or the final frame is blank.', evidence: 'Final-frame screenshot.' },
      { id: 'ap-08', label: 'Responsive and accessible controls', type: 'functional', pass: 'Phone layout keeps the product visible, controls reachable and text readable.', fail: 'Critical geometry is cropped, horizontal overflow appears, or controls are mouse-only.', evidence: 'Phone screenshots, keyboard pass and issue log.' }
    ]
  },
  'rolex submariner': {
    title: 'Rolex Submariner',
    briefId: 'submariner-production-brief-r1',
    briefStatus: 'unconfirmed',
    provenance: 'An 18-page production brief is referenced by the published task. The repository contains the full text in one submission (PROMPT.md) but not the PDF itself or a manifest-level revision, so grading is withheld until a reviewer verifies the canonical brief.',
    source: 'https://github.com/greninja-op/Benchmarks/blob/31dad11ee53fb53bd1d20569447cf820093d627c/rolex%20submariner/Gemini%203.8%20Flash%20High/PROMPT.md',
    requirements: [
      'Deliver a photorealistic, scroll-driven Submariner Date 126613LB showcase in code.',
      'Cover all eleven phases from arrival through date optics, crown, bezel, front and rear explosions, Chromalight, pre-dive, impact, depth and finale.',
      'Keep forward, reverse, slow and fast scrolling mechanically continuous on desktop and mobile.'
    ],
    checks: [
      { id: 'rx-01', label: 'Runnable first render', type: 'functional', pass: 'A frozen artifact renders the studio arrival frame without a console exception.', fail: 'Blank canvas, missing assets or an uncaught exception on load.', evidence: 'Desktop screenshot, console log, artifact hash.' },
      { id: 'rx-02', label: 'Arrival and date optics', type: 'editorial', pass: 'Phases 01-02 land in order; the date aperture and sapphire read correctly.', fail: 'Phase order is broken, the date is unreadable, or the lens is missing.', evidence: 'Phase screenshots at 0-10% and 10-18% scroll.' },
      { id: 'rx-03', label: 'Crown and time adjustment', type: 'functional', pass: 'Crown pull, winding and hand-setting are reachable and reversible.', fail: 'The crown cannot be operated, hands jump, or the state cannot be reversed.', evidence: 'Screenshots for phases 03 and the reverse pass.' },
      { id: 'rx-04', label: 'Bezel mechanics', type: 'functional', pass: 'The ceramic bezel rotates in defined increments and returns without drift.', fail: 'The bezel is static, unidirectional when it should reverse, or clips through the case.', evidence: 'Phase 04 screenshots and reviewer notes.' },
      { id: 'rx-05', label: 'Exploded views and reassembly', type: 'functional', pass: 'Front and rear layers separate, annotate and reassemble in the designed order.', fail: 'Layers interpenetrate, annotations are missing, or reassembly leaves parts floating.', evidence: 'Phase 05-06 screenshots and a reverse-scroll recording.' },
      { id: 'rx-06', label: 'Chromalight', type: 'editorial', pass: 'Lume charges and fades on the dial and hands without premature water effects.', fail: 'Lume appears before phase 07, is flat, or hides the dial.', evidence: 'Phase 07 screenshots at two exposure points.' },
      { id: 'rx-07', label: 'Water sequence', type: 'functional', pass: 'Pre-dive, impact, immersion and depth are continuous and reversible.', fail: 'Particles reset, the watch disappears, or reversing water entry breaks the scene.', evidence: 'Phase 08-10 screenshots and repeated reverse-scroll pass.' },
      { id: 'rx-08', label: 'Finale and typography', type: 'editorial', pass: 'Phase 11 holds a composed final frame with readable type and no layout shift.', fail: 'The finale is blank, type overflows, or ambient motion stops the frame from settling.', evidence: 'Final-frame desktop and phone screenshots.' },
      { id: 'rx-09', label: 'Responsive framing', type: 'functional', pass: 'Desktop, tablet and phone keep the watch silhouette and labels readable.', fail: 'Critical parts are cropped, labels overlap, or the page scrolls horizontally.', evidence: 'Profile screenshots at 1440x900, 1024x768 and 390x844.' },
      { id: 'rx-10', label: 'Performance protocol', type: 'measured', pass: 'Repeated runs report median and range for the same frozen artifact and profile.', fail: 'A single run is presented as a stable frame rate, or lab data is mixed with field data.', evidence: 'Three repeated runs per profile with protocol notes.' }
    ]
  }
};

export function checksFor(prompt) {
  return benchmarkBriefs[prompt]?.checks || [];
}

export function eligibility(entry) {
  const e = runEvidence(entry);
  const blockers = [];
  if (!entry.live && !entry.inline && !entry.full) blockers.push('No frozen preview is available.');
  if (!hasCaptures(entry)) blockers.push('No screenshot candidate resolves for this revision.');
  if (!e.promptRevision || e.promptRevision === 'unconfirmed') blockers.push('Prompt revision is unconfirmed.');
  if (!e.rubricRevision) blockers.push('No rubric revision is attached.');
  if (!e.checks.length) blockers.push('No reviewer checks are recorded.');
  if (e.status === 'ungraded') blockers.push('The run is ungraded.');
  return {
    eligible: blockers.length === 0 && e.status === 'qualified' && publicScore(entry) != null,
    publishable: blockers.length === 0,
    blockers
  };
}

export const samplePolicy = {
  descriptive: 1,
  comparison: 2,
  repeatedMeasurement: 3,
  interval: 'not-published',
  note: 'One run supports a descriptive statement. Two or more comparable runs support a descriptive comparison with the sample size shown. Confidence intervals and comparative “wins” stay withheld until the rubric, cohort and repeat-measurement protocol are approved.'
};

export const reviewerChecklist = [
  'Record the source revision, tree SHA and first-render artifact hash before opening a browser.',
  'Use the recorded desktop and phone profiles. Do not resize a single session to fake two viewports.',
  'Run the deterministic interaction checks first; capture the exact steps that pass or fail.',
  'Score visual criteria against the reference at macro and hero scale. Record the reviewer and date.',
  'Separate functional failure from editorial quality. A beautiful page that cannot run is not qualified.',
  'Keep multi-attempt or repaired runs in their own cohort and label the attempt count.',
  'Report measured time, tokens and cost with their source. Leave unknown values blank instead of estimating.',
  'Re-run the frozen artifact after any review change. Never regenerate the submission to improve a grade.'
];

export const publishedChecks = prompt => (benchmarkBriefs[prompt]?.checks || []).map(check => ({ ...check }));
