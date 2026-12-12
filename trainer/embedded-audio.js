'use strict';
window.embeddedAudio = (() => {
 const catalog = window.embeddedManifest;
 const pending = new Map();
 const loaded = new Map();
 function register(name, clips) {
  loaded.set(name, clips);
  if (loaded.size > 12) loaded.delete(loaded.keys().next().value);
  const request = pending.get(name);
  if (request) request.resolve(clips);
 }
 function loadPack(name) {
  if (loaded.has(name)) return Promise.resolve(loaded.get(name));
  if (pending.has(name)) return pending.get(name).task;
  const script = document.createElement('script');
  const task = new Promise((resolve, reject) => {
   pending.set(name, {resolve});
   script.onload = () => {
    if (!loaded.has(name)) reject(Error('音效包内容无效'));
   };
   script.onerror = () => reject(Error('无法读取内置音效包 '+name));
   script.src = 'embedded/'+name+'.js';
   document.head.append(script);
  }).finally(() => { pending.delete(name); script.remove(); });
  pending.get(name).task = task;
  return task;
 }
 function has(url) { return Object.hasOwn(catalog?.index || {}, url); }
 async function bytes(url) {
  const [pack, slot] = catalog.index[url];
  const clips = await loadPack(catalog.packs[pack]);
  return Uint8Array.from(atob(clips[slot]), c => c.charCodeAt(0)).buffer;
 }
 return {register,has,bytes};
})();
