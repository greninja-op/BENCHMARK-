import { preservePublishedEntries, refreshPublishedCatalog, providers, promptName } from './catalog.js';
import { fetchPreviewIndex, withHostedPreviews } from './hosted-previews.js';
import { icon } from './icons.js';
import { loadFrame } from './preview-frame.js';
import { axes, cred, slug, runKey, resolveRun, runEvidence, publicScore, ranks, aggregate, labelStatus, numberOrNull, numerical, duration, money, quoteCost, isoDate } from './data.js';
import { coverage, cohorts, cohortKey, cohortSummary, captureState, previewState, hasUsage, hasCaptures, qualificationState, rubric, rubricVersions } from './evidence-model.js';
import { evaluateFit } from './fit.js';
import { eligibility } from './rubric.js';
import { scatterChart } from './charts.js';
import { dashboardView, runsView, evaluationView, cohortsView } from './views.js';
import { closeControls, enhanceControls } from './controls.js';
const $ = selector => document.querySelector(selector);
const esc = value => String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const map = (items, fn) => items.map(fn).join('');
const enc = encodeURIComponent;
const href = (page,id='',params={}) => '#/'+page+(id?'/'+enc(id):'')+(Object.keys(params).length?'?'+new URLSearchParams(params):'');
const pill = (s,kind='') => '<span class="badge '+kind+'">'+esc(s)+'</span>';
const opt = (value,label,on) => '<option value="'+esc(value)+'" '+(value===on?'selected':'')+'>'+esc(label)+'</option>';
const btn = (text,action,kind='',id='') => '<button class="btn '+kind+'" type="button" data-action="'+action+'" data-id="'+esc(id)+'">'+esc(text)+'</button>';
const link = (text,url,kind='') => '<a class="btn '+kind+'" href="'+esc(url)+'">'+esc(text)+'</a>';
const external = (text,url) => url && !['github.com','api.github.com','raw.githubusercontent.com','cdn.jsdelivr.net'].includes(new URL(url,location.href).hostname)?'<a class="btn ghost" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(text)+'</a>':'';
const intro = (title,description='') => '<div class="page-intro"><div><h1>'+esc(title)+'</h1>'+(description?'<p>'+esc(description)+'</p>':'')+'</div></div>';
const head = (title, description='',action='') => '<div class="section-heading"><div><h2>'+esc(title)+'</h2>'+(description?'<p>'+esc(description)+'</p>':'')+'</div>'+action+'</div>';
const notice = message => '<div class="notice"><p>'+esc(message)+'</p></div>';
const group = (title, body) => '<section class="panel"><h2>'+esc(title)+'</h2>'+body+'</section>';
const tiles = values => '<div class="tiles">'+map(values,([title,value])=>'<div class="tile"><span>'+esc(title)+'</span><strong>'+esc(value)+'</strong></div>')+'</div>';
const table = (columns,rows,empty='No results.',stack=true) => rows.length?'<div class="scroll'+(stack?' responsive-table':'')+'" tabindex="0" role="region" aria-label="'+esc(columns.join(', '))+'"><table><thead><tr>'+map(columns,(c,index)=>'<th scope="col">'+esc(c)+'</th>')+'</tr></thead><tbody>'+map(rows,r=>'<tr>'+map(r,(c,index)=>'<td data-label="'+esc(columns[index]||'')+'">'+(c!==''&&c!=null?'<div class="cell-value">'+c+'</div>':'')+'</td>')+'</tr>')+'</tbody></table></div>':notice(empty);
const size = '[data-size]';
const json = url => fetch(url).then(r=>{ if(!r.ok) throw Error('Could not read '+url); return r.json(); });
const safe = input => {
  if(typeof input!=='string'||!input.trim()) return '';
  try {const url=new URL(input,location.href); return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}
};
function read(name,fallback,legacy=false){
  try{return JSON.parse(localStorage.getItem((legacy?'benchmark-studio/':'studio-v2/')+name))??fallback;}catch{return fallback;}
}
function persist(name,value){
  try{localStorage.setItem('studio-v2/'+name,JSON.stringify(value));}catch{}
}
const [original, content] = await Promise.all([json('/benchmarks.json'),json('/evidence.json')]).catch(error=>{
  $('#content').innerHTML=notice(error.message); throw error;
});
const currentImages = entry => [entry.screenshot, ...(entry.screenshotAlternates || []), entry.still].map(safe).filter(Boolean);
const asset = entry => currentImages(entry)[0] || '';
const provider = entry => entry.providerName||providers[entry.provider]?.[0]||'Other';
const modelKey = entry => entry.modelKey||slug(entry.model);
const renderRunLink = entry => '<a class="text-link" href="'+href('run',runKey(entry))+'">'+esc(entry.model)+'</a>';
const modelLink = entry => '<a class="text-link" href="'+href('models',modelKey(entry))+'">'+esc(entry.model)+'</a>';
const isPublishedSource = data => typeof data?.repo === 'string' &&
  data.repo.toLowerCase() === original.repo.toLowerCase() && data.branch === original.branch;
const publishedCatalogKey = 'published-catalog-v5';
const savedPublished = read(publishedCatalogKey,null);
const savedIsNewer = Date.parse(savedPublished?.observedAt) > Date.parse(original.observedAt);
let published = savedIsNewer && isPublishedSource(savedPublished) && Array.isArray(savedPublished.entries)
  ? preservePublishedEntries(savedPublished, original) : original;
const savedPreviewIndex = read('hosted-preview-index',null);
let previewIndex = savedPreviewIndex?.revision === published.snapshot?.previewRevision ? savedPreviewIndex : null;
let catalog = withHostedPreviews(published,previewIndex);
const savedSync = read('last-sync',null);
const sync = {
  state: 'snapshot',
  lastSuccess: savedSync?.lastSuccess || published.snapshot?.observedAt || published.observedAt || null,
  lastAttempt: savedSync?.lastAttempt || null,
  message: '',
  previewRevision: published.snapshot?.previewRevision || previewIndex?.revision || ''
};
let selected = [], filter={search:'',vendor:'',sort:'model',layout:read('layout',read('list',true,true)?'list':'grid')}, current='', phone=false;
let toastTimer;
const loaded = new Set();
const theme = matchMedia('(prefers-color-scheme:light)');
let themePreference=read('appearance','light');
function updateThemeButton(){
  const button = $('#theme-toggle');
  if(!button)return;
  const dark = document.documentElement.dataset.theme === 'dark';
  button.setAttribute('aria-pressed',String(dark));
  button.innerHTML = icon(dark?'sun':'moon');
}
function applyTheme(){
  const prefs=themePreference;
  document.documentElement.dataset.theme=prefs==='system'?(theme.matches?'light':'dark'):prefs==='dark'?'dark':'light';
  updateThemeButton();
}
applyTheme(); theme.addEventListener('change',applyTheme);
const catalogRefreshMs = 120_000;
let nextCatalogCheck = 0;
let catalogPending = false;
let renderPending = false;

function renderCatalogUpdate(){
  if(!renderPending || loaded.size || $('#quick-dialog').open || $('#fullscreen-dialog').open || $('#content').contains(document.activeElement) &&
    document.activeElement.matches('input, select, textarea, .control-trigger')) return;
  renderPending = false;
  render(true);
}

async function syncPublishedCatalog(){
  renderCatalogUpdate();
  if(document.hidden || catalogPending || Date.now()<nextCatalogCheck) return;
  catalogPending = true;
  nextCatalogCheck = Date.now()+catalogRefreshMs;
  sync.lastAttempt = new Date().toISOString();
  sync.state = 'loading';
  try{
    const checked = published;
    const [source,hosted] = await Promise.allSettled([refreshPublishedCatalog(checked),fetchPreviewIndex()]);
    let changed = false;
    if(source.status==='fulfilled'){
      sync.lastSuccess = new Date().toISOString();
      sync.state = 'live';
      sync.message = '';
      sync.revision = source.value.revision;
      if(source.value!==checked && published===checked){
        published = preservePublishedEntries(preservePublishedEntries(source.value,original),checked);
        persist(publishedCatalogKey,published);
        changed = true;
      }
    } else {
      sync.state = 'stale';
      const reason = source.reason;
      sync.message = reason?.status===403||reason?.status===429
        ? 'GitHub rate-limited the live check. Counts and captures come from the last verified snapshot.'
        : 'The live source could not be checked. Counts and captures come from the last verified snapshot.';
      if([403,429].includes(reason?.status)){
        nextCatalogCheck = Math.max(Date.now()+300_000,reason.retryAt||0);
      }
    }
    if(hosted.status==='fulfilled' && JSON.stringify(hosted.value)!==JSON.stringify(previewIndex)){
      previewIndex = hosted.value;
      sync.previewRevision = previewIndex.revision;
      persist('hosted-preview-index',previewIndex);
      changed = true;
    } else if(hosted.status==='rejected'){
      sync.previewStale = true;
    }
    persist('last-sync',{lastSuccess:sync.lastSuccess,lastAttempt:sync.lastAttempt,state:sync.state});
    if(!changed) {
      if(['dashboard','home'].includes(route().name)){renderPending=true;renderCatalogUpdate();}
      return;
    }
    catalog = withHostedPreviews(published,previewIndex);
    selected = selected.filter(entryBy);
    renderPending = true;
    renderCatalogUpdate();
  }finally{
    catalogPending = false;
  }
}
function entryBy(id){return resolveRun(catalog.entries,id);}
function brief(id){return catalog.briefs?.[id]||content.briefs?.[id]||{title:promptName(id),summary:'Outputs submitted against a common brief.'};}
function alert(message){
  clearTimeout(toastTimer); $('#toast').textContent=message;
  toastTimer=setTimeout(()=>{$('#toast').textContent='';},3800);
}
function route(){
  try{const raw=location.hash.replace(/^#\/?/,'');const [path,search]=raw.split('?');const [name,id]=path.split('/');
    return {name:({showcase:'gallery',leaderboard:'leaderboard',main:'dashboard',content:'dashboard',home:'dashboard',coverage:'dashboard',overview:'dashboard'}[name]||name||'gallery'),id:decodeURIComponent(id||''),q:new URLSearchParams(search)};
  }catch{return {name:'gallery',id:'',q:new URLSearchParams()};}
}
const workspace=[['gallery','Showcase','grid'],['dashboard','Coverage','gauge'],['runs','Runs','list'],['compare','Compare','compare'],['leaderboard','Leaderboard','chart']];
function nav(active){
  const source=safe('https://github.com/'+original.repo);
  const navLink=([name,title,graphic])=>'<a class="nav-link" href="'+href(name)+'" '+(active===name?'aria-current="page"':'')+'>'+icon(graphic)+esc(title)+'</a>';
  $('#sidebar').innerHTML='<a class="brand" href="#/gallery"><span class="brand-icon">'+icon('logo')+'</span><span>Benchmark <span class="brand-secondary">Studio</span></span></a>'+
    '<nav aria-label="Benchmarks">'+map(workspace,navLink)+'</nav>';
  const title=workspace.find(([name])=>name===active)?.[1]||({method:'Methodology',privacy:'Privacy',models:'Models',evaluation:'Evaluation',cohorts:'Cohorts'}[active]||'Showcase');
  $('#topbar').innerHTML='<div class="breadcrumb"><span>Benchmarks</span>'+icon('chevron-right')+'<strong>'+esc(title)+'</strong></div>'+
    '<div class="topbar-actions"><button class="btn theme-toggle" type="button" id="theme-toggle" aria-label="Dark mode" title="Toggle dark mode" data-action="theme"></button>'+
    '<a class="button small github-top" href="'+esc(source)+'" target="_blank" rel="noopener noreferrer" aria-label="Source repository">'+icon('github')+' Source repository</a></div>';
  updateThemeButton();
}
const groups = () => [...new Set(catalog.entries.map(entry=>entry.prompt))].sort((a,b)=>brief(a).title.localeCompare(brief(b).title));
function findEntries(id){return catalog.entries.filter(entry=>entry.prompt===id);}
const previewable = entry => Boolean(safe(entry.live)||safe(entry.inline)||safe(entry.full));

function thumbnail(entries, title, fit='') {
  const images = [];
  const seen = new Set();
  for (const [urls, previous] of [
    [entries.flatMap(entry=>[...currentImages(entry)]), false],
    [entries.map(entry=>safe(entry.previousScreenshot)), true]
  ]) {
    for (const url of urls) {
      if (!url || seen.has(url)) continue;
      seen.add(url);
      images.push({url,previous});
    }
  }
  const [first,...alternates] = images;
  return '<span class="run-thumbnail '+fit+(first?.previous?' is-previous':'')+(first?'':' is-pending')+'">'+
    (first?'<img src="'+esc(first.url)+'" data-thumbnail-alternates="'+esc(JSON.stringify(alternates))+'" loading="lazy" alt="'+
      esc(title+(first.previous?' (previous revision)':''))+'" data-thumbnail-label="'+esc(title)+'">':'')+
    '<span class="thumbnail-status">Previous screenshot</span>'+
    '<span class="thumbnail-placeholder">'+icon('desktop')+'<span>Screenshot pending</span></span></span>';
}

document.addEventListener('error',event=>{
  const image=event.target;
  if (!(image instanceof HTMLImageElement) || image.dataset.thumbnailAlternates===undefined) return;
  const frame=image.closest('.run-thumbnail');
  const candidates=JSON.parse(image.dataset.thumbnailAlternates);
  const next=candidates.shift();
  if (!next) {
    image.hidden=true;
    frame.classList.remove('is-previous');
    frame.classList.add('is-pending');
    return;
  }
  image.dataset.thumbnailAlternates=JSON.stringify(candidates);
  frame.classList.toggle('is-previous',next.previous);
  image.alt=image.dataset.thumbnailLabel+(next.previous?' (previous revision)':'');
  image.src=next.url;
},true);

function cover(entry,title=''){
  return thumbnail([entry],title||entry.model+' website screenshot');
}
function home(){
  return gallery('',new URLSearchParams());
}
function filterEntries(entries){
  return entries.filter(e=>(!filter.vendor||e.provider===filter.vendor)&&(!filter.search||[e.model,provider(e),runEvidence(e).apiId||''].join(' ').toLowerCase().includes(filter.search.toLowerCase().trim()))).sort((a,b)=>{
    const ea=runEvidence(a),eb=runEvidence(b);
    if(filter.sort==='score') return (publicScore(b)??-1)-(publicScore(a)??-1);
    if(filter.sort==='time') return (ea.elapsedMs??Infinity)-(eb.elapsedMs??Infinity)||a.model.localeCompare(b.model);
    if(filter.sort==='cost') return (ea.cost?.currency==='USD'?ea.cost.amount:Infinity)-(eb.cost?.currency==='USD'?eb.cost.amount:Infinity)||a.model.localeCompare(b.model);
    return a.model.localeCompare(b.model,undefined,{numeric:true});
  });
}
function searchField(id,placeholder='Search models or providers'){
  return '<div class="search">'+icon('search')+'<input id="'+id+'" type="search" aria-label="'+placeholder+'" placeholder="'+placeholder+'" value="'+esc(filter.search)+'"></div>';
}
function providerOptions(entries,active){
  const options=[...new Map(entries.map(e=>[e.provider,provider(e)]))].sort((a,b)=>a[1].localeCompare(b[1]));
  return opt('','All providers',active)+map(options,([id,label])=>opt(id,label,active));
}
function toolbar(entries, showLayout){
  return '<div class="toolbar">'+searchField('search')+'<select id="vendor" aria-label="Provider">'+providerOptions(entries,filter.vendor)+'</select>'+
    '<select id="sort" aria-label="Sort runs">'+map([['model','Model name'],['score','Published score'],['time','Generation time'],['cost','Recorded USD cost']],([id,label])=>opt(id,label,filter.sort))+'</select>'+
    (showLayout?'<div class="segment" aria-label="Gallery layout">'+map(['grid','list'],mode=>'<button type="button" data-action="layout" data-id="'+mode+'" aria-label="'+(mode==='grid'?'Grid layout':'List layout')+'" aria-pressed="'+(filter.layout===mode)+'">'+icon(mode)+'</button>')+'</div>':'')+'</div>';
}
const statePill = e => pill(labelStatus(e.status),e.status==='qualified'?'good':/failed|disqualified/.test(e.status)?'bad':'');
const evidenceCost = e => e.cost&&e.cost.currency ? money(e.cost.amount,e.cost.currency) : 'Not recorded';
const usageSummary = e => {
  if(!e.usage) return 'Not recorded';
  if(e.usage.total!=null) return numerical(e.usage.total);
  if(e.usage.input!=null||e.usage.output!=null) return numerical(e.usage.input)+' in / '+numerical(e.usage.output)+' out';
  return 'Published (total withheld)';
};
const runtimeSummary = e => {
  const runtime=e.runtime||{}, parts=[];
  if(runtime.workspaceElapsedMs!=null)parts.push('workspace '+duration(runtime.workspaceElapsedMs));
  if(runtime.browserQaElapsedMs!=null)parts.push('browser QA '+duration(runtime.browserQaElapsedMs));
  return parts.join(' · ')||'Not recorded';
};
const previewPill = entry => {const state=previewState(entry);return pill(state==='available'?'preview':state,state==='ready'?'good':state==='review'||state==='failed'?'bad':'');};
function modelIdentity(entry,url=href('run',runKey(entry))){
  const logo=safe(entry.logo)||(providers[entry.provider]?.[1]?'/studio-assets/providers/'+providers[entry.provider][1]+'.svg':'');
  return '<div class="card-title"><span class="provider-icon"><span aria-hidden="true">'+esc(provider(entry).slice(0,2).toUpperCase())+'</span>'+(logo?'<img src="'+esc(logo)+'" alt="" width="18" height="18">':'')+'</span><div class="model-text"><strong><a href="'+url+'">'+esc(entry.model)+'</a></strong><p>'+esc(provider(entry))+'</p></div></div>';
}
function meter(value,label){
  return '<meter min="0" max="100" value="'+(value??0)+'" aria-label="'+esc(label)+'"></meter>';
}
function scoreline(value,label='Rating',fallback='Unrated'){
  return '<div class="card-rating"><div class="score-line"><span>'+label+'</span><strong>'+esc(value??fallback)+'</strong></div>'+meter(value,value==null?fallback:label+' '+value+' out of 100')+'</div>';
}
function runCard(entry){
  const id=runKey(entry), live=previewable(entry), on=selected.includes(id), e=runEvidence(entry);
  const badges=[pill(previewState(entry),previewState(entry)==='ready'?'good':previewState(entry)==='review'?'bad':''),hasCaptures(entry)?'':pill('capture missing'),hasUsage(entry)?(e.usageSemantics==='verified'?pill('usage verified','good'):pill('usage caveat')):''].filter(Boolean).join(' ');
  return '<article class="card"><div class="browser-window"><button class="card-image" type="button" data-action="quick-preview" data-id="'+esc(id)+'" aria-label="'+esc('Preview '+entry.model)+'">'+cover(entry)+'</button></div>'+
    '<div class="card-body"><div class="entry-header">'+modelIdentity(entry)+'<button class="select-entry" type="button" data-action="select" data-id="'+esc(id)+'" aria-pressed="'+on+'" aria-label="'+esc((on?'Remove ':'Compare ')+entry.model)+'">'+icon(on?'check':'plus')+'</button></div>'+
    '<div class="card-badges">'+badges+'</div>'+'<div class="card-actions">'+btn(live?'Preview':'Details','quick-preview','',id)+'</div></div></article>';
}
function activeBrief(id){return id||groups()[0];}
function visibleRows(id){
  const entries=filterEntries(findEntries(id));
  const count=$('#result-count');
  if(count)count.textContent=entries.length+' of '+findEntries(id).length+' submissions';
  if(route().q.get('tab')==='results') return table(['Model','Preview','Capture','Qualification','Published score','Tokens','Elapsed','Actual cost','Estimated API price'],entries.map(entry=>{
    const e=runEvidence(entry), capture=captureState(entry);
    const metrics=runMetrics(entry,e), summary=runMetricSummary(e,metrics);
    return [renderRunLink(entry),previewPill(entry),esc(capture),statePill(e),esc(numerical(publicScore(entry))),esc(summary.usage),esc(summary.elapsed),esc(evidenceCost(e)),esc(summary.price)];
  }));
  return entries.length?'<div class="gallery '+(filter.layout==='list'?'list':'')+'">'+map(entries,runCard)+'</div>':notice('No matching runs.');
}
function gallery(id,q){
  id=activeBrief(id);
  if(!id)return intro('Website benchmarks','Explore how different models respond to the same website brief.');
  if(!groups().includes(id))return missing('Benchmark');
  const info=brief(id), entries=findEntries(id), tab=q.get('tab')||'gallery';
  const art=id==='airpods max'&&catalog.repo.toLowerCase()===original.repo.toLowerCase()
    ? [{screenshot:'/studio-assets/original-hero.jpg'},...entries.slice(0,5)] : entries.filter(asset).slice(0,5);
  if (!art.length) art.push(...entries.slice(0,5));
  const metric=(key,value,label)=>'<span>'+icon(key)+value+' '+label+'</span>';
  const hero='<section class="hero"><div class="hero-copy"><p class="eyebrow">Benchmark brief</p><h2>'+esc(info.title)+'</h2><p>'+esc(info.summary)+'</p><div class="hero-meta">'+metric('layers',entries.length,'submissions')+metric('play',entries.filter(entry=>['ready','available'].includes(previewState(entry))).length,'previews')+metric('grid',new Set(entries.map(provider)).size,'providers')+metric('desktop',entries.filter(hasCaptures).length,'captures')+'</div></div><div class="hero-media">'+thumbnail(art,info.title+' website preview')+'</div></section>';
  const switcher=groups().length>1?'<select id="brief-select" aria-label="Select benchmark">'+map(groups(),key=>opt(key,brief(key).title,id))+'</select>':'';
  const actions='<div class="tabs" aria-label="Benchmark views">'+map([['gallery','Gallery'],['results','Results'],['prompt','Prompt']],([value,label])=>'<a class="tab" '+(tab===value?'aria-current="page"':'')+' href="'+href('gallery',id,{tab:value})+'">'+label+'</a>')+link('Evidence',href('runs','',{task:id}))+'</div>';
  return intro('Website benchmarks','Explore how different models respond to the same website brief.')+switcher+hero+
    '<div class="section-heading"><div><h2>'+(tab==='prompt'?'Benchmark prompt':tab==='results'?'Published results':'Submissions')+'</h2>'+(tab==='gallery'?'<p>Open a preview or select up to three runs to compare.</p>':'')+'</div><span class="count" id="result-count" aria-live="polite">'+(tab==='prompt'?'':entries.length+' of '+entries.length+' submissions')+'</span></div>'+
    '<div class="gallery-controls">'+(tab==='prompt'?'':toolbar(entries,tab==='gallery'))+actions+'</div>'+
    (tab==='prompt'?promptPanel(id,info):'<div id="results">'+visibleRows(id)+'</div>');
}
function promptPanel(id,info){
  return '<div class="stack">'+tiles([['Revision',info.revision||'Not recorded'],['Source',info.provenance||'Brief summary only']])+group('Prompt text',(info.prompt?'<pre class="prompt">'+esc(info.prompt)+'</pre><div class="row">'+btn('Copy prompt','copy-prompt','',id)+'</div>':notice('No full prompt is attached.')))+(Array.isArray(info.criteria)?group('Acceptance criteria','<ul>'+map(info.criteria,item=>'<li>'+esc(item)+'</li>')+'</ul>'):'')+'</div>';
}
function previewFrame(entry, compact=false){
  const inline=safe(entry.inline), direct=safe(entry.live)||(!inline?safe(entry.full):'');
  return '<iframe class="frame '+(compact?'phone':'')+'" title="'+esc(entry.model+' website preview')+'" sandbox="allow-scripts" referrerpolicy="no-referrer" '+
    (direct?'src="'+esc(direct)+'"':'data-inline="'+esc(inline)+'" data-poster="'+esc(asset(entry))+'"')+'></iframe>';
}
function preview(entry,id,small=false,running=loaded.has(id)){
  const available=previewable(entry);
  const status=available
    ? entry.buildStatus==='review' && !entry.inline ? 'The preview built, but browser verification found an issue.' : ''
    : entry.buildStatus==='failed' ? 'This submission’s static preview could not be built.' :
      'The automatic preview for this revision is pending.';
  const previous=entry.previousScreenshot&&!entry.screenshot&&!entry.still?'Showing a capture from revision '+esc((entry.previousScreenshotRevision||'').slice(0,12)||'not recorded')+'. It is labelled as a previous revision and is not treated as current evidence.':'';
  const poster=thumbnail([entry],entry.model+' screenshot','thumbnail-fit');
  const controls=running?btn('Stop preview','stop-preview','',id)+(!small?btn('Reload preview','reload','',id):''):
    available?btn('Run preview','run-preview','primary',id):'';
  return '<div class="preview-shell">'+(running?previewFrame(entry,phone&&!small):poster)+'</div>'+
    (!running?((status?notice(status):'')+(previous?notice(previous):'')):'')+
    '<div class="row">'+controls+(available || currentImages(entry).length || entry.previousScreenshot?btn('Open fullscreen','fullscreen','',id):'')+'</div>';
}
const recordedCount = value => Number.isSafeInteger(value) && value >= 0;
const validRange = range => recordedCount(range?.min) && recordedCount(range?.max) && range.min <= range.max;
const formatRange = (range, format) => range.min === range.max ? format(range.min) : format(range.min)+'–'+format(range.max);
const exactRange = value => recordedCount(value) ? {min:value,max:value} : null;

function runMetrics(entry, evidence) {
  const estimates = entry.publisher?.rawEvidence?.estimates ?? evidence.estimates;
  const tokens = estimates?.tokens;
  const tokenMethod = tokens?.method ?? estimates?.method;
  const timeline = estimates?.timeline;
  const promptTokens = exactRange(tokens?.inputTokens) ?? tokens?.prompt;
  const authoredTokens = exactRange(tokens?.outputTokens) ?? tokens?.finalAuthoredFiles;
  const totalTokens = exactRange(tokens?.totalTokens);
  const wallTimeScope = typeof timeline?.scope === 'string' ? timeline.scope : '';
  const tokenRows = [
    ['Archived prompt tokens', promptTokens],
    ['Final authored file tokens', authoredTokens],
    ['Total artifact tokens', totalTokens]
  ].filter(([,range])=>validRange(range));
  const timeRows = [
    ['Reference extraction to first desktop capture', timeline?.observedToInitialCaptureMs],
    ['Reference extraction to production browser check', timeline?.observedToProductionCheckMs]
  ].filter(([,ms])=>recordedCount(ms));
  const spec = content.models?.[modelKey(entry)];
  const model = evidence.resolvedModel || entry.resolvedModel || evidence.apiId;
  const rateSource = spec?.sources?.find(([label])=>label==='API pricing')?.[1];
  const rates = rateSource && model && model === spec.apiId ? spec.rates : null;
  const usage = evidence.usage;
  let price = 'Unavailable';
  let artifactPrice = false;
  let priceDetail = 'Requires matching published API rates and usable token counts.';

  if (rates && usage) {
    const quote = evidence.usageSemantics === 'verified' && recordedCount(usage.cached) &&
      (usage.cacheWrite == null || usage.cacheWrite === 0) ? quoteCost(usage,rates) : null;
    if (quote != null) {
      price = money(quote);
      priceDetail = 'Standard API text rates applied to recorded input, cache-read, and output tokens. Cache-write fees and other charges are excluded.';
    } else {
      priceDetail = 'Recorded counters or cache charges could not be priced reliably at the available rates.';
    }
  } else if (rates && validRange(promptTokens) && validRange(authoredTokens)) {
    const range = {
      min: quoteCost({input:promptTokens.min,output:authoredTokens.min,cached:0},rates),
      max: quoteCost({input:promptTokens.max,output:authoredTokens.max,cached:0},rates)
    };
    if (range.min != null && range.max != null) {
      price = formatRange(range,value=>money(value,'USD',{maximumFractionDigits:2}));
      artifactPrice = true;
      priceDetail = 'Artifact-only API estimate. Uses Standard short-context rates with the archived prompt as uncached input and the final files as output. Excludes other requests, hidden reasoning, tool traffic, and fees.';
    }
  }
  return {tokenMethod,timeline,tokenRows,totalTokens,timeRows,wallTimeScope,price,priceDetail,artifactPrice,rateSource:rates ? rateSource : ''};
}

function runMetricSummary(evidence, metrics) {
  const artifactUsage = metrics.totalTokens ? formatRange(metrics.totalTokens,numerical)+' (artifact estimate)' :
    metrics.tokenRows.map(([label,range])=>formatRange(range,numerical)+' '+(label.startsWith('Archived')?'prompt':'authored')+' (estimate)').join(' / ');
  const usage = evidence.usage ? usageSummary(evidence) : artifactUsage || 'Not recorded';
  const elapsed = evidence.elapsedMs == null
    ? (metrics.timeRows.length ? duration(metrics.timeRows.at(-1)[1])+' observed (last checkpoint)' : runtimeSummary(evidence))
    : duration(evidence.elapsedMs)+(metrics.wallTimeScope?' (wall time)':'');
  return {usage,elapsed,price:metrics.price+(metrics.artifactPrice?' (artifacts)':'')};
}

function run(routeId){
  const entry=entryBy(routeId);if(!entry)return missing('Run');
  const id=runKey(entry);
  const e=runEvidence(entry), info=brief(entry.prompt), related=findEntries(entry.prompt), i=related.indexOf(entry), cost=evidenceCost(e);
  const metrics=runMetrics(entry,e);
  const previous=related[i-1],next=related[i+1]; const technical = entry.technical;
  const effort=e.effort||entry.model.match(/\((XHigh|Max|High|Medium|Low)\)/i)?.[1]||'Not recorded';
  const harness=e.harness||entry.model.match(/\b(AI Studio|AGY|Kiro|Qoder Stealth)$/i)?.[1]||'Not recorded';
  const capture=captureState(entry), eligibilityInfo=eligibility(entry);
  const publishedRuntime = entry.publisher?.rawEvidence?.runtime;
  const runtimeNote = typeof publishedRuntime === 'string' ? publishedRuntime : e.runtime?.usageSource;
  const usageEvidence = /^https:\/\//i.test(e.source) ? e.source : entry.report;
  const sourceLabel={ 'publisher-manifest':'Publisher manifest', 'legacy-evidence':'Legacy nested evidence', derived:'Derived from input + output', publisher:'Publisher' };
  const tokenRows=cred.map(([key,label])=>{
    const value=e.usage?.[key];
    const provenance=key==='total' ? (e.totalSource ? sourceLabel[e.totalSource]||e.totalSource : (e.usage ? 'Withheld until cache semantics are verified' : 'Not published')) : (e.provenance?.[key] ? sourceLabel[e.provenance[key]]||e.provenance[key] : 'Not published');
    return ['<strong>'+esc(label)+'</strong>',key==='total'&&value==null&&e.usage?'Withheld':esc(numerical(value)),esc(provenance)];
  });
  tokenRows.push(...metrics.tokenRows.map(([label,range])=>['<strong>'+esc(label)+'</strong>',esc(formatRange(range,numerical)),'Artifact estimate']));
  const checkRows=Array.isArray(e.checks)&&e.checks.length?table(['Check','Result','Evidence','Notes'],e.checks.map(check=>[esc(check.label||check.id||'Check'),esc(check.result||check.status||'Recorded'),esc(check.evidence||check.artifact||'—'),esc(check.notes||'')])):'';
  return intro(entry.model,info.title+' · '+provider(entry),'Run evidence')+'<div class="row run-actions">'+statePill(e)+previewPill(entry)+link('Back to benchmark',href('gallery',entry.prompt))+link('Model profile',href('models',modelKey(entry)))+btn('Copy run link','copy-url')+btn(selected.includes(id)?'Remove from comparison':'Compare','select','',id)+'</div>'+
    head('Submitted website')+'<div class="panel" id="active-preview">'+preview(entry,id)+'</div>'+
    head('Run metrics')+tiles([[metrics.wallTimeScope?'Run wall time':'Generation elapsed',duration(e.elapsedMs)],['Elapsed source',e.elapsedSource?sourceLabel[e.elapsedSource]||e.elapsedSource:'Not recorded'],['Time to first token',duration(e.ttftMs)],['Attempts',numerical(e.attempts)],['Tool calls',numerical(e.toolCalls)],['Actual run cost',cost],['Estimated API price',metrics.price],['Public score',numerical(publicScore(entry))],...metrics.timeRows.map(([label,ms])=>[label,duration(ms)])])+
    '<p>'+esc(metrics.priceDetail)+'</p>'+external('API pricing',safe(metrics.rateSource))+
    (metrics.timeRows.length&&metrics.timeline?.method?'<p>'+esc(metrics.timeline.method)+'</p>':'')+
    (metrics.wallTimeScope?'<p>'+esc(metrics.wallTimeScope)+'</p>':'')+
    '<div class="grid two">'+
    group('Token consumption',table(['Counter','Value','Source'],tokenRows)+(metrics.tokenRows.length&&metrics.tokenMethod?'<p>'+esc(metrics.tokenMethod)+'</p>':'')+(e.usageCaveat?'<div class="notice"><p>'+esc(e.usageCaveat)+'</p></div>':'')+'<p>Recorded counter categories can overlap. Artifact estimates count the files named above.</p>'+external('Usage evidence',safe(usageEvidence)))+
    group('Run configuration',tiles([['Provider',provider(entry)+(entry.publisher?.providerRaw&&entry.publisher.providerRaw!==entry.provider?' ('+entry.publisher.providerRaw+')':'')],['Configured model',e.configuredModel||entry.configuredModel||'Not recorded'],['Resolved / exact model',e.resolvedModel||entry.resolvedModel||e.apiId||'Not recorded'],['Publisher run ID',entry.runId||'Not recorded'],['Effort',effort],['Harness',harness],['Run date',isoDate(e.date)],['Prompt revision',e.promptRevision||'Not confirmed'],['Rubric revision',e.rubricRevision||'Not recorded'],['Source revision',entry.source?.match(/\/tree\/([a-f0-9]{40})\//)?.[1]?.slice(0,12)||catalog.revision?.slice(0,12)||'Not recorded'],['Artifact revision',entry.sourceRevision?entry.sourceRevision.slice(0,12):'Not recorded'],['Capture state',capture],['Capture provenance',entry.capture?.source==='studio'?'Studio capture · '+entry.capture.viewport+' · '+isoDate(entry.capture.capturedAt):entry.hosted?.screenshotStatus==='available'?'Hosted capture · '+entry.hosted.treeSha.slice(0,12):'Repository or archive capture'],['Browser verified',e.browserVerified?'Yes':'No']])+(e.notes?'<p>'+esc(e.notes)+'</p>':'')+(e.artifactHash?'<p>Artifact checksum '+esc(e.artifactHash)+'</p>':'')+(entry.report?external('Reviewer report',safe(entry.report)):''))+'</div>'+
    head('Runtime and evidence coverage')+'<div class="grid two">'+group('Activity durations',tiles([['Submission workspace time',duration(e.runtime?.workspaceElapsedMs)],['Browser QA time',duration(e.runtime?.browserQaElapsedMs)],['Runtime note',runtimeNote||'Not recorded']])+'<p>Workspace and browser-QA durations are evidence of those activities. They are not model generation latency and are never added to elapsed time.</p>')+
    group('Qualification state',tiles([['Qualification',labelStatus(e.status)],['Public score',numerical(publicScore(entry))],['Publishable evidence',eligibilityInfo.publishable?'Yes':'No'],['Reviewer checks',String(Array.isArray(e.checks)?e.checks.length:0)]])+(eligibilityInfo.blockers.length?'<ul>'+map(eligibilityInfo.blockers,item=>'<li>'+esc(item)+'</li>')+'</ul><p>These are reasons the current record cannot be published as a qualified result. They are not negative scores.</p>':'<p>All recorded publication blockers are cleared.</p>'))+'</div>'+
    (checkRows?head('Reviewer checks')+checkRows:'')+
    (technical?head('Website implementation')+group('Source dependencies',tiles(Object.entries(technical.stack||{}))+external('Pinned package manifest',safe(technical.manifest))):'')+
    head('Prompt and scorecard','Open the benchmark brief and inspect the published evaluation.')+'<div class="grid two">'+group('Benchmark prompt','<p>'+esc(info.summary)+'</p>'+link('Open prompt',href('gallery',entry.prompt,{tab:'prompt'}))+(e.promptText?'<pre class="prompt">'+esc(e.promptText)+'</pre>':''))+
    group('Scorecard',tiles(axes.map(([key,label])=>[label,numerical(publicScore(entry,key))]))+(e.rubricRevision?'<p>Rubric '+esc(e.rubricRevision)+'</p>':'<p>No rubric revision is attached, so no published score can be interpreted.</p>'))+'</div>'+
    head('Other runs')+'<div class="row">'+(previous?link(previous.model,href('run',runKey(previous))):'')+(next?link(next.model,href('run',runKey(next))):'')+'</div>';
}
function compareIds(q){
  return [...new Set((q.has('runs')?q.getAll('runs'):selected).map(entryBy).filter(Boolean).map(runKey))].slice(0,3);
}
function compareHref(ids){const params=new URLSearchParams();ids.forEach(id=>params.append('runs',id));return '#/compare?'+params;}
function compare(q){
  const ids=compareIds(q);
  if(!ids.length)return intro('Compare runs','Select up to three runs from a benchmark gallery.')+link('Browse benchmarks',href('gallery'),'primary');
  const entries=ids.map(entryBy);
  const groups=[...new Set(entries.map(cohortKey))];
  const sameCohort=groups.length===1;
  const fit=sameCohort?evaluateFit(entries,{task:entries[0].prompt}):null;
  const chart=fit&&fit.qualityElapsed.rows.length>=2?'<section class="panel"><h2>Quality versus elapsed</h2>'+scatterChart(fit.qualityElapsed.rows,{x:'elapsedMs',xLabel:'Elapsed',yLabel:'Weighted quality',format:duration,frontier:fit.qualityElapsed.frontier})+'</section>':'';
  return intro('Compare runs','Replay the same brief and inspect the evidence side by side.')+'<div class="toolbar">'+'<label>Viewport <select data-size>'+opt('desktop','Desktop',phone?'phone':'desktop')+opt('phone','Phone',phone?'phone':'desktop')+'</select></label>'+btn('Swap sides','swap','',ids.join('|'))+btn('Reload running previews','reload-all')+btn('Copy comparison link','share-compare','',ids.join('|'))+link('Add runs',href('gallery',entries[0].prompt))+'</div>'+
    (sameCohort?'<div class="notice"><p><strong>Comparable cohort.</strong> '+esc(cohortSummary(groups[0]))+'. Scores are not merged across cohorts.</p></div>':'<div class="notice"><p><strong>Not a single cohort.</strong> These runs differ in prompt revision, rubric, attempt protocol, effort or harness. They are shown together for inspection, but no combined ranking or trade-off chart is produced.</p></div>')+
    '<div class="compare" style="--cols:'+entries.length+'">'+map(entries,entry=>{
    const id=runKey(entry),e=runEvidence(entry);
    const metrics=runMetrics(entry,e), summary=runMetricSummary(e,metrics);
    return '<article class="panel"><div class="row spread"><h2>'+renderRunLink(entry)+'</h2>'+btn('Remove','remove-compare','',id)+'</div><p>'+esc(brief(entry.prompt).title)+' · '+esc(provider(entry))+'</p>'+preview(entry,id,true)+'<div class="row">'+statePill(e)+previewPill(entry)+'</div>'+tiles([['Public score',numerical(publicScore(entry))],['Tokens',summary.usage],['Elapsed',summary.elapsed],['Actual cost',evidenceCost(e)],['Estimated API price',summary.price],['Capture',captureState(entry)],['Attempts',numerical(e.attempts)],['Cohort',cohortSummary(cohortKey(entry))]])+'</article>';
  })+'</div>'+chart;
}
function leaderboardRows(pool,tab,providerFilter,cohortFilter=''){
  const measured=entry=>publicScore(entry,tab);
  const scoped=cohortFilter?pool.filter(entry=>cohortKey(entry)===cohortFilter):pool;
  const models=aggregate(scoped);
  const matches=entry=>(!providerFilter||entry.provider===providerFilter)&&[entry.model,provider(entry)].join(' ').toLowerCase().includes(filter.search.trim().toLowerCase());
  if(tab==='matrix')return table(['Model',...groups().map(id=>brief(id).title),'Qualified / attempted'],aggregate(pool).filter(m=>matches(m.entries[0])).map(m=>[modelLink(m.entries[0]),...groups().map(id=>{
    const matching=m.entries.filter(e=>e.prompt===id);return matching.length?map(matching,e=>'<a href="'+href('run',runKey(e))+'">'+statePill(runEvidence(e))+'</a>'):'Unattempted';
  }),m.entries.filter(e=>runEvidence(e).status==='qualified').length+' / '+m.entries.filter(e=>runEvidence(e).status!=='unattempted').length]));
  if(!cohortFilter)return notice('Scores are ranked only inside a fixed evidence cohort. Choose a cohort above; runs from different prompt revisions, attempt protocols, effort or harness are not merged into one ranking.');
  const winners=models.map(m=>m.entries.reduce((best,e)=>(measured(e)??-1)>(measured(best)??-1)?e:best));
  const ranked=ranks(winners,measured).filter(r=>matches(r.entry));
  if(!ranked.length)return notice('No matching models.');
  return '<div class="leaderboard" role="table" aria-label="Model rankings"><div class="leader-row head" role="row">'+map(['Rank','Model','Score','Review'],label=>'<span role="columnheader">'+label+'</span>')+'</div>'+
    map(ranked,({entry,score:rating,rank})=>'<div class="leader-row" role="row"><span class="rank" role="cell">'+(rank??'–')+'</span><div role="cell">'+modelIdentity(entry,href('models',modelKey(entry)))+'</div><div role="cell">'+scoreline(rating,'','Unranked')+'</div><div role="cell">'+link('View run',href('run',runKey(entry)))+'</div></div>')+'</div>';
}
function leaderboard(id,q){
  const tab=(q.get('axis')==='personal'?'matrix':q.get('axis')||'matrix'), scope=id||(groups().length===1?groups()[0]:''), cohort=q.get('cohort')||'';
  const pool=scope?findEntries(scope):catalog.entries, providerFilter=q.get('provider')||'';
  const tabs=[['matrix','Coverage'],...axes];
  const cohortOptions=scope?cohorts(pool):[];
  return intro('Leaderboard','Published rubric scores are ranked only inside one evidence cohort.')+
    '<div class="section-heading"><div><h2>'+esc(scope?brief(scope).title:'All benchmarks')+'</h2></div></div>'+
    '<div class="toolbar">'+searchField('board-search')+'<select id="board-provider" aria-label="Provider">'+providerOptions(pool,providerFilter)+'</select>'+(groups().length>1?'<select id="scope" aria-label="Benchmark">'+opt('','All benchmarks',scope)+map(groups(),key=>opt(key,brief(key).title,scope))+'</select>':'')+(scope?'<select id="board-cohort" aria-label="Evidence cohort">'+opt('','Choose a cohort',cohort)+map(cohortOptions,group=>opt(group.key,group.label+' · '+group.entries.length+' runs',cohort))+'</select>':'')+'</div>'+
    '<div class="tabs" aria-label="Leaderboard metric">'+map(tabs,([key,label])=>'<a class="tab" '+(key===tab?'aria-current="page"':'')+' href="'+href('leaderboard',scope,{axis:key,...(providerFilter?{provider:providerFilter}:{}),...(cohort?{cohort}:{})})+'">'+label+'</a>')+'</div>'+
    (tab!=='matrix'&&!scope?'<div class="notice"><p>Choose a benchmark and then a cohort before reading a published-score ranking. A cross-task model score is not published.</p></div>':'<div id="board-results">'+leaderboardRows(pool,tab,providerFilter,cohort)+'</div>');
}
function modelDirectory(id){
  const models=aggregate(catalog.entries);
  if(!id) return intro('Model directory','Browse the models and execution variants represented in the benchmark catalog.')+'<div class="toolbar"><input id="model-search" type="search" placeholder="Search models" aria-label="Search models"></div><div id="model-results">'+modelRows(models)+'</div>';
  const model=models.find(m=>m.key===id);if(!model)return missing('Model');
  const first=model.entries[0], e=runEvidence(first);
  const spec=content.models?.[id]||{}, docs=spec.sources||content.providers?.[first.provider]||[];
  const source = ([label,url])=>external(label,safe(url));
  const usage=model.entries.map(runEvidence).filter(e=>e.usage);
  const totals=usage.map(e=>e.usage.total).filter(value=>value!=null);
  return intro(model.model,provider(first)+' · '+model.entries.length+' benchmark runs')+tiles([['Qualified',model.entries.filter(x=>runEvidence(x).status==='qualified').length],['Published telemetry',usage.length+' of '+model.entries.length+' runs'],['Recorded totals',totals.length?numerical(totals.reduce((sum,value)=>sum+value,0)):'Withheld or not published'],['Caveated counters',String(usage.filter(e=>e.usageSemantics!=='verified').length)]])+
    head('Model specifications')+'<div class="grid two">'+group('Identity and limits',tiles([['API model ID',spec.apiId||first.resolvedModel||e.apiId||'Not verified'],['Configured label',first.configuredModel||model.model],['Context window',spec.contextWindow?numerical(spec.contextWindow)+' tokens':'Not verified'],['Max output',spec.maxOutput?numerical(spec.maxOutput)+' tokens':'Not verified'],['Modalities',spec.modalities?.join(', ')||'Not verified'],['Release date',isoDate(spec.releaseDate)],['Knowledge cutoff',spec.knowledgeCutoff||'Not verified'],['Weights',spec.weights||'Not verified'],['Tool support',spec.tools?.join(', ')||'Not verified']])+'<p>'+(spec.notes?esc(spec.notes):'The submitted name is shown as recorded. Version-specific specifications require an exact provider model ID.')+'</p><div class="row">'+map(docs,source)+'</div>')+
    group('API rates',tiles([['Input / 1M',money(spec.rates?.input)],['Cache read / 1M',money(spec.rates?.cached)],['Output / 1M',money(spec.rates?.output)],['Rates checked',isoDate(spec.rates?.date)]])+(Array.isArray(spec.rates?.tiers)?table(['Tier','Input / 1M','Cache read / 1M','Output / 1M'],spec.rates.tiers.map(t=>[esc(t.name),esc(money(t.input)),esc(money(t.cached)),esc(money(t.output))])):''))+
    '</div>'+
    head('Benchmark runs')+table(['Benchmark','Result','Preview','Qualification','Tokens','Elapsed','Actual cost','Estimated API price'],model.entries.map(entry=>{const evidence=runEvidence(entry);const summary=runMetricSummary(evidence,runMetrics(entry,evidence));return ['<a class="text-link" href="'+href('gallery',entry.prompt)+'">'+esc(brief(entry.prompt).title)+'</a>',renderRunLink(entry),previewPill(entry),statePill(evidence),esc(summary.usage),esc(summary.elapsed),esc(evidenceCost(evidence)),esc(summary.price)];}));
}
function modelRows(models){
  return table(['Model','Provider','Runs','Telemetry','Qualification'],models.map(m=>{
    const evidence=m.entries.map(runEvidence), count=evidence.filter(e=>e.usage||e.elapsedMs!=null).length;
    return [modelLink(m.entries[0]),esc(provider(m.entries[0])),String(evidence.length),count+' of '+evidence.length, evidence.filter(e=>e.status==='qualified').length+' / '+evidence.filter(e=>e.status!=='unattempted').length];
  }));
}
function method(){return intro('How we evaluate runs','Every public score must trace to a frozen artifact, a verified brief, a versioned rubric and raw browser evidence.')+
  '<div class="row">'+link('Evaluation and checks',href('evaluation'))+link('Cohorts',href('cohorts'))+'</div>'+
  '<div class="grid two">'+
  group('Evidence states','<p>Discovered, previewable, captured, measured, reviewed and qualified are separate states. A preview can build and still be ungraded. A capture can exist for a previous revision and is labelled as such. A published counter can be present while its cache semantics remain ambiguous.</p><p>Counts on the coverage dashboard use the same predicates as their drill-down pages.</p>')+
  group('Qualification','<p>A run is qualified only after a reviewer verifies that the frozen artifact starts, can be inspected, satisfies the required brief constraints and has raw screenshots of the selected steps. Failed, disqualified, unattempted and ungraded states are displayed separately. No score is inferred from code presence.</p>')+
  group('Cohorts and comparability','<p>A cohort fixes task, prompt revision, rubric revision, input mode, attempt protocol, effort and harness. Multi-attempt or repaired runs form their own cohort. Scores from different cohorts are never merged into a default global rank.</p>')+
  group('Rubric v2','<ul>'+map(axes.slice(1),([key,label])=>'<li>'+esc(label)+' · '+Math.round((rubric.weights[key]||0)*100)+'%</li>')+'</ul><p>'+esc(rubric.note)+'</p><p>Rubric '+esc(rubricVersions.v1.label)+' remains visible for old records but does not qualify new runs.</p>')+
  group('Usage and cost','<p>Use provider or harness exports. Keep input, output, cache-read, cache-write, reasoning and tool categories as reported. Zero is a valid observation. Recorded charges, conditional API-rate estimates and subscription access are separate. A counter with unverified cache semantics keeps its raw value; totals and price estimates are withheld.</p><p>Workspace and browser-QA durations are not generation latency.</p>')+
  group('Browser and sample policy','<p>Review frozen artifacts in the published desktop and phone profiles. Screenshots and interaction steps must come from the same source tree and revision. One measured run supports a descriptive statement. Two comparable runs support a descriptive comparison with the sample size shown. Confidence intervals and “wins” are withheld until the methodology supports them.</p>')+
  group('Source revisions','<p>Screenshots and captures are matched to the submitted revision. Ambiguous old aliases fail closed rather than opening an unrelated run.</p><p>The bundled snapshot is dated and pinned; a failed live check is shown as stale data, not as an empty catalog.</p>')+
  '</div>';}
function missing(type){return intro(type+' unavailable','This item is absent from the active catalog.')+link('Return to benchmarks',href('gallery'),'primary');}
function viewContext(){
  return {
    entries: catalog.entries, catalog, content, sync, previewRevision: sync.previewRevision,
    selected, esc, href, opt, link, external, tiles, table, group, intro, head, notice, pill,
    provider, brief, runKey, entryBy, runEvidence, publicScore, duration, numerical, money, labelStatus, slug,
    coverage, cohorts, captureState, previewState, hasUsage, hasCaptures, qualificationState, cohortKey
  };
}
const pages={
  dashboard:()=>dashboardView(viewContext()),
  gallery:({id,q})=>gallery(id,q),run:({id})=>run(id),leaderboard:({id,q})=>leaderboard(id,q),models:({id})=>modelDirectory(id),compare:({q})=>compare(q),
  runs:({q})=>runsView(viewContext(),q),evaluation:()=>evaluationView(viewContext()),cohorts:()=>cohortsView(viewContext()),
  method:()=>method(),privacy:()=>intro('Privacy','Theme and gallery layout preferences are stored in your browser.')+
    group('External services','<p>Previewing a submission may load external resources used by the original project.</p>')
};
function syncTray(){
  const show=selected.length&&['dashboard','gallery','run','leaderboard','compare'].includes(route().name);
  $('#tray').innerHTML=show?'<div class="row"><strong>'+selected.length+' selected</strong>'+link('Compare',compareHref(selected),'primary')+btn('Clear','clear-selection')+'</div>':'';
}
function renderQuickPreview(entry,running){
  const id=runKey(entry), dialog=$('#quick-dialog');
  dialog.querySelector('.dialog-body').innerHTML=preview(entry,id,true,running)+link('Run details',href('run',id));
  dialog.querySelectorAll('iframe[data-inline]').forEach(loadFrame);
}
function openQuickDialog(entry){
  const dialog=$('#quick-dialog');
  dialog.classList.add('wide');
  dialog.innerHTML='<div class="dialog-head"><h2 id="quick-title">'+esc(entry.model)+'</h2>'+btn('Close','close-dialog')+'</div><div class="dialog-body"></div>';
  renderQuickPreview(entry,false);
  dialog.showModal();
}
function openFullscreen(entry){
  const dialog=$('#fullscreen-dialog');
  const viewer=dialog.firstElementChild;
  viewer.innerHTML='<div class="dialog-head"><h2 id="fullscreen-title">'+esc(entry.model)+'</h2>'+btn('Close fullscreen','close-fullscreen')+'</div>'+
    (previewable(entry)?previewFrame(entry):thumbnail([entry],entry.model+' screenshot','thumbnail-fit'));
  dialog.showModal();
  viewer.querySelectorAll('iframe[data-inline]').forEach(loadFrame);
  if(viewer.requestFullscreen)void viewer.requestFullscreen().catch(()=>{});
}
function loadPreviews(){document.querySelectorAll('iframe[data-inline]').forEach(loadFrame);}
function render(force=false){
  closeControls();
  renderPending = false;
  let r=route();
  if(!Object.hasOwn(pages,r.name)){
    history.replaceState(null,'',href('gallery'));
    r=route();
  }
  const key=r.name+'|'+r.id+'|'+r.q.toString();
  if(current!==key){
    if(r.name!=='compare'||!current.startsWith('compare|'))loaded.clear();
    if(!current.startsWith(r.name+'|'+r.id+'|'))filter={...filter,search:'',vendor:'',sort:'model'};
    current=key;if(!force)window.scrollTo(0,0);
  }
  const name=r.name==='run'?'gallery':r.name;
  nav(name);
  $('#content').innerHTML=Object.hasOwn(pages,r.name)?pages[r.name](r):missing('Page');
  enhanceControls($('#content'));
  document.title=($('#content h1')?.textContent||'Overview')+' | Benchmark Studio';
  loadPreviews();syncTray();
}
function updateResults(){
  const target=$('#results');
  if(target)target.innerHTML=visibleRows(activeBrief(route().id));
  syncTray();
}
async function copy(text){
  try{await navigator.clipboard.writeText(text);alert('Copied to clipboard.');}catch{alert('Clipboard access unavailable.');}
}
document.addEventListener('click',event=>{
  const node=event.target.closest('button[data-action]');if(!node)return;
  const id=node.dataset.id, e=entryBy(id), r=route();
  switch(node.dataset.action){
  case 'quick-preview': if(e)openQuickDialog(e);break;
  case 'close-dialog': $('#quick-dialog').close();break;
  case 'theme':
    themePreference=document.documentElement.dataset.theme==='dark'?'light':'dark';
    persist('appearance',themePreference);
    applyTheme();break;
  case 'fullscreen': if(e)openFullscreen(e);break;
  case 'close-fullscreen': $('#fullscreen-dialog').close();break;
  case 'layout':
    filter.layout=id;persist('layout',id);
    document.querySelectorAll('[data-action=layout]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.id===id));
    updateResults();break;
  case 'select':
    if(!e)return;
    if(selected.includes(id))selected=selected.filter(x=>x!==id);
    else if(selected.length<3)selected.push(id);
    else return alert('Select up to three runs.');
    if(['home','gallery'].includes(r.name)){updateResults();[...document.querySelectorAll('[data-action=select]')].find(x=>x.dataset.id===id)?.focus();}
    else render(true);
    break;
  case 'remove-compare': {const ids=compareIds(r.q).filter(it=>it!==id);selected=ids;location.hash=compareHref(ids);break;}
  case 'clear-selection': selected=[];render(true);break;
  case 'swap': location.hash=compareHref(compareIds(r.q).reverse());break;
  case 'share-compare': copy(new URL(compareHref(compareIds(r.q)),location.href).href);break;
  case 'copy-url':copy(location.href);break;
  case 'copy-prompt': {const p=brief(id);if(p.prompt)copy(p.prompt);break;}
  case 'run-preview':
  case 'stop-preview': {
    if(!e)return;
    const running=node.dataset.action==='run-preview';
    if(node.closest('#quick-dialog')){
      renderQuickPreview(e,running);
      $('#quick-dialog .dialog-body button')?.focus();
    } else {
      if(running)loaded.add(id);else loaded.delete(id);
      render(true);
      [...document.querySelectorAll('#content button[data-action]')].find(button=>
        button.dataset.id===id && button.dataset.action===(running?'stop-preview':'run-preview'))?.focus();
    }
    break;
  }
  case 'reload': case 'reload-all':render(true);break;
  }
});
document.addEventListener('input',event=>{
  const t=event.target;
  if(t.id==='board-search'){const r=route(),scope=r.id||(groups().length===1?groups()[0]:'');filter.search=t.value;$('#board-results').innerHTML=leaderboardRows(scope?findEntries(scope):catalog.entries,(r.q.get('axis')==='personal'?'matrix':r.q.get('axis')||'matrix'),r.q.get('provider')||'',r.q.get('cohort')||'');}
  if(t.id==='search'){filter.search=t.value;updateResults();}
  if(t.id==='model-search')$('#model-results').innerHTML=modelRows(aggregate(catalog.entries).filter(m=>m.model.toLowerCase().includes(t.value.toLowerCase())));
});
document.addEventListener('change',event=>{
  const t=event.target, r=route();
  if(t.matches(size)){phone=t.value==='phone';render(true);}
  if(t.id==='brief-select')location.hash=href('gallery',t.value,{tab:r.q.get('tab')||'gallery'});
  if(['vendor','sort','layout'].includes(t.id)){filter[t.id]=t.value;if(t.id==='layout')persist('layout',t.value);updateResults();}
  if(t.id==='scope'||t.id==='board-provider'||t.id==='board-cohort')location.hash=href('leaderboard',t.id==='scope'?t.value:r.id,{axis:(r.q.get('axis')==='personal'?'matrix':r.q.get('axis')||'matrix'),provider:t.id==='board-provider'?t.value:(r.q.get('provider')||''),cohort:t.id==='board-cohort'?t.value:(r.q.get('cohort')||'')});
});
document.addEventListener('submit',event=>{
  const form=event.target;
  if(form.id!=='runs-filters')return;
  event.preventDefault();
  const params=Object.fromEntries([...new FormData(form)].filter(([,value])=>value!==''));
  location.hash=href('runs','',params);
});
window.addEventListener('hashchange',()=>{for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();render();$('#content').focus({preventScroll:true});});
$('#quick-dialog').addEventListener('close',()=>{
  $('#quick-dialog').replaceChildren();
  queueMicrotask(renderCatalogUpdate);
});
$('#fullscreen-dialog').addEventListener('close',()=>{
  const viewer=$('#fullscreen-dialog').firstElementChild;
  if(document.fullscreenElement===viewer)document.exitFullscreen().catch(()=>{});
  viewer.replaceChildren();
  queueMicrotask(renderCatalogUpdate);
});
window.addEventListener('focus',syncPublishedCatalog);
document.addEventListener('visibilitychange',syncPublishedCatalog);
setInterval(syncPublishedCatalog,catalogRefreshMs);
render();
void syncPublishedCatalog();
