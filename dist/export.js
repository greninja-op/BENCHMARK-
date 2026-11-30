const formats={wide:[1280,720,'Landscape 16:9'],square:[960,960,'Square 1:1'],vertical:[720,1280,'Vertical 9:16']};
const modeList=[['design','Design comparison'],['leaderboard','Leaderboard'],['history','Model history'],['usage','Plan allowance']];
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
  const {esc,opt}=c, mode=q.get('mode')||'design';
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
