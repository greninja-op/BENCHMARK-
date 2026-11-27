import { importRepository, repoPath, providers, promptName } from './catalog.js';
import { icon } from './icons.js';
import { loadFrame } from './preview-frame.js';
import { axes, cred, slug, runKey, normalizeUsage, runEvidence, publicScore, ranks, aggregate, indexed, labelStatus, numberOrNull, numerical, duration, money, quoteCost, isoDate } from './data.js';
import { renderExport, configureExport } from './export.js';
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
const intro = (title,description='') => '<div class="intro"><h1>'+esc(title)+'</h1>'+(description?'<p>'+esc(description)+'</p>':'')+'</div>';
const head = (title, description='',action='') => '<div class="head"><div><h2>'+esc(title)+'</h2>'+(description?'<p>'+esc(description)+'</p>':'')+'</div>'+action+'</div>';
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
const asset = entry => safe(entry.screenshot||entry.still);
const provider = entry => entry.providerName||providers[entry.provider]?.[0]||'Other';
const modelKey = entry => entry.modelKey||slug(entry.model);
const renderRunLink = entry => '<a class="text-link" href="'+href('run',runKey(entry))+'">'+esc(entry.model)+'</a>';
const ratingKey = entry => JSON.stringify([catalog.repo.toLowerCase(),entry.id]);
const score = entry => ratings[ratingKey(entry)] ?? null;
const modelLink = entry => '<a class="text-link" href="'+href('models',modelKey(entry))+'">'+esc(entry.model)+'</a>';
const evidenceLink = () => external('Source repository',safe('https://github.com/'+catalog.repo));
let catalog = preserve(read('catalog',original,true));
const ratings = read('ratings',{},true);
let selected = [], filter={search:'',vendor:'',sort:'model',layout:read('layout','grid')}, current='', phone=false;
let toastTimer;
const loaded = new Set();
const theme = matchMedia('(prefers-color-scheme:light)');
const themeNames={dark:'Dark',light:'Light',system:'System'};
function applyTheme(){const prefs=read('theme','system');document.documentElement.dataset.theme=prefs==='system'?(theme.matches?'light':'dark'):prefs;}
applyTheme(); theme.addEventListener('change',applyTheme);
function preserve(data) {
  if(!Array.isArray(data?.entries)||typeof data.repo!=='string') return original;
  if(data.repo.toLowerCase()!==original.repo.toLowerCase()) return data;
  return {...data,entries:data.entries.map(e=>{
    const old=original.entries.find(item=>item.id===e.id);
    const same=old&&(data.revision===original.revision||e.treeSha&&e.treeSha===old.treeSha);
    return same?{...old,...e,key:old.key,screenshot:old.screenshot||e.screenshot,still:old.still||e.still,full:e.live||old.full||e.full,inline:old.inline||e.inline,evidence:e.evidence||old.evidence}:e;
  })};
}
function entryBy(id){return catalog.entries.find(entry=>runKey(entry)===id);}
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
const sections=[
  ['Explore',[['home','Overview','logo'],['gallery','Design Bench','grid'],['leaderboard','Leaderboard','chart'],['models','Models','layers'],['compare','Compare','compare']]],
  ['Research',[['history','Nerf Bench','chart'],['usage','Usage Bench','chart'],['prompts','Prompts','code'],['journal','Journal','list']]],
  ['Workspace',[['export','Export','desktop'],['settings','Settings','settings']]]
];
function nav(active){
  const core=sections[0][1], extra=sections.slice(1).flatMap(([,links])=>links);
  const navLink=([name,title])=>'<a href="'+href(name)+'" '+(active===name?'aria-current="page"':'')+'>'+esc(title)+'</a>';
  $('#topbar').innerHTML='<a class="brand" href="#/home">'+icon('logo')+'<span>Benchmark Studio</span></a><nav class="primary-nav" aria-label="Primary">'+map(core,navLink)+'</nav><details class="more-nav"><summary>More</summary><nav aria-label="Other pages">'+map(extra,navLink)+evidenceLink()+'</nav></details><select id="theme" aria-label="Site appearance">'+map(Object.entries(themeNames),([id,label])=>opt(id,label,read('theme','system')))+'</select>';
}
const groups = () => [...new Set(catalog.entries.map(entry=>entry.prompt))];
function findEntries(id){return catalog.entries.filter(entry=>entry.prompt===id);}
const previewable = entry => Boolean(safe(entry.live||entry.inline||entry.full));
function cover(entry,title=''){
  return asset(entry)?'<img src="'+esc(asset(entry))+'" loading="lazy" alt="'+esc(title||entry.model+' website screenshot')+'">':'<span class="missing">Screenshot unavailable</span>';
}
function suiteCards(){
  return '<div class="grid">'+map(groups(),id=>{const entries=findEntries(id), info=brief(id); const shot=entries.find(asset);
    return '<article class="card"><a class="cover" href="'+href('gallery',id)+'" aria-label="'+esc('Open '+info.title)+'">'+(shot?cover(shot,info.title+' benchmark screenshot'):'<span class="missing">No screenshot</span>')+'</a><div class="card-body"><h3><a href="'+href('gallery',id)+'">'+esc(info.title)+'</a></h3><p>'+esc(info.summary)+'</p><div class="row">'+'<p>'+entries.length+' runs · '+entries.filter(previewable).length+' replayable</p>'+'</div></div></article>';
  })+'</div>';
}
function home(){
  const main=groups()[0], info=main?brief(main):null, entries=catalog.entries;
  const runs=main?findEntries(main):[];
  const lead=runs.find(e=>e.model.includes('6.2 Sol')&&asset(e))||runs.find(asset);
  const series=runs.filter(e=>e!==lead&&asset(e)).slice(0,3);
  const measured=entries.filter(e=>runEvidence(e).usage?.total!=null).length;
  const feature=info?'<section class="feature"><div class="feature-main">'+(lead?'<a class="feature-image" href="'+href('run',runKey(lead))+'"><img src="'+esc(asset(lead))+'" alt="'+esc(lead.model+' website screenshot')+'" fetchpriority="high"></a>':'')+
    '<div class="feature-caption"><div><h2><a href="'+href('gallery',main)+'">'+esc(info.title)+'</a></h2><p>'+esc(info.summary)+'</p></div>'+link('Open benchmark',href('gallery',main),'primary')+'</div></div>'+
    '<div class="feature-side"><h2>More runs</h2>'+map(series,e=>'<a href="'+href('run',runKey(e))+'">'+cover(e)+'<span><strong>'+esc(e.model)+'</strong><span>'+esc(provider(e))+'</span></span></a>')+'<a class="feature-all" href="'+href('gallery',main)+'">All '+runs.length+' results</a></div></section>':notice('Connect a repository to publish a benchmark.');
  return '<div class="masthead">'+intro('Website benchmarks','Explore the sites each model built from the same brief.')+
    '<p class="masthead-count">'+entries.length+' runs · '+new Set(entries.map(provider)).size+' providers</p></div>'+feature+
    head('Research and scoring','Inspect measurements and track how results change.')+
    '<div class="research-list"><a href="'+href('leaderboard')+'"><strong>Leaderboard</strong><span>Published results, personal ratings and qualification coverage.</span></a><a href="'+href('models')+'"><strong>Model directory</strong><span>Provider specifications and '+measured+' runs with measured token totals.</span></a><a href="'+href('history')+'"><strong>Nerf Bench</strong><span>Compare dated model observations with a baseline.</span></a><a href="'+href('usage')+'"><strong>Usage Bench</strong><span>Track observed subscription allowances.</span></a></div>'+
    (groups().length>1?head('All benchmarks')+suiteCards():'');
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
function toolbar(entries){
  const options=[...new Map(entries.map(e=>[e.provider,provider(e)])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  return '<div class="toolbar"><input id="search" type="search" placeholder="Search by model, provider or ID" aria-label="Search runs" value="'+esc(filter.search)+'"><select id="vendor" aria-label="Provider">'+opt('','All providers',filter.vendor)+map(options,([id,label])=>opt(id,label,filter.vendor))+'</select><select id="sort" aria-label="Sort runs">'+map([['model','Model name'],['score','Public score'],['time','Generation time'],['cost','Recorded USD cost']],([id,label])=>opt(id,label,filter.sort))+'</select><select id="layout" aria-label="Gallery layout">'+opt('grid','Grid',filter.layout)+opt('list','List',filter.layout)+'</select></div>';
}
const statePill = e => pill(labelStatus(e.status),e.status==='qualified'?'good':/failed|disqualified/.test(e.status)?'bad':'');
const evidenceCost = e => e.cost&&e.cost.currency ? money(e.cost.amount,e.cost.currency) : 'Not recorded';
function runCard(entry){
  const e=runEvidence(entry),id=runKey(entry);
  return '<article class="card"><a class="cover" href="'+href('run',id)+'" aria-label="'+esc('Open '+entry.model)+'">'+cover(entry)+'</a><div class="card-body"><div class="row spread"><span class="small muted">'+esc(provider(entry))+'</span>'+statePill(e)+'</div><h3><a href="'+href('run',id)+'">'+esc(entry.model)+'</a></h3><p>'+esc(e.usage?.total!=null?numerical(e.usage.total)+' tokens':e.elapsedMs!=null?duration(e.elapsedMs)+' generation':'Usage not recorded')+(e.cost?' · '+esc(evidenceCost(e)):'')+'</p><div class="row">'+link('View run',href('run',id))+btn(selected.includes(id)?'Remove':'Compare','select',selected.includes(id)?'primary':'ghost',id)+'</div></div></article>';
}
function visibleRows(id){
  const entries=filterEntries(findEntries(id));
  const tab=route().q.get('tab');
  const count='<p class="small" aria-live="polite">'+entries.length+' of '+findEntries(id).length+' runs</p>';
  if(tab==='results') return count+table(['Model','Qualification','Published score','Tokens','Elapsed','Recorded cost','Personal'],entries.map(entry=>{
    const e=runEvidence(entry);
    return [renderRunLink(entry),statePill(e),esc(numerical(publicScore(entry))),esc(numerical(e.usage?.total)),esc(duration(e.elapsedMs)),esc(evidenceCost(e)),esc(score(entry)??'Unrated')];
  }));
  return count+(entries.length?'<div class="grid '+(filter.layout==='list'?'list':'')+'">'+map(entries,runCard)+'</div>':notice('No matching runs.'));
}
function gallery(id,q){
  if(!id) return intro('Design Bench','Browse the website briefs and discover what each model submitted.')+suiteCards();
  if(!groups().includes(id)) return missing('Benchmark');
  const info=brief(id),t=q.get('tab')||'gallery';
  return intro(info.title,info.summary,'Design Bench')+'<div class="tabs" aria-label="Benchmark views">'+map([['gallery','Gallery'],['results','Results'],['prompt','Prompt']],([value,label])=>'<a class="tab" '+(t===value?'aria-current="page"':'')+' href="'+href('gallery',id,{tab:value})+'">'+label+'</a>')+link('All benchmarks',href('gallery'))+link('Export',href('export','',{brief:id,mode:'design'}))+'</div>'+
    (t==='prompt'?promptPanel(id,info):toolbar(findEntries(id))+'<div class="stack" id="results">'+visibleRows(id)+'</div>');
}
function promptPanel(id,info){
  return '<div class="stack">'+tiles([['Revision',info.revision||'Not recorded'],['Source',info.provenance||'Brief summary only']])+group('Prompt text',(info.prompt?'<pre class="prompt">'+esc(info.prompt)+'</pre><div class="row">'+btn('Copy prompt','copy-prompt','',id)+external('Prompt source',safe(info.source))+'</div>':notice('No full prompt is attached.')))+(Array.isArray(info.criteria)?group('Acceptance criteria','<ul>'+map(info.criteria,item=>'<li>'+esc(item)+'</li>')+'</ul>'):'')+'</div>';
}
function preview(entry,id,small=false){
  if(!loaded.has(id)) return '<div class="preview-shell">'+(asset(entry)?'<img class="shot" src="'+esc(asset(entry))+'" alt="'+esc(entry.model+' screenshot')+'">':'')+'</div><div class="row">'+(previewable(entry)?btn('Run preview','run-preview','primary',id):'')+external('Open fullscreen',safe(entry.full||entry.live))+'</div>';
  const inline=safe(entry.inline), direct=safe(entry.live||entry.full);
  return '<div class="preview-shell"><iframe class="frame '+(phone?'phone':'')+'" title="'+esc(entry.model+' website preview')+'" sandbox="allow-scripts" referrerpolicy="no-referrer" '+(entry.live||!inline?'src="'+esc(direct)+'"':'data-inline="'+esc(inline)+'" data-poster="'+esc(asset(entry))+'"')+'></iframe></div><div class="row">'+btn('Stop preview','stop-preview','',id)+(!small?btn('Reload preview','reload','',id):'')+external('Open fullscreen',safe(entry.full||entry.live))+'</div>';
}
function run(id){
  const entry=entryBy(id);if(!entry)return missing('Run');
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
function compareIds(q){return [...new Set(q.has('runs')?q.getAll('runs'):selected)].filter(entryBy).slice(0,3);}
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
function leaderboard(id,q){
  const tab=q.get('axis')||'overall', scope=id||'', personal=tab==='personal', matrix=tab==='matrix';
  const pool=scope?findEntries(scope):catalog.entries;
  const models=aggregate(pool);
  const measured=entry=>personal?score(entry):publicScore(entry,tab);
  const winners=models.map(m=>({...m.entries.reduce((best,e)=>(measured(e)??-1)>(measured(best)??-1)?e:best,m.entries[0]),_sample:m.entries}));
  const providerFilter=q.get('provider')||'';
  const ranking=ranks(winners,measured).filter(r=>!providerFilter||r.entry.provider===providerFilter);
  const tabs=[...axes,['personal','Personal'],['matrix','Coverage']];
  return intro('Leaderboard','Rank each model by its best eligible run for the selected dimension. Personal ratings are stored in this browser.')+
    '<div class="toolbar"><label>Benchmark <select id="scope">'+opt('','All benchmarks',scope)+map(groups(),key=>opt(key,brief(key).title,scope))+'</select></label><label>Provider <select id="board-provider">'+opt('','All providers',providerFilter)+map([...new Set(pool.map(e=>e.provider))],v=>opt(v,providers[v]?.[0]||v,providerFilter))+'</select></label>'+link('Export leaderboard',href('export','',{mode:'leaderboard',axis:tab,brief:scope}))+'</div>'+
    '<div class="tabs" aria-label="Leaderboard metric">'+map(tabs,([key,label])=>'<a class="tab" '+(key===tab?'aria-current="page"':'')+' href="'+href('leaderboard',scope,{axis:key,...(providerFilter?{provider:providerFilter}:{})})+'">'+label+'</a>')+'</div>'+
    (matrix?table(['Model',...groups().map(id=>brief(id).title),'Qualified / attempted'],models.filter(m=>!providerFilter||m.entries[0].provider===providerFilter).map(m=>[modelLink(m.entries[0]),...groups().map(id=>{
      const matching=m.entries.filter(e=>e.prompt===id);return matching.length?map(matching,e=>'<a href="'+href('run',runKey(e))+'">'+statePill(runEvidence(e))+'</a>'):'Unattempted';
    }),m.entries.filter(e=>runEvidence(e).status==='qualified').length+' / '+m.entries.filter(e=>runEvidence(e).status!=='unattempted').length])):
    ((ranking.some(r=>r.score!=null)?'':notice(personal?'No personal ratings yet. Rate a run from its details page.':'Published scores will appear when runs have a qualification decision and a recorded rubric.'))+
    table(['Rank','Model','Provider','Score','Coverage','Sample run'],ranking.map(({entry,score:rating,rank})=>[rank??'—',modelLink(entry),esc(provider(entry)),rating==null?'Unranked':esc(numerical(rating))+'<div class="indicator" aria-hidden="true"><i style="width:'+rating+'%"></i></div>',esc(entry._sample.length+' runs'),'<a class="text-link" href="'+href('run',runKey(entry))+'">View run</a>']))));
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
  const title=usage?'Usage Bench':'Nerf Bench', description=usage?'Track each reported plan allowance against its first recorded measurement.':'Track each model’s performance against a documented baseline on the same brief.';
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
  const matches=(mode==='community'?content.community||[]:Object.entries({...content.briefs,...catalog.briefs}).map(([id,p])=>({...p,id}))).filter(p=>[p.title,p.prompt,p.author].join(' ').toLowerCase().includes(text.toLowerCase()));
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
  return intro('Workspace settings','Connect a GitHub catalog or prepare a run record from a provider response.')+'<div class="grid two">'+group('GitHub source','<form id="repo-form" class="stack">'+field('Repository','repo','text',catalog.repo,'required')+field('Branch','branch','text',catalog.branch||'')+field('Read-only token for private repositories','token','password','','autocomplete="off"')+'<div class="row"><button class="btn primary" type="submit">Sync GitHub</button>'+btn('Restore published catalog','restore')+'</div><p id="sync-status" role="status">A token is used for this request only. The imported catalog is stored in this browser.</p></form>')+
    group('Prepare run evidence','<form id="evidence-form" class="stack"><label class="field">Run<select name="run" required>'+opt('','Select a result','')+map(catalog.entries,e=>opt(runKey(e),e.model+' · '+brief(e.prompt).title,''))+'</select></label><div class="fields">'+field('Exact API model ID','apiId')+field('Run date','date','date')+field('Generation seconds','seconds','number','','min="0" step="0.001"')+field('Recorded USD cost','cost','number','','min="0" step="0.000001"')+field('Prompt revision','revision')+field('Evidence URL','source','url')+field('Harness or IDE','harness')+field('Reasoning effort','effort')+field('Time to first token in milliseconds','ttft','number','','min="0" step="1"')+field('Number of attempts','attempts','number','','min="0" step="1"')+field('Tool calls','toolCalls','number','','min="0" step="1"')+field('Artifact checksum','checksum')+field('Rubric revision','rubric')+'</div><label class="field">Qualification<select name="status">'+map(['ungraded','qualified','disqualified','failed','unattempted'],key=>opt(key,labelStatus(key),'ungraded'))+'</select></label><details><summary>Published rubric scores</summary><div class="fields">'+map(axes,([key,label])=>field(label,'score-'+key,'number','','min="0" max="100" step="1"'))+'</div></details><label class="field">Run notes<textarea name="notes" maxlength="3000"></textarea></label><label class="field">Provider payload<select name="format">'+map([['normalized','Normalized'],['openai','OpenAI'],['anthropic','Anthropic'],['google','Google Gemini']],([key,label])=>opt(key,label,'normalized'))+'</select></label><label class="field">Usage object JSON<textarea name="usage" placeholder="{&quot;input&quot;: 1200, &quot;output&quot;: 450}"></textarea></label><div><button class="btn primary" type="submit">Download JSON</button></div><p>Exports only recognized token fields. Add the resulting record to the benchmark repository after review.</p></form>')+'</div>';
}
function missing(type){return intro(type+' unavailable','This item is absent from the active catalog.')+link('Return to benchmarks',href('gallery'),'primary');}
const pages={home:()=>home(),gallery:({id,q})=>gallery(id,q),run:({id})=>run(id),leaderboard:({id,q})=>leaderboard(id,q),models:({id})=>modelDirectory(id),compare:({q})=>compare(q),history:({id,q})=>history(id,q),usage:({id,q})=>history(id,q,true),prompts:({id,q})=>prompts(id,q),people:({id})=>intro(id,'Published community contributions.')+promptList('community',id),submit:()=>submit(),journal:({id})=>journal(id),method:()=>method(),settings:()=>settings(),privacy:()=>intro('Privacy','Theme, catalog and personal ratings are stored in your browser.')+group('External services','<p>GitHub catalog sync goes directly to GitHub. Previewing a submission may load external resources used by the original project. Benchmark Studio installs no advertising or analytics scripts.</p>')+group('Site support','<p>For sponsorship and project inquiries, use the repository’s discussion channel.</p>'+external('Open project discussions',githubWeb+'/discussions')),export:({q})=>renderExport(q,exportContext())};
function exportContext(){return {entries:catalog.entries,brief,runKey,publicScore,score,asset,evidenceCost,histories:content.histories||[],plans:content.plans||[],runEvidence,duration,numerical,esc,href,opt,link};}
function syncTray(){
  const show=selected.length&&['home','gallery','run','leaderboard'].includes(route().name);
  $('#tray').innerHTML=show?'<div class="row"><strong>'+selected.length+' selected</strong>'+link('Compare',compareHref(selected),'primary')+btn('Clear','clear-selection')+'</div>':'';
}
function loadPreviews(){document.querySelectorAll('iframe[data-inline]').forEach(loadFrame);}
function render(force=false){
  const r=route(), key=r.name+'|'+r.id+'|'+r.q.toString();
  if(current!==key){
    if(r.name!=='compare'||!current.startsWith('compare|'))loaded.clear();
    if(!current.startsWith(r.name+'|'+r.id+'|'))filter={...filter,search:'',vendor:'',sort:'model'};
    current=key;if(!force)window.scrollTo(0,0);
  }
  const name=r.name==='run'?'gallery':r.name==='people'||r.name==='submit'?'prompts':r.name;
  nav(name);
  $('#content').innerHTML=Object.hasOwn(pages,r.name)?pages[r.name](r):missing('Page');
  document.title=($('#content h1')?.textContent||'Overview')+' | Benchmark Studio';
  loadPreviews();syncTray();
  if(r.name==='export')configureExport(r.q,exportContext(),alert);
}
function updateResults(){
  const target=$('#results');
  if(target)target.innerHTML=visibleRows(route().id);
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
  case 'select':
    if(!e)return;
    if(selected.includes(id))selected=selected.filter(x=>x!==id);
    else if(selected.length<3)selected.push(id);
    else return alert('Select up to three runs.');
    if(r.name==='gallery'){updateResults();[...document.querySelectorAll('[data-action=select]')].find(x=>x.dataset.id===id)?.focus();}
    else render(true);
    break;
  case 'remove-compare': {const ids=compareIds(r.q).filter(it=>it!==id);selected=ids;location.hash=compareHref(ids);break;}
  case 'clear-selection': selected=[];render(true);break;
  case 'swap': location.hash=compareHref(compareIds(r.q).reverse());break;
  case 'share-compare': copy(new URL(compareHref(compareIds(r.q)),location.href).href);break;
  case 'copy-url':copy(location.href);break;
  case 'copy-prompt': {const p=brief(id).prompt?brief(id):(content.community||[]).find(x=>x.id===id);if(p?.prompt)copy(p.prompt);break;}
  case 'run-preview':loaded.add(id);render(true);break;
  case 'stop-preview':loaded.delete(id);render(true);break;
  case 'reload': case 'reload-all':render(true);break;
  case 'clear-rating': if(e){delete ratings[ratingKey(e)];persist('ratings',ratings,true);render(true);alert('Rating cleared.');}break;
  case 'run-json':if(e)download(slug(e.model)+'-run.json',{...e,evidence:runEvidence(e)});break;
  case 'restore':catalog=original;selected=[];persist('catalog',original,true);render(true);alert('Published catalog restored.');break;
  }
});
document.addEventListener('input',event=>{
  const t=event.target;
  if(t.id==='search'){filter.search=t.value;updateResults();}
  if(t.id==='model-search')$('#model-results').innerHTML=modelRows(aggregate(catalog.entries).filter(m=>m.model.toLowerCase().includes(t.value.toLowerCase())));
  if(t.id==='prompt-search')$('#prompt-results').innerHTML=promptList(route().q.get('view'),t.value,$('#prompt-sort').value);
});
document.addEventListener('change',event=>{
  const t=event.target, r=route();
  if(t.matches(size)){phone=t.value==='phone';render(true);}
  if(t.id==='theme'){persist('theme',t.value);applyTheme();}
  if(['vendor','sort','layout'].includes(t.id)){filter[t.id]=t.value;if(t.id==='layout')persist('layout',t.value);updateResults();}
  if(t.id==='scope'||t.id==='board-provider')location.hash=href('leaderboard',t.id==='scope'?t.value:r.id,{axis:r.q.get('axis')||'overall',provider:t.id==='board-provider'?t.value:(r.q.get('provider')||'')});
  if(t.id==='trend-sort')location.hash=href(r.name,'',{sort:t.value});
  if(t.id==='prompt-sort')$('#prompt-results').innerHTML=promptList(r.q.get('view'),$('#prompt-search').value,t.value);
});
document.addEventListener('submit',async event=>{
  const form=event.target; if(!['repo-form','rating-form','estimate','evidence-form','submit-prompt'].includes(form.id))return;
  event.preventDefault();
  const data=Object.fromEntries(new FormData(form));
  if(form.id==='rating-form'){const e=entryBy(form.dataset.id), value=numberOrNull(data.rating);if(e&&value!=null&&value<=100){ratings[ratingKey(e)]=value;alert(persist('ratings',ratings,true)?'Personal rating saved.':'Rating saved for this session.');}return;}
  if(form.id==='repo-form'){
    const status=$('#sync-status');const submit=form.querySelector('[type=submit]');submit.disabled=true;status.textContent='Reading repository…';
    try{catalog=preserve(await importRepository(repoPath(data.repo),data.branch,data.token));selected=[];persist('catalog',catalog,true);render(true);alert('Imported '+catalog.entries.length+' submissions.');}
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
window.addEventListener('hashchange',()=>{render();$('#content').focus({preventScroll:true});});render();
