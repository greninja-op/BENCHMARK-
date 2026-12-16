import { axes, cred, allowedStatus, labelStatus, normalizeUsage, runEvidence, publicScore } from './evidence-model.js';
export { axes, cred, allowedStatus, labelStatus, normalizeUsage, runEvidence, publicScore };

const finite = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
export const money = (amount, currency='USD', options={}) => finite(amount) && /^[A-Z]{3}$/.test(currency) ? new Intl.NumberFormat('en',{style:'currency',currency,maximumFractionDigits:Math.max(2,amount>0&&amount<0.01 ? 6 : 4),...options}).format(amount) : 'Not recorded';
export const numerical = n => finite(n) ? new Intl.NumberFormat('en',{maximumFractionDigits:3}).format(n) : 'Not recorded';
export const numberOrNull = n => n === '' || n == null ? null : finite(Number(n)) ? Number(n) : null;
export function duration(ms) {
  if (!finite(ms)) return 'Not recorded';
  if (ms < 1000) return numerical(ms) + ' ms';
  const seconds=ms/1000;
  if (seconds >= 3600) {
    const hours=Math.floor(seconds/3600), minutes=Math.floor(seconds%3600/60);
    return hours + 'h ' + minutes + 'm';
  }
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
