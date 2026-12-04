import { runEvidence, publicScore, captureState, previewState, hasCaptures, coverage } from './evidence-model.js';
import { evaluateFit, parseWeights, weightFormula } from './fit.js';

const formats={wide:[1280,720,'Landscape 16:9'],square:[960,960,'Square 1:1'],vertical:[720,1280,'Vertical 9:16']};
const modeList=[['design','Design comparison'],['leaderboard','Leaderboard'],['history','Model history'],['usage','Plan allowance']];
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const number = value => value == null ? '' : value;
const csvCell = value => {
  const text = value == null ? '' : String(value);
  return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};
function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const dataColumns = [
  'id','task','model','provider','provider_raw','configured_model','resolved_model','run_id','effort','harness',
  'git_revision','tree_sha','source_revision','source_url','report_url',
  'preview_state','build_status','hosted_status','preview_url',
  'capture_state','screenshot_url','screenshot_revision','previous_screenshot_revision',
  'qualification','qualified','prompt_revision','rubric_revision',
  'score_overall','score_adherence','score_visual','score_interaction','score_responsive','score_complete',
  'usage_input','usage_output','usage_total','usage_cache_read','usage_cache_write','usage_reasoning','usage_tool',
  'usage_input_source','usage_output_source','usage_total_source','usage_elapsed_source','usage_attempts_source',
  'usage_semantics','usage_caveat',
  'elapsed_ms','elapsed_source','attempts','tool_calls','ttft_ms','runtime_workspace_ms','runtime_browser_qa_ms',
  'cost_amount','cost_currency','cost_source','browser_verified','reviewer_checks','missing_fields'
];

function exportRow(entry, catalog) {
  const evidence = runEvidence(entry);
  const scores = evidence.scores || {};
  const provenance = evidence.provenance || {};
  const row = {
    id: entry.id, task: entry.prompt, model: entry.model, provider: entry.provider,
    provider_raw: entry.publisher?.providerRaw || '', configured_model: entry.configuredModel || '',
    resolved_model: entry.resolvedModel || '', run_id: entry.runId || '', effort: evidence.effort || '',
    harness: evidence.harness || '', git_revision: catalog.revision || '', tree_sha: entry.treeSha || '',
    source_revision: entry.sourceRevision || '', source_url: entry.source || '', report_url: entry.report || '',
    preview_state: previewState(entry), build_status: entry.buildStatus || '', hosted_status: entry.hosted?.status || '',
    preview_url: entry.live || entry.full || '',
    capture_state: captureState(entry), screenshot_url: entry.screenshot || '',
    screenshot_revision: entry.hosted?.treeSha || entry.treeSha || '', previous_screenshot_revision: entry.previousScreenshotRevision || '',
    qualification: evidence.status, qualified: evidence.status === 'qualified' ? 'true' : 'false',
    prompt_revision: evidence.promptRevision || '', rubric_revision: evidence.rubricRevision || '',
    score_overall: number(publicScore(entry)), score_adherence: number(scores.adherence), score_visual: number(scores.visual),
    score_interaction: number(scores.interaction), score_responsive: number(scores.responsive), score_complete: number(scores.complete),
    usage_input: number(evidence.usage?.input), usage_output: number(evidence.usage?.output), usage_total: number(evidence.usage?.total),
    usage_cache_read: number(evidence.usage?.cached), usage_cache_write: number(evidence.usage?.cacheWrite),
    usage_reasoning: number(evidence.usage?.reasoning), usage_tool: number(evidence.usage?.tool),
    usage_input_source: provenance.input || '', usage_output_source: provenance.output || '',
    usage_total_source: evidence.totalSource || '', usage_elapsed_source: provenance.elapsedMs || '',
    usage_attempts_source: provenance.attempts || '', usage_semantics: evidence.usageSemantics || '',
    usage_caveat: evidence.usageCaveat || '', elapsed_ms: number(evidence.elapsedMs), elapsed_source: evidence.elapsedSource || '',
    attempts: number(evidence.attempts), tool_calls: number(evidence.toolCalls), ttft_ms: number(evidence.ttftMs),
    runtime_workspace_ms: number(evidence.runtime?.workspaceElapsedMs), runtime_browser_qa_ms: number(evidence.runtime?.browserQaElapsedMs),
    cost_amount: number(evidence.cost?.amount), cost_currency: evidence.cost?.currency || '', cost_source: evidence.cost?.source || '',
    browser_verified: evidence.browserVerified ? 'true' : 'false', reviewer_checks: number(evidence.checks?.length || 0),
    missing_fields: ''
  };
  row.missing_fields = dataColumns.filter(column => column !== 'missing_fields' && (row[column] === '' || row[column] == null)).join(';');
  return row;
}

export function buildExport(q, c) {
  const mode = q.get('mode') || 'data';
  const filters = { coverage: q.get('coverage') || 'discovered', task: q.get('task') || '', provider: q.get('provider') || '', search: q.get('q') || '' };
  const rows = c.filterRuns(c.entries, filters).map(entry => exportRow(entry, c.catalog));
  const meta = {
    generated_at: new Date().toISOString(), repo: c.catalog.repo, branch: c.catalog.branch,
    revision: c.catalog.revision, snapshot_observed_at: c.catalog.snapshot?.observedAt || c.catalog.observedAt || '',
    rubric: c.rubric, filters, units: { elapsed_ms: 'ms', cost: 'USD' },
    provenance: { publisher_manifest: 'Declared by the submission manifest', legacy_evidence: 'Nested legacy evidence', derived: 'Calculated from published input + output only when cache semantics are verified' },
    row_count: rows.length
  };
  if (mode === 'fit') {
    const weights = parseWeights(Object.fromEntries(['adherence','visual','interaction','responsive','complete'].map(key => [key, q.get('w_' + key)])));
    const result = evaluateFit(c.entries, { task: filters.task, cohort: q.get('cohort') || '', weights, maxElapsedMs: q.get('maxElapsed'), maxCost: q.get('maxCost') });
    meta.fit = { formula: weightFormula(weights), weights, sample_size: result.sampleSize, note: result.note, excluded: result.excluded.map(row => ({ id: row.entry.id, reason: row.reason, detail: row.detail })) };
    const scores = new Map(result.rows.map(row => [row.entry.id, row.score]));
    for (const row of rows) row.weighted_score = number(scores.get(row.id));
    meta.row_count = rows.length;
  }
  return { meta, rows, columns: [...dataColumns, ...(mode === 'fit' ? ['weighted_score'] : [])] };
}

function renderDataExport(q, c) {
  const mode = q.get('mode') === 'fit' ? 'fit' : 'data';
  const table = buildExport(q, c);
  const preview = table.rows.slice(0, 25);
  const summaryColumns = ['preview_state','capture_state','qualification','usage_semantics','missing_fields'];
  const filterSummary = table.meta.filters.task || 'All benchmarks';
  const cards = '<div class="export-cards">' + preview.map(row => '<article class="export-card"><div class="export-card-head"><strong>' + esc(row.model || row.id) + '</strong><span>' + esc(row.id) + '</span></div><dl>' + summaryColumns.map(column => '<div><dt>' + esc(column.replaceAll('_', ' ')) + '</dt><dd>' + esc(row[column] ?? '—') + '</dd></div>').join('') + '</dl></article>').join('') + '</div>';
  return '<div class="intro"><h1>Machine-readable export</h1><p>Download the filtered evidence as CSV or JSON. Fields, units and provenance are included.</p></div>' +
    '<div class="tiles">' + [['Mode', mode === 'fit' ? 'Model fit' : 'Evidence table'], ['Rows', String(table.rows.length)], ['Rubric', c.rubric], ['Revision', (c.catalog.revision || '').slice(0, 12)]].map(([label, value]) => '<div class="tile"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>').join('') + '</div>' +
    '<div class="row"><button class="btn primary" type="button" id="export-data-csv">Download CSV</button><button class="btn" type="button" id="export-data-json">Download JSON</button><button class="btn" type="button" id="export-data-share">Copy export link</button></div>' +
    '<p class="muted export-status" role="status" id="export-status">' + esc(filterSummary) + ' · ' + table.rows.length + ' rows</p>' +
    (mode === 'fit' && table.meta.fit ? '<section class="panel"><h2>Applied fit</h2><p class="mono">' + esc(table.meta.fit.formula) + '</p><p>' + esc(table.meta.fit.note) + '</p>' + (table.meta.fit.excluded.length ? '<p>' + table.meta.fit.excluded.length + ' excluded runs are listed in the JSON and CSV export.</p>' : '<p>No runs were excluded by these filters.</p>') + '</section>' : '') +
    '<div class="export-table-wrap"><div class="scroll" tabindex="0" role="region" aria-label="Export preview"><table><thead><tr>' + table.columns.map(column => '<th scope="col">' + esc(column) + '</th>').join('') + '</tr></thead><tbody>' + preview.map(row => '<tr>' + table.columns.map(column => '<td>' + esc(row[column] ?? '') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></div>' +
    cards +
    '<p class="muted">Showing the first ' + preview.length + ' of ' + table.rows.length + ' rows. The download contains every matching row.</p>';
}

function configureDataExport(q, c, notice) {
  const status = document.getElementById('export-status');
  const table = buildExport(q, c);
  const save = (format) => {
    if (format === 'csv') {
      const text = [table.columns.join(','), ...table.rows.map(row => table.columns.map(column => csvCell(row[column])).join(','))].join('\n');
      downloadFile('benchmark-studio-evidence.csv', text, 'text/csv;charset=utf-8');
    } else {
      downloadFile('benchmark-studio-evidence.json', JSON.stringify(table, null, 2), 'application/json');
    }
    if (status) status.textContent = 'Export ready · ' + table.rows.length + ' rows · ' + new Date().toISOString();
  };
  document.getElementById('export-data-csv')?.addEventListener('click', () => save('csv'));
  document.getElementById('export-data-json')?.addEventListener('click', () => save('json'));
  document.getElementById('export-data-share')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); if (status) status.textContent = 'Export link copied.'; }
    catch { notice('Clipboard access unavailable.'); }
  });
}

function pool(q,c,mode){
  if(mode==='history')return c.histories.map(x=>({key:x.id,name:x.name,note:x.measurements?.length+' observations'}));
  if(mode==='usage')return c.plans.map(x=>({key:x.id,name:x.name,note:x.windows?.length+' usage windows'}));
  const entries=c.entries.filter(e=>!q.get('brief')||e.prompt===q.get('brief'));
  const axis=q.get('axis')||'overall';
  const rows=entries.map(e=>{
    const stats=c.runEvidence(e), score=axis==='personal'?c.score(e):c.publicScore(e,axis);
    return {key:c.runKey(e),name:e.model,image:c.asset(e),score,note:mode==='leaderboard'?(score==null?'Unranked':score+' / 100'):c.brief(e.prompt).title+' · '+c.duration(stats.elapsedMs)+' · '+c.evidenceCost(stats)};
  });
  if(mode==='leaderboard')rows.sort((a,b)=>(b.score??-1)-(a.score??-1));
  return rows;
}
export function renderExport(q,c){
  const mode=q.get('mode')||'design';
  if(mode==='data'||mode==='fit')return renderDataExport(q,c);
  const {esc,opt}=c;
  return '<div class="intro"><h1>Export results</h1><p>Compose a shareable image or a ten-second video from published screenshots and benchmark evidence.</p></div><div class="grid two"><section class="panel"><h2>Composition</h2><div class="fields"><label class="field">Content<select id="export-mode">'+modeList.map(([id,label])=>opt(id,label,mode)).join('')+'</select></label><label class="field">Format<select id="export-format">'+Object.entries(formats).map(([id,value])=>opt(id,value[2],q.get('format')||'wide')).join('')+'</select></label></div><label class="field">Find a result<input type="search" id="export-search"></label><div class="row"><button class="btn" type="button" id="pick-top">Pick first results</button><button class="btn" id="pick-clear" type="button">Clear selection</button></div><fieldset id="export-options"><legend>Included results</legend></fieldset></section><section class="panel"><h2>Preview</h2><canvas id="export-canvas" aria-label="Export composition"></canvas><div class="row"><button class="btn primary" type="button" id="export-image">Download PNG</button><button class="btn" type="button" id="export-video">Record video</button><button class="btn" type="button" id="export-share">Copy link</button></div><p id="export-status" role="status"></p></section></div>';
}
function wrapped(ctx,message,x,y,width,maxLines=2,step=28){
  const lines=[];
  for(const word of String(message).split(/\s+/)){
    if(!lines.length||ctx.measureText(lines.at(-1)+' '+word).width>width)lines.push(word);
    else lines[lines.length-1]+=' '+word;
  }
  for(const [i,line] of lines.slice(0,maxLines).entries()){
    let safe=line;
    while(safe.length&&ctx.measureText(safe+(safe===line?'':'…')).width>width)safe=safe.slice(0,-1);
    ctx.fillText(safe+(safe===line&&!(i===maxLines-1&&lines.length>maxLines)?'':'…'),x,y+i*step);
  }
}
export function configureExport(q,c,notice){
  const mode=q.get('mode')||'design';
  if(mode==='data'||mode==='fit'){configureDataExport(q,c,notice);return;}
  const $=id=>document.getElementById(id), form=$('export-canvas');
  if(!form)return;
  const {esc}=c, type=$('export-mode'), fmt=$('export-format'), search=$('export-search'), list=$('export-options'), status=$('export-status');
  const images=new Map();
  const requested=q.getAll('runs').map(id=>type.value==='design'||type.value==='leaderboard' ? c.entryBy(id)?.id : id);
  let items=pool(q,c,type.value), keys=[...new Set(requested)].filter(id=>items.some(i=>i.key===id)).slice(0,6);
  let recording=false;
  if(!q.has('runs')) keys=items.slice(0,3).map(i=>i.key);
  function draw(progress=1){
    const [W,H]=formats[fmt.value]||formats.wide;
    if(form.width!==W||form.height!==H){form.width=W;form.height=H;}
    const ctx=form.getContext('2d');ctx.fillStyle='#20201e';ctx.fillRect(0,0,W,H);
    ctx.fillStyle='#ff927d';ctx.font='600 23px system-ui';ctx.fillText('Benchmark Studio',38,49);
    ctx.fillStyle='#f7f6f2';ctx.font='650 43px system-ui';ctx.fillText(modeList.find(([id])=>id===type.value)?.[1]||'Results',38,105);
    const chosen=keys.map(id=>items.find(i=>i.key===id)).filter(Boolean);
    if(!chosen.length){ctx.fillStyle='#d5d1c8';ctx.font='24px system-ui';ctx.fillText('Select results to include',38,168);return;}
    const cols=type.value==='design'?(W>1000?Math.min(3,chosen.length):Math.min(2,chosen.length)):1;
    const rows=Math.ceil(chosen.length/cols), pad=38, gap=12, tw=(W-2*pad-gap*(cols-1))/cols, th=Math.min(type.value==='design'?430:120,(H-165-gap*(rows-1))/rows);
    chosen.forEach((item,i)=>{
      const x=pad+(i%cols)*(tw+gap),y=138+Math.floor(i/cols)*(th+gap);
      ctx.globalAlpha=Math.max(.05,Math.min(1,progress*5-i*.23));
      ctx.fillStyle='#383631';ctx.fillRect(x,y,tw,th);
      const picture=images.get(item.image);
      const mediaHeight=type.value==='design'?Math.max(0,th-80):0;
      if(picture&&mediaHeight>0){
        ctx.save();ctx.beginPath();ctx.rect(x,y,tw,mediaHeight);ctx.clip();
        const scale=Math.max(tw/picture.naturalWidth,mediaHeight/picture.naturalHeight);
        const w=picture.naturalWidth*scale,h=picture.naturalHeight*scale;
        ctx.drawImage(picture,x+(tw-w)/2,y+(mediaHeight-h)/2,w,h);ctx.restore();
      }
      ctx.fillStyle='#f7f6f2';ctx.font='600 23px system-ui';wrapped(ctx,item.name,x+15,y+mediaHeight+28,tw-30,1);
      ctx.fillStyle='#d5d1c8';ctx.font='17px system-ui';wrapped(ctx,item.note,x+15,y+mediaHeight+54,tw-30,1);
      if(type.value==='leaderboard'&&item.score!=null){ctx.fillStyle='#ff927d';ctx.fillRect(x+15,y+th-7,(tw-30)*item.score/100*Math.min(1,progress*2),3);}
    });
    ctx.globalAlpha=1;
  }
  function refresh(){
    const term=search.value.toLowerCase();
    list.innerHTML='<legend>'+keys.length+' of 6 selected</legend>'+items.filter(i=>i.name.toLowerCase().includes(term)).map(i=>'<label class="export-option"><input type="checkbox" value="'+esc(i.key)+'" '+(keys.includes(i.key)?'checked':'')+'>'+esc(i.name)+'</label>').join('');
    keys.map(id=>items.find(i=>i.key===id)?.image).filter(Boolean).forEach(url=>{
      if(images.has(url))return;images.set(url,null);
      const image=new Image();image.crossOrigin='anonymous';image.onload=()=>{images.set(url,image);if(!recording)draw();};image.src=url;
    });draw();
  }
  type.addEventListener('change',()=>{items=pool(q,c,type.value);keys=items.slice(0,3).map(i=>i.key);refresh();});
  fmt.addEventListener('change',()=>draw()); search.addEventListener('input',refresh);
  $('pick-top').onclick=()=>{keys=items.slice(0,6).map(i=>i.key);refresh();};
  $('pick-clear').onclick=()=>{keys=[];refresh();};
  list.addEventListener('change',event=>{
    const id=event.target.value;if(!id)return;
    if(event.target.checked&&keys.length>=6){event.target.checked=false;return notice('Select up to six results.');}
    keys=event.target.checked?[...keys,id]:keys.filter(key=>key!==id);refresh();
    [...list.querySelectorAll('input')].find(input=>input.value===id)?.focus();
  });
  function save(blob,ext){if(!blob)return notice('Export unavailable.');const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='benchmark-studio-'+type.value+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
  $('export-image').onclick=()=>{if(keys.length)form.toBlob(blob=>save(blob,'png'));else notice('Select a result first.');};
  $('export-share').onclick=async()=>{
    const p=new URLSearchParams(q);p.delete('runs');p.set('mode',type.value);p.set('format',fmt.value);keys.forEach(k=>p.append('runs',k));
    try{await navigator.clipboard.writeText(new URL('#/export?'+p,location.href).href);notice('Export settings link copied.');}catch{notice('Clipboard access unavailable.');}
  };
  $('export-video').onclick=()=>{
    if(recording||!keys.length)return notice('Select a result first.');
    if(typeof MediaRecorder==='undefined'||!form.captureStream)return notice('Video recording is unsupported by this browser. PNG is available.');
    const mime=['video/mp4','video/webm;codecs=vp9','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
    if(!mime)return notice('This browser has no supported video encoder.');
    let stream, recorder;
    try{stream=form.captureStream(30);recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});}
    catch{stream?.getTracks().forEach(track=>track.stop());return notice('Video encoder could not start. PNG is available.');}
    let chunks=[], failed=false, time;
    const buttons=[...document.querySelectorAll('#export-mode,#export-format,#export-search,#pick-top,#pick-clear,#export-image,#export-video,#export-share,#export-options')];
    const cleanup=()=>{clearInterval(time);stream.getTracks().forEach(t=>t.stop());recording=false;buttons.forEach(b=>{b.disabled=false;});};
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onerror=()=>{failed=true;cleanup();status.textContent='Recording failed. PNG is available.';};
    recorder.onstop=()=>{cleanup();if(failed||!form.isConnected)return;save(new Blob(chunks,{type:mime}),mime==='video/mp4'?'mp4':'webm');status.textContent='Video ready.';draw();};
    try{draw(0);recorder.start();}catch{cleanup();return notice('Video encoder could not start. PNG is available.');}
    recording=true;buttons.forEach(b=>{b.disabled=true;});
    const start=performance.now();
    time=setInterval(()=>{const p=(performance.now()-start)/10000;if(!form.isConnected||p>=1){if(recorder.state!=='inactive')recorder.stop();return;}draw(p);status.textContent='Recording '+Math.ceil(p*100)+'%';},33);
  };
  refresh();
}
