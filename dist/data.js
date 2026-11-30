const finite = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const token = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const obj = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const add = (a,b) => a == null || b == null ? null : a+b;
export const money = (amount, currency='USD') => finite(amount) && /^[A-Z]{3}$/.test(currency) ? new Intl.NumberFormat('en',{style:'currency',currency,maximumFractionDigits:Math.max(2,amount>0&&amount<0.01 ? 6 : 4)}).format(amount) : 'Not recorded';
export const numerical = n => finite(n) ? new Intl.NumberFormat('en',{maximumFractionDigits:3}).format(n) : 'Not recorded';
export const numberOrNull = n => n === '' || n == null ? null : finite(Number(n)) ? Number(n) : null;
export function duration(ms) {
  if (!finite(ms)) return 'Not recorded';
  if (ms < 1000) return numerical(ms) + ' ms';
  const seconds=ms/1000;
  return seconds < 60 ? numerical(seconds) + ' s' : Math.floor(seconds/60) + 'm ' + Math.floor(seconds%60) + 's';
}
export const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const runKey = entry => entry.id;

export function resolveRun(entries, id) {
  if (!id) return undefined;
  const exact = entries.find(entry => runKey(entry) === id);
  if (exact) return exact;
  // Keep unambiguous older links working. Category keys never identify a run.
  const matches = entries.filter(entry => id !== slug(entry.prompt) &&
    [entry.key, entry.legacyKey, entry.full?.match(/previews\/([^/]+)\//)?.[1]].includes(id));
  return matches.length === 1 ? matches[0] : undefined;
}
export const axes = [['overall','Overall'],['adherence','Brief adherence'],['visual','Visual quality'],['interaction','Interaction'],['responsive','Responsiveness'],['complete','Completeness']];
export const cred = [['input','Input tokens'],['output','Output tokens'],['total','Total tokens'],['cached','Cache-read tokens'],['cacheWrite','Cache-write tokens'],['reasoning','Reasoning tokens'],['tool','Tool-prompt tokens']];
export const allowedStatus = ['ungraded','qualified','disqualified','failed','unattempted'];
export const labelStatus = value => ({qualified:'Qualified',disqualified:'Disqualified',failed:'Failed',unattempted:'Unattempted'}[value] || 'Ungraded');
export function normalizeUsage(raw, vendor) {
  const root=obj(raw);
  const u=obj(root.usageMetadata ?? root.usage ?? root);
  let input, output, total, cached, cacheWrite, reasoning, tool;
  if (vendor==='anthropic') {
    const net=token(u.input_tokens);
    cached=token(u.cache_read_input_tokens);
    cacheWrite=token(u.cache_creation_input_tokens);
    input=net == null ? null : net+(cached??0)+(cacheWrite??0);
    output=token(u.output_tokens);
    reasoning=null;
  } else if (vendor==='google') {
    input=token(u.promptTokenCount);
    output=token(u.candidatesTokenCount);
    total=token(u.totalTokenCount);
    cached=token(u.cachedContentTokenCount);
    reasoning=token(u.thoughtsTokenCount);
    tool=token(u.toolUsePromptTokenCount);
  } else if (vendor==='openai') {
    input=token(u.input_tokens ?? u.prompt_tokens);
    output=token(u.output_tokens ?? u.completion_tokens);
    total=token(u.total_tokens);
    cached=token((u.input_tokens_details ?? u.prompt_tokens_details)?.cached_tokens);
    reasoning=token((u.output_tokens_details ?? u.completion_tokens_details)?.reasoning_tokens);
    cacheWrite=token((u.input_tokens_details ?? u.prompt_tokens_details)?.cache_write_tokens);
  } else {
    ({input,output,total,cached,cacheWrite,reasoning,tool}=Object.fromEntries(cred.map(([key])=>[key,token(u[key])])));
  }
  if (vendor!=='google') total=total??add(input,output);
  return {input:input??null,output:output??null,total:total??null,cached:cached??null,cacheWrite:cacheWrite??null,reasoning:reasoning??null,tool:tool??null};
}
export function runEvidence(entry) {
  const e=obj(entry.evidence);
  const usage=e.usage && normalizeUsage(e.usage,e.usageFormat || 'normalized');
  return {...e, usage, status:allowedStatus.includes(e.status)?e.status:'ungraded'};
}
export function publicScore(entry,axis='overall') {
  const e=runEvidence(entry);
  const valid=n=>finite(n)&&n<=100;
  if(e.status!=='qualified') return null;
  if(valid(e.scores?.[axis])) return e.scores[axis];
  if(axis!=='overall') return null;
  const values=axes.slice(1).map(([id])=>e.scores?.[id]);
  return values.every(valid) ? Math.round(values.reduce((a,b)=>a+b,0)/values.length) : null;
}
export function ranks(entries, get) {
  const ordered=[...entries].sort((a,b)=>(get(b)??-1)-(get(a)??-1)||a.model.localeCompare(b.model));
  return ordered.map(entry=>({entry,score:get(entry),rank:get(entry)==null ? null : ordered.findIndex(other=>get(other)===get(entry))+1}));
}
export function aggregate(entries) {
  const groups=new Map();
  for(const entry of entries){
    const key=entry.modelKey||slug(entry.model), current=groups.get(key)||{key,model:entry.model,entries:[]};
    current.entries.push(entry); groups.set(key,current);
  }
  return [...groups.values()].sort((a,b)=>a.model.localeCompare(b.model));
}
export function observations(items,key) {
  return (Array.isArray(items)?items:[]).filter(x=>x&&typeof x.date==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&finite(x[key])).sort((a,b)=>a.date.localeCompare(b.date));
}
export function indexed(items,key) {
  const all=observations(items,key);
  return all[0]?.[key]>0 ? all.map(x=>({...x,index:x[key]/all[0][key]*100})) : [];
}
export function quoteCost({input,output,cached},rates){
  if(!finite(input)||!finite(output)||!finite(rates?.input)||!finite(rates?.output)) return null;
  const hits=finite(cached)?cached:0;
  if((rates.limit&&input>rates.limit)||hits>input||hits>0&&!finite(rates.cached)) return null;
  return ((input-hits)*rates.input+output*rates.output+hits*(rates.cached||0))/1e6;
}
export const isoDate = date => {const d=new Date(date);return date&&Number.isFinite(+d)?d.toISOString().slice(0,10):'Not recorded';};
