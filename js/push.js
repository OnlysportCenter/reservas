// ============================================================
//  NOTIFICACIONES PUSH (avisos en la pantalla del móvil)
//  - Los avisos que ya crea la app (clase anulada, has entrado desde la lista de
//    espera, te hemos apuntado…) salen también como notificación del móvil.
//  - El socio las activa con un botón (en iPhone hace falta pulsarlo: Apple no
//    deja pedir permiso solo) y las quita en su perfil.
//  - En iPhone solo funcionan si la app está añadida a la pantalla de inicio
//    (iOS 16.4 o posterior): si no lo está, se explica cómo añadirla.
//  - El envío lo hace la función del servidor «enviar-push» con la clave privada
//    como secreto. Aquí solo está la clave PÚBLICA (está pensada para estar a la vista).
//  Con servidor, todo esto solo aparece si la base de datos ya tiene la
//  actualización 7 (window.PUSH_DB lo decide remote.js) y el centro lo ha activado
//  en Ajustes. Si no, la app funciona igual que antes y no se ve nada nuevo.
// ============================================================

const VAPID_PUBLIC_KEY = 'BMgmiSFWA3zJ1JKC6bc6gBehqVqYWNFiEyvjijWpNdjWVPtzxkNxG0XJrgK3VXdMbBInbqEsd7uEDDb35eST6OQ';
const PUSH_ASK_KEY = 'reservas_push_ask_later';   // cuándo pulsó «Ahora no» (en este móvil)
const PUSH_ASK_DAYS = 7;

// En modo prueba (sin servidor) está disponible. Con servidor, solo si la base de datos ya lo tiene.
const pushReady = () => !window.SERVER || window.PUSH_DB === true;
const pushOn = () => pushReady() && !!db?.settings?.pushEnabled;
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const pushSupported = () => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const deviceName = () => { const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || isIOS() ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Otro'; };

// Estado en ESTE móvil. sub: undefined = aún sin mirar · null = no tiene · objeto = suscrito
const pushLocal = { sub: undefined, checking: false, synced: false, busy: false, handledUrl: false };
function pushStatus() {
  if (!pushSupported()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (pushLocal.sub === undefined) return 'unknown';
  return pushLocal.sub && Notification.permission === 'granted' ? 'on' : 'off';
}
function b64uToBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}
function sameKey(sub) {
  try {
    const k = sub.options && sub.options.applicationServerKey;
    if (!k) return true;
    const a = new Uint8Array(k), b = b64uToBytes(VAPID_PUBLIC_KEY);
    return a.length === b.length && a.every((x, i) => x === b[i]);
  } catch (e) { return true; }
}
async function pushRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) || navigator.serviceWorker.register('sw.js');
}

// ---------- Guardar / quitar en el servidor (o en el modo prueba, en este navegador) ----------
async function pushSave(sub) {
  const j = sub.toJSON ? sub.toJSON() : sub;
  const data = { endpoint: j.endpoint, p256dh: j.keys?.p256dh || '', auth: j.keys?.auth || '', ua: deviceName() };
  if (typeof window.savePushSub === 'function') return window.savePushSub(data);
  if (!db.pushSubs) db.pushSubs = [];
  db.pushSubs = db.pushSubs.filter(s => s.endpoint !== data.endpoint);
  db.pushSubs.push({ id: uid(), userId: state.userId, endpoint: data.endpoint, ua: data.ua, createdAt: new Date().toISOString() });
  saveDB();
  return { ok: true };
}
async function pushForget(endpoint) {
  if (typeof window.deletePushSub === 'function') return window.deletePushSub(endpoint);
  db.pushSubs = (db.pushSubs || []).filter(s => s.endpoint !== endpoint);
  saveDB();
  return { ok: true };
}

// Mira si este móvil ya está suscrito y, si lo está, se lo recuerda al servidor (una vez por sesión)
async function pushRefresh(force = false) {
  if (!pushSupported() || pushLocal.checking || (!force && pushLocal.sub !== undefined)) return;
  pushLocal.checking = true;
  const before = pushStatus();
  try {
    const reg = await pushRegistration();
    let sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub && !sameKey(sub)) { try { await sub.unsubscribe(); } catch (e) {} sub = null; }
    pushLocal.sub = sub || null;
    if (sub && Notification.permission === 'granted' && me() && !pushLocal.synced) {
      pushLocal.synced = true;
      pushSave(sub).catch(e => console.warn('push: no se pudo guardar', e));
    }
  } catch (e) { console.warn('push', e); pushLocal.sub = null; }
  pushLocal.checking = false;
  if (pushStatus() !== before && me() && !$('#modal-root').innerHTML) liveRender();
}

// Activar: se llama desde el botón (sin nada «await» antes de pedir permiso: iPhone exige el gesto)
async function pushEnable() {
  if (pushLocal.busy) return;
  if (!pushSupported()) { toast(isIOS() ? 'Primero añade la app a tu pantalla de inicio y ábrela desde allí.' : 'Este navegador no permite notificaciones.', 'err'); return; }
  pushLocal.busy = true;
  try {
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      toast(perm === 'denied' ? 'Has bloqueado las notificaciones. Mira en tu perfil cómo volver a activarlas.' : 'No se han activado las notificaciones.', 'err');
      return;
    }
    const reg = await pushRegistration();
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(VAPID_PUBLIC_KEY) });
    const r = await pushSave(sub);
    if (!r || !r.ok) { toast((r && r.msg) || 'No se han podido activar las notificaciones', 'err'); return; }
    pushLocal.sub = sub; pushLocal.synced = true;
    try { localStorage.removeItem(PUSH_ASK_KEY); } catch (e) {}
    toast('🔔 Listo: te avisaremos en la pantalla del móvil', 'ok');
  } catch (e) {
    console.error(e);
    toast('No se han podido activar las notificaciones: ' + (e.message || e), 'err');
  } finally {
    pushLocal.busy = false;
    render();
  }
}
async function pushDisable() {
  if (pushLocal.busy) return;
  pushLocal.busy = true;
  try {
    const reg = await pushRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub) { await pushForget(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
    pushLocal.sub = null; pushLocal.synced = false;
    toast('Notificaciones desactivadas en este móvil. Seguirás viendo los avisos dentro de la app.', 'ok');
  } catch (e) { toast('No se ha podido desactivar: ' + (e.message || e), 'err'); }
  finally { pushLocal.busy = false; render(); }
}
// Al cerrar sesión: este móvil deja de recibir los avisos de esa persona
window.pushOnLogout = async function () {
  try {
    if (!pushSupported()) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub) { await pushForget(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
  } catch (e) { console.warn('push logout', e); }
  pushLocal.sub = undefined; pushLocal.synced = false;
};

// ---------- Textos de ayuda ----------
const IOS_SHARE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
const iosSteps = () => `<ol class="small" style="margin:8px 0 0;padding-left:20px;line-height:1.55">
  <li>Abre esta página en <b>Safari</b> (si estás dentro de Instagram, Gmail o WhatsApp, toca «Abrir en Safari»).</li>
  <li>Pulsa el botón <b>Compartir</b> ${IOS_SHARE} (abajo en el iPhone).</li>
  <li>Elige <b>Añadir a pantalla de inicio</b> y pulsa <b>Añadir</b>.</li>
  <li>Abre la app desde el <b>icono nuevo</b>, entra con tu correo (solo esa vez) y pulsa <b>Activar avisos</b>.</li></ol>`;
const deniedHelp = () => isIOS()
  ? 'En el iPhone: <b>Ajustes › Notificaciones › Reservas</b> y activa «Permitir notificaciones».'
  : 'En Android: mantén pulsado el icono de la app › <b>Información de la app › Notificaciones</b>. En el navegador: toca el candado junto a la dirección › <b>Permisos › Notificaciones</b>.';

// ---------- Aviso amable en «Reservar» (socios) ----------
function pushAskLater() { try { const t = Number(localStorage.getItem(PUSH_ASK_KEY) || 0); return t && Date.now() - t < PUSH_ASK_DAYS * 86400000; } catch (e) { return false; } }
function pushAskCard(u) {
  if (!u || u.role !== 'client' || !pushOn() || pushAskLater()) return '';
  const st = pushStatus();
  if (st === 'off') return `<div class="card push-ask" style="margin-bottom:12px">
    <div class="row" style="gap:10px;align-items:flex-start"><span style="font-size:24px;line-height:1">🔔</span>
      <div class="grow"><b>¿Te avisamos en el móvil?</b>
        <p class="muted small" style="margin:2px 0 10px">Si se anula una clase o entras desde la lista de espera, te llega un aviso a la pantalla aunque no tengas la app abierta.</p>
        <div class="row wrap" style="gap:8px"><button class="btn primary sm" data-a="push-on">Activar avisos</button><button class="btn ghost sm" data-a="push-later">Ahora no</button></div></div></div></div>`;
  if (st === 'ios-install') return `<div class="card push-ask" style="margin-bottom:12px">
    <div class="row" style="gap:10px;align-items:flex-start"><span style="font-size:24px;line-height:1">📲</span>
      <div class="grow"><b>Recibe los avisos en tu iPhone</b>
        <p class="muted small" style="margin:2px 0 0">En iPhone, los avisos solo llegan si la app está en tu pantalla de inicio:</p>${iosSteps()}
        <div class="row wrap" style="gap:8px;margin-top:10px"><button class="btn ghost sm" data-a="push-later">Ahora no</button></div></div></div></div>`;
  return '';
}

// ---------- Perfil del socio ----------
function pushProfileCard(u) {
  if (!u || !pushOn()) return '';
  const st = pushStatus();
  const body = {
    on: `<p class="small" style="margin:4px 0 10px">✅ <b>Activadas en este móvil.</b> Te avisamos aquí si se anula una clase, entras desde la lista de espera o el centro te cambia algo.</p>
      <button class="btn sm" data-a="push-off" ${pushLocal.busy ? 'disabled' : ''}>Desactivar en este móvil</button>`,
    off: `<p class="muted small" style="margin:4px 0 10px">Recibe en la pantalla del móvil los avisos de la app (clase anulada, plaza desde la lista de espera…), aunque no la tengas abierta. Solo avisos de tus clases.</p>
      <button class="btn sm primary" data-a="push-on" ${pushLocal.busy ? 'disabled' : ''}>Activar avisos</button>`,
    denied: `<p class="small" style="margin:4px 0 0">🚫 Las notificaciones están <b>bloqueadas</b> para esta app. Para activarlas:</p><p class="muted small" style="margin:4px 0 0">${deniedHelp()} Después vuelve aquí.</p>`,
    'ios-install': `<p class="muted small" style="margin:4px 0 0">En iPhone, los avisos solo llegan si la app está en tu pantalla de inicio (iOS 16.4 o posterior):</p>${iosSteps()}`,
    unsupported: `<p class="muted small" style="margin:4px 0 0">Este navegador no permite notificaciones. ${isIOS() ? 'Actualiza el iPhone (iOS 16.4 o posterior) y abre la app desde el icono de la pantalla de inicio.' : 'Prueba con Chrome, Safari, Edge o Firefox.'} Seguirás viendo los avisos dentro de la app.</p>`,
    unknown: '<p class="muted small" style="margin:4px 0 0">Comprobando…</p>',
  }[st];
  return `<div class="card push-card" style="margin-bottom:12px"><b>🔔 Notificaciones en el móvil</b>${body}</div>`;
}

// ---------- Panel del administrador ----------
const pushSubsOf = id => (db.pushSubs || []).filter(s => s.userId === id);
const hasPush = id => pushSubsOf(id).length > 0;
function pushSettingsHTML() {
  const s = db.settings;
  if (!pushReady()) return `<div class="page-title" style="margin-top:26px"><h1 style="font-size:18px">Notificaciones push</h1></div>
    <div class="card small"><b>📲 Notificaciones push: aún no disponibles</b><p class="muted" style="margin:4px 0 0">Falta aplicar la actualización 7 de la base de datos y desplegar la función «enviar-push». Mientras tanto, los socios no ven nada nuevo y los avisos siguen llegando por la app y por correo.</p></div>`;
  const members = activeMembers().filter(c => !c.isPlaceholder);
  const withPush = members.filter(c => hasPush(c.id)).length;
  const devices = (db.pushSubs || []).length;
  const st = pushStatus();
  return `<div class="page-title" style="margin-top:26px"><h1 style="font-size:18px">Notificaciones push</h1>${window.SERVER ? '<button class="btn sm" data-a="push-log">Registro de envíos</button>' : ''}</div>
    <form class="card" data-form="push-settings">
      <label class="check silent-check"><input type="checkbox" name="pushEnabled" ${s.pushEnabled ? 'checked' : ''}> 📲 <span><b>Notificaciones push: ${s.pushEnabled ? 'activadas' : 'desactivadas'}</b><br><span class="muted small">Los avisos de la app (clase anulada con su motivo, plaza desde la lista de espera, te hemos apuntado o quitado…) salen también en la pantalla del móvil de quien las haya activado. Con «No avisar a nadie» no sale ninguna.</span></span></label>
      <label class="check silent-check"><input type="checkbox" name="pushReminders" ${s.pushReminders ? 'checked' : ''}> ⏰ <span><b>También los recordatorios de clase</b><br><span class="muted small">Si no lo marcas, los recordatorios solo se ven dentro de la app.</span></span></label>
      <p class="small" style="margin:4px 0 10px">👥 <b>${withPush}</b> de ${members.length} socios activos las tienen activadas (${devices} ${devices === 1 ? 'dispositivo' : 'dispositivos'}).</p>
      <div class="row wrap" style="gap:8px"><button class="btn primary" type="submit">Guardar</button>
        ${st === 'on' ? `<button type="button" class="btn" data-a="push-test">🔔 Enviarme una prueba</button><button type="button" class="btn ghost" data-a="push-off">Quitar en este dispositivo</button>`
          : st === 'off' ? '<button type="button" class="btn" data-a="push-on">🔔 Activar en este dispositivo (para probar)</button>'
          : st === 'ios-install' ? '<span class="muted small">Para probar en tu iPhone, abre la app desde el icono de la pantalla de inicio.</span>'
          : st === 'denied' ? '<span class="muted small">Este dispositivo tiene las notificaciones bloqueadas.</span>' : ''}</div>
      <p class="muted small" style="margin:10px 0 0">Los socios ven un aviso en «Reservar» para activarlas (en iPhone, primero tienen que añadir la app a la pantalla de inicio). Pueden quitarlas en su perfil.</p>
    </form>`;
}
const PUSH_ST = { queued: ['⏳ En cola', 'warn'], sending: ['⏳ Enviando', 'warn'], sent: ['✅ Enviado', 'ok'], failed: ['❌ Falló', 'danger'], skipped: ['⏭ No enviado', ''] };
async function openPushLog() {
  let rows = [];
  if (typeof window.loadPushLog === 'function') { try { rows = await window.loadPushLog(); } catch (e) { toast('No se ha podido cargar el registro', 'err'); } }
  openModal(`${modalHead('Registro de notificaciones push')}
    <p class="muted small" style="margin-top:-6px">Últimos 7 días. «No enviado» suele ser porque el push estaba desactivado o el socio ya no tiene ningún móvil apuntado.</p>
    <div class="card list">${rows.length ? rows.map(m => { const u = getUser(m.userId); const st = PUSH_ST[m.status] || [m.status, ''];
      return `<div class="list-item small"><div class="grow" style="min-width:0"><div class="ellipsis"><b>${esc(u ? u.name : m.tag === 'test' ? 'Prueba' : 'Socio borrado')}</b> · <span class="muted">${fmtAgo(m.createdAt)}</span></div>
        <div class="muted ellipsis">${esc(m.body)}</div>${m.error ? `<div class="muted ellipsis" title="${esc(m.error)}">${esc(m.error)}</div>` : ''}</div>
        <span class="pill ${st[1]}">${st[0]}${m.devices > 1 ? ' · ' + m.devices : ''}</span></div>`; }).join('') : '<div class="empty">Aún no se ha enviado ninguna notificación push.</div>'}</div>`, 'wide');
}

// ---------- Después de pintar la pantalla ----------
function pushAfterRender(u) {
  if (!u) return;
  if (pushOn() && pushLocal.sub === undefined) pushRefresh();
  // Se ha abierto tocando una notificación: se enseñan los avisos
  if (!pushLocal.handledUrl) {
    pushLocal.handledUrl = true;
    const q = new URLSearchParams(location.search);
    if (q.has('avisos')) {
      q.delete('avisos');
      try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch (e) {}
      if (u.role === 'client') setTimeout(() => { if (typeof actions.notifs === 'function') actions.notifs(); }, 50);
    }
  }
}
// Con la app ya abierta, tocar la notificación la trae al frente y abre los avisos
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  if (e.data && e.data.type === 'open-avisos' && me() && me().role === 'client') {
    if (typeof window.reloadData === 'function') window.reloadData();
    actions.notifs();
  }
});

// ---------- Acciones ----------
Object.assign(actions, {
  'push-on': () => { pushEnable(); },
  'push-off': () => { pushDisable(); },
  'push-later': () => { try { localStorage.setItem(PUSH_ASK_KEY, String(Date.now())); } catch (e) {} render(); },
  'push-log': () => openPushLog(),
  'push-test': async (d, el) => {
    if (typeof window.testPush !== 'function') {
      // modo prueba: notificación local, sin servidor
      try { const reg = await pushRegistration(); await reg.showNotification(db.settings.centerName || 'Onlysport Center', { body: '🔔 Prueba (modo sin servidor)', icon: 'icons/icon-192.png', data: { url: './?avisos=1' } }); toast('Prueba enviada', 'ok'); }
      catch (e) { toast('No se ha podido mostrar la prueba', 'err'); }
      return;
    }
    el.disabled = true;
    const r = await window.testPush();
    el.disabled = false;
    toast(r.ok ? 'Prueba enviada: te tiene que llegar en unos segundos' : 'No se ha podido enviar: ' + (r.msg || ''), r.ok ? 'ok' : 'err');
  },
});
Object.assign(forms, {
  'push-settings': f => {
    Object.assign(db.settings, { pushEnabled: f.get('pushEnabled') === 'on', pushReminders: f.get('pushReminders') === 'on' });
    saveDB(); toast('Ajustes de notificaciones guardados', 'ok'); render();
  },
});
