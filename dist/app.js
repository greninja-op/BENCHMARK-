import { importRepository, preservePublishedEntries, refreshPublishedCatalog, repoPath, providers, promptName } from './catalog.js';
import { fetchPreviewIndex, withHostedPreviews } from './hosted-previews.js';
import { icon } from './icons.js';
import { loadFrame } from './preview-frame.js';
import { axes, cred, slug, runKey, resolveRun, normalizeUsage, runEvidence, publicScore, ranks, aggregate, indexed, labelStatus, numberOrNull, numerical, duration, money, quoteCost, isoDate } from './data.js';
import { renderExport, configureExport } from './export.js';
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
const external = (text,url) => url?'<a class="btn ghost" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(text)+'</a>':'';
const intro = (title,description='') => '<div class="page-intro"><div><h1>'+esc(title)+'</h1>'+(description?'<p>'+esc(description)+'</p>':'')+'</div></div>';
const head = (title, description='',action='') => '<div class="section-heading"><div><h2>'+esc(title)+'</h2>'+(description?'<p>'+esc(description)+'</p>':'')+'</div>'+action+'</div>';
const notice = message => '<div class="notice"><p>'+esc(message)+'</p></div>';
const group = (title, body) => '<section class="panel"><h2>'+esc(title)+'</h2>'+body+'</section>';
const tiles = values => '<div class="tiles">'+map(values,([title,value])=>'<div class="tile"><span>'+esc(title)+'</span><strong>'+esc(value)+'</strong></div>')+'</div>';
const table = (columns,rows,empty='No results.') => rows.length?'<div class="scroll" tabindex="0" role="region" aria-label="'+esc(columns.join(', '))+'"><table><thead><tr>'+map(columns,c=>'<th scope="col">'+esc(c)+'</th>')+'</tr></thead><tbody>'+map(rows,r=>'<tr>'+map(r,c=>'<td>'+c+'</td>')+'</tr>')+'</tbody></table></div>':notice(empty);
const field = (label,name,type='text',value='',attrs='') => '<label class="field">'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
const size = '[data-size]';
const json = url => fetch(url).then(r=>{ if(!r.ok) throw Error('Could not read '+url); return r.json(); });
const safe = input => {
  if(typeof input!=='string'||!input.trim()) return '';
  try {const url=new URL(input,location.href); return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}
};
function read(name,fallback,legacy=false){
  try{return JSON.parse(localStorage.getItem((legacy?'benchmark-studio/':'studio-v2/')+name))??fallback;}catch{return fallback;}
}
function persist(name,value,legacy=false){
  try{localStorage.setItem((legacy?'benchmark-studio/':'studio-v2/')+name,JSON.stringify(value));return true;}catch{return false;}
}
const [original, content] = await Promise.all([json('/benchmarks.json'),json('/evidence.json')]).catch(error=>{
  $('#content').innerHTML=notice(error.message); throw error;
});
const currentImages = entry => [entry.screenshot, ...(entry.screenshotAlternates || []), entry.still].map(safe).filter(Boolean);
const asset = entry => currentImages(entry)[0] || '';
const provider = entry => entry.providerName||providers[entry.provider]?.[0]||'Other';
const modelKey = entry => entry.modelKey||slug(entry.model);
const renderRunLink = entry => '<a class="text-link" href="'+href('run',runKey(entry))+'">'+esc(entry.model)+'</a>';
const ratingKey = entry => JSON.stringify([catalog.repo.toLowerCase(),entry.id]);
const score = entry => ratings[ratingKey(entry)] ?? null;
const modelLink = entry => '<a class="text-link" href="'+href('models',modelKey(entry))+'">'+esc(entry.model)+'</a>';
const isPublishedSource = data => typeof data?.repo === 'string' &&
  data.repo.toLowerCase() === original.repo.toLowerCase() && data.branch === original.branch;
const publishedCatalogKey = 'published-catalog-v3';
const savedPublished = read(publishedCatalogKey,null);
const savedImport = read('catalog',null,true);
let published = isPublishedSource(savedPublished) && Array.isArray(savedPublished.entries) ? savedPublished : original;
let custom = Array.isArray(savedImport?.entries) && typeof savedImport.repo === 'string' && !isPublishedSource(savedImport)
  ? preservePublishedEntries(savedImport,original) : null;
let previewIndex = read('hosted-preview-index',null);
let catalog = custom || withHostedPreviews(published,previewIndex);
const ratings = read('ratings',{},true);
let selected = [], filter={search:'',vendor:'',sort:'model',layout:read('layout',read('list',true,true)?'list':'grid')}, current='', phone=false;
let toastTimer;
const loaded = new Set();
const theme = matchMedia('(prefers-color-scheme:light)');
const themeNames={dark:'Dark',light:'Light',system:'System'};
function applyTheme(){const prefs=read('appearance','light');document.documentElement.dataset.theme=prefs==='system'?(theme.matches?'light':'dark'):prefs;}
applyTheme(); theme.addEventListener('change',applyTheme);
const catalogRefreshMs = 120_000;
let nextCatalogCheck = 0;
let catalogPending = false;
let renderPending = false;

function renderCatalogUpdate(){
  if(!renderPending || loaded.size || $('#quick-dialog').open || $('#content').contains(document.activeElement) &&
    document.activeElement.matches('input, select, textarea, .control-trigger')) return;
  renderPending = false;
  render(true);
}

async function syncPublishedCatalog(){
  renderCatalogUpdate();
  if(custom || document.hidden || catalogPending || Date.now()<nextCatalogCheck) return;
  catalogPending = true;
  nextCatalogCheck = Date.now()+catalogRefreshMs;
  try{
    const checked = published;
    const [source,hosted] = await Promise.allSettled([refreshPublishedCatalog(checked),fetchPreviewIndex()]);
    let changed = false;
    if(source.status==='fulfilled' && source.value!==checked && published===checked){
      published = preservePublishedEntries(preservePublishedEntries(source.value,original),checked);
      persist(publishedCatalogKey,published);
      changed = true;
    }
    if(source.status==='rejected' && [403,429].includes(source.reason?.status)){
      nextCatalogCheck = Math.max(Date.now()+300_000,source.reason.retryAt||0);
    }
    if(hosted.status==='fulfilled' && JSON.stringify(hosted.value)!==JSON.stringify(previewIndex)){
      previewIndex = hosted.value;
      persist('hosted-preview-index',previewIndex);
      changed = true;
    }
    if(custom || !changed) return;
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
    return {name:({showcase:'gallery',leaderboard:'leaderboard',main:'home',content:'home'}[name]||name||'home'),id:decodeURIComponent(id||''),q:new URLSearchParams(search)};
  }catch{return {name:'home',id:'',q:new URLSearchParams()};}
}
const workspace=[['gallery','Showcase','grid'],['compare','Compare','compare'],['leaderboard','Leaderboard','chart'],['settings','Settings','settings']];
const research=[['models','Models','layers'],['prompts','Prompts','code'],['history','Model history','chart'],['usage','Plan limits','layers'],['journal','Journal','list'],['export','Export','desktop']];
function nav(active){
  const source=safe('https://github.com/'+catalog.repo);
  const navLink=([name,title,graphic])=>'<a class="nav-link" href="'+href(name)+'" '+(active===name?'aria-current="page"':'')+'>'+icon(graphic)+esc(title)+'</a>';
  const more=$('#research-nav')?.open || research.some(([name])=>name===active);
  $('#sidebar').innerHTML='<a class="brand" href="#/home"><span class="brand-icon">'+icon('logo')+'</span><span>Benchmark <span class="brand-secondary">Studio</span></span></a>'+
    '<nav aria-label="Workspace"><p class="nav-label">Workspace</p>'+map(workspace,navLink)+'</nav>'+
    '<details id="research-nav" class="research-nav" '+(more?'open':'')+'><summary>More tools</summary><nav aria-label="More tools">'+map(research,navLink)+'</nav></details>'+
    '<div class="sidebar-bottom"><a href="'+esc(source)+'" target="_blank" rel="noopener noreferrer">'+icon('github')+'<span>'+esc(catalog.repo)+'<small>GitHub source</small></span></a></div>';
  const title=[...workspace,...research].find(([name])=>name===active)?.[1]||({method:'Methodology',privacy:'Privacy'}[active]||'Showcase');
  $('#topbar').innerHTML='<div class="breadcrumb"><span>Workspace</span>'+icon('chevron-right')+'<strong>'+esc(title)+'</strong></div><a class="button small github-top" href="'+esc(source)+'" target="_blank" rel="noopener noreferrer">'+icon('github')+' Source repository</a>';
}
const groups = () => [...new Set(catalog.entries.map(entry=>entry.prompt))].sort((a,b)=>brief(a).title.localeCompare(brief(b).title));
function findEntries(id){return catalog.entries.filter(entry=>entry.prompt===id);}
const previewable = entry => Boolean(safe(entry.live||entry.inline||entry.full));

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
    if(filter.sort==='personal') return (score(b)??-1)-(score(a)??-1);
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
    '<select id="sort" aria-label="Sort runs">'+map([['model','Model name'],['personal','Highest rated'],['score','Published score'],['time','Generation time'],['cost','Recorded USD cost']],([id,label])=>opt(id,label,filter.sort))+'</select>'+
    (showLayout?'<div class="segment" aria-label="Gallery layout">'+map(['grid','list'],mode=>'<button type="button" data-action="layout" data-id="'+mode+'" aria-label="'+(mode==='grid'?'Grid layout':'List layout')+'" aria-pressed="'+(filter.layout===mode)+'">'+icon(mode)+'</button>')+'</div>':'')+'</div>';
}
const statePill = e => pill(labelStatus(e.status),e.status==='qualified'?'good':/failed|disqualified/.test(e.status)?'bad':'');
const evidenceCost = e => e.cost&&e.cost.currency ? money(e.cost.amount,e.cost.currency) : 'Not recorded';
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
  const id=runKey(entry), live=previewable(entry), on=selected.includes(id);
  return '<article class="card"><div class="browser-window"><button class="card-image" type="button" data-action="quick-preview" data-id="'+esc(id)+'" aria-label="'+esc('Preview '+entry.model)+'">'+cover(entry)+'</button></div>'+
    '<div class="card-body"><div class="entry-header">'+modelIdentity(entry)+'<button class="select-entry" type="button" data-action="select" data-id="'+esc(id)+'" aria-pressed="'+on+'" aria-label="'+esc((on?'Remove ':'Compare ')+entry.model)+'">'+icon(on?'check':'plus')+'</button></div>'+
    scoreline(score(entry))+'<div class="card-actions">'+btn(live?'Preview':'Details','quick-preview','',id)+btn('Rate','quick-rate','',id)+'</div></div></article>';
}
function activeBrief(id){return id||groups()[0];}
function visibleRows(id){
  const entries=filterEntries(findEntries(id));
  const count=$('#result-count');
  if(count)count.textContent=entries.length+' of '+findEntries(id).length+' submissions';
  if(route().q.get('tab')==='results') return table(['Model','Qualification','Published score','Tokens','Elapsed','Recorded cost','Personal'],entries.map(entry=>{
    const e=runEvidence(entry);
    return [renderRunLink(entry),statePill(e),esc(numerical(publicScore(entry))),esc(numerical(e.usage?.total)),esc(duration(e.elapsedMs)),esc(evidenceCost(e)),esc(score(entry)??'Unrated')];
  }));
  return entries.length?'<div class="gallery '+(filter.layout==='list'?'list':'')+'">'+map(entries,runCard)+'</div>':notice('No matching runs.');
}
function gallery(id,q){
  id=activeBrief(id);
  if(!id)return intro('Website benchmarks','Explore how different models respond to the same website brief.')+link('Connect a repository',href('settings'));
  if(!groups().includes(id))return missing('Benchmark');
  const info=brief(id), entries=findEntries(id), tab=q.get('tab')||'gallery';
  const art=id==='airpods max'&&catalog.repo.toLowerCase()===original.repo.toLowerCase()
    ? [{screenshot:'/studio-assets/original-hero.jpg'},...entries.slice(0,5)] : entries.filter(asset).slice(0,5);
  if (!art.length) art.push(...entries.slice(0,5));
  const metric=(key,value,label)=>'<span>'+icon(key)+value+' '+label+'</span>';
  const hero='<section class="hero"><div class="hero-copy"><p class="eyebrow">Benchmark brief</p><h2>'+esc(info.title)+'</h2><p>'+esc(info.summary)+'</p><div class="hero-meta">'+metric('layers',entries.length,'submissions')+metric('play',entries.filter(previewable).length,'previews')+metric('grid',new Set(entries.map(provider)).size,'providers')+'</div></div><div class="hero-media">'+thumbnail(art,info.title+' website preview')+'</div></section>';
  const switcher=groups().length>1?'<select id="brief-select" aria-label="Select benchmark">'+map(groups(),key=>opt(key,brief(key).title,id))+'</select>':'';
  const actions='<div class="tabs" aria-label="Benchmark views">'+map([['gallery','Gallery'],['results','Results'],['prompt','Prompt']],([value,label])=>'<a class="tab" '+(tab===value?'aria-current="page"':'')+' href="'+href('gallery',id,{tab:value})+'">'+label+'</a>')+link('Export',href('export','',{brief:id,mode:'design'}))+'</div>';
  return intro('Website benchmarks','Explore how different models respond to the same website brief.')+switcher+hero+
    '<div class="section-heading"><div><h2>'+(tab==='prompt'?'Benchmark prompt':tab==='results'?'Published results':'Submissions')+'</h2>'+(tab==='gallery'?'<p>Open a preview, add a rating, or select up to three to compare.</p>':'')+'</div><span class="count" id="result-count" aria-live="polite">'+(tab==='prompt'?'':entries.length+' of '+entries.length+' submissions')+'</span></div>'+
    '<div class="gallery-controls">'+(tab==='prompt'?'':toolbar(entries,tab==='gallery'))+actions+'</div>'+
    (tab==='prompt'?promptPanel(id,info):'<div id="results">'+visibleRows(id)+'</div>');
}
function promptPanel(id,info){
  return '<div class="stack">'+tiles([['Revision',info.revision||'Not recorded'],['Source',info.provenance||'Brief summary only']])+group('Prompt text',(info.prompt?'<pre class="prompt">'+esc(info.prompt)+'</pre><div class="row">'+btn('Copy prompt','copy-prompt','',id)+external('Prompt source',safe(info.source))+'</div>':notice('No full prompt is attached.')))+(Array.isArray(info.criteria)?group('Acceptance criteria','<ul>'+map(info.criteria,item=>'<li>'+esc(item)+'</li>')+'</ul>'):'')+'</div>';
}
function preview(entry,id,small=false){
  if(!loaded.has(id)){
    const available=previewable(entry);
    const status=available
      ? entry.buildStatus==='review' && !entry.inline ? 'The preview built, but browser verification found an issue.' : ''
      : entry.buildStatus==='failed' ? 'This submission’s static preview could not be built.' :
        custom ? 'No runnable preview is published for this submission.' : 'The automatic preview for this revision is pending.';
    return ('<div class="preview-shell">'+thumbnail([entry],entry.model+' screenshot','thumbnail-fit')+'</div>')+
      (status?notice(status):'')+'<div class="row">'+(available?btn('Run preview','run-preview','primary',id):external('Open source',safe(entry.source)))+
      external('Open fullscreen',safe(entry.full||entry.live))+'</div>';
  }
  const inline=safe(entry.inline), direct=safe(entry.live||entry.full);
  return '<div class="preview-shell"><iframe class="frame '+(phone?'phone':'')+'" title="'+esc(entry.model+' website preview')+'" sandbox="allow-scripts" referrerpolicy="no-referrer" '+(entry.live||!inline?'src="'+esc(direct)+'"':'data-inline="'+esc(inline)+'" data-poster="'+esc(asset(entry))+'"')+'></iframe></div><div class="row">'+btn('Stop preview','stop-preview','',id)+(!small?btn('Reload preview','reload','',id):'')+external('Open fullscreen',safe(entry.full||entry.live))+'</div>';
}
function run(routeId){
  const entry=entryBy(routeId);if(!entry)return missing('Run');
  const id=runKey(entry);
  const e=runEvidence(entry), info=brief(entry.prompt), related=findEntries(entry.prompt), i=related.indexOf(entry), cost=evidenceCost(e);
  const previous=related[i-1],next=related[i+1]; const technical = entry.technical;
  const effort=e.effort||entry.model.match(/\((XHigh|Max|High|Medium|Low)\)/i)?.[1]||'Not recorded';
  const harness=e.harness||entry.model.match(/\b(AI Studio|AGY|Kiro|Qoder Stealth)$/i)?.[1]||'Not recorded';
  return intro(entry.model,info.title+' · '+provider(entry),'Run evidence')+'<div class="row">'+statePill(e)+link('Back to benchmark',href('gallery',entry.prompt))+link('Model profile',href('models',modelKey(entry)))+external('Source at revision',safe(entry.source))+btn('Copy run link','copy-url')+btn('Download evidence JSON','run-json','',id)+btn(selected.includes(id)?'Remove from comparison':'Compare','select','',id)+'</div>'+head('Submitted website')+'<div class="panel" id="active-preview">'+preview(entry,id)+'</div>'+head('Generation metrics')+tiles([['Elapsed',duration(e.elapsedMs)],['Time to first token',duration(e.ttftMs)],['Output tokens/sec over elapsed time',e.elapsedMs>0&&e.usage?.output!=null?numerical(e.usage.output/(e.elapsedMs/1000)):'Not recorded'],['Actual run cost',cost],['Public score',numerical(publicScore(entry))]])+
    '<div class="grid two">'+group('Token consumption',tiles(cred.map(([key,label])=>[label,numerical(e.usage?.[key])]))+'<p>Only published provider or harness measurements are shown. Usage categories can overlap.</p>'+external('Usage evidence',safe(e.source)))+
    group('Run configuration',tiles([['Provider',provider(entry)],['Recorded API ID',e.apiId||'Not recorded'],['Effort',effort],['Harness',harness],['Attempts',numerical(e.attempts)],['Tool calls',numerical(e.toolCalls)],['Run date',isoDate(e.date)],['Prompt revision',e.promptRevision||'Not confirmed'],['Source revision',entry.source?.match(/\/tree\/([a-f0-9]{40})\//)?.[1]?.slice(0,12)||catalog.revision?.slice(0,12)||'Not recorded']])+(e.notes?'<p>'+esc(e.notes)+'</p>':'')+(e.artifactHash?'<p>Artifact checksum '+esc(e.artifactHash)+'</p>':''))+'</div>'+
    (technical?head('Website implementation')+group('Source dependencies',tiles(Object.entries(technical.stack||{}))+external('Pinned package manifest',safe(technical.manifest))):'')+head('Prompt and scorecard','Open the benchmark brief and inspect the published evaluation.')+'<div class="grid two">'+group('Benchmark prompt','<p>'+esc(info.summary)+'</p>'+link('Open prompt',href('gallery',entry.prompt,{tab:'prompt'}))+(e.promptText?'<pre class="prompt">'+esc(e.promptText)+'</pre>':''))+
    group('Scorecard',tiles(axes.map(([key,label])=>[label,numerical(publicScore(entry,key))]))+(e.rubricRevision?'<p>Rubric '+esc(e.rubricRevision)+'</p>':'')+'<form id="rating-form" class="inline-form" data-id="'+esc(id)+'">'+field('Personal rating','rating','number',score(entry)??'','min="0" max="100" step="1"')+'<button class="btn primary" type="submit">Save rating</button>'+btn('Clear rating','clear-rating','',id)+'</form>')+'</div>'+head('Other runs')+'<div class="row">'+(previous?link(previous.model,href('run',runKey(previous))):'')+(next?link(next.model,href('run',runKey(next))):'')+'</div>';
}
function compareIds(q){
  return [...new Set((q.has('runs')?q.getAll('runs'):selected).map(entryBy).filter(Boolean).map(runKey))].slice(0,3);
}
function compareHref(ids){const params=new URLSearchParams();ids.forEach(id=>params.append('runs',id));return '#/compare?'+params;}
function compare(q){
  const ids=compareIds(q);
  if(!ids.length)return intro('Compare runs','Select up to three runs from a benchmark gallery.')+link('Browse benchmarks',href('gallery'),'primary');
  const entries=ids.map(entryBy);
  return intro('Compare runs','Replay the same brief and inspect the evidence side by side.')+'<div class="toolbar">'+'<label>Viewport <select data-size>'+opt('desktop','Desktop',phone?'phone':'desktop')+opt('phone','Phone',phone?'phone':'desktop')+'</select></label>'+btn('Swap sides','swap','',ids.join('|'))+btn('Reload running previews','reload-all')+btn('Copy comparison link','share-compare','',ids.join('|'))+link('Export comparison',href('export')+'?'+new URLSearchParams(ids.map(id=>['runs',id])))+link('Add runs',href('gallery',entries[0].prompt))+'</div><div class="compare" style="--cols:'+entries.length+'">'+map(entries,entry=>{
    const id=runKey(entry),e=runEvidence(entry);
    return '<article class="panel"><div class="row spread"><h2>'+renderRunLink(entry)+'</h2>'+btn('Remove','remove-compare','',id)+'</div><p>'+esc(brief(entry.prompt).title)+' · '+esc(provider(entry))+'</p>'+preview(entry,id,true)+tiles([['Outcome',labelStatus(e.status)],['Public score',numerical(publicScore(entry))],['Personal',score(entry)??'Unrated'],['Tokens',numerical(e.usage?.total)],['Elapsed',duration(e.elapsedMs)],['Cost',evidenceCost(e)]])+'</article>';
  })+'</div>';
}
function leaderboardRows(pool,tab,providerFilter){
  const measured=entry=>tab==='personal'?score(entry):publicScore(entry,tab);
  const models=aggregate(pool);
  const matches=entry=>(!providerFilter||entry.provider===providerFilter)&&[entry.model,provider(entry)].join(' ').toLowerCase().includes(filter.search.trim().toLowerCase());
  if(tab==='matrix')return table(['Model',...groups().map(id=>brief(id).title),'Qualified / attempted'],models.filter(m=>matches(m.entries[0])).map(m=>[modelLink(m.entries[0]),...groups().map(id=>{
    const matching=m.entries.filter(e=>e.prompt===id);return matching.length?map(matching,e=>'<a href="'+href('run',runKey(e))+'">'+statePill(runEvidence(e))+'</a>'):'Unattempted';
  }),m.entries.filter(e=>runEvidence(e).status==='qualified').length+' / '+m.entries.filter(e=>runEvidence(e).status!=='unattempted').length]));
  const winners=models.map(m=>m.entries.reduce((best,e)=>(measured(e)??-1)>(measured(best)??-1)?e:best));
  const ratingCount=winners.filter(e=>measured(e)!=null).length;
  const ranked=ranks(winners,measured).filter(r=>matches(r.entry));
  const progress=tab==='personal'?'<div class="leader-summary"><div class="score-line"><span>Rating progress</span><strong>'+ratingCount+' / '+winners.length+'</strong></div>'+meter(winners.length?ratingCount/winners.length*100:0,'Rating progress')+'</div>':'';
  if(!ranked.length)return progress+notice('No matching models.');
  return progress+'<div class="leaderboard" role="table" aria-label="Model rankings"><div class="leader-row head" role="row">'+map(['Rank','Model','Score','Review'],label=>'<span role="columnheader">'+label+'</span>')+'</div>'+
    map(ranked,({entry,score:rating,rank})=>'<div class="leader-row" role="row"><span class="rank" role="cell">'+(rank??'–')+'</span><div role="cell">'+modelIdentity(entry,href('models',modelKey(entry)))+'</div><div role="cell">'+scoreline(rating,'',tab==='personal'?'Unrated':'Unranked')+'</div><div role="cell">'+(tab==='personal'?btn('Rate','quick-rate','',runKey(entry)):link('View run',href('run',runKey(entry))))+'</div></div>')+'</div>';
}
function leaderboard(id,q){
  const tab=q.get('axis')||'personal', scope=id||(groups().length===1?groups()[0]:'');
  const pool=scope?findEntries(scope):catalog.entries, providerFilter=q.get('provider')||'';
  const tabs=[['personal','Personal'],...axes,['matrix','Coverage']];
  return intro('Leaderboard',tab==='personal'?'Rankings are calculated from your percentage ratings for each benchmark.':'Explore published rubric scores and qualification coverage.')+
    '<div class="section-heading"><div><h2>'+esc(scope?brief(scope).title:'All benchmarks')+'</h2></div></div>'+
    '<div class="toolbar">'+searchField('board-search')+'<select id="board-provider" aria-label="Provider">'+providerOptions(pool,providerFilter)+'</select>'+(groups().length>1?'<select id="scope" aria-label="Benchmark">'+opt('','All benchmarks',scope)+map(groups(),key=>opt(key,brief(key).title,scope))+'</select>':'')+'</div>'+
    '<div class="tabs" aria-label="Leaderboard metric">'+map(tabs,([key,label])=>'<a class="tab" '+(key===tab?'aria-current="page"':'')+' href="'+href('leaderboard',scope,{axis:key,...(providerFilter?{provider:providerFilter}:{})})+'">'+label+'</a>')+link('Export',href('export','',{mode:'leaderboard',axis:tab,brief:scope}))+'</div>'+
    '<div id="board-results">'+leaderboardRows(pool,tab,providerFilter)+'</div>';
}
function modelDirectory(id){
  const models=aggregate(catalog.entries);
  if(!id) return intro('Model directory','Browse the models and execution variants represented in the benchmark catalog.')+'<div class="toolbar"><input id="model-search" type="search" placeholder="Search models" aria-label="Search models"></div><div id="model-results">'+modelRows(models)+'</div>';
  const model=models.find(m=>m.key===id);if(!model)return missing('Model');
  const first=model.entries[0], e=runEvidence(first);
  const spec=content.models?.[id]||{}, docs=spec.sources||content.providers?.[first.provider]||[];
  const source = ([label,url])=>external(label,safe(url));
  const usage=model.entries.map(runEvidence).filter(e=>e.usage?.total!=null);
  return intro(model.model,provider(first)+' · '+model.entries.length+' benchmark runs')+tiles([['Qualified',model.entries.filter(x=>runEvidence(x).status==='qualified').length],['Measured usage',usage.length+' of '+model.entries.length+' runs'],['Recorded tokens',usage.length?numerical(usage.reduce((sum,e)=>sum+e.usage.total,0)):'Not recorded']])+
    head('Model specifications')+'<div class="grid two">'+group('Identity and limits',tiles([['API model ID',spec.apiId||e.apiId||'Not verified'],['Context window',spec.contextWindow?numerical(spec.contextWindow)+' tokens':'Not verified'],['Max output',spec.maxOutput?numerical(spec.maxOutput)+' tokens':'Not verified'],['Modalities',spec.modalities?.join(', ')||'Not verified'],['Release date',isoDate(spec.releaseDate)],['Knowledge cutoff',spec.knowledgeCutoff||'Not verified'],['Weights',spec.weights||'Not verified'],['Tool support',spec.tools?.join(', ')||'Not verified']])+'<p>'+(spec.notes?esc(spec.notes):'The submitted name is shown as recorded. Version-specific specifications require an exact provider model ID.')+'</p><div class="row">'+map(docs,source)+'</div>')+
    group('API rates and estimator',tiles([['Input / 1M',money(spec.rates?.input)],['Cache read / 1M',money(spec.rates?.cached)],['Output / 1M',money(spec.rates?.output)],['Rates checked',isoDate(spec.rates?.date)]])+(Array.isArray(spec.rates?.tiers)?table(['Tier','Input / 1M','Cache read / 1M','Output / 1M'],spec.rates.tiers.map(t=>[esc(t.name),esc(money(t.input)),esc(money(t.cached)),esc(money(t.output))])):'')+
    '<form class="stack" id="estimate" data-id="'+esc(id)+'"><div class="fields">'+field('Input tokens','input','number','100000','min="0" step="1" required')+field('Output tokens','output','number','20000','min="0" step="1" required')+field('Cached input tokens','cached','number','0','min="0" step="1" required')+'</div><div><button class="btn" type="submit">Estimate API cost</button></div><p id="estimate-result" role="status">Uses the published rate card when available.</p></form>')+'</div>'+
    head('Benchmark runs')+table(['Benchmark','Result','Qualification','Tokens','Elapsed','Cost'],model.entries.map(entry=>{const e=runEvidence(entry);return ['<a class="text-link" href="'+href('gallery',entry.prompt)+'">'+esc(brief(entry.prompt).title)+'</a>',renderRunLink(entry),statePill(e),esc(numerical(e.usage?.total)),esc(duration(e.elapsedMs)),esc(evidenceCost(e))];}));
}
function modelRows(models){
  return table(['Model','Provider','Runs','Measured tokens','Qualification'],models.map(m=>{
    const evidence=m.entries.map(runEvidence), count=evidence.filter(e=>e.usage?.total!=null).length;
    return [modelLink(m.entries[0]),esc(provider(m.entries[0])),String(evidence.length),count+' of '+evidence.length, evidence.filter(e=>e.status==='qualified').length+' / '+evidence.filter(e=>e.status!=='unattempted').length];
  }));
}
function history(id,q,usage=false){
  const items=usage?content.plans||[]:content.histories||[], key=usage?'amount':'score', page=usage?'usage':'history';
  const title=usage?'Plan limits':'Model history', description=usage?'Track each reported plan allowance against its first recorded measurement.':'Track each model’s performance against a documented baseline on the same brief.';
  if(id){const item=items.find(x=>x.id===id);if(!item)return missing(usage?'Plan':'History');
    return intro(item.name,description)+link('All '+(usage?'plans':'histories'),href(page))+(usage?map(item.windows||[],w=>historySeries(w.label,w.measurements,'amount',w.unit,true)):historySeries('Recorded tests',item.measurements,'score','points')); }
  const sort=q.get('sort')||'latest';
  const series=x=>indexed(x.measurements,key);
  const latest=x=>series(x).at(-1);
  const ordered=[...items].sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='change'?(latest(a)?.index??Infinity)-(latest(b)?.index??Infinity):(latest(b)?.date||'').localeCompare(latest(a)?.date||''));
  return intro(title,description)+tiles([[usage?'Plans tracked':'Models tracked',items.length],['Published observations',usage?items.reduce((n,x)=>n+(x.windows||[]).reduce((t,w)=>t+indexed(w.measurements,key).length,0),0):items.reduce((n,x)=>n+series(x).length,0)]])+
    '<div class="toolbar"><label>Sort <select id="trend-sort">'+opt('latest','Latest test',sort)+opt('name','Name',sort)+opt('change','Largest decline',sort)+'</select></label>'+link('Methodology',href('method'))+link('Export history video',href('export','',{mode:usage?'usage':'history'}))+'</div>'+
    (items.length?'<div class="stack">'+map(ordered,x=>group(x.name,link('Open history',href(page,x.id))+(usage?map(x.windows||[],w=>historySeries(w.label,w.measurements,key,w.unit,true)):historySeries('Change versus baseline',x.measurements,key,'points'))))+'</div>':notice(usage?'No verified subscription allowance measurements have been published.':'No comparable retests with dated evidence have been published.'));
}
function historySeries(label,records,key,unit,plain=false){
  const values=indexed(records,key);
  if(!values.length)return notice('No verified observations for '+label+'.');
  const xs=values.map((_,i)=>values.length===1?150:10+280*i/(values.length-1));
  const min=Math.min(90,...values.map(x=>x.index)),max=Math.max(110,...values.map(x=>x.index));
  const y=n=>100-90*(n-min)/(max-min);
  const line=values.map((x,i)=>xs[i]+','+y(x.index)).join(' ');
  return '<div class="stack"><h3>'+esc(label)+'</h3><svg class="trendplot" viewBox="0 0 300 110" role="img" aria-label="Indexed measurements over time"><line x1="10" y1="'+y(100)+'" x2="290" y2="'+y(100)+'" stroke="var(--line)"/><polyline points="'+line+'" fill="none" stroke="var(--accent)" stroke-width="2"/>'+map(values,(x,i)=>'<circle cx="'+xs[i]+'" cy="'+y(x.index)+'" r="3" fill="var(--accent)"/>')+'</svg>'+
    table(['Date','Measurement','Baseline index','Source'],values.map(x=>[esc(x.date),esc(numerical(x[key])+' '+(unit||'')),esc(numerical(x.index)+'%'),external('Evidence',safe(x.source))]))+'</div>';
}
const githubWeb='https://github.com/greninja-op/BENCHMARK-';
function promptList(mode,text='',sort='new'){
  const matches=(mode==='community'?content.community||[]:groups().map(id=>({...brief(id),id}))).filter(p=>[p.title,p.prompt,p.author].join(' ').toLowerCase().includes(text.toLowerCase()));
  matches.sort((a,b)=>sort==='top'?(b.votes??0)-(a.votes??0)||a.title.localeCompare(b.title):(b.date||'').localeCompare(a.date||''));
  return matches.length?'<div class="stack">'+map(matches,p=>group(p.title,'<p>'+esc(p.summary||p.provenance||'')+'</p><div class="row">'+link('Read prompt',mode==='community'?href('prompts',p.id,{view:'community'}):href('gallery',p.id,{tab:'prompt'}))+(mode==='community'?pill((p.votes??0)+' votes')+(p.author?link(p.author,href('people',p.author)):''):'')+'</div>'))+'</div>':notice('No published prompts match this view.');
}
function prompts(id,q){
  const mode=q.get('view')==='community'?'community':'official';
  if(id&&mode==='community'){const item=(content.community||[]).find(x=>x.id===id);return item?intro(item.title,item.summary||'')+promptPanel(id,item)+external('Discuss or vote on GitHub',safe(item.source)):missing('Prompt');}
  return intro('Prompt library','Read, copy and cite the briefs used for the benchmark, or propose a new prompt for review.')+
    '<div class="tabs"><a class="tab" href="'+href('prompts','',{view:'official'})+'" aria-current="'+(mode==='official'?'page':'false')+'">Benchmark prompts</a><a class="tab" href="'+href('prompts','',{view:'community'})+'" aria-current="'+(mode==='community'?'page':'false')+'">Community</a>'+link('Submit a prompt',href('submit'))+'</div><div class="toolbar"><input id="prompt-search" type="search" aria-label="Find a prompt" placeholder="Search title, text or author"><select id="prompt-sort" aria-label="Sort prompts">'+opt('new','Newest','new')+opt('top','Most votes','new')+'</select></div><div id="prompt-results">'+promptList(mode)+'</div>';
}
function submit(){
  return intro('Submit a prompt','Prepare a contribution, then open it as a GitHub issue for review.')+group('Prompt contribution','<form id="submit-prompt" class="stack">'+field('Title','title','text','','required maxlength="140"')+'<label class="field">Prompt<textarea name="prompt" required maxlength="10000"></textarea></label>'+field('Source or example link','source','url')+'<div><button class="btn primary" type="submit">Prepare GitHub issue</button></div><div id="issue-handoff" role="status"></div></form>');
}
function journal(id){
  const posts=content.posts||[];
  if(id){const item=posts.find(p=>p.id===id);return item?intro(item.title,item.summary)+group('Article','<p>'+esc(item.date||'')+'</p>'+map(item.paragraphs||[],p=>'<p>'+esc(p)+'</p>')+link('All articles',href('journal'))):missing('Article');}
  return intro('Journal','Release notes and guides to interpreting benchmark evidence.')+'<div class="row">'+link('RSS feed','/feed.xml')+'</div>'+head('Articles')+'<div class="stack">'+map(posts,p=>group(p.title,'<p>'+esc(p.date)+' · '+esc(p.summary)+'</p>'+link('Read article',href('journal',p.id))))+'</div>';
}
function method(){return intro('How we evaluate runs','Each public score traces to a reproducible brief and an identified result.')+'<div class="grid two">'+group('Qualification','<p>A run is qualified only after a reviewer verifies that the site starts, can be inspected, and satisfies the required brief constraints. Failed, disqualified, unattempted, and ungraded states are displayed separately.</p>')+group('Rubric v1','<ul><li>Brief adherence and required features</li><li>Visual quality and hierarchy</li><li>Interaction and accessibility</li><li>Responsiveness and performance</li><li>Completeness and robustness</li></ul><p>The overall score can be published directly or calculated as the equally weighted mean of all five recorded scores.</p>')+group('Usage and cost','<p>Use provider or harness exports for token counts. Keep the input, output, reasoning and cache categories reported by the provider. Recorded spending is distinct from API-rate estimates and subscription fees.</p>')+group('Repeat measurements','<p>A history needs dated observations with matching model identifiers, prompts and harness settings. The first valid observation is indexed to 100%. Subscription limits require an identified plan, window and unit.</p>')+'</div>';}
function settings(){
  return intro('Workspace settings','Connect a GitHub catalog or prepare a run record from a provider response.')+'<div class="grid two">'+group('Appearance','<label class="field">Site theme<select id="theme">'+map(Object.entries(themeNames),([id,label])=>opt(id,label,read('appearance','light')))+'</select></label>')+group('GitHub source','<form id="repo-form" class="stack">'+field('Repository','repo','text',catalog.repo,'required')+field('Branch','branch','text',catalog.branch||'')+field('Read-only token for private repositories','token','password','','autocomplete="off"')+'<div class="row"><button class="btn primary" type="submit">Sync GitHub</button>'+btn('Restore published catalog','restore')+'</div><p id="sync-status" role="status">A token is used for this request only. The imported catalog is stored in this browser.</p></form>')+
    group('Prepare run evidence','<form id="evidence-form" class="stack"><label class="field">Run<select name="run" required>'+opt('','Select a result','')+map(catalog.entries,e=>opt(runKey(e),e.model+' · '+brief(e.prompt).title,''))+'</select></label><div class="fields">'+field('Exact API model ID','apiId')+field('Run date','date','date')+field('Generation seconds','seconds','number','','min="0" step="0.001"')+field('Recorded USD cost','cost','number','','min="0" step="0.000001"')+field('Prompt revision','revision')+field('Evidence URL','source','url')+field('Harness or IDE','harness')+field('Reasoning effort','effort')+field('Time to first token in milliseconds','ttft','number','','min="0" step="1"')+field('Number of attempts','attempts','number','','min="0" step="1"')+field('Tool calls','toolCalls','number','','min="0" step="1"')+field('Artifact checksum','checksum')+field('Rubric revision','rubric')+'</div><label class="field">Qualification<select name="status">'+map(['ungraded','qualified','disqualified','failed','unattempted'],key=>opt(key,labelStatus(key),'ungraded'))+'</select></label><details><summary>Published rubric scores</summary><div class="fields">'+map(axes,([key,label])=>field(label,'score-'+key,'number','','min="0" max="100" step="1"'))+'</div></details><label class="field">Run notes<textarea name="notes" maxlength="3000"></textarea></label><label class="field">Provider payload<select name="format">'+map([['normalized','Normalized'],['openai','OpenAI'],['anthropic','Anthropic'],['google','Google Gemini']],([key,label])=>opt(key,label,'normalized'))+'</select></label><label class="field">Usage object JSON<textarea name="usage" placeholder="{&quot;input&quot;: 1200, &quot;output&quot;: 450}"></textarea></label><div><button class="btn primary" type="submit">Download JSON</button></div><p>Exports only recognized token fields. Add the resulting record to the benchmark repository after review.</p></form>')+'</div>';
}
function missing(type){return intro(type+' unavailable','This item is absent from the active catalog.')+link('Return to benchmarks',href('gallery'),'primary');}
const pages={home:()=>home(),gallery:({id,q})=>gallery(id,q),run:({id})=>run(id),leaderboard:({id,q})=>leaderboard(id,q),models:({id})=>modelDirectory(id),compare:({q})=>compare(q),history:({id,q})=>history(id,q),usage:({id,q})=>history(id,q,true),prompts:({id,q})=>prompts(id,q),people:({id})=>intro(id,'Published community contributions.')+promptList('community',id),submit:()=>submit(),journal:({id})=>journal(id),method:()=>method(),settings:()=>settings(),privacy:()=>intro('Privacy','Theme, catalog and personal ratings are stored in your browser.')+group('External services','<p>GitHub catalog sync goes directly to GitHub. Previewing a submission may load external resources used by the original project. Benchmark Studio installs no advertising or analytics scripts.</p>')+group('Site support','<p>For sponsorship and project inquiries, use the repository’s discussion channel.</p>'+external('Open project discussions',githubWeb+'/discussions')),export:({q})=>renderExport(q,exportContext())};
function exportContext(){return {entries:catalog.entries,brief,runKey,entryBy,publicScore,score,asset,evidenceCost,histories:content.histories||[],plans:content.plans||[],runEvidence,duration,numerical,esc,href,opt,link};}
function syncTray(){
  const show=selected.length&&['home','gallery','run','leaderboard'].includes(route().name);
  $('#tray').innerHTML=show?'<div class="row"><strong>'+selected.length+' selected</strong>'+link('Compare',compareHref(selected),'primary')+btn('Clear','clear-selection')+'</div>':'';
}
function openQuickDialog(entry,mode){
  const id=runKey(entry), dialog=$('#quick-dialog'), isPreview=mode==='preview';
  const rateForm='<form id="quick-rating" class="stack" data-id="'+esc(id)+'">'+field('Personal rating','rating','number',score(entry)??'','min="0" max="100" step="1" required autofocus')+'<div class="dialog-actions"><button class="btn primary" type="submit">Save rating</button></div></form>';
  if(isPreview&&previewable(entry))loaded.add(id);
  dialog.classList.toggle('wide',isPreview);
  const body=isPreview?preview(entry,id,true)+link('Run details',href('run',id)):rateForm;
  dialog.innerHTML='<div class="dialog-head"><h2 id="quick-title">'+esc((isPreview?'':'Rate ')+entry.model)+'</h2>'+btn('Close','close-dialog')+'</div><div class="dialog-body">'+body+'</div>';
  dialog.showModal();
  dialog.querySelectorAll('iframe[data-inline]').forEach(loadFrame);
  dialog.addEventListener('close',()=>{if(isPreview)loaded.delete(id);dialog.replaceChildren();},{once:true});
}
function loadPreviews(){document.querySelectorAll('iframe[data-inline]').forEach(loadFrame);}
function render(force=false){
  closeControls();
  renderPending = false;
  const r=route(), key=r.name+'|'+r.id+'|'+r.q.toString();
  if(current!==key){
    if(r.name!=='compare'||!current.startsWith('compare|'))loaded.clear();
    if(!current.startsWith(r.name+'|'+r.id+'|'))filter={...filter,search:'',vendor:'',sort:'model'};
    current=key;if(!force)window.scrollTo(0,0);
  }
  const name=['home','run'].includes(r.name)?'gallery':r.name==='people'||r.name==='submit'?'prompts':r.name;
  nav(name);
  $('#content').innerHTML=Object.hasOwn(pages,r.name)?pages[r.name](r):missing('Page');
  enhanceControls($('#content'));
  document.title=($('#content h1')?.textContent||'Overview')+' | Benchmark Studio';
  loadPreviews();syncTray();
  if(r.name==='export')configureExport(r.q,exportContext(),alert);
}
function updateResults(){
  const target=$('#results');
  if(target)target.innerHTML=visibleRows(activeBrief(route().id));
  syncTray();
}
async function copy(text){
  try{await navigator.clipboard.writeText(text);alert('Copied to clipboard.');}catch{alert('Clipboard access unavailable.');}
}
function download(name,json){
  const url=URL.createObjectURL(new Blob([JSON.stringify(json,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2500);
}
document.addEventListener('click',event=>{
  const node=event.target.closest('button[data-action]');if(!node)return;
  const id=node.dataset.id, e=entryBy(id), r=route();
  switch(node.dataset.action){
  case 'quick-rate': if(e)openQuickDialog(e,'rating');break;
  case 'quick-preview': if(e)openQuickDialog(e,'preview');break;
  case 'close-dialog': $('#quick-dialog').close();break;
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
  case 'copy-prompt': {const p=brief(id).prompt?brief(id):(content.community||[]).find(x=>x.id===id);if(p?.prompt)copy(p.prompt);break;}
  case 'run-preview':loaded.add(id);render(true);break;
  case 'stop-preview':if($('#quick-dialog').open){$('#quick-dialog').close();break;}loaded.delete(id);render(true);break;
  case 'reload': case 'reload-all':render(true);break;
  case 'clear-rating': if(e){delete ratings[ratingKey(e)];persist('ratings',ratings,true);render(true);alert('Rating cleared.');}break;
  case 'run-json':if(e)download(slug(e.model)+'-run.json',{...e,evidence:runEvidence(e)});break;
  case 'restore':
    custom=null;
    catalog=withHostedPreviews(published,previewIndex);
    selected=[];
    persist('catalog',null,true);
    nextCatalogCheck=0;
    render(true);
    void syncPublishedCatalog();
    alert('Published catalog restored.');
    break;
  }
});
document.addEventListener('input',event=>{
  const t=event.target;
  if(t.id==='board-search'){const r=route(),scope=r.id||(groups().length===1?groups()[0]:'');filter.search=t.value;$('#board-results').innerHTML=leaderboardRows(scope?findEntries(scope):catalog.entries,r.q.get('axis')||'personal',r.q.get('provider')||'');}
  if(t.id==='search'){filter.search=t.value;updateResults();}
  if(t.id==='model-search')$('#model-results').innerHTML=modelRows(aggregate(catalog.entries).filter(m=>m.model.toLowerCase().includes(t.value.toLowerCase())));
  if(t.id==='prompt-search')$('#prompt-results').innerHTML=promptList(route().q.get('view'),t.value,$('#prompt-sort').value);
});
document.addEventListener('change',event=>{
  const t=event.target, r=route();
  if(t.matches(size)){phone=t.value==='phone';render(true);}
  if(t.id==='brief-select')location.hash=href('gallery',t.value,{tab:r.q.get('tab')||'gallery'});
  if(t.id==='theme'){persist('appearance',t.value);applyTheme();}
  if(['vendor','sort','layout'].includes(t.id)){filter[t.id]=t.value;if(t.id==='layout')persist('layout',t.value);updateResults();}
  if(t.id==='scope'||t.id==='board-provider')location.hash=href('leaderboard',t.id==='scope'?t.value:r.id,{axis:r.q.get('axis')||'personal',provider:t.id==='board-provider'?t.value:(r.q.get('provider')||'')});
  if(t.id==='trend-sort')location.hash=href(r.name,'',{sort:t.value});
  if(t.id==='prompt-sort')$('#prompt-results').innerHTML=promptList(r.q.get('view'),$('#prompt-search').value,t.value);
});
document.addEventListener('submit',async event=>{
  const form=event.target; if(!['repo-form','rating-form','quick-rating','estimate','evidence-form','submit-prompt'].includes(form.id))return;
  event.preventDefault();
  const data=Object.fromEntries(new FormData(form));
  if(form.id==='quick-rating'||form.id==='rating-form'){const e=entryBy(form.dataset.id), value=numberOrNull(data.rating);if(e&&value!=null&&value<=100){ratings[ratingKey(e)]=value;alert(persist('ratings',ratings,true)?'Personal rating saved.':'Rating saved for this session.');if(form.id==='quick-rating'){$('#quick-dialog').close();render(true);}}return;}
  if(form.id==='repo-form'){
    const status=$('#sync-status');const submit=form.querySelector('[type=submit]');submit.disabled=true;status.textContent='Reading repository…';
    try{
      const imported=preservePublishedEntries(await importRepository(repoPath(data.repo),data.branch,data.token),original);
      custom=isPublishedSource(imported)?null:imported;
      if(!custom){
        published=imported;
        persist(publishedCatalogKey,published);
      }
      catalog=custom||withHostedPreviews(published,previewIndex);
      selected=[];
      persist('catalog',custom,true);
      render(true);
      alert('Imported '+catalog.entries.length+' submissions.');
    }
    catch(error){status.textContent=error.message;submit.disabled=false;}finally{form.elements.token.value='';}
    return;
  }
  if(form.id==='estimate'){const {input,output,cached}=data;const result=quoteCost({input:numberOrNull(input),output:numberOrNull(output),cached:numberOrNull(cached)},content.models?.[form.dataset.id]?.rates);$('#estimate-result').textContent=result==null?'No matching published rate applies to these inputs.':'Estimated standard API charge '+money(result)+'.';return;}
  if(form.id==='evidence-form'){
    try {
      let usage; if(data.usage.trim()){usage=normalizeUsage(JSON.parse(data.usage),data.format);if(Object.values(usage).every(v=>v==null))throw Error('No recognized token fields.');}
      const item=entryBy(data.run);if(!item)throw Error('Select a valid result.');
      const seconds=numberOrNull(data.seconds),cost=numberOrNull(data.cost);
      const scores=Object.fromEntries(axes.map(([key])=>[key,numberOrNull(data['score-'+key])]).filter(([,value])=>value!=null&&value<=100));
      download(slug(item.model)+'-measurement.json',{id:item.id,evidence:{apiId:data.apiId.trim()||undefined,harness:data.harness.trim()||undefined,effort:data.effort.trim()||undefined,ttftMs:numberOrNull(data.ttft)??undefined,attempts:numberOrNull(data.attempts)??undefined,toolCalls:numberOrNull(data.toolCalls)??undefined,artifactHash:data.checksum.trim()||undefined,rubricRevision:data.rubric.trim()||undefined,status:data.status,notes:data.notes.trim()||undefined,scores,date:data.date||undefined,elapsedMs:seconds==null?undefined:seconds*1000,cost:cost==null?undefined:{amount:cost,currency:'USD'},usage,usageFormat:usage?'normalized':undefined,promptRevision:data.revision.trim()||undefined,source:safe(data.source)||undefined}});alert('Evidence JSON downloaded.');
    }catch(err){alert(err instanceof SyntaxError?'Enter valid JSON.':err.message);}return;
  }
  if(form.id==='submit-prompt'){
    const body='## Proposed prompt\n\n'+data.prompt.trim()+(safe(data.source)?'\n\nSource: '+safe(data.source):'');
    const url=githubWeb+'/issues/new?'+new URLSearchParams({title:data.title.trim(),body});
    $('#issue-handoff').innerHTML=url.length<=7000?external('Open draft on GitHub',url):external('Open GitHub issues',githubWeb+'/issues/new')+' '+btn('Copy prompt from the editor','copy-submission');
    $('#issue-handoff button')?.addEventListener('click',()=>copy(body));
  }
});
window.addEventListener('hashchange',()=>{if($('#quick-dialog').open)$('#quick-dialog').close();render();$('#content').focus({preventScroll:true});});
$('#quick-dialog').addEventListener('close',()=>queueMicrotask(renderCatalogUpdate));
window.addEventListener('focus',syncPublishedCatalog);
document.addEventListener('visibilitychange',syncPublishedCatalog);
setInterval(syncPublishedCatalog,catalogRefreshMs);
render();
void syncPublishedCatalog();
