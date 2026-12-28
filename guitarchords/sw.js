// Keeps the whole app on the phone. Change VERSION on every release.
const VERSION = 'guitarchords-app-1'
const FILES = ['./', 'app.css', 'manifest.webmanifest', 'icon.png', 'js/app.js', 'js/backup.js', 'js/chords.js', 'js/search.js', 'js/song.js', 'js/store.js', 'data/starter.js', 'data/fingerings.json', 'data/fingerings-LICENSE.txt']
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'}))))))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('guitarchords-app-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())))
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting() })
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, {ignoreSearch: true})).then(r => r || fetch(e.request)))
})
