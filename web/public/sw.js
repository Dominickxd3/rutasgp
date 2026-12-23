// Aplicación instalable. Todo se pide siempre al servidor (posiciones y pedidos deben estar al día);
// lo único guardado es la página que avisa que no hay conexión.
const GUARDADO = 'rutas-sin-conexion-v1';
const PAGINA = '/sin-conexion.html';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(GUARDADO).then((cache) => cache.add(PAGINA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((nombres) => Promise.all(nombres.filter((nombre) => nombre !== GUARDADO).map((nombre) => caches.delete(nombre))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match(PAGINA)));
});
