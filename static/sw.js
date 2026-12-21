const CACHE = 'eng-2026-12-21-v23';
const ASSETS = [
  './',
  'index.html',
  'style.css',
  'css/base.css',
  'css/home.css',
  'css/classify.css',
  'css/exercise-builder.css',
  'css/exercise-dialogue.css',
  'css/exercise-fact.css',
  'css/exercise-quick.css',
  'css/exercise-rpg.css',
  'ui.js',
  'db.js',
  'auth.js',
  'app.js',
  'manifest.json',
  'icon.png',
  'icon-192.png',
  'icon-512.png',
  'dexie.min.js',
  'js/game-fx.js',
  'js/adi-shop.js',
  'js/exercise-core.js',
  'js/exercise-smartmix.js',
  'js/exercise-reader.js',
  'js/exercise-basic.js',
  'js/exercise-supquiz.js',
  'js/exercise-srs.js',
  'js/exercise-builder.js',
  'js/exercise-fact.js',
  'js/exercise-dialogue.js',
  'js/exercise-handsfree.js',
  'js/exercise-rpg.js',
  'js/exercise-voicecoach.js',
  'js/exercise-translate.js',
  'js/exercise-debate.js',
  'home.js'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(cache =>
      Promise.allSettled(ASSETS.map(url => cache.add(url)))
    )
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = e.request.url;
  if (url.includes('/api/')) return;

  // Network First for HTML, CSS and JS — guarantees fresh updates always load
  if (url.includes('index.html') || url.endsWith('/') || url.includes('.css') || url.includes('.js') || url.includes('initial_progress.json')) {
    e.respondWith(
      fetch(e.request, { cache: 'no-store' }).then(resp => {
        if (resp.status === 200) {
          const cln = resp.clone();
          caches.open(CACHE).then(c => c.put(e.request, cln));
        }
        return resp;
      }).catch(() => caches.match(e.request))
    );
    return;
  }

  // Cache First for static JS/fonts/images
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request).then(resp => {
        if (resp.status === 200 && url.startsWith('http')) {
          const cln = resp.clone();
          caches.open(CACHE).then(c => c.put(e.request, cln));
        }
        return resp;
      });
    }).catch(() => caches.match('index.html'))
  );
});
