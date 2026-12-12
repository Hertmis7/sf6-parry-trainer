'use strict';
// Input stays on the user's device. Only a file handle can be remembered.
// The player never writes the source, its contents, or decoded samples to storage.
window.localSounds = (() => {
 const index = window.localCueIndex;
 const recordings = new Map(), decoded = new Map(), inflated = new Map();
 let source = null, handle = null, revision = 0;
 const kinds = {skill:.84, char:.66, act_cmn:.82, cloth:.20, foot_steps:.25, down_human:.35};
 const choose = list => list[Math.floor(Math.random() * list.length)];
 const isEffect = clip => clip.kind === '招式音效';
 const events = move => window.soundEvents[move.id] || [];
 const keyFor = (move,id) => move.slug + '-se-' + id;

 function remember(op, value) {
  return new Promise((resolve,reject) => {
   const open = indexedDB.open('drill-local-player',1);
   open.onupgradeneeded = () => open.result.createObjectStore('source');
   open.onerror = () => reject(open.error);
   open.onsuccess = () => {
    const db=open.result;
    const tx=db.transaction('source',op==='get'?'readonly':'readwrite');
    const store=tx.objectStore('source');
    const req=op==='put'?store.put(value,'handle'):store[op]('handle');
    tx.oncomplete=()=>{db.close();resolve(req.result);};
    tx.onabort=()=>{db.close();reject(tx.error);};
   };
  });
 }
 async function validFile(file) {
  if(file.size===index.size){
   const head=new Uint8Array(await file.slice(0,16).arrayBuffer());
   if(Array.from(head,n=>n.toString(16).padStart(2,'0')).join('')===index.header)return file;
  }
  throw Error('音源版本不匹配，请选择已核对的 re_chunk_000.pak 或独立录音。');
 }
 function setFile(file, ref) {
  source=file;handle=ref;decoded.clear();inflated.clear();
 }
 async function restore() {
  const version=revision;
  try {
   const ref=await remember('get');
   if(!ref || version!==revision)return;
   const allowed=await ref.queryPermission({mode:'read'})==='granted';
   const file=allowed?await validFile(await ref.getFile()):null;
   if(version===revision)setFile(file,ref);
  }catch{ /* A fresh selection is always available. */ }
 }
 async function attach(files, ref=null) {
  const version=++revision;
  const archive=files.find(f=>/\.pak$/i.test(f.name));
  const pending=[];
  for(const file of files){
   if(!/\.(wav|mp3|m4a|flac|ogg)$/i.test(file.name))continue;
   const id=file.name.replace(/\.[^.]+$/,'').toLowerCase();
   const match=id.match(/^([a-z]+)-se-(\d+)$/);
   if(!Object.hasOwn(window.soundEvents,id) && !(match && Object.hasOwn(index.events[match[1]]||{},match[2])))continue;
   if(!file.size || file.size>32*1024*1024)throw Error('请使用非空且小于 32 MB 的短录音。');
   pending.push([id,file]);
  }
  if(!archive && !pending.length)throw Error('没匹配到招式。请按下方示例命名录音，或选择 re_chunk_000.pak。');
  const file=archive && await validFile(archive);
  if(version!==revision)return;
  if(file){
   setFile(file,ref);
   remember(ref?'put':'delete',ref).catch(()=>{});
  }
  for(const [id,clip] of pending)recordings.set(id,clip);
  decoded.clear();
  return [file?'本地原声已连接':'',pending.length?'已匹配 '+pending.length+' 段录音':''].filter(Boolean).join(' · ');
 }
 async function openPicker(input) {
  if(!window.showOpenFilePicker){input.click();return;}
  let refs;
  try{
   refs=await window.showOpenFilePicker({id:'drill-effects',multiple:true,
    types:[{description:'本地音源或招式录音',accept:{'application/octet-stream':['.pak','.wav','.mp3','.ogg','.m4a','.flac']}}]});
  }catch(e){
   if(e.name!=='AbortError')input.click();
   return;
  }
  const files=await Promise.all(refs.map(r=>r.getFile()));
  return attach(files,refs.find(r=>/\.pak$/i.test(r.name)));
 }
 async function reconnect() {
  const ref=handle;
  if(!ref || await ref.requestPermission({mode:'read'})!=='granted')return;
  return attach([await ref.getFile()],ref);
 }
 function clear(){
  revision++;setFile(null,null);recordings.clear();
  remember('delete').catch(()=>{});
 }
 function cached(cache,key,limit,make){
  if(cache.has(key)){
   const value=cache.get(key);cache.delete(key);cache.set(key,value);return value;
  }
  const task=make();
  cache.set(key,task);
  if(cache.size>limit)cache.delete(cache.keys().next().value);
  task.catch(()=>{if(cache.get(key)===task)cache.delete(key);});
  return task;
 }
 async function playRange(context,file,bank,range){
  const [offset,size,plain,format]=index.banks[bank], [start,len]=range;
  if(start<0 || start+len>plain || offset+size>file.size)throw Error('音源索引不匹配。');
  let bytes;
  if(format===0){
   bytes=new Uint8Array(await file.slice(offset+start,offset+start+len).arrayBuffer());
  }else{
   const block=await cached(inflated,bank,5,async()=>{
    const data=new Uint8Array(await file.slice(offset,offset+size).arrayBuffer());
    if(format!==2 || plain>16*1024*1024)throw Error('暂不支持这个音源版本。');
    const unpacked=window.fzstd.decompress(data,new Uint8Array(plain));
    if(unpacked.length!==plain)throw Error('读取音源失败。');
    return unpacked;
   });
   bytes=block.subarray(start,start+len);
  }
  return window.decodeWem(context,bytes);
 }
 // Every layer in one event sounds together. Only the variants within a layer
 // are exclusive. The playlist resolves surface switches to their defaults.
 function cues(move,length) {
  const full=recordings.get(move.id);
  if(full)return [{frame:1,file:full,kind:'take'}];
  const result=[];
  for(const [frame,id] of events(move)){
   if(frame>length)continue;
   const one=recordings.get(keyFor(move,id));
   if(one){result.push({frame,file:one,kind:'recording'});continue;}
   for(const [bank,kind,variants] of index.events[move.slug]?.[id]||[]){
    if(source){
     result.push({frame,bank,kind,variants});
    }else{
     const urls=variants.map(([start])=>window.projectSounds?.[bank]?.[start]).filter(Boolean);
     if(urls.length)result.push({frame,kind,urls});
    }
   }
  }
  if(!source && !result.length){
   const clips=move.clips.filter(c=>isEffect(c)&&c.frame<=length);
   if(clips.length)result.push({frame:clips[0].frame,clips,kind:'cloth'});
  }
  return result;
 }
 function tracks(context,move,at,length,level,load){
  const file=source;
  return cues(move,length).map(c=>{
   let audio;
   if(c.urls)audio=load(choose(c.urls));
   else if(c.clips)audio=load(choose(c.clips).url);
   else if(c.file)audio=cached(decoded,c.file,64,async()=>context.decodeAudioData(await c.file.arrayBuffer()));
   else{
    const range=choose(c.variants);
    audio=cached(decoded,c.bank+'-'+range[0],64,()=>playRange(context,file,c.bank,range));
   }
   return {at:at+c.frame-1,level:level*(kinds[c.kind]??1),audio,kind:c.kind};
  });
 }
 return {restore,attach,openPicker,reconnect,clear,tracks,cues,isEffect,
  get connected(){return !!source;},
  get reconnectable(){return !source && !!handle;},
  get hasSelection(){return !!(handle||source||recordings.size);}};
})();
