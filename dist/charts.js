const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function scale(value, min, max, start, end) {
  if (max === min) return (start + end) / 2;
  return start + (value - min) / (max - min) * (end - start);
}

// Quality (higher is better) against elapsed time or recorded cost (lower is
// better). Only complete pairs are plotted; the caller must show the table.
export function scatterChart(rows, { x = 'elapsedMs', xLabel = 'Elapsed', yLabel = 'Weighted quality', format = String, frontier = [] } = {}) {
  const points = rows.filter(row => Number.isFinite(row[x]) && Number.isFinite(row.score));
  if (points.length < 2) return '';
  const width = 640, height = 300, pad = { left: 54, right: 18, top: 22, bottom: 46 };
  const xs = points.map(row => row[x]);
  const ys = points.map(row => row.score);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.max(0, Math.floor(Math.min(...ys) / 10) * 10 - 5);
  const maxY = Math.min(100, Math.ceil(Math.max(...ys) / 10) * 10 + 5);
  const px = value => scale(value, minX, maxX, pad.left, width - pad.right);
  const py = value => scale(value, minY, maxY, height - pad.bottom, pad.top);
  const frontierKeys = new Set(frontier.map(row => row.entry.id));
  const ticks = [minY, Math.round((minY + maxY) / 2), maxY];
  return '<figure class="chart-figure"><svg class="scatter" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + esc(yLabel + ' versus ' + xLabel) + '">' +
    ticks.map(tick => '<line x1="' + pad.left + '" y1="' + py(tick) + '" x2="' + (width - pad.right) + '" y2="' + py(tick) + '" stroke="var(--line)"/><text x="' + (pad.left - 9) + '" y="' + (py(tick) + 4) + '" text-anchor="end" class="chart-tick">' + tick + '</text>').join('') +
    '<text x="' + pad.left + '" y="' + (height - 12) + '" class="chart-tick">' + esc(format(minX)) + '</text>' +
    '<text x="' + (width - pad.right) + '" y="' + (height - 12) + '" text-anchor="end" class="chart-tick">' + esc(format(maxX)) + '</text>' +
    '<text x="' + (pad.left + (width - pad.left - pad.right) / 2) + '" y="' + (height - 12) + '" text-anchor="middle" class="chart-axis">' + esc(xLabel) + '</text>' +
    '<text x="14" y="' + (pad.top + 4) + '" class="chart-axis">' + esc(yLabel) + '</text>' +
    points.map(row => '<g class="chart-point' + (frontierKeys.has(row.entry.id) ? ' is-frontier' : '') + '"><circle cx="' + px(row[x]).toFixed(1) + '" cy="' + py(row.score).toFixed(1) + '" r="5"><title>' + esc(row.entry.model + ' · ' + format(row[x]) + ' · ' + row.score + '/100') + '</title></circle></g>').join('') +
    '</svg><figcaption>Complete pairs only. Lower ' + esc(xLabel.toLowerCase()) + ' is better; higher quality is better. Points on the dashed frontier are not dominated on these two measures.</figcaption></figure>';
}

export function coverageBar(label, value, total) {
  const percent = total ? Math.round(value / total * 100) : 0;
  return '<div class="coverage-row"><span>' + esc(label) + '</span><div class="coverage-track" role="img" aria-label="' + esc(label + ' ' + value + ' of ' + total) + '"><i style="width:' + percent + '%"></i></div><strong>' + value + ' / ' + total + '</strong></div>';
}
