// Service worker: permite instalar la app, abrirla sin conexión y recibir notificaciones push.
// Arranque rápido: los archivos de la app se guardan al instalar esta versión y se sirven desde el móvil
// (sin esperar a internet). Cada vez que se publica algo hay que subir el número de CACHE: el móvil ve que
// sw.js ha cambiado, descarga la versión nueva entera y la usa a partir de la siguiente vez que se abra.
const CACHE = 'reservas-v75';
const FILES = ['./', './index.html', './css/fonts.css', './css/styles.css', './js/store.js', './js/app.js', './js/brand.js', './js/import.js', './js/pagos.js', './js/turnos.js', './js/entrenos.js', './js/personal.js', './js/avisos.js', './js/push.js', './js/instalar.js', './js/impago.js', './js/acceso.js', './js/extras.js', './js/config.js', './js/vendor/supabase.min.js', './js/remote.js', './manifest.json', './icons/icon-192.png', './icons/apple-touch-icon.png', './icons/icon-192.png?v=2', './icons/apple-touch-icon.png?v=2',
  './fonts/figtree-400-latin.woff2', './fonts/figtree-500-latin.woff2', './fonts/figtree-600-latin.woff2', './fonts/figtree-700-latin.woff2',
  './fonts/poppins-500-latin.woff2', './fonts/poppins-600-latin.woff2', './fonts/poppins-700-latin.woff2', './fonts/poppins-800-latin.woff2'];
// La versión nueva entra en funcionamiento enseguida (sin esperar a cerrar la app), para que
// ningún móvil se quede con un service worker antiguo que no sabe enseñar las notificaciones.
// «reload»: se bajan del servidor, no de la caché del navegador (que podría tener archivos de la versión anterior).
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  // Supabase y cualquier otra web: el service worker no se mete (van directas, sin pasar por aquí)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // Abrir la app (también con ?avisos=1 o #admin): la página guardada al momento. Otras páginas, normal.
  const scope = new URL(self.registration.scope).pathname;
  if (req.mode === 'navigate' && (url.pathname === scope || url.pathname === scope + 'index.html')) {
    e.respondWith(caches.open(CACHE).then(c => c.match('./index.html')).then(r => r || fetch(req)).catch(() => fetch(req)));
    return;
  }
  // Resto de archivos de la app: primero lo guardado; si no está (fuentes, iconos grandes, Excel), se baja
  // y se guarda para la próxima vez. Sin conexión y sin copia, el error normal del navegador.
  e.respondWith(caches.open(CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok && res.type === 'basic' && !url.pathname.endsWith('sw.js')) c.put(req, res.clone());
    return res;
  }))));
});

// Notificación push: la manda la función «enviar-push» del servidor (cifrada para este móvil).
// Siempre se enseña una notificación: iPhone retira el permiso si llega un push y no se ve nada.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Onlysport Center', {
    body: d.body || 'Tienes un aviso nuevo en la app.',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: d.tag || undefined,
    data: { url: d.url || './?avisos=1' },
  }));
});
// Al tocarla: si la app ya está abierta se trae al frente y enseña los avisos; si no, se abre en los avisos
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './?avisos=1', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list.find(w => w.url.startsWith(self.registration.scope));
    if (win) { win.postMessage({ type: 'open-avisos' }); return win.focus(); }
    return self.clients.openWindow(url);
  }));
});
