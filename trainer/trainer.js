'use strict';
const $ = id => document.getElementById(id);
const all = [...(window.trainingMoves || []), ...(window.impactMoves || [])];
const byId = new Map(all.map(m => [m.id, m]));
const fps = 60, ms = 1000/fps;
const ui = {mode:'strike', phase:'setup', generation:0, sources:new Set(), audio:null, buffers:new Map(), trial:null};
const saved = {
 get(k, def){try{return localStorage.getItem('sf6drill:'+k) ?? def;}catch{return def;}},
 set(k,v){try{localStorage.setItem('sf6drill:'+k,v);}catch{}},
 clear(k){try{localStorage.removeItem('sf6drill:'+k);}catch{}}
};
const pick = xs => xs[Math.floor(Math.random()*xs.length)];
const localFx=window.localSounds;
const selected = () => byId.get($('move').value);
const childStart = m => Number.isInteger(m.branchFrame) && m.branchFrame>=1 ? m.branchFrame : null;
const targetFrame = m => {
 if(!m || !Number.isFinite(m.hit))return null;
 const v=Number(saved.get(m.id,m.hit));return Number.isInteger(v)&&v>0?v:m.hit;
};
function selectOptions(el,pairs,previous){
 el.replaceChildren(...pairs.map(([key,title])=>new Option(title,key)));
 if(pairs.some(p=>p[0]===previous))el.value=previous;
}
function metrics(el,m){
 el.replaceChildren();
 if(!m)return;
 for(const [key,v] of [['发生',m.startup],['持续',m.duration??m.active],['收招',m.recovery],['打防',m.block]]){
  const d=document.createElement('div'),label=document.createElement('small'),n=document.createElement('strong');
  d.className='stat';label.textContent=key;n.textContent=v==null||v===''?'—':String(v).replace(/(\d+) total frames?/gi,'全动作 '+String.fromCharCode(36)+'1 帧');
  d.append(label,n);el.append(d);
 }
}
function available(){return all.filter(m=>m.reviewed && m.mode===ui.mode);}
function mode(value){
 if(ui.phase==='loading'){release();ui.phase='setup';}
 ui.mode=value;
 $('impact').setAttribute('aria-pressed',value==='impact');
 $('normal').setAttribute('aria-pressed',value==='strike');
 selectOptions($('fighter'),Array.from(new Map(available().map(m=>[m.slug,m.char]))),$('fighter').value);
 fighter();
}
function fighter(){
 if(ui.phase==='loading'){release();ui.phase='setup';}
 const list=available().filter(m=>m.slug===$('fighter').value);
 selectOptions($('move'),list.map(m=>[m.id,m.name]),$('move').value);
 $('mix').checked=false;configure();
}
function branches(m){return m?.group ? all.filter(b=>b.group===m.group && b.parentId===m.parentId && childStart(b)!==null) : [];}
function optionsForMix(m){
 const p=m&&byId.get(m.parentId),siblings=branches(m);
 if(siblings.length===1&&p?.allowNoFollowUp){
  return [...siblings,{...m,id:m.id+'-stop',name:'只出起手',stop:true,clips:[],hit:null,active:'',startup:0}];
 }
 return siblings;
}
function configure(){
 if(ui.phase==='loading'||ui.phase==='preview'){release();ui.phase='setup';}
 const m=selected(),p=m&&byId.get(m.parentId),siblings=optionsForMix(m);
 metrics($('summary'),m);$('mixBox').hidden=!p||siblings.length<2;
 if($('mixBox').hidden)$('mix').checked=false;
 $('hit').value=m?targetFrame(m)??'':'';
 $('lag').value=saved.get('latency',0);
 const messages=[];
 if(m?.scenario)messages.push(m.scenario);
 if(p&&targetFrame(p)!==null)messages.push('起手和目标分支各点一次，间隔按连续动作帧计算。');
 if(m?.en==='Slam Dunk')messages.push('游戏中此派生要求前招命中；本练习可连续练两次精防。');
 if(m?.group && siblings.some(b=>b!==m && ((!b.clips.length&&!m.clips.length)||b.clips.some(c=>m.clips.some(a=>a.url===c.url)))))messages.push('同组部分分支共用语音。');
 if(m && m.command?.includes('派生')&&!p)messages.push('前置动作尚待核实。');
 const voices=m?.clips.filter(c=>!localFx.isEffect(c));
 if(m && !p && voices.length && voices.every(c=>c.frame>=targetFrame(m)))messages.push('这招的语音从命中当帧或之后响起，可参考招式音效和帧数条。');
 if(m && !voices.length)messages.push(m.silentBranch?'该派生本身无台词，会先播放起手语音。':'此招没有已匹配的独立语音。');
 if(m && p && childStart(m)===null)messages.push('最早派生时序待核实。');
 if(!m)messages.push('未能加载招式数据。');
 $('notice').textContent=messages.join(' ');
 $('go').disabled=!m||(m.command?.includes('派生')&&!p)||(m.parentId&&(!p||childStart(m)===null))||targetFrame(m)===null;
 showSource();
}
function updateHit(){
 const m=selected();if(!m)return false;
 if(!$('hit').checkValidity()||!/^\d+$/.test($('hit').value)||Number($('hit').value)<1){$('hit').reportValidity();return false;}
 saved.set(m.id,Number($('hit').value));return true;
}
function release(){
 ui.generation++;
 clearTimeout(ui.previewEnd);
 window.parryFeedback.reset();
 cancelAnimationFrame(ui.raf);
 for(const s of ui.sources){try{s.stop();}catch{}}
 ui.sources.clear();
}
function home(){
 release();ui.phase='setup';ui.trial=null;$('training').hidden=true;$('setup').hidden=false;configure();
}
async function buffer(url){
 if(!ui.buffers.has(url)){
  const bytes=window.embeddedAudio?.has(url)?window.embeddedAudio.bytes(url):
   fetch(url).then(r=>{if(!r.ok)throw Error('无法读取音频 '+url);return r.arrayBuffer();});
  const task=bytes.then(b=>ui.audio.decodeAudioData(b));
  ui.buffers.set(url,task);task.catch(()=>ui.buffers.delete(url));
 }
 return ui.buffers.get(url);
}
function sound(buf,t,level=1,cutoff){
 if(!buf)return;
 const node=ui.audio.createBufferSource();node.buffer=buf;const gain=ui.audio.createGain();gain.gain.value=level;node.connect(gain);gain.connect(ui.audio.destination);
 node.onended=()=>{ui.sources.delete(node);node.disconnect();gain.disconnect();};ui.sources.add(node);node.start(t);
 if(cutoff && cutoff<t+buf.duration){
  gain.gain.setValueAtTime(level,Math.max(t,cutoff-.006));
  gain.gain.linearRampToValueAtTime(0,cutoff);node.stop(cutoff);
 }
}
function audioPerf(t){
 const a=ui.audio, stamp=a.getOutputTimestamp?.();
 if(stamp && stamp.performanceTime>0)return stamp.performanceTime+(t-stamp.contextTime)*1000;
 return performance.now()+(t-a.currentTime+(a.outputLatency||0))*1000;
}
const phaseCache=new Map();
function phases(m){
 if(!m)return null;
 if(phaseCache.has(m))return phaseCache.get(m);
 const active=String(m.active??'');
 const startup=Number(m.startup)||0;
 const ranges=[...active.matchAll(/(\d+)\s*(?:-\s*(\d+))?/g)].map(x=>[+x[1],+(x[2]??x[1])]);
 const last=ranges.length?Math.max(...ranges.map(r=>r[1])):startup;
 const recovery=String(m.recovery??'').trim(),total=recovery.match(/^\*?(\d+) total frames?/i);
 const end=total?+total[1]:last+(/^\*?\d+$/.test(recovery)?parseInt(recovery.replace('*',''),10):0);
 const data={startup,ranges,last,end};phaseCache.set(m,data);return data;
}
function lastFrame(m){return Math.max(targetFrame(m)||0,phases(m).end);}
function phaseColor(m,f){
 const p=phases(m);
 if(!p||f<1)return '#45404f';
 if(f<p.startup)return '#9de369';
 if(p.ranges.some(([a,b])=>f>=a&&f<=b))return '#ff666d';
 if(f>p.last&&f<=p.end)return '#659dff';
 return '#45404f';
}
function segments(move,duration){
 const parent=byId.get(move.parentId),begin=parent?childStart(move)||1:1;
 const parts=[];
 if(parent && (move.stop || begin>1))parts.push({move:parent,at:1,length:move.stop?duration:begin-1,opener:!move.stop});
 if(!move.stop && begin<=duration)parts.push({move,at:begin,length:duration-begin+1});
 return parts;
}
function auditionParts(){
 const m=selected();
 if(!m)return [];
 return segments(m,(childStart(m)||1)-1+lastFrame(m));
}
function showSource(){
 const m=selected(),local=$('fxSource').value==='local',parts=auditionParts();
 const layers=local?parts.flatMap(p=>localFx.cues(p.move,p.length)):[],hasFx=!local||layers.length>0;
 const needsFile=local && !hasFx;
 $('sourceHint').hidden=!needsFile || localFx.hasSelection;
 $('fxExample').textContent=m?'整招录音可命名为 '+m.id+'.wav，从出招第 1 帧播放。':'';
 $('forgetFx').hidden=!localFx.hasSelection;
 $('preview').disabled=!m || ui.phase==='loading' || (hasFx && !$('effects').valueAsNumber);
 $('preview').textContent=ui.phase==='preview'?'停止试听':needsFile?(localFx.reconnectable?'重新连接':'选择音源'):'试听音效';
 let message='合成音效';
 if(local){
  if(needsFile)message=localFx.reconnectable?'点右侧按钮恢复本地原声':localFx.hasSelection?'这招未匹配到录音':'请选择 re_chunk_000.pak 或招式录音';
  else if(layers.some(c=>c.file))message='本地录音'+(layers.some(c=>c.bank!=null||c.urls)?' + 原声':'');
  else if(localFx.connected||layers.some(c=>c.urls)){
   const main=parts.flatMap(p=>localFx.cues(p.move,p.length).filter(c=>['skill','char','act_cmn'].includes(c.kind)).map(c=>p.at+c.frame-1));
   message=(localFx.connected?'本地资源包':'内置原声')+(main.length?' · 主音效从第 '+main[0]+' 帧开始':'');
  }
  else message='已有衣饰声 · 可选择原声包补全';
 }
 if(hasFx && !$('effects').valueAsNumber)message+=' · 已静音';
 $('fxStatus').textContent=message;
 return needsFile;
}
async function importSound(files){
 if(ui.phase!=='setup')home();
 const version=ui.generation;
 try{
  const message=files?await localFx.attach(files):await localFx.openPicker($('fxFiles'));
  if(message){
   $('fxSource').value='local';saved.set('fxSource','local');
   if(ui.phase!=='setup')home();
   configure();$('notice').textContent=message;
  }
 }catch(err){
  if(version===ui.generation)$('fxStatus').textContent=err.message||'无法打开本地音源。';
 }
}
async function readyAudio(){
 ui.audio??=new (window.AudioContext||window.webkitAudioContext)();
 await ui.audio.resume();
}
// Preview and training must use the same 1-based timeline and mix. The intro's
// last legal trigger is the frame immediately before the chosen branch.
async function prepareTracks(parts,withVoice){
 const fxLevel=Number($('effects').value)/100,voiceLevel=Number($('voice').value)/100;
 const tracks=[];
 for(const {move:m,at,length,opener} of parts){
  const clip=withVoice && voiceLevel && pick(m.clips.filter(c=>!localFx.isEffect(c)));
  if(clip && clip.frame<=length)tracks.push({audio:buffer(clip.url),at:at+clip.frame-1,level:voiceLevel,kind:'voice'});
  if(!fxLevel)continue;
  if($('fxSource').value==='local'){
   for(const track of localFx.tracks(ui.audio,m,at,length,fxLevel,buffer)){
    if(opener && track.kind==='take')track.cut=at+length;
    tracks.push(track);
   }
  }else{
   const recording=pick(m.clips.filter(localFx.isEffect));
   if(recording && recording.frame<=length){
    tracks.push({audio:buffer(recording.url),at:at+recording.frame-1,level:fxLevel,kind:'cloth'});
   }else{
    const fx=window.moveSounds.render(ui.audio,m,length,fps);
    if(fx)tracks.push({audio:fx,at,level:fxLevel,kind:'synth'});
   }
  }
 }
 return Promise.all(tracks.map(async track=>{
  try{return {...track,audio:await track.audio};}
  catch(e){
   if(track.kind==='voice')throw e;
   throw Error('招式音效读取失败，请重新选择音源或将招式音量调为 0。');
  }
 }));
}
function schedule(tracks,startAt){
 let end=startAt;
 for(const c of tracks){
  const when=startAt+(c.at-1)/fps,cut=c.cut?startAt+(c.cut-1)/fps:undefined;
  sound(c.audio,when,c.level,cut);
  end=Math.max(end,Math.min(cut??Infinity,when+c.audio.duration));
 }
 return end;
}
async function preview(){
 if(ui.phase==='preview'){home();return;}
 if(ui.phase!=='setup')return;
 if(showSource()){
  if(!localFx.reconnectable)return importSound();
  try{
   if(await localFx.reconnect()){configure();return;}
  }catch{ /* The original file may have moved. */ }
  $('fxStatus').textContent='请在训练设置中重新选择音源。';return;
 }
 release();const version=ui.generation;
 ui.phase='preview';showSource();$('fxStatus').textContent='正在准备试听…';
 try{
  await readyAudio();
  if(version!==ui.generation)return;
  const tracks=await prepareTracks(auditionParts(),false);
  if(version!==ui.generation)return;
  if(!tracks.length){home();return;}
  const end=schedule(tracks,ui.audio.currentTime+.05);
  $('fxStatus').textContent='正在试听 · 仅招式音效';
  ui.previewEnd=setTimeout(()=>{if(version===ui.generation)home();},(end-ui.audio.currentTime)*1000+100);
 }catch(err){
  if(version===ui.generation){home();$('fxStatus').textContent=err.message;}
 }
}
async function start(){
 if(ui.phase==='loading'||!selected()||!updateHit())return;
 release();const version=ui.generation;
 const chosen=selected();
 const mix=$('mix').checked, pool=mix?optionsForMix(chosen):[chosen];
 const actual=pick(pool),parent=byId.get(actual.parentId),begin=parent?(childStart(actual)??1):1;
 const expect=[];
 if(parent){const f=targetFrame(parent);if(f!==null)expect.push({f,label:parent.name});}
 const childHit=targetFrame(actual);
 if(actual.id===chosen.id && Number.isFinite(childHit))expect.push({f:begin+childHit-1,label:chosen.name});
 const duration=Math.max(1,...pool.map(m=>(childStart(m)||1)-1+lastFrame(m)),...expect.map(e=>e.f));
 ui.phase='loading';$('go').disabled=true;$('again').disabled=true;$('notice').textContent='正在准备语音和招式音效…';
 try{
  showSource();
  await readyAudio();
  if(version!==ui.generation)return;
  const [ding,tracks]=await Promise.all([
   buffer('sounds/perfect-parry.wav').catch(()=>null),
   prepareTracks(segments(actual,duration),true)
  ]);
  if(version!==ui.generation)return;
  const startAt=ui.audio.currentTime+0.35+Math.random()*0.4;
  const tr={chosen,actual,begin,mix,duration,expect,ding,pressed:[],bad:[],startAt,lag:Number($('lag').value)||0};
  ui.trial=tr;ui.phase='playing';
  $('setup').hidden=true;$('training').hidden=false;$('outcome').hidden=true;
  $('title').textContent=chosen.name;metrics($('stats'),chosen);
  $('training').focus({preventScroll:true});
  schedule(tracks,startAt);
  tr.origin=audioPerf(startAt);paint();
 }catch(err){if(version===ui.generation){home();$('notice').textContent=err.message||'无法播放训练音频';}}
 finally{if(ui.phase!=='loading')$('again').disabled=false;}
}
function drawTimeline(tr,frame,review=false){
 const canvas=$('rail'),width=Math.max(1,canvas.clientWidth),height=36,dpr=devicePixelRatio||1;
 if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
 }
 const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
 ctx.clearRect(0,0,width,height);
 const total=tr.duration,pitch=width/total;
 for(let f=1;f<=total;f++){
  const move=tr.mix&&!review?tr.chosen:tr.actual;
  const start=tr.mix&&!review?(childStart(move)||1):tr.begin;
  const isParent=f<start;
  const color=phaseColor(isParent?byId.get(move.parentId):move,isParent?f:f-start+1);
  ctx.fillStyle=tr.pressed.includes(f)?'#ffffff':f<=frame?color:'#45404f';
  ctx.fillRect((f-1)*pitch,0,Math.max(.5,pitch-Math.min(1,pitch*.2)),f%5===0?20:16);
 }
 ctx.font='11px Consolas, monospace';ctx.fillStyle='#b5adc0';
 const every=Math.max(10,Math.ceil(total*32/width/10)*10);
 for(let f=every;f<total;f+=every)ctx.fillText(String(f),(f-1)*pitch,33);

}
function paint(){
 if(ui.phase!=='playing')return;
 const tr=ui.trial,frame=Math.max(0,Math.floor((performance.now()-tr.origin)/ms)+1);
 $('frame').value=Math.min(frame,tr.duration)+' F';drawTimeline(tr,frame);
 if(frame>tr.duration+Math.ceil(Math.max(0,tr.lag)/ms)){finish();return;}
 ui.raf=requestAnimationFrame(paint);
}
function tap(time,x,y){
 if(ui.phase!=='playing')return;
 const t=ui.trial,f=Math.floor((time-t.origin-t.lag)/ms)+1;
 const hit=t.expect.find(e=>!e.ok && (f===e.f||f===e.f-1));
 t.pressed.push(f);
 if(hit){hit.ok=true;sound(t.ding,ui.audio.currentTime,Number($('volume').value)/100);}else{t.bad.push(f);}
 window.parryFeedback.play(Boolean(hit),x,y);
}
function finish(){
 const t=ui.trial;ui.phase='done';
 drawTimeline(t,t.duration,true);
 const success=t.expect.every(e=>e.ok)&&!t.bad.length;
 $('outcome').classList.toggle('success',success);
 $('result').textContent=success?(t.expect.length?'精防成功':'正确收手'):(t.bad.length?'未通过 · 误按':'未通过 · 漏按');
 const info=t.expect.map(e=>e.label+' · 第 '+e.f+' 帧'+(e.ok?' ✓':' 漏按'));
 if(t.mix)info.unshift('本轮分支 '+t.actual.name);
 for(const f of t.bad){
  const nearest=t.expect.reduce((best,e)=>Math.abs(e.f-f)<Math.abs(best-f)?e.f:best,Infinity);
  info.push('第 '+f+' 帧按下'+(Number.isFinite(nearest)?(f<nearest-1?'（早 '+(nearest-1-f)+' 帧）':f>nearest?'（晚 '+(f-nearest)+' 帧）':'（重复输入）'):''));
 }
 $('detail').textContent=info.join('　');$('outcome').hidden=false;
}
$('fxSource').value=saved.get('fxSource','local')==='synth'?'synth':'local';
$('fxSource').onchange=()=>{saved.set('fxSource',$('fxSource').value);configure();};
$('importFx').onclick=()=>importSound();
const suggestedPath='E:\\steam\\steamapps\\common\\Street Fighter 6\\re_chunk_000.pak';
$('copySource').title=suggestedPath;
$('copySource').onclick=async()=>{
 try{
  await navigator.clipboard.writeText(suggestedPath);
  $('copySource').textContent='路径已复制';
  setTimeout(()=>{$('copySource').textContent='复制音源路径';},2000);
 }catch{$('fxStatus').textContent=suggestedPath;}
};
$('fxFiles').onchange=e=>{
 const files=Array.from(e.target.files);e.target.value='';
 if(files.length)importSound(files);
};
$('forgetFx').onclick=()=>{localFx.clear();configure();};
$('preview').onclick=preview;
$('mix').onchange=()=>{if(ui.phase==='preview'||ui.phase==='loading')configure();};
$('impact').onclick=()=>mode('impact');
$('normal').onclick=()=>mode('strike');
$('fighter').onchange=fighter;$('move').onchange=configure;$('hit').onchange=updateHit;
$('lag').onchange=()=>{const n=Math.max(-500,Math.min(500,Number($('lag').value)||0));saved.set('latency',n);$('lag').value=n;};
$('reset').onclick=()=>{if(selected()){saved.clear(selected().id);configure();}};
$('go').onclick=start;$('again').onclick=start;$('leave').onclick=home;$('back').onclick=home;
$('training').onpointerdown=e=>{if(!e.target.closest('button')&&e.button===0)tap(e.timeStamp,e.clientX,e.clientY);};
addEventListener('keydown',e=>{
 if(e.code==='Escape'&&ui.phase!=='setup')home();
 if(e.code==='Space'&&ui.phase==='playing'){e.preventDefault();if(!e.repeat)tap(e.timeStamp);}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&ui.phase!=='setup')home();});
for(const [id,key] of [['voice','voiceVolume'],['effects','effectsVolume'],['volume','dingVolume']]){
 const slider=$(id),label=$(id+'Value');
 slider.value=saved.get(key,slider.defaultValue);
 label.value=slider.value+'%';
 slider.oninput=()=>{label.value=slider.value+'%';saved.set(key,slider.value);
  if(ui.phase==='loading'||(id==='effects'&&ui.phase==='preview'))configure();
  else if(id==='effects')showSource();
 };
}
mode('strike');
const firstDrill=available().find(m=>m.slug===$('fighter').value && !m.parentId && m.clips.length && m.clips.every(c=>m.hit-c.frame>=12));
if(firstDrill){$('move').value=firstDrill.id;configure();}

localFx.restore().then(()=>{if(ui.phase==='setup')showSource();});

function setupLibrary(){
 const groups=window.embeddedManifest?.groups;
 if(!groups?.length){$('library').hidden=true;return;}
 const actor=$('libraryActor'),bank=$('libraryBank'),clip=$('libraryClip');
 const status=$('libraryStatus'),play=$('libraryPlay');
 let sequence=0,source=null;
 function stop(){
  sequence++;
  if(source){source.onended=null;source.stop();source.disconnect();source=null;}
  status.textContent='';
  play.textContent='试听所选片段';
 }
 function listClips(){
  stop();
  selectOptions(clip,groups[Number(bank.value)][2].map(url=>[url,url.split('/').pop().replace('.wav','')]));
 }
 function listBanks(){
  selectOptions(bank,groups.flatMap(([name,title],i)=>name===actor.value?[[String(i),title]]:[]));
  listClips();
 }
 const names=[...new Set(groups.map(group=>group[0]))];
 selectOptions(actor,names.map(name=>[name,name]),selected()?.char);
 listBanks();
 actor.onchange=listBanks;bank.onchange=listClips;clip.onchange=stop;
 $('library').ontoggle=()=>{if(!$('library').open)stop();};
 for(const id of ['preview','go','fighter','move','normal','impact']){
  $(id).addEventListener(id==='fighter'||id==='move'?'change':'click',stop,true);
 }
 play.onclick=async()=>{
  if(source){stop();return;}
  if(ui.phase!=='setup')home();
  const attempt=++sequence,url=clip.value;
  try{
   await readyAudio();
   const decoded=await ui.audio.decodeAudioData(await window.embeddedAudio.bytes(url));
   if(attempt!==sequence)return;
   source=ui.audio.createBufferSource();source.buffer=decoded;
   const gain=ui.audio.createGain();gain.gain.value=$('effects').valueAsNumber/100;
   source.connect(gain);gain.connect(ui.audio.destination);
   source.onended=()=>{source.disconnect();gain.disconnect();source=null;play.textContent='试听所选片段';};
   source.start();play.textContent='停止片段';
   status.textContent=actor.value+' · '+bank.selectedOptions[0].text+' · '+decoded.duration.toFixed(2)+' 秒';
  }catch(err){if(attempt===sequence)status.textContent='片段读取失败。'+err.message;}
 };
}
setupLibrary();
