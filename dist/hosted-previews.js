const origin = 'https://benchmark-fieldnotes-runs.vercel.app';
const previewPath = /^runs\/[a-f0-9]{16}\/index\.html$/;
const screenshotPath = /^captures\/[a-f0-9]{16}\.(?:jpg|png|webp|avif)$/;

export async function fetchPreviewIndex() {
  const response = await fetch(origin + '/preview-index.json', {
    cache: 'no-cache',
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw Error('Automatic previews are temporarily unavailable.');
  const index = await response.json();
  if (!/^[a-f0-9]{40}$/.test(index?.revision) || !Array.isArray(index.entries)) {
    throw Error('Automatic previews returned an invalid index.');
  }
  return index;
}

export function withHostedPreviews(catalog, index) {
  const byId = new Map((Array.isArray(index?.entries) ? index.entries : [])
    .filter(entry => typeof entry?.id === 'string').map(entry => [entry.id, entry]));
  return { ...catalog, entries: catalog.entries.map(entry => {
    const build = byId.get(entry.id);
    if (!build) return entry;
    const status = ['failed', 'built', 'ready', 'review'].includes(build.status) ? build.status : undefined;
    const sameTree = Boolean(entry.treeSha && build?.treeSha === entry.treeSha);
    const hostedImage = sameTree && screenshotPath.test(build?.screenshot || '') ? origin + '/' + build.screenshot : '';
    const hosted = build ? {
      key: build.key || '', treeSha: build.treeSha || '', status: status || '',
      screenshot: hostedImage, screenshotStatus: build.screenshotStatus || (hostedImage ? 'available' : 'pending'),
      path: sameTree && build.path ? build.path : '', revision: index.revision
    } : undefined;
    if (!sameTree) {
      return {
        ...entry,
        hosted: { ...hosted, stale: true },
        previousScreenshot: hostedImage || entry.previousScreenshot,
        previousScreenshotRevision: hostedImage ? build?.treeSha || null : entry.previousScreenshotRevision
      };
    }
    const preview = !entry.live && status !== 'failed' && previewPath.test(build.path || '')
      ? origin + '/' + build.path : '';
    const screenshot = entry.screenshot || entry.still || hostedImage;
    const screenshotAlternates = [...new Set([...(entry.screenshotAlternates || []), hostedImage].filter(Boolean))];
    if (!preview || (status === 'review' && (entry.inline || entry.full))) {
      return { ...entry, screenshot, screenshotAlternates, buildStatus: status, hosted };
    }
    return { ...entry, screenshot, screenshotAlternates, live: preview, full: preview, buildStatus: status, hosted };
  }) };
}
