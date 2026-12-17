// Service worker: permite instalar la app, abrirla sin conexión y recibir notificaciones push.
const CACHE = 'reservas-v66';
const FILES = ['./', './index.html', './css/fonts.css', './css/styles.css', './js/store.js', './js/app.js', './js/brand.js', './js/import.js', './js/pagos.js', './js/turnos.js', './js/entrenos.js', './js/personal.js', './js/avisos.js', './js/push.js', './js/instalar.js', './js/impago.js', './js/acceso.js', './js/config.js', './js/vendor/supabase.min.js', './js/remote.js', './manifest.json', './icons/icon-192.png', './icons/apple-touch-icon.png'];
// La versión nueva entra en funcionamiento enseguida (sin esperar a cerrar la app), para que
// ningún móvil se quede con un service worker antiguo que no sabe enseñar las notificaciones.
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => e.respondWith(fetch(e.request).catch(() => caches.match(e.request))));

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
