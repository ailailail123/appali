const CACHE_NAME = 'sculpt-studio-shell-v12';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './favicon.svg',
  './manifest.json',
  './js/config.js',
  './js/settings.js',
  './js/skillsManager.js',
  './js/sculptTools.js',
  './js/presets.js',
  './js/auditScene.js',
  './js/viewer3d.js',
  './js/geminiService.js',
  './js/meshService.js',
  './js/app.js',
  './vendor/three/build/three.module.js',
  './vendor/three/examples/jsm/controls/OrbitControls.js',
  './vendor/three/examples/jsm/loaders/GLTFLoader.js',
  './vendor/three/examples/jsm/exporters/GLTFExporter.js',
  './vendor/three/examples/jsm/objects/MarchingCubes.js',
  './vendor/three/examples/jsm/utils/BufferGeometryUtils.js',
  './skills/anime-character.md',
  './skills/hair-curves.md',
  './skills/architecture.md',
  './skills/weapons-props.md',
  './skills/refinement-qa.md',
  './skills/efficient-sculpting.md',
  './skills/multi-view-qa.md'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request).then((response) => {
        if (response.ok) {
          caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
        }
        return response;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
