// PROTOTYPE: throwaway. Only handles files in this folder.
const C='PROTOTYPE-guitarchords-test-1'
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','manifest.webmanifest','icon.png'])))})
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return
 e.respondWith(fetch(e.request).catch(()=>caches.open(C).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||caches.open(C).then(c=>c.match('./')))))})
