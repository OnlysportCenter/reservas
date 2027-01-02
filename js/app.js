// ============================================================
//  INTERFAZ: app de clientes + panel de administración
// ============================================================

const SESSION_KEY = 'reservas_centro_user';
const state = {
  userId: null,
  view: null,
  date: null,          // día seleccionado (cliente y agenda admin)
  search: '',
  schedTab: 'week',
  mineTab: 'next',
};

// ---------- Utilidades ----------
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = n => n.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase();
const me = () => getUser(state.userId);
const isAdmin = () => me()?.role === 'admin';
// «Congelar» en la lista de espera: en el modo prueba siempre; con servidor, solo si ya se pegó el SQL 12
const canFreeze = () => !window.SERVER || !!window.FREEZE_DB;
// Clases extra (js/extras.js): con servidor, solo si ya se pegó el SQL 14
const xOn = () => typeof extrasOn === 'function' && extrasOn();

const ICONS = {
  cal: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/>',
  check: '<path d="M9 11l3 3 7-7M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
  board: '<path d="M4 5h16v11H8l-4 4V5Z M8 9h8M8 12h5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  bell: '<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z M10 20a2 2 0 0 0 4 0"/>',
  home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9Z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .6 3.2 2.5 3.8 5.5"/>',
  grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  out: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l4-4-4-4M14 12H4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  euro: '<path d="M17.5 6.5A7 7 0 1 0 17.5 17.5M4 10.5h9M4 13.5h9"/>',
  menu: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  dumbbell: '<path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>',
};
const icon = (name, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${ICONS[name]}</svg>`;

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.setAttribute('role', 'status');
  el.textContent = msg;
  $('#toast-root').appendChild(el);
  setTimeout(() => el.classList.add('out'), 3640);   // salida suave (css) antes de quitarlo
  setTimeout(() => el.remove(), 3800);
}
function openModal(html, cls = '') {
  $('#modal-root').innerHTML = `<div class="modal-bg" data-a="bg"><div class="modal ${cls}" role="dialog">${html}</div></div>`;
}
// Cierra con una salida corta (150 ms). Solo se quita ESA ventana: si mientras tanto se abre otra, no se toca.
function closeModal() {
  const root = $('#modal-root'), bg = root.firstElementChild;
  if (!bg || bg.classList.contains('closing')) { if (!bg) root.innerHTML = ''; return; }
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { root.innerHTML = ''; return; }
  bg.classList.add('closing');
  setTimeout(() => { if (bg.parentNode === root) bg.remove(); }, 150);
}
const modalHead = title => `<div class="modal-h"><h2>${title}</h2><button class="btn ghost sm" data-a="close" aria-label="Cerrar">${icon('x', 'width="20" height="20"')}</button></div>`;
function confirmModal(title, text, actionAttrs, btnLabel = 'Confirmar', danger = true) {
  openModal(`${modalHead(title)}<p>${text}</p><div class="modal-actions"><button class="btn" data-a="close">Volver</button><button class="btn ${danger ? 'danger' : 'primary'}" ${actionAttrs}>${btnLabel}</button></div>`);
}

// ---------- Arranque ----------
function init() {
  loadDB();
  applyBrand();
  state.userId = localStorage.getItem(SESSION_KEY);
  if (state.userId && !getUser(state.userId)) state.userId = null;
  state.date = dateKey(new Date());
  if (me()) state.view = isAdmin() ? 'a-today' : 'c-book';
  render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  // Actualización automática: si otra pestaña/ventana cambia los datos (alguien se quita de una clase,
  // el admin mueve la lista de espera...), esta pantalla se refresca al momento.
  // Con el servidor real esto mismo se hará en tiempo real entre todos los móviles.
  window.addEventListener('storage', e => {
    if (e.key !== DB_KEY || !e.newValue) return;
    try { db = JSON.parse(e.newValue); } catch (_) { return; }
    if (me() && !$('#modal-root').innerHTML) liveRender();
  });
  // Refresco periódico (recordatorios, clases que empiezan, publicación semanal)
  setInterval(() => { if (me() && !$('#modal-root').innerHTML) { loadDB(); liveRender(); } }, 20000);
}

// Dónde se desplaza la pantalla: en la app instalada del móvil, dentro de .content (la página no se mueve);
// en el navegador y en el PC, la página entera.
function scrollBox() {
  const c = document.querySelector('.shell > .content');
  return c && getComputedStyle(c).overflowY === 'auto' ? c : null;
}
function getScrollY() { const c = scrollBox(); return c ? c.scrollTop : window.scrollY; }
function setScrollY(y) {
  const c = scrollBox();
  if (c) { c.scrollTop = y; if (window.scrollY) window.scrollTo(0, 0); }
  else window.scrollTo(0, y);
}

// Re-render sin perder el scroll ni lo que se está escribiendo en el buscador
function liveRender() {
  if (document.activeElement?.matches('input, textarea, select')) return;
  // En pleno rebote del scroll (iPhone) no se repinta: es lo que dejaba la cabecera a media pantalla
  if (getScrollY() < 0) { clearTimeout(liveRender.t); liveRender.t = setTimeout(liveRender, 400); return; }
  const y = getScrollY();
  const strip = document.querySelector('.daystrip')?.scrollLeft;
  render();
  setScrollY(y);
  const ns = document.querySelector('.daystrip'); if (ns && strip != null) ns.scrollLeft = strip;
}

function login(userId) {
  state.userId = userId;
  localStorage.setItem(SESSION_KEY, userId);
  state.view = isAdmin() ? 'a-today' : 'c-book';
  state.date = dateKey(new Date());
  render();
}
function logout() { state.userId = null; localStorage.removeItem(SESSION_KEY); closeModal(); render(); }

// ---------- Render principal ----------
function render() {
  applyBrand();
  const u = me();
  if (!u) return renderLogin();
  if (!u.active) { toast('Tu cuenta está desactivada. Habla con el centro.', 'err'); return logout(); }
  if (u.role === 'client') generateReminders(u.id);
  const unread = notificationsFor(u.id).filter(n => !n.read).length;
  if (u.role === 'client') announceNewNotifications(u.id, unread);
  const nav = u.role === 'admin'
    ? [['a-today', 'home', 'Hoy'], ['a-agenda', 'cal', 'Agenda'], ['a-clients', 'users', 'Clientes'], ['a-pay', 'euro', 'Pagos'], ['a-turns', 'clock', 'Turnos'], ['a-wk', 'dumbbell', 'Entrenos'], ['a-pt', 'user', 'Personal'], ['a-schedule', 'grid', 'Clases'], ['a-board', 'board', 'Tablón'], ['a-settings', 'gear', 'Ajustes']]
    : [['c-book', 'cal', 'Reservar'], ['c-mine', 'check', 'Mis clases'], ['c-board', 'board', 'Tablón'], ['c-profile', 'user', 'Perfil']];
  const views = {
    'c-book': viewClientBook, 'c-mine': viewClientMine, 'c-board': viewBoard, 'c-profile': viewProfile,
    'a-today': viewAdminToday, 'a-agenda': viewAdminAgenda, 'a-clients': viewAdminClients, 'a-schedule': viewAdminSchedule,
    'a-board': viewBoard, 'a-settings': viewAdminSettings, 'a-pay': () => viewAdminPayments(), 'a-turns': () => viewAdminTurns(), 'a-wk': () => viewAdminWorkouts(), 'a-pt': () => viewAdminPersonal(),
  };
  $('#app').innerHTML = `
    <div class="shell ${u.role} ${u.role === 'client' && pauseMsg(u) ? 'paused' : ''}">
      <header class="topbar">
        <div class="brand">${brandMark(34)}${brandName()} ${u.role === 'admin' ? '<span class="role-tag">ADMIN</span>' : ''}</div>
        ${u.role === 'client' ? `<button class="icon-btn refresh-btn" data-a="refresh-data" aria-label="Actualizar" title="Actualizar">${icon('refresh')}</button>` : ''}
        ${u.role === 'client' ? `<button class="icon-btn bell-btn ${unread ? 'has-unread' : ''}" data-a="notifs" aria-label="${unread ? `${unread} notificaciones sin leer` : 'Notificaciones'}">${icon('bell')}${unread ? `<span class="badge">${unread > 9 ? '9+' : unread}</span>` : ''}</button>` : ''}
        ${u.role === 'admin' ? `<button class="icon-btn" data-a="admin-theme" aria-label="Cambiar a modo ${document.documentElement.dataset.theme === 'dark' ? 'claro' : 'oscuro'}" title="Modo ${document.documentElement.dataset.theme === 'dark' ? 'claro' : 'oscuro'} (solo en este ordenador)">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>` : ''}
        <button class="icon-btn" data-a="logout" aria-label="Salir" title="Cerrar sesión">${icon('out')}</button>
      </header>
      <main class="content">${u.role === 'admin' ? quietBar() + pauseBar() : ''}${(views[state.view] || views[nav[0][0]])()}</main>
      <nav class="bottomnav">${nav.map(([v, ic, l]) => `<button class="${state.view === v ? 'active' : ''} ${u.role === 'admin' && !ADMIN_MAIN.includes(v) ? 'nav-extra' : ''}" data-a="nav" data-v="${v}">${icon(ic)}<span>${l}</span></button>`).join('')}
        ${u.role === 'admin' ? (() => { const cur = nav.find(([v]) => v === state.view && !ADMIN_MAIN.includes(v));
          return `<button class="nav-more ${cur ? 'active' : ''}" data-a="nav-more" aria-label="Más secciones">${icon(cur ? cur[1] : 'menu')}<span>${cur ? cur[2] : 'Más'}</span></button>`; })() : ''}</nav>
    </div>`;
  ADMIN_NAV = nav;
  // Calendario de días: se abre con el día elegido a la vista (en la Agenda empezaba una semana atrás y «Hoy» quedaba fuera)
  const strip = $('.daystrip'), sel = strip?.querySelector('.dchip.active');
  if (sel && sel.offsetLeft - strip.offsetLeft + sel.offsetWidth > strip.clientWidth) strip.scrollLeft = sel.offsetLeft - strip.offsetLeft - 14;
  window.pushAfterRender?.(u);   // notificaciones push (js/push.js)
  window.payPopupAfterRender?.(u);   // ventana de cuota pendiente (js/impago.js)
}
// En el móvil el administrador ve 4 secciones abajo y el resto en «Más» (en el PC, todas en la barra lateral)
const ADMIN_MAIN = ['a-today', 'a-agenda', 'a-clients', 'a-pay'];
let ADMIN_NAV = [];
function openNavMore() {
  openModal(`${modalHead('Más secciones')}
    <div class="nav-sheet">${ADMIN_NAV.filter(([v]) => !ADMIN_MAIN.includes(v)).map(([v, ic, l]) => `<button class="${state.view === v ? 'active' : ''}" data-a="nav-go" data-v="${v}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>`, 'sheet');
}

// ---------- Login (prototipo) ----------
function renderLogin() {
  const demo = [getUser('admin'), ...clients().slice(0, 3)];
  $('#app').innerHTML = `
    <div class="login"><div class="card">
      <div class="login-logo">${brandMark(64)}</div>
      <h1 style="font-size:26px">${esc(db.settings.centerName)}</h1>
      <p class="muted">Tus clases, tus cambios y tu lista de espera, desde el móvil.</p>
      <form data-form="login">
        <div class="field"><label>Email</label><input name="email" type="email" required placeholder="tu@email.com" autocomplete="email"></div>
        <button class="btn primary block" type="submit">Entrar</button>
      </form>
      <div class="section-h">Cuentas de prueba (prototipo)</div>
      <div class="stack demo-list">${demo.map(u => `<button class="btn block" data-a="login-as" data-id="${u.id}" style="justify-content:flex-start">
        <span class="avatar" style="width:28px;height:28px;font-size:11px">${initials(u.name)}</span>${esc(u.name)} <span class="muted small" style="margin-left:auto">${u.role === 'admin' ? 'Administrador' : 'Cliente'}</span></button>`).join('')}</div>
      <p class="muted small" style="margin-top:14px">⚠️ Prototipo: aún sin contraseñas. En la versión real cada cliente tendrá su acceso seguro.</p>
      <p class="muted small" style="margin:10px 0 0">Responsable: ${esc(db?.settings?.centerName || 'Onlysport Center')}. Finalidad: gestionar tus clases y cuotas. Derechos: ver, corregir, borrar y llevarte tus datos. <button class="legal-link" data-a="privacy">Más información</button></p>
    </div></div>`;
}

// ---------- Componentes comunes ----------
// Días de la semana que no ven los socios (Ajustes), p. ej. [6, 0] = sábado y domingo
const hiddenWeekdays = () => (db.settings.hiddenWeekdays || []).map(Number);
const clientDayHidden = d => !isAdmin() && hiddenWeekdays().includes(d.getDay());
// Si el día elegido está oculto para el socio, pasa al siguiente día visible
function fixClientDate(maxOffset) {
  const today = startOfDay(new Date());
  for (let i = 0; i <= maxOffset; i++) {
    const d = addDays(parseKey(state.date), i);
    if (d - today > maxOffset * 86400000) break;
    if (!clientDayHidden(d)) { state.date = dateKey(d); return; }
  }
}
// Tira de días (arriba de la pantalla de reservas y de la agenda)
function dayStrip(fromOffset, toOffset) {
  const today = startOfDay(new Date());
  const sel = parseKey(state.date);
  let html = '';
  for (let i = fromOffset; i <= toOffset; i++) {
    const d = addDays(today, i), k = dateKey(d);
    if (clientDayHidden(d)) continue;
    const has = sessionsOn(k).some(s => !s.cancelled);
    const mine = !isAdmin() && sessionsOn(k).some(s => { const b = userBookingIn(state.userId, s.id); return b && b.status === 'booked'; });
    const wait = !isAdmin() && sessionsOn(k).some(s => userBookingIn(state.userId, s.id)?.status === 'waitlist');
    const newMonth = d.getDate() === 1 && i !== fromOffset;
    html += `${newMonth ? `<span class="dmonth">${MONTHS[d.getMonth()]}</span>` : ''}<button class="dchip ${k === state.date ? 'active' : ''} ${i === 0 ? 'today' : ''} ${i < 0 ? 'past' : ''}" data-a="day" data-k="${k}">
      <span class="dw">${i === 0 ? 'Hoy' : DOW[d.getDay()]}</span><span class="dn">${d.getDate()}</span>
      <span class="ddots">${mine ? '<i class="ok"></i>' : ''}${wait ? '<i class="wait"></i>' : ''}${isAdmin() && has ? '<i></i>' : ''}</span></button>`;
  }
  const monthLabel = `${MONTHS_FULL_UI[sel.getMonth()]} ${sel.getFullYear()}`;
  return `<div class="calstrip">
    <div class="calstrip-head"><b>${monthLabel}</b>${!isAdmin() ? '<span class="calstrip-legend"><i class="ok"></i>tu clase<i class="wait"></i>en espera</span>' : ''}</div>
    <div class="daystrip">${html}</div></div>`;
}
const MONTHS_FULL_UI = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
// «Lunes 9 de noviembre» (+ Hoy / Mañana)
function dayTitle(key) {
  const d = parseKey(key), today = startOfDay(new Date());
  const diff = Math.round((d - today) / 86400000);
  const tag = diff === 0 ? 'Hoy' : diff === 1 ? 'Mañana' : '';
  return `<h2 class="day-title">${DOW_LONG[d.getDay()]} ${d.getDate()} de ${MONTHS_FULL_UI[d.getMonth()].toLowerCase()}${tag ? ` <span class="day-tag">${tag}</span>` : ''}</h2>`;
}
function capBar(s) {
  const n = bookedIn(s.id).length, pct = Math.min(100, Math.round(n / s.capacity * 100));
  const wl = waitlistOf(s.id).length;
  return `<div class="cap"><div class="bar"><i class="${n >= s.capacity ? 'full' : ''}" style="width:${pct}%"></i></div>${n}/${s.capacity} plazas${wl ? ` · ${wl} en espera` : ''}</div>`;
}

// ============================================================
//  VISTAS CLIENTE
// ============================================================
// Días que el cliente puede ver según la configuración de publicación
function clientDaysAhead() {
  const general = Math.round((visibleUntil() - startOfDay(new Date())) / 86400000) - 1;
  const own = db.schedule.map(t => (t.visibleDays === null || t.visibleDays === undefined || t.visibleDays === '') ? 0 : Number(t.visibleDays));
  return Math.max(0, general, ...own);
}
// Plazas libres que ve el socio. Si él está en la lista de espera de esa clase y ya podría entrar, la ve
// completa: un hueco libre mientras espera solo puede ser un momento de paso (o que el centro le tenga en pausa).
function clientFreeSpots(s) {
  const u = !isAdmin() && me(), b = u && userBookingIn(u.id, s.id);
  return b?.status === 'waitlist' && canUseFor(u, s).ok ? 0 : freeSpots(s);
}
// Lo único que ve el cliente: plazas libres (nunca nombres de otros clientes)
function spotsInfo(s) {
  const f = clientFreeSpots(s);
  if (f <= 0) return '<div class="spots full">Completa</div>';
  return `<div class="spots ${f <= 2 ? 'few' : ''}"><b class="spots-n">${f}</b> ${f === 1 ? 'plaza libre' : 'plazas libres'}</div>`;
}
// Barrita de lo llena que está la clase (app del socio), con el color de la clase; roja si está completa
function fillBar(s) {
  const pct = s.capacity ? Math.min(100, Math.round((s.capacity - Math.max(0, clientFreeSpots(s))) / s.capacity * 100)) : 0;
  return `<div class="fill-bar"><i class="${pct >= 100 ? 'full' : ''}" style="width:${pct}%"></i></div>`;
}
// Etiqueta de clases disponibles (semana del día seleccionado para tarifas semanales)
function weekInfo(u) {
  const d = parseKey(state.date);
  if (isWeekly(u)) {
    const left = weekLeft(u, d), thisWeek = weekKeyOf(d) === weekKeyOf(new Date());
    const xu = xOn() ? extraUsedInWeek(u.id, d) : 0;   // las reservadas con clase extra van aparte
    return `<span class="pill ${left ? 'ok' : ''}">${weekCount(u.id, d) - xu} de ${weekAllowance(u, d)} clases ${thisWeek ? 'esta semana' : 'esa semana'}</span>${xu ? extraWeekPill(u, d) : ''}`;
  }
  const lim = weeklyLimitFor(u);
  const used = weekCount(u.id, d);
  return `${lim ? `<span class="pill ${used >= lim ? 'danger' : ''}">${used}/${lim} esta semana</span>` : ''}
    <span class="pill ${planStatus(u).ok ? 'ok' : 'danger'}">${u.credits === null ? 'Ilimitado' : `${u.credits} clases`}</span>`;
}
// Texto corto de la tarifa para el panel
function planSummary(u) {
  const p = getPlan(u.planId);
  if (!p) return 'Sin tarifa';
  if (p.type === 'weekly') return `${weekCount(u.id, new Date())}/${weekAllowance(u, new Date())} esta semana`;
  return u.credits === null ? '∞' : `${u.credits} ${u.credits === 1 ? 'clase' : 'clases'}`;
}
const planDesc = p => p.type === 'weekly' ? `${p.perWeek} clases cada semana · no acumulables` : (p.credits === null ? 'Clases ilimitadas' : `${p.credits} clases en total`);

// Aviso de cuota pendiente (con respuesta: sigo / me doy de baja)
function paymentBanner(u) {
  if (!u.paymentDue) return '';
  return paymentBannerCard(u) + (payLockMsg(u) ? `<div class="card small pay-lock-note">🚫 Hasta que esté pagada no puedes reservar ni cambiarte de clase. Tus clases fijas siguen como están.</div>` : '');
}
function paymentBannerCard(u) {
  const m = monthName(u.paymentMonth);
  if (u.paymentAnswer) return `<div class="card pay-banner answered">
      <div>💶 Cuota de <b>${m}</b> pendiente de pago. ${u.paymentAnswer === 'stay' ? 'Nos has dicho que <b>sigues</b>: recuerda pagarla en el centro.' : 'Nos has dicho que <b>te das de baja</b>. ¡Gracias por entrenar con nosotros!'}</div>
      <button class="btn sm ghost" data-a="pay-answer" data-v="${u.paymentAnswer === 'stay' ? 'leave' : 'stay'}">${u.paymentAnswer === 'stay' ? 'Me doy de baja' : 'Al final sigo'}</button></div>`;
  return `<div class="card pay-banner">
      <div><b>💶 Tu cuota de ${m} está pendiente de pago</b><div class="small" style="margin-top:2px">¿Sigues con nosotros?</div></div>
      <div class="row wrap"><button class="btn sm primary" data-a="pay-answer" data-v="stay">Sí, sigo</button>
        <button class="btn sm" data-a="pay-answer" data-v="leave">Me doy de baja</button></div></div>`;
}

// Entrenamiento de la clase y etiqueta de turno privado (lo ve solo quien puede ver la clase)
const pvtTag = s => isPrivate(s) ? '<span class="pvt-tag" title="Solo para un grupo concreto">🔒 Grupo especial</span>' : '';
const workoutBlock = s => (s.workout || '').trim() && !s.cancelled
  ? `<details class="session-workout"><summary>📋 Entrenamiento de la clase</summary><div class="wk-text">${esc(s.workout.trim())}</div></details>` : '';
// Clases canceladas en la app del socio:
// - si a esa hora hay otra clase activa (turno rehecho), la cancelada no se enseña nunca: confunde
// - si no, la ve quien tenía plaza en ella, y todos cuando es de un turno que sigue existiendo (p. ej. un festivo)
function clientSeesCancelled(userId, s) {
  if (!s.cancelled) return true;
  if (sessionsOn(s.date).some(x => x.id !== s.id && x.time === s.time && !x.cancelled && isVisibleToClients(x))) return false;
  if (db.bookings.some(b => b.sessionId === s.id && b.userId === userId)) return true;
  return !!(s.templateId && db.schedule.some(t => t.id === s.templateId));
}
// Día entero cancelado: el socio ve un solo cartel en vez de la lista de canceladas.
// «Centro cerrado» solo si no queda ninguna clase activa ese día (ni privada u oculta) y había más de una.
function closedDayCard(key) {
  const d = parseKey(key), all = sessionsOn(key);
  const when = key === dateKey(new Date()) ? 'Hoy' : `El ${DOW_LONG[d.getDay()].toLowerCase()} ${d.getDate()} de ${MONTHS_FULL_UI[d.getMonth()].toLowerCase()}`;
  const closed = all.length > 1 && all.every(s => s.cancelled);
  return `<div class="card empty closed-day">${icon('cal')}<div>${when} no hay clases</div>${closed ? '<p class="muted small">El centro está cerrado.</p>' : ''}</div>`;
}
function viewClientBook() {
  const u = me();
  const ahead = clientDaysAhead();
  if (state.date > dateKey(addDays(new Date(), ahead)) || state.date < dateKey(new Date())) state.date = dateKey(new Date());
  fixClientDate(ahead);
  const list = sessionsOn(state.date).filter(s => isVisibleToClients(s) && canSeeSession(u.id, s) && clientSeesCancelled(u.id, s));
  const ps = planStatus(u);
  const now = new Date();
  return `
    <div class="hello">${now.getHours() < 14 ? 'Buenos días' : now.getHours() < 21 ? 'Buenas tardes' : 'Buenas noches'}, <em>${esc((u.name || '').trim().split(/\s+/)[0])}</em><small>Reserva tu próxima clase</small></div>
    <div class="page-title"><h1>Reservar clase</h1>
      <div class="row">${weekInfo(u)}</div></div>
    ${pauseBanner(u)}
    ${paymentBanner(u)}
    ${xOn() ? extraBanner(u) : ''}
    ${window.pushAskCard?.(u) || window.installCard?.(u) || ''}
    ${!ps.ok ? `<div class="card" style="background:${ps.blocked ? 'var(--danger-bg)' : 'var(--warn-bg)'};border-color:transparent;margin-bottom:12px">${ps.blocked ? '🔒 ' : ''}${esc(ps.msg)}</div>` : ''}
    ${(() => { const w = db.bookings.filter(b => b.userId === u.id && b.status === 'waitlist' && sessionStart(getSession(b.sessionId)) > now).length;
      return w ? `<div class="card small" style="background:var(--warn-bg);border-color:transparent;margin-bottom:12px">⏳ Estás en lista de espera en <b>${w}</b> ${w === 1 ? 'clase' : 'clases'}. Entrarás en la primera que se libere${isWeekly(u) ? ' y, si con ella completas tus clases de la semana, te quitaremos de las demás' : ''}.</div>` : ''; })()}
    ${(() => { const d = parseKey(state.date), n = penaltyFor(u, d);
      return n ? `<div class="card small" style="background:var(--danger-bg);border-color:transparent;margin-bottom:12px">⛔ ${esc(penaltyMsg(n, d))}<br>Si no puedes venir a una de tus clases, quítate igualmente para dejar el hueco.</div>` : ''; })()}
    ${dayStrip(0, ahead)}
    ${dayTitle(state.date)}
    <div class="stack">
      ${list.length && list.every(s => s.cancelled) ? closedDayCard(state.date) : list.length ? list.map(s => {
        const ct = getClassType(s.classTypeId);
        const b = userBookingIn(u.id, s.id);
        const started = sessionStart(s) <= now;
        const full = freeSpots(s) <= 0;
        let act, extra = '', xa = null;
        if (s.cancelled) act = '<span class="pill danger">Cancelada</span>';
        else if (b?.status === 'booked') act = `${xOn() ? extraPill(b) : ''}<span class="pill ok booked-pill">✓ Reservada</span>${!started ? `<button class="btn btn-big danger" data-a="cancel-booking" data-id="${b.id}">Cancelar</button>` : ''}`;
        else if (b?.status === 'waitlist') {
          act = `<button class="btn btn-big btn-wait-out" data-a="cancel-booking" data-id="${b.id}">Salir de la lista</button>`;
          extra = `<div class="wl-pos">En lista de espera · vas el <b>nº ${waitlistPosition(b)}</b></div>`;
          if (!canUseFor(u, s).ok) extra += `<div class="muted small" style="margin-top:4px">Entrarás en cuanto te quites de otra clase ${db.settings.onePerDay && db.bookings.some(x => x.userId === u.id && x.status === 'booked' && getSession(x.sessionId)?.date === s.date) ? 'de ese día' : 'de esa semana'}.</div>`;
        }
        else if (started) act = '<span class="pill">Finalizada</span>';
        else if (ps.blocked) act = '<span class="pill">Bloqueado</span>';
        else if (!isOwnTurnSession(u.id, s) && penaltyFor(u, parseKey(s.date))) act = '<span class="pill warn">⛔ Penalizado</span>';
        else if (full) act = db.settings.waitlistEnabled ? `<button class="btn btn-big btn-wait" data-a="book" data-id="${s.id}">Lista de espera</button>` : '';
        else if (ps.ok && xOn() && (xa = extraSessionAct(u, s))) { act = xa.act; extra = xa.extra; }   // semana completa pero con clase extra
        else if (ps.ok && !canUseFor(u, s).ok) {
          // ya tiene sus clases (semana completa u otra clase ese día): puede esperar aquí sin gastar clase
          act = db.settings.waitlistEnabled ? `<button class="btn btn-big btn-wait" data-a="book" data-id="${s.id}">Apuntarme en espera</button>` : '';
          extra = `<div class="muted small" style="margin-top:4px">Ya tienes tus clases ${/ese día/.test(canUseFor(u, s).msg) ? 'de ese día' : 'de esta semana'}. Si te apuntas, entrarás cuando te quites de otra.</div>`;
        }
        else act = `<button class="btn btn-big primary" data-a="book" data-id="${s.id}">Reservar</button>`;
        return `<div class="card session client-session ${s.cancelled ? 'cancelled' : ''} ${b?.status === 'booked' && !s.cancelled ? 'is-booked' : ''}" style="--c:${sessionColor(s)}">
          <div class="time"><div class="t">${s.time}</div><div class="d">${s.duration} min</div></div>
          <div class="info"><div class="name">${esc(ct.name)} ${pvtTag(s)}</div>${s.cancelled ? '' : spotsInfo(s) + fillBar(s)}</div>
          ${extra ? `<div class="session-extra">${extra}</div>` : ''}
          ${workoutBlock(s)}
          ${act ? `<div class="act">${act}</div>` : ''}</div>`;
      }).join('') : `<div class="empty">${icon('cal')}<div>No hay clases este día.</div></div>`}
    </div>
    <p class="muted small" style="text-align:center;margin-top:16px">${esc(publishDescription())}</p>`;
}

function viewClientMine() {
  const u = me(), now = new Date();
  const mine = db.bookings.filter(b => b.userId === u.id && !['cancelled', 'late'].includes(b.status))
    .map(b => ({ b, s: getSession(b.sessionId) })).filter(x => x.s);
  const next = mine.filter(x => sessionEnd(x.s) > now && !x.s.cancelled).sort((a, b) => sessionStart(a.s) - sessionStart(b.s));
  const past = mine.filter(x => sessionEnd(x.s) <= now).sort((a, b) => sessionStart(b.s) - sessionStart(a.s)).slice(0, 30);
  const items = state.mineTab === 'next' ? next : past;
  const statusPill = b => ({ booked: '<span class="pill ok">Reservada</span>', waitlist: `<span class="pill warn">En espera · nº ${waitlistPosition(b)}</span>`, attended: '<span class="pill ok">Asististe</span>', noshow: '<span class="pill danger">No asististe</span>' }[attendStatus(b)]);
  return `
    <div class="page-title"><h1>Mis clases</h1></div>
    ${pauseBanner(u)}
    <div class="tabs"><button class="${state.mineTab === 'next' ? 'active' : ''}" data-a="mine-tab" data-t="next">Próximas (${next.length})</button>
      <button class="${state.mineTab === 'past' ? 'active' : ''}" data-a="mine-tab" data-t="past">Historial</button></div>
    <div class="stack">
      ${items.length ? items.map(({ b, s }) => {
        const ct = getClassType(s.classTypeId);
        const canCancel = state.mineTab === 'next' && sessionStart(s) > now;
        return `<div class="card session client-session ${b.status === 'booked' || b.status === 'attended' ? 'is-booked' : ''}" style="--c:${sessionColor(s)}">
          <div class="time"><div class="t">${s.time}</div><div class="d">${fmtDateShort(s.date)}</div></div>
          <div class="info"><div class="name">${esc(ct.name)} ${pvtTag(s)}</div><div class="meta">${s.duration} min</div>
            ${canCancel && b.status === 'booked' && isLateCancel(s) ? `<div class="small" style="color:var(--warn);margin-top:4px">Fuera de plazo de cancelación gratuita</div>` : ''}</div>
          ${state.mineTab === 'next' ? workoutBlock(s) : ''}
          <div class="act">${xOn() ? extraPill(b) : ''}${statusPill(b)}${canCancel ? `<button class="btn btn-big ${b.status === 'booked' ? 'danger' : ''}" data-a="cancel-booking" data-id="${b.id}">${b.status === 'booked' ? 'Cancelar' : 'Salir'}</button>` : ''}</div></div>`;
      }).join('') : `<div class="empty">${icon('check')}<div>${state.mineTab === 'next' ? 'No tienes clases reservadas.' : 'Aún no hay historial.'}</div>
        ${state.mineTab === 'next' ? '<button class="btn primary" style="margin-top:12px" data-a="nav" data-v="c-book">Reservar ahora</button>' : ''}</div>`}
    </div>`;
}

function viewBoard() {
  const list = [...db.announcements].sort((a, b) => (b.pinned - a.pinned) || b.date.localeCompare(a.date));
  const admin = isAdmin();
  return `
    <div class="page-title"><h1>Tablón de anuncios</h1>${admin ? `<button class="btn primary" data-a="ann-edit">${icon('plus', 'width="18" height="18"')}Nuevo anuncio</button>` : ''}</div>
    <div class="stack">
      ${list.length ? list.map(a => `<div class="card ann ${a.pinned ? 'pinned' : ''}">
        <div class="row between"><h3>${a.pinned ? '📌 ' : ''}${esc(a.title)}</h3><span class="muted small">${fmtAgo(a.date)}</span></div>
        <p>${esc(a.body)}</p>
        ${admin ? `<div class="row" style="margin-top:12px"><button class="btn sm" data-a="ann-edit" data-id="${a.id}">Editar</button><button class="btn sm danger" data-a="ann-del" data-id="${a.id}">Eliminar</button></div>` : ''}
      </div>`).join('') : `<div class="empty">${icon('board')}<div>No hay anuncios todavía.</div></div>`}
    </div>`;
}

function viewProfile() {
  const u = me(), p = getPlan(u.planId);
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const monthCount = db.bookings.filter(b => b.userId === u.id && ['booked', 'attended'].includes(b.status)).filter(b => { const s = getSession(b.sessionId); return s && sessionStart(s) >= monthStart && sessionStart(s) <= new Date(); }).length;
  const total = db.bookings.filter(b => b.userId === u.id && attendStatus(b) === 'attended').length;
  const ps = planStatus(u);
  return `
    <div class="page-title"><h1>Mi perfil</h1></div>
    ${paymentBanner(u)}
    <div class="card row" style="margin-bottom:12px"><div class="avatar" style="width:52px;height:52px;font-size:18px">${initials(u.name)}</div>
      <div class="grow"><div style="font-weight:700;font-size:17px">${esc(u.name)}</div><div class="muted small">${esc(u.email)}${u.phone ? ' · ' + esc(u.phone) : ''}</div></div></div>
    <div class="card bono" style="margin-bottom:12px">
      <div class="muted small">MI TARIFA</div>
      <div style="font-weight:700;font-size:18px;margin:2px 0 12px">${p ? esc(p.name) : 'Sin tarifa activa'}</div>
      <div class="row between" style="align-items:flex-end">
        ${isWeekly(u)
          ? `<div><div class="big">${weekLeft(u, new Date())}<span style="font-size:20px;opacity:.8"> / ${weekAllowance(u, new Date())}</span></div><div class="muted small">clases que te quedan esta semana</div></div>`
          : `<div><div class="big">${u.credits === null ? '∞' : u.credits}</div><div class="muted small">${u.credits === null ? 'clases ilimitadas' : 'clases disponibles'}</div></div>`}
        <div style="text-align:right"><div class="muted small">Cuota de ${monthName()}</div><div style="font-weight:700">${u.paymentDue ? 'Pendiente' : 'Al día'}</div></div>
      </div>
      ${isWeekly(u) ? (() => { const nx = addDays(weekStart(new Date()), 7); return `<div class="small" style="margin-top:12px;opacity:.9">Semana que viene: ${weekLeft(u, nx)} de ${weekAllowance(u, nx)} disponibles${weekExtra(u, nx) > 0 ? ` (incluye ${weekExtra(u, nx)} extra)` : ''}.<br>Las clases que no uses no pasan a la semana siguiente.</div>`; })() : ''}
      ${xOn() ? extraProfileLine(u) : ''}
      ${!ps.ok ? `<div style="margin-top:12px;background:rgba(0,0,0,.18);padding:8px 10px;border-radius:10px" class="small">${esc(ps.msg)}</div>` : ''}
    </div>
    ${groupsOf(u.id).length ? `<div class="section-h">Mis grupos fijos</div>
    <div class="card list" style="margin-bottom:12px">${groupsOf(u.id).map(t => `<div class="list-item"><span class="swatch" style="--c:${slotColor(t)}"></span><div class="grow">${esc(slotLabel(t))}</div></div>`).join('')}</div>` : ''}
    ${window.pushProfileCard?.(u) || ''}
    ${waProfileCard(u)}
    <div class="grid-stats" style="grid-template-columns:1fr 1fr">
      <div class="card stat"><div class="v">${monthCount}</div><div class="l">Clases este mes</div></div>
      <div class="card stat"><div class="v">${total}</div><div class="l">Asistencias totales</div></div>
    </div>
    <div class="card small muted">
      <b style="color:var(--text)">Normas de reserva</b><br>
      · ${esc(publishDescription())}<br>
      ${db.settings.onePerDay ? '· Como máximo una clase al día.<br>' : ''}
      · Tus clases de grupo te las reserva el centro. Si vas a faltar, quítate para dejar la plaza libre.<br>
      ${penaltyLimit() && hasFixedTurn(u.id) ? `· Si faltas ${penaltyLimit()} o más veces en una semana sin quitarte de la clase, la semana siguiente no podrás cambiarte a otras clases (tus clases fijas se mantienen). Cancelar tarde no cuenta como falta.<br>` : ''}
      · Puedes cambiarte a otra clase con plazas libres, o apuntarte a la lista de espera de varias clases: solo cuenta la primera en la que entres, y si ya no te quedan clases te quitamos de las demás.<br>
      ${weeklyLimitFor(u) ? `· Puedes reservar como máximo ${weeklyLimitFor(u)} clases por semana.<br>` : ''}
      · Cancela con al menos ${db.settings.cancelHours} h de antelación para recuperar la clase.<br>
      · Si una clase está llena, apúntate a la lista de espera: entrarás automáticamente si alguien cancela.<br>
      · Te enviaremos un recordatorio ${db.settings.reminderHours} h antes de la clase.
    </div>
    <div class="card" style="margin-top:12px">
      <b>Apariencia</b> <span class="muted small">· solo en este móvil</span>
      <div class="theme-pick">${[['light', '☀️', 'Claro'], ['dark', '🌙', 'Oscuro'], ['auto', '📱', 'Según el móvil']].map(([v, ic, l]) => {
        const cur = themePref() || brand().theme;
        return `<button class="${cur === v ? 'on' : ''}" data-a="theme-pref" data-v="${v}"><span>${ic}</span>${l}</button>`;
      }).join('')}</div>
    </div>
    <button class="btn block" style="margin-top:16px" data-a="logout">${icon('out', 'width="18" height="18"')}Cerrar sesión</button>
    <p style="text-align:center;margin-top:14px"><button class="legal-link" data-a="privacy">Privacidad y tus datos</button></p>`;
}
// Derecho de acceso y portabilidad: el centro descarga los datos de un socio para enviárselos
async function downloadMyData(userId = state.userId) {
  const u = getUser(userId);
  const pays = await myPayments(u.id);
  const data = {
    descargado: new Date().toISOString(), centro: db.settings.centerName,
    'mis datos': { nombre: u.name, email: u.email, telefono: u.phone, alta: u.createdAt, tarifa: getPlan(u.planId)?.name || null, activo: u.active, bloqueado: !!u.blocked,
      'cuota del mes': u.paymentDue ? 'pendiente' : 'al día', 'respuesta a la cuota': u.paymentAnswer || null,
      'avisos por WhatsApp': u.whatsappOptin ? { acepta: true, desde: u.whatsappOptinAt || null } : { acepta: false, baja: u.whatsappOptoutAt || null } },
    'mis grupos fijos': groupsOf(u.id).map(slotLabel),
    'mis reservas': db.bookings.filter(b => b.userId === u.id).map(b => { const s = getSession(b.sessionId); return { clase: s ? classLabel(s) : b.sessionId, estado: b.status, reservada: b.createdAt }; }),
    'mis pagos': pays.map(p => ({ mes: p.month, estado: p.status === 'absent' ? 'no vino ese mes' : 'pagado', fecha: p.paidAt, forma: p.method, importe: p.total })),
    'mis avisos': notificationsFor(u.id).map(n => ({ fecha: n.date, texto: n.text, leido: n.read })),
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = `datos-${norm2(u.name).replace(/[^a-z0-9]+/g, '-')}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// Cobros del socio para la copia (solo los descarga el administrador)
async function myPayments(userId) { return (db.payments || []).filter(p => p.userId === userId); }

// ---------- Aviso al llegar una notificación nueva ----------
// La primera vez (al entrar) solo se apunta lo que hay; después, cada aviso nuevo sale arriba, vibra
// el móvil y se pone el número en el icono de la app instalada.
let seenNotifs = null;
function announceNewNotifications(userId, unread) {
  const unreadList = notificationsFor(userId).filter(n => !n.read);
  if (seenNotifs === null || seenNotifs.user !== userId) { seenNotifs = { user: userId, ids: new Set(unreadList.map(n => n.id)) }; }
  else {
    const fresh = unreadList.filter(n => !seenNotifs.ids.has(n.id));
    fresh.forEach(n => seenNotifs.ids.add(n.id));
    if (fresh.length) {
      showNotifBanner(fresh[0].text, fresh.length);
      try { navigator.vibrate?.([120, 60, 120]); } catch (e) {}
    }
  }
  try { if ('setAppBadge' in navigator) unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge(); } catch (e) {}
  document.title = (unread ? `(${unread}) ` : '') + (db.settings.centerName || 'Onlysport Center');
}
function showNotifBanner(text, n) {
  document.querySelector('.notif-banner')?.remove();
  const el = document.createElement('button');
  el.className = 'notif-banner';
  el.dataset.a = 'notifs';
  el.innerHTML = `<span class="nb-icon">${icon('bell')}</span><span class="nb-text"><b>${n > 1 ? `${n} avisos nuevos` : 'Aviso nuevo'}</b><span>${esc(text)}</span></span>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 7000);
  setTimeout(() => el.remove(), 7600);
}

// ---------- Información de privacidad (RGPD) ----------
const LEGAL_DEFAULT = { nif: '', address: 'Calle Alonso de Aguilar, 16, 14920 Aguilar de la Frontera (Córdoba)', email: 'onlysport.app@gmail.com', phone: '604 490 693' };
const legal = () => ({ ...LEGAL_DEFAULT, ...((db && db.settings && db.settings.legal) || {}) });
function privacyHTML() {
  const L = legal(), name = esc(db?.settings?.centerName || 'Onlysport Center');
  const contact = L.email ? `escribiendo a <b>${esc(L.email)}</b>` : 'contactando con el centro';
  return `<div class="legal">
    <p>Esta app sirve para gestionar tus clases en ${name}. Aquí te contamos, de forma clara, qué datos usamos y para qué.</p>
    <h3>Responsable</h3>
    <p>${name}${L.nif ? ` · NIF ${esc(L.nif)}` : ''}${L.address ? ` · ${esc(L.address)}` : ''}${L.phone ? ` · Tel. ${esc(L.phone)}` : ''}${L.email ? ` · ${esc(L.email)}` : ''}.</p>
    <h3>Qué datos tratamos</h3>
    <p>Los que nos diste al apuntarte (nombre, apellidos, email y teléfono), tu tarifa, tus grupos y reservas, tu asistencia, las listas de espera en las que estás, tus cuotas y pagos (mes, fecha, importe y forma de pago), tus respuestas sobre la cuota del mes y los avisos que te enviamos.</p>
    <p>Si haces <b>entrenamiento personal</b>, también tus sesiones, ejercicios y cargas. Solo apuntamos datos de salud (lesiones, molestias…) si nos das tu consentimiento expreso, y puedes retirarlo cuando quieras.</p>
    <h3>Para qué</h3>
    <p>Para reservar tus clases, gestionar las listas de espera, avisarte de cambios (por la app o por correo), cobrar las cuotas y llevar la contabilidad del centro. No hacemos perfiles, no tomamos decisiones automáticas sobre ti y no usamos tus datos para publicidad.</p>
    <h3>Base legal</h3>
    <p>· La relación que tienes con el centro como socio (art. 6.1.b del Reglamento General de Protección de Datos).<br>
       · Las obligaciones contables y fiscales, para los cobros (art. 6.1.c).<br>
       · Tu consentimiento expreso, para los datos de salud del entrenamiento personal (art. 9.2.a).</p>
    <p>Los datos de contacto son necesarios para darte el servicio: sin ellos no podemos gestionar tus reservas.</p>
    <h3>Quién más los ve</h3>
    <p>Solo el centro. Los demás socios no ven tu nombre ni tus reservas: solo cuántas plazas quedan libres. No cedemos tus datos a nadie, salvo cuando la ley lo exige (por ejemplo, a la Agencia Tributaria).</p>
    <p>Para que la app funcione usamos estos proveedores, que tratan los datos por cuenta del centro y con contrato de encargado del tratamiento:</p>
    <ul><li><b>Supabase</b>: base de datos y acceso con código. Servidores en la Unión Europea.</li>
      <li><b>GitHub Pages</b> (GitHub Inc., EE. UU.): aloja la app y registra la dirección IP de las visitas por seguridad.</li>
      <li><b>Google</b> (EE. UU.): envía los códigos de acceso y los avisos por correo (Gmail).</li></ul>
    <p>Todo lo demás (los tipos de letra y las piezas de la app) se descarga desde la propia app: tu móvil no se conecta a ningún otro servicio.</p>
    <p>Las empresas de EE. UU. están adheridas al Marco de Privacidad de Datos UE-EE. UU., que la Comisión Europea considera adecuado.</p>
    <h3>Cuánto tiempo</h3>
    <p>Mientras seas socio. Si te das de baja, borramos tu ficha, tus reservas y tus avisos. Los cobros los guardamos <b>6 años</b>, porque lo exige la ley (Código de Comercio y normativa fiscal). Además, la app borra sola los avisos con más de 6 meses, los correos con más de 3 meses y el historial de clases con más de 2 años.</p>
    <h3>Tu sesión en el móvil</h3>
    <p>La app guarda tu sesión y tus preferencias (como el modo oscuro) en el navegador, solo para funcionar: así no te pide el código cada vez. No usa cookies de publicidad ni de analítica.</p>
    <h3>Personas en lista de espera para apuntarse</h3>
    <p>Si nos dejas tu nombre y tu teléfono o email porque esperas una plaza, solo los usamos para avisarte cuando haya hueco, y los borramos si ya no te interesa.</p>
    <h3>Menores</h3>
    <p>Los menores de 14 años necesitan el consentimiento de su padre, madre o tutor para usar la app.</p>
    <h3>Tus derechos</h3>
    <p>Puedes ver, corregir o borrar tus datos, oponerte a su uso, pedir que se limite, llevártelos (portabilidad) y retirar tu consentimiento en cualquier momento. Para cualquiera de ellos, díselo al centro en persona o ${contact}. Te respondemos en un plazo máximo de un mes.</p>
    <p>Si crees que no tratamos bien tus datos, puedes reclamar ante la Agencia Española de Protección de Datos (<b>aepd.es</b>).</p>
  </div>`;
}
function openPrivacy() { openModal(`${modalHead('Privacidad')}${privacyHTML()}<div class="modal-actions"><button class="btn primary" data-a="close">Entendido</button></div>`); }

function openNotifications() {
  const list = notificationsFor(state.userId);
  const read = list.filter(n => n.read).length;
  openModal(`${modalHead('Notificaciones')}
    ${read ? `<div class="row between wrap" style="margin:-6px 0 10px"><span class="muted small">${read} ${read === 1 ? 'leída' : 'leídas'}</span>
      <button class="btn sm" data-a="notif-clear">🗑 Borrar las leídas</button></div>` : ''}
    <div class="card list">${list.length ? list.slice(0, 40).map(n => `<div class="notif ${n.read ? '' : 'unread'}"><div class="grow">${esc(n.text)}<div class="muted small">${fmtAgo(n.date)}</div></div>
      <button class="btn sm ghost" data-a="notif-del" data-id="${n.id}" title="Borrar" aria-label="Borrar">${icon('x', 'width="16" height="16"')}</button></div>`).join('')
      : '<div class="empty">No tienes notificaciones.</div>'}</div>`);
  list.forEach(n => n.read = true);
  saveDB();
}

// ============================================================
//  VISTAS ADMINISTRADOR
// ============================================================
function viewAdminToday() {
  const today = dateKey(new Date());
  const ss = sessionsOn(today).filter(s => !s.cancelled);
  const booked = ss.reduce((a, s) => a + bookedIn(s.id).length, 0);
  const cap = ss.reduce((a, s) => a + s.capacity, 0);
  const active = realClients().filter(c => c.active);
  const soon = addDays(startOfDay(new Date()), 7);
  const dueCount = active.filter(c => c.paymentDue).length;
  const noPlan = active.filter(c => !planStatus(c).ok);
  return `
    <div class="page-title"><h1>${(() => { const h = new Date().getHours(); return h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches'; })()}</h1></div>
    <div class="row between wrap" style="margin-bottom:14px"><p class="admin-hello" style="margin:0">${fmtDateLong(today)} · ${ss.length} ${ss.length === 1 ? 'clase' : 'clases'} hoy</p>
      <button class="silent-switch ${quietMode() ? 'on' : ''}" data-a="quiet-toggle" title="Ningún correo ni aviso a los socios mientras esté activado">
        <span class="sw"><i></i></span>${quietMode() ? '🔕 No aviso a nadie' : '🔔 Los socios reciben avisos'}</button></div>
    <div class="grid-stats">
      <div class="card kpi" style="--k:#2F5D8A"><div class="kpi-ic">${icon('users')}</div><div><div class="v">${active.length}</div><div class="l">Socios activos</div></div></div>
      <div class="card kpi" style="--k:#1F7A45"><div class="kpi-ic">${icon('check')}</div><div><div class="v">${booked}</div><div class="l">Reservas hoy</div></div></div>
      <div class="card kpi" style="--k:#6D4C9F"><div class="kpi-ic">${icon('grid')}</div><div><div class="v">${cap ? Math.round(booked / cap * 100) : 0}%</div><div class="l">Ocupación hoy</div></div></div>
      <div class="card kpi" style="--k:#E8890C"><div class="kpi-ic">${icon('bell')}</div><div><div class="v">${dueCount}</div><div class="l">Cuotas pendientes</div></div></div>
    </div>
    <div class="section-h">Clases de hoy</div>
    <div class="stack">${ss.length ? ss.map(adminSessionCard).join('') : '<div class="card empty">Hoy no hay clases.</div>'}</div>
    ${paymentSummaryHTML()}
    ${(db.prospects || []).length ? `<div class="card row between wrap" style="margin-top:14px">
      <div><b>📝 ${db.prospects.length} ${db.prospects.length === 1 ? 'persona espera' : 'personas esperan'} plaza</b><div class="muted small">Lista de espera de clientes nuevos</div></div>
      <button class="btn sm" data-a="prospects-open">Ver lista</button></div>` : ''}
    ${noPlan.length ? `<div class="section-h">Requieren atención</div><div class="card list">
      ${noPlan.map(c => [c, shortStatus(c), 'danger'])
        .map(([c, txt, t]) => `<div class="list-item clickable" data-a="client-open" data-id="${c.id}"><div class="avatar">${initials(c.name)}</div><div class="grow">${esc(c.name)}</div><span class="pill ${t}">${esc(txt)}</span></div>`).join('')}
    </div>` : ''}`;
}

function shortStatus(c) {
  const ps = planStatus(c);
  if (ps.ok) return 'Activo';
  if (c.blocked) return 'Bloqueado';
  if (!c.planId) return 'Sin bono';
  return 'Sin clases';
}

function adminSessionCard(s) {
  const ct = getClassType(s.classTypeId);
  const published = sessionStart(s) < visibleUntil();
  return `<div class="card session clickable ${s.cancelled ? 'cancelled' : ''} ${isHidden(s) ? 'is-hidden' : ''}" style="--c:${sessionColor(s)}" data-a="session-open" data-id="${s.id}">
    <div class="time"><div class="t">${s.time}</div><div class="d">${s.duration} min</div></div>
    <div class="info"><div class="name">${esc(ct.name)}${isPrivate(s) ? ' 🔒' : ''}${s.workout ? ' 📋' : ''}</div><div class="meta">${esc(s.coach)}${s.templateId ? '' : ' · clase extra'}</div>${capBar(s)}</div>
    <div class="act">${s.cancelled ? '<span class="pill danger">Cancelada</span>' : ''}${isHidden(s) ? '<span class="pill">🙈 Oculta</span>' : ''}
      ${!s.cancelled && !isHidden(s) && !published ? '<span class="pill warn">Sin publicar</span>' : ''}${!s.cancelled && freeSpots(s) <= 0 ? '<span class="pill danger">Completa</span>' : ''}</div></div>`;
}

// Casillas para elegir cómo avisar al cliente
const notifyChecks = (email = true, app = true) => quietMode()
  ? `<div class="quiet-note">🔕 <b>No avisar a nadie</b> está activado: no se enviará ningún correo ni aviso.</div>`
  : `
  <label class="check"><input type="checkbox" id="n-email" ${email ? 'checked' : ''}> ✉️ Avisar por correo</label>
  <label class="check"><input type="checkbox" id="n-app" ${app ? 'checked' : ''}> 🔔 Avisar en la app</label>`;
const readNotify = () => ({ email: !!$('#n-email')?.checked, app: !!$('#n-app')?.checked });
// Casillas para cuando YO apunto a alguien: si «No avisar cuando apunto yo» está activo, no hay casillas y no se avisa
const addNotify = (email = true, app = true) => quietMode() ? notifyChecks() : `<div class="notify-block" data-e="${email ? 1 : 0}" data-ap="${app ? 1 : 0}">${db.settings.silentAdminAdd
  ? `<div class="silent-note"><span>🔕 <b>Avisos desactivados</b> cuando apuntas tú: no se enviará correo ni aviso en la app.</span>
      <button type="button" class="btn sm" data-a="silent-toggle">Volver a avisar</button></div>`
  : `${notifyChecks(email, app)}<button type="button" class="silent-link" data-a="silent-toggle">🔕 No avisar a nadie cuando apunto yo</button>`}</div>`;
// Franja arriba de todas las páginas del administrador cuando no se avisa a nadie
// Pausa de reservas: franja para el socio, aviso al tocar un botón y recordatorio en el panel
const pauseBanner = u => { const m = pauseMsg(u); return m ? `<div class="pause-banner" role="status"><span class="pause-ic">⏸️</span><div><b>Reservas en pausa</b><div>${esc(m)}</div></div></div>` : ''; };
const pauseBar = () => bookingPauseOn() ? `<div class="quiet-bar pause-bar">⏸️ <span><b>Reservas en pausa</b> para los socios${db.settings.bookingPauseUntil ? ` hasta el ${fmtDateLong(db.settings.bookingPauseUntil)}` : ''}. Tú puedes apuntar y quitar gente.</span><button class="btn sm" data-a="nav" data-v="a-settings">Ajustes</button></div>` : '';
function openPauseInfo(msg) {
  openModal(`<div class="pay-pop"><div class="pay-pop-ic pause-pop-ic">⏸️</div><h2>Reservas en pausa</h2><p>${esc(msg)}</p>
    <div class="pay-pop-actions"><button class="btn primary block" data-a="close">Entendido</button></div></div>`, 'pay-pop-modal');
}
// Botón «Actualizar» del socio: vuelve a cargar los datos (como mucho una vez cada 3,5 s)
let lastRefresh = 0;
async function refreshData(el) {
  if (Date.now() - lastRefresh < 3500 || el?.classList.contains('spinning')) return;
  lastRefresh = Date.now();
  el?.classList.add('spinning');
  try { if (typeof window.reloadData === 'function') await window.reloadData(); else loadDB(); }
  catch (e) { el?.classList.remove('spinning'); return toast('No se ha podido actualizar. Revisa la conexión.', 'err'); }
  await new Promise(r => setTimeout(r, 350));   // que se vea girar aunque cargue al instante
  render(); toast('Actualizado', 'ok');
}
const quietBar = () => quietMode() ? `<div class="quiet-bar">🔕 <span><b>No avisar a nadie</b> está activado: ningún socio recibe correos ni avisos.</span><button class="btn sm" data-a="quiet-toggle">Volver a avisar</button></div>` : '';
function toggleQuiet() {
  if (quietMode()) {
    confirmModal('Volver a avisar', 'A partir de ahora los socios volverán a recibir los avisos y correos de la app (cancelaciones, lista de espera, recordatorios…). Lo que pasó mientras estaba activado <b>no</b> se les envía.', 'data-a="quiet-off-ok"', 'Volver a avisar', false);
    return;
  }
  db.settings.quietMode = true; saveDB(); toast('🔕 No se avisará a nadie hasta que lo vuelvas a activar', 'ok'); render();
}
function toggleSilentAdd() {
  db.settings.silentAdminAdd = !db.settings.silentAdminAdd;
  saveDB();
  document.querySelectorAll('.notify-block').forEach(el => { el.outerHTML = addNotify(el.dataset.e === '1', el.dataset.ap === '1'); });
  toast(db.settings.silentAdminAdd ? '🔕 Ya no se avisará a nadie cuando apuntes tú' : '🔔 Vuelves a poder avisar al apuntar', 'ok');
  if (state.view === 'a-today') render();
}

function viewAdminAgenda() {
  // Clases canceladas repetidas: si se borró un horario y se volvió a crear, la clase vieja queda
  // cancelada y «suelta» (como clase extra) junto a la nueva. No se enseña si a esa hora hay otra activa.
  const all = sessionsOn(state.date);
  const isDup = s => s.cancelled && !s.templateId && all.some(x => x.id !== s.id && x.time === s.time && !x.cancelled);
  const list = all.filter(s => !isDup(s)), dups = all.filter(isDup);
  return `
    <div class="page-title"><h1>Agenda</h1><div class="row wrap">
      <button class="btn danger" data-a="cancel-classes" data-d="${state.date}">📵 Anular clases</button>
      <button class="btn" data-a="holiday" data-d="${state.date}">🎉 Día festivo</button>
      <button class="btn primary" data-a="extra-session">${icon('plus', 'width="18" height="18"')}Clase extra</button></div></div>
    ${dayStrip(-7, db.settings.bookWindowDays + 7)}
    ${dayTitle(state.date)}
    <div class="stack">${list.length ? list.map(adminSessionCard).join('') : '<div class="card empty">No hay clases este día.</div>'}</div>
    ${dups.length ? `<p class="muted small" style="margin-top:10px">No se muestra${dups.length === 1 ? '' : 'n'} ${dups.length} ${dups.length === 1 ? 'clase cancelada' : 'clases canceladas'} de un horario que se borró (${dups.map(s => s.time).join(', ')}). Los socios tampoco la${dups.length === 1 ? '' : 's'} ven.</p>` : ''}`;
}

function openSession(id) {
  state.back = 'session';
  const s = getSession(id), ct = getClassType(s.classTypeId);
  const bk = bookedIn(id), wl = waitlistOf(id);
  const past = sessionStart(s) <= new Date();
  const free = clients().filter(c => c.active && !userBookingIn(c.id, id));
  const ended = sessionEnd(s) <= new Date();
  const n = bk.length, cap = s.capacity, pct = Math.min(100, Math.round(n / Math.max(1, cap) * 100));
  const fromGroup = bk.filter(b => b.source === 'group').length;
  const attendedN = bk.filter(b => attendStatus(b) === 'attended').length, noshowN = bk.filter(b => b.status === 'noshow').length;
  const statusTag = s.cancelled ? '<span class="sx-tag danger">Cancelada</span>' : ended ? '<span class="sx-tag">Terminada</span>' : past ? '<span class="sx-tag live">En curso</span>' : isVisibleToClients(s) ? '<span class="sx-tag ok">👁 Visible para socios</span>' : '<span class="sx-tag">🔒 Aún no la ven los socios</span>';
  const memberRow = b => {
    const u = getUser(b.userId), p = getPlan(u.planId), st = attendStatus(b);
    if (u.isPlaceholder) return `<div class="sx-member is-ph">
      <div class="avatar ph">🃏</div>
      <div class="grow"><div class="sx-name">${esc(u.name)}</div><div class="sx-meta"><span class="mtag ph">Plaza del centro</span></div></div>
      ${past ? '' : `<button class="btn sm quitar" data-a="admin-unbook" data-id="${b.id}" title="Liberar la plaza">${icon('x', 'width="15" height="15"')} Liberar</button>`}
    </div>`;
    const tags = [b.source === 'group' ? '<span class="mtag group">Grupo fijo</span>' : xOn() && extraOfBooking(b) ? '<span class="mtag xtra">🎁 Con clase extra</span>' : `<span class="mtag">${db.schedule.some(t => t.members.includes(u.id)) ? 'Cambio de turno' : 'Reserva suelta'}</span>`,
      u.paymentDue ? '<span class="mtag warn">💶 Cuota</span>' : '', u.blocked ? '<span class="mtag danger">🔒 Bloqueado</span>' : ''].join('');
    return `<div class="sx-member ${st === 'noshow' ? 'noshow' : ''}">
      <div class="avatar">${initials(u.name)}</div>
      <div class="grow"><div class="sx-name">${esc(u.name)}</div>
        <div class="sx-meta">${tags}<span class="muted small">${esc(p?.name || 'Sin tarifa')}${u.phone ? ' · ' + esc(u.phone) : ''}</span></div></div>
      ${past ? `<div class="att-toggle" role="group" aria-label="Asistencia">
          <button class="att yes ${st === 'attended' || (!ended && st === 'booked') ? 'on' : ''}" data-a="attend" data-id="${b.id}" data-s="attended">✓ Asistió</button>
          <button class="att no ${st === 'noshow' ? 'on' : ''}" data-a="attend" data-id="${b.id}" data-s="noshow">✗ No vino</button></div>`
        : `<button class="btn sm quitar" data-a="admin-unbook" data-id="${b.id}" title="Quitar de la clase">${icon('x', 'width="15" height="15"')} Quitar</button>`}
    </div>`;
  };
  openModal(`
    <div class="sx-head" style="--c:${sessionColor(s)}">
      <div class="sx-time"><b>${s.time}</b><span>${s.duration} min</span></div>
      <div class="grow"><h2>${esc(ct.name)}</h2><div class="sx-sub">${fmtDateLong(s.date)} · ${esc(s.coach)}${s.templateId ? '' : ' · clase extra'}</div><div style="margin-top:6px">${statusTag}${isPrivate(s) ? '<span class="sx-tag">🔒 Solo su grupo</span>' : ''}${s.hidden ? '<span class="sx-tag">🙈 Oculta</span>' : ''}</div></div>
      <button class="btn sm refresh-btn" data-a="refresh-modal" data-k="session" data-id="${s.id}" title="Ver los últimos cambios (si alguien se ha apuntado o quitado)">${icon('refresh', 'width="17" height="17"')} Actualizar</button>
      <button class="btn ghost sm" data-a="close" aria-label="Cerrar">${icon('x', 'width="20" height="20"')}</button>
    </div>
    ${ct.hidden ? '<div class="card small" style="background:var(--surface-2);border-color:transparent;margin:12px 0 0">🙈 Todo el tipo de clase está oculto a los clientes (se cambia en Clases › Tipos de clase).</div>' : ''}
    <div class="sx-stats">
      <div><b>${n}<small>/${cap}</small></b><span>Apuntados</span></div>
      <div><b class="${cap - n <= 0 ? 'danger' : cap - n <= 2 ? 'warn' : 'ok'}">${Math.max(0, cap - n)}</b><span>Plazas libres</span></div>
      <div><b class="${wl.length ? 'warn' : ''}">${wl.length}</b><span>En espera</span></div>
      <div><b>${fromGroup}</b><span>De grupo fijo</span></div>
      ${past ? `<div><b class="ok">${attendedN}</b><span>Asistieron</span></div><div><b class="${noshowN ? 'danger' : ''}">${noshowN}</b><span>Faltaron</span></div>` : ''}
    </div>
    <div class="sx-bar"><i class="${n >= cap ? 'full' : ''}" style="width:${pct}%;--c:${sessionColor(s)}"></i></div>
    <div class="sx-cols">
      <div>
        <div class="section-h">Apuntados (${n})${past ? ' · <span style="text-transform:none;letter-spacing:0">si no marcas nada, cuenta como que asistió</span>' : ''}</div>
        <div class="card list sx-list">${n ? bk.map(memberRow).join('') : '<div class="empty">Nadie apuntado todavía.</div>'}</div>
        ${wl.length ? `<div class="section-h">Lista de espera (${wl.length}) · por orden de llegada</div><div class="card list sx-list">${wl.map(b => {
          const u = getUser(b.userId), can = canUseFor(u, s).ok, fz = isFrozen(b);
          const st = fz ? `<b class="frozen-tag">❄ Congelada</b> · no sube aunque haya plaza (en su app ve «nº ${waitlistPosition(b)}»)` : can ? 'Entrará en cuanto haya plaza' : 'Espera a quitarse de otra clase';
          return `<div class="sx-member${fz ? ' is-frozen' : ''}"><div class="avatar wl">${fz ? '❄' : waitlistPosition(b)}</div><div class="grow"><div class="sx-name">${esc(u.name)}</div>
            <div class="sx-meta"><span class="muted small">${st} · desde ${fmtAgo(b.createdAt)}</span></div></div>
            <div class="wl-acts">${canFreeze() && !past ? `<button class="btn sm freeze-btn" data-a="wl-freeze" data-id="${b.id}" data-on="${fz ? '' : '1'}" title="${fz ? 'Vuelve a su sitio en la lista' : 'Sigue en la lista sin enterarse, pero no entra sola'}">${fz ? 'Descongelar' : '❄ Congelar'}</button>` : ''}
            <button class="btn sm quitar" data-a="admin-unbook" data-id="${b.id}">${icon('x', 'width="15" height="15"')} Quitar</button></div></div>`;
        }).join('')}</div>${wl.some(isFrozen) ? '<p class="muted small" style="margin:6px 2px 0">❄ Congelada: sigue viendo su número y no recibe ningún aviso, pero cuando se libera plaza entra el siguiente. No ocupa sitio en el máximo de la lista.</p>' : ''}` : ''}
        <div class="section-h">📋 Entrenamiento de la clase</div>
        <div class="card">
          <textarea id="sess-workout" class="workout-edit" maxlength="4000" placeholder="Escribe aquí el entrenamiento (ejercicios, rondas, tiempos…). Lo verán en su app ${isPrivate(s) ? 'solo los socios de este grupo' : 'los socios que vean esta clase'}.">${esc(s.workout || '')}</textarea>
          ${s.templateId ? `<label class="check small" style="margin-top:6px"><input type="checkbox" id="wk-next"> Poner el mismo en las próximas clases de este turno</label>` : ''}
          ${db.settings.silentAdminAdd ? '' : '<label class="check small" style="margin-top:4px"><input type="checkbox" id="wk-notify"> Avisar en la app a los apuntados</label>'}
          <div class="row" style="gap:8px;margin-top:8px"><button class="btn sm primary" data-a="session-workout" data-id="${s.id}">Guardar entrenamiento</button>
            ${s.workout ? `<button class="btn sm ghost" data-a="session-workout" data-id="${s.id}" data-clear="1">Quitar</button>` : ''}</div>
        </div>
      </div>
      <div class="sx-side">
        ${!s.cancelled && !past ? `<div class="card">
          <b>Apuntar a un cliente</b>${isPrivate(s) ? '<div class="muted small" style="margin-top:2px">🔒 Turno privado: si apuntas a alguien sin permiso, se le da permiso.</div>' : ''}
          <div class="cpick" data-cpick='${esc(JSON.stringify(free.filter(c => c.active !== false).sort((a, b) => (a.isPlaceholder ? 1 : 0) - (b.isPlaceholder ? 1 : 0) || a.name.localeCompare(b.name)).map(c => ({ id: c.id, n: c.name, s: norm2(c.name + ' ' + (c.phone || '') + ' ' + (c.email || '')), b: !!c.blocked, p: !!c.isPlaceholder, pl: getPlan(c.planId)?.name || '' }))))}'>
            <input type="hidden" id="add-client-sel" value="">
            <input class="search cpick-q" style="margin:10px 0 0" placeholder="🔍 Escribe el nombre del cliente…" autocomplete="off" data-cpick-q>
            <div class="cpick-sel" hidden></div>
            <div class="cpick-res"></div>
          </div>
          <div class="small">${addNotify()}</div>
          <div class="stack" style="gap:8px"><button class="btn primary block" data-a="admin-book" data-id="${s.id}" data-m="auto">Apuntar a la clase</button>
            <button class="btn btn-wait block" data-a="admin-book" data-id="${s.id}" data-m="waitlist">Poner en lista de espera</button></div>
          <p class="muted small" style="margin:8px 0 0">Puedes apuntar aunque esté llena.</p></div>
        <div class="card ph-card">
          <b>🃏 Reservar plaza del centro</b>
          <p class="muted small" style="margin:6px 0 10px">Ocupa una plaza con un usuario comodín (sin correo ni avisos). Pulsa varias veces para reservar varias.</p>
          <button class="btn block ph-btn" data-a="ph-book" data-id="${s.id}">🃏 Reservar 1 plaza</button></div>` : ''}
        <div class="card">
          <b>Ajustes de esta clase</b>
          <div class="row" style="margin-top:10px"><label class="muted small grow">Aforo</label><input type="number" min="1" class="search" style="margin:0;width:90px" value="${s.capacity}" data-change="capacity" data-id="${s.id}"></div>
          <div class="stack" style="gap:8px;margin-top:10px">
            <button class="btn block" data-a="session-hide" data-id="${s.id}">${s.hidden ? '👁 Mostrar a los socios' : '🙈 Ocultar a los socios'}</button>
            ${!s.cancelled && !past && xOn() ? `<button class="btn block btn-noclass" data-a="session-noclass" data-id="${s.id}">🎁 No puedo darla: anular y dar clase extra</button>` : ''}
            ${s.cancelled ? `<button class="btn block" data-a="session-restore" data-id="${s.id}">Reactivar clase</button>` : !past ? `<button class="btn danger block" data-a="session-cancel" data-id="${s.id}">Cancelar clase</button>` : ''}
          </div>
        </div>
      </div>
    </div>`, 'wide');
}

function openRemoveConfirm(bookingId) {
  const b = getBooking(bookingId), u = getUser(b.userId), s = getSession(b.sessionId);
  openModal(`${modalHead('Quitar de la clase')}
    <p><b>${esc(u.name)}</b> · ${esc(classLabel(s))}${b.status === 'waitlist' ? ' (lista de espera)' : ''}</p>
    ${b.status !== 'waitlist' ? '<p class="muted small">Se le devolverá la clase al bono y entrará el primero de la lista de espera, si lo hay.</p>' : ''}
    ${notifyChecks(false, true)}
    <div class="modal-actions"><button class="btn" data-a="${state.back === 'client' ? 'client-open' : 'session-open'}" data-id="${state.back === 'client' ? u.id : s.id}">Volver</button>
      <button class="btn danger" data-a="admin-unbook-ok" data-id="${b.id}">Quitar</button></div>`);
}

// Apuntar a un cliente a varias clases a la vez
function openMultiAdd(userId) {
  const u = getUser(userId), now = new Date();
  const upcoming = db.sessions.filter(s => !s.cancelled && sessionStart(s) > now && !userBookingIn(userId, s.id))
    .sort((a, b) => sessionStart(a) - sessionStart(b)).slice(0, 120);
  const byDay = {};
  upcoming.forEach(s => (byDay[s.date] = byDay[s.date] || []).push(s));
  openModal(`${modalHead('Apuntar a clases')}
    <p class="muted" style="margin-top:-8px">${esc(u.name)}${u.blocked ? ' · <b style="color:var(--danger)">bloqueado</b>' : ''} · ${esc(getPlan(u.planId)?.name || 'sin tarifa')} · ${esc(planSummary(u))}</p>
    <p class="muted small">Desde aquí puedes apuntarle aunque supere sus clases de la semana.</p>
    <form data-form="multiadd" data-id="${userId}">
      <div class="multi-list">${Object.keys(byDay).map(k => `<div class="multi-day">${fmtDateLong(k)}</div>
        ${byDay[k].map(s => { const ct = getClassType(s.classTypeId), f = freeSpots(s); return `<label class="multi-item"><input type="checkbox" name="sid" value="${s.id}">
          <span class="swatch" style="--c:${sessionColor(s)}"></span><b>${s.time}</b> ${esc(ct.name)} <span class="muted small" style="margin-left:auto">${f > 0 ? f + ' libres' : 'completa'}${isHidden(s) ? ' · oculta' : ''}</span></label>`; }).join('')}`).join('') || '<div class="empty">No hay clases próximas.</div>'}</div>
      <div class="field" style="margin-top:12px"><label>Cómo apuntarlo</label>
        <select name="mode"><option value="auto">En la clase (si está completa → lista de espera)</option>
          <option value="force">En la clase aunque esté completa (supera el aforo)</option>
          <option value="waitlist">Siempre en lista de espera</option></select></div>
      ${addNotify()}
      ${db.settings.silentAdminAdd ? '' : '<p class="muted small">Si eliges avisar por correo, recibirá un único correo con todas las clases.</p>'}
      <div class="modal-actions"><button type="button" class="btn" data-a="client-open" data-id="${userId}">Volver</button><button class="btn primary" type="submit">Apuntar</button></div>
    </form>`);
}

// Grupo fijo de un horario semanal
function openSlot(slotId) {
  state.back = 'slot';
  const t = getSlot(slotId), ct = getClassType(t.classTypeId);
  const members = t.members.map(getUser).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  const others = clients().filter(c => c.active && !t.members.includes(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const next = db.sessions.filter(s => s.templateId === slotId && sessionStart(s) > new Date() && !s.cancelled).sort((a, b) => sessionStart(a) - sessionStart(b))[0];
  const cap = slotCapacity(t), freeG = cap - members.length;
  const upcoming = db.sessions.filter(s => s.templateId === slotId && sessionStart(s) > new Date() && !s.cancelled).sort((a, b) => sessionStart(a) - sessionStart(b)).slice(0, 5);
  const sameTime = db.schedule.filter(x => x.time === t.time && x.classTypeId === t.classTypeId).map(x => DOW[x.weekday]).join(', ');
  openModal(`
    <div class="sx-head" style="--c:${slotColor(t)}">
      <div class="sx-time"><b>${t.time}</b><span>${DOW[t.weekday]}</span></div>
      <div class="grow"><h2>${esc(ct.name)} · ${t.private ? '🔒 turno privado' : 'grupo fijo'}</h2><div class="sx-sub">Todos los ${DOW_LONG[t.weekday].toLowerCase()} a las ${t.time} · ${seasonText(t)}${t.visibleDays != null && t.visibleDays !== '' ? ` · los socios lo ven ${t.visibleDays} días antes` : ''}</div></div>
      <button class="btn sm refresh-btn" data-a="refresh-modal" data-k="slot" data-id="${t.id}" title="Ver los últimos cambios">${icon('refresh', 'width="17" height="17"')} Actualizar</button>
      <button class="btn ghost sm" data-a="close" aria-label="Cerrar">${icon('x', 'width="20" height="20"')}</button>
    </div>
    <div class="sx-stats">
      <div><b>${members.length}<small>/${cap}</small></b><span>En el grupo</span></div>
      <div><b class="${freeG <= 0 ? 'danger' : freeG <= 2 ? 'warn' : 'ok'}">${Math.max(0, freeG)}</b><span>${freeG === 1 ? 'Hueco libre' : 'Huecos libres'}</span></div>
      <div><b>${cap}</b><span>Plazas del turno</span></div>
      <div><b>${upcoming.length}</b><span>Próximas clases</span></div>
    </div>
    <div class="sx-bar"><i class="${members.length >= cap ? 'full' : ''}" style="width:${Math.min(100, Math.round(members.length / Math.max(1, cap) * 100))}%;--c:${slotColor(t)}"></i></div>
    ${members.length > cap ? '<p class="small" style="color:var(--danger);margin:8px 0 0">⚠️ El grupo supera el aforo del turno.</p>' : ''}
    <div class="sx-cols">
      <div>
        <div class="section-h">Socios del grupo (${members.length}) · las plazas que sobren las pueden reservar otros</div>
        <div class="card list sx-list">${members.length ? members.map(u => `<div class="sx-member"><div class="avatar">${initials(u.name)}</div>
          <div class="grow"><div class="sx-name clickable" data-a="client-open" data-id="${u.id}">${esc(u.name)}</div><div class="sx-meta"><span class="muted small">${esc(getPlan(u.planId)?.name || 'Sin tarifa')} · ${groupsOf(u.id).length} grupo(s)</span>
            ${u.blocked ? '<span class="mtag danger">🔒 Bloqueado</span>' : ''}${u.paymentDue ? '<span class="mtag warn">💶 Cuota</span>' : ''}${!planStatus(u).ok && !u.blocked ? '<span class="mtag warn">sin tarifa activa: no se le reserva</span>' : ''}</div></div>
          <button class="btn sm quitar" data-a="group-remove" data-id="${t.id}" data-u="${u.id}" title="Quitar del grupo">${icon('x', 'width="15" height="15"')} Quitar</button></div>`).join('') : '<div class="empty">Este horario no tiene grupo fijo todavía.</div>'}</div>
        <div class="section-h">Añadir socios al grupo</div>
        <input class="search" placeholder="Buscar cliente…" data-filter="#group-add-list .multi-item">
        <label class="check small"><input type="checkbox" data-filter-nogroup="#group-add-list .multi-item"> Mostrar solo clientes sin ningún grupo</label>
        <div class="multi-list" id="group-add-list" style="max-height:34vh">${others.map(c => {
          const ng = groupsOf(c.id).length, w = isWeekly(c) ? getPlan(c.planId).perWeek : null;
          return `<label class="multi-item" data-search="${esc(norm2(c.name + ' ' + c.email))}" data-groups="${ng}"><input type="checkbox" name="gadd" value="${c.id}">
            <span class="grow ellipsis">${esc(c.name)}</span><span class="muted small">${esc(getPlan(c.planId)?.name || 'sin tarifa')} · ${ng}${w ? '/' + w : ''} grupo(s)</span></label>`;
        }).join('') || '<div class="empty">No quedan clientes por añadir.</div>'}</div>
        ${addNotify(false, true)}
        <button class="btn primary" data-a="group-add" data-id="${t.id}">Añadir seleccionados al grupo</button>
        <p class="muted small">Se les reservan ya las próximas clases de este horario y, a partir de ahí, todas las semanas.</p>
      </div>
      <div class="sx-side">
        ${slotPrivacyCard(t, sameTime)}
        <div class="card">
          <b>Próximas clases</b>
          <div class="list" style="margin-top:6px">${upcoming.length ? upcoming.map(s => { const n = bookedIn(s.id).length, w = waitlistOf(s.id).length; return `<div class="list-item clickable" data-a="session-open" data-id="${s.id}" style="padding:8px 0">
            <div class="grow"><b>${fmtDateShort(s.date)}</b><div class="muted small">${n}/${s.capacity} apuntados${w ? ` · ${w} en espera` : ''}${s.hidden ? ' · oculta' : ''}</div></div><span class="muted">›</span></div>`; }).join('') : '<div class="muted small">No hay clases próximas de este horario.</div>'}</div>
        </div>
        <div class="card">
          <b>Plazas del turno</b>
          <div class="muted small" style="margin:2px 0 8px">${t.capacity ? 'Propias de este turno' : `Las del tipo de clase (${ct.capacity})`}. Se aplican a todas sus próximas clases.</div>
          <div class="row" style="gap:8px"><input type="number" min="1" max="200" id="slot-cap" class="search" style="margin:0;width:90px" value="${cap}"><button class="btn sm primary" data-a="slot-cap" data-id="${t.id}">Guardar</button></div>
        </div>
        <div class="card">
          <b>Color del turno</b>
          <div class="muted small" style="margin:2px 0 8px">Se ve en tu horario, el calendario y la app de los socios.</div>
          <div class="row wrap">${colorSwatches(slotColor(t), 'turn-color')}
            <input type="color" id="turn-color-custom" value="${slotColor(t)}" style="width:44px;height:32px;padding:2px;border-radius:8px;border:1px solid var(--border)"></div>
          <label class="check small" style="margin:8px 0"><input type="checkbox" id="turn-color-all" checked> Todos los días de las ${t.time} (${sameTime})</label>
          <button class="btn sm primary block" data-a="turn-color-save" data-id="${t.id}">Guardar color</button>
        </div>
        <div class="card">
          <b>Temporada y antelación</b>
          <div class="fields-2" style="margin-top:8px">
            <div class="field" style="margin:0"><label>Desde (mes)</label><input id="season-from" type="month" value="${t.startDate ? t.startDate.slice(0, 7) : ''}"></div>
            <div class="field" style="margin:0"><label>Hasta (mes)</label><input id="season-to" type="month" value="${t.endDate ? t.endDate.slice(0, 7) : ''}"></div>
          </div>
          <div class="field" style="margin:8px 0 0"><label>Días que lo ven los socios antes</label><input id="season-vis" type="number" min="0" max="120" placeholder="Lo general: ${db.settings.bookWindowDays}" value="${t.visibleDays ?? ''}"></div>
          <button class="btn sm primary block" style="margin-top:8px" data-a="slot-season" data-id="${t.id}">Guardar temporada</button>
        </div>
      </div>
    </div>`, 'wide');
}
// Turno privado: activarlo y elegir quién lo ve y lo puede reservar
function slotPrivacyCard(t, sameTime) {
  const allowed = [...new Set([...(t.allowed || []), ...t.members])].map(getUser).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  const others = realClients().filter(c => c.active && !allowed.some(a => a.id === c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const sibs = db.schedule.filter(x => x.id !== t.id && x.time === t.time && x.classTypeId === t.classTypeId).sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7));
  const allDays = sibs.length ? `<div class="small" style="margin:6px 0 4px">Aplicar también a otros días de las ${t.time}:</div><div class="row wrap" style="gap:6px;margin-bottom:6px">${sibs.map(x => `<label class="check small"><input type="checkbox" name="pvt-day" value="${x.id}" ${t.private && x.private ? 'checked' : ''}> ${DOW_LONG[x.weekday]}${x.private ? ' 🔒' : ''}</label>`).join('')}</div>` : '';
  if (!t.private) return `<div class="card pvt-card"><b>🔒 Turno privado</b>
    <div class="muted small" style="margin:2px 0 8px">Ahora lo ve todo el mundo. Si lo haces privado, solo lo verán y reservarán los socios a los que des permiso (los del grupo fijo lo tienen ya).</div>
    ${allDays}<button class="btn sm block" data-a="slot-private" data-id="${t.id}" data-v="1">🔒 Hacer privado</button></div>`;
  return `<div class="card pvt-card" style="border-color:var(--primary)"><b>🔒 Turno privado</b>
    <div class="muted small" style="margin:2px 0 4px">Solo lo ven y reservan estas ${allowed.length} persona(s). Los demás no saben que existe.</div>
    <div class="pvt-list">${allowed.map(u => `<span class="pvt-chip">${esc(u.name)}${t.members.includes(u.id) ? ' <span class="muted small">· fijo</span>' : ''}<button type="button" data-a="pvt-disallow" data-id="${t.id}" data-u="${u.id}" title="Quitar permiso" aria-label="Quitar permiso a ${esc(u.name)}">×</button></span>`).join('') || '<span class="muted small">Nadie todavía.</span>'}</div>
    <input class="search" placeholder="Buscar socio para darle permiso…" data-filter="#pvt-add-list .multi-item" style="margin:0 0 6px">
    <div class="multi-list" id="pvt-add-list" style="max-height:24vh">${others.map(c => `<label class="multi-item" data-search="${esc(norm2(c.name + ' ' + (c.email || '')))}"><input type="checkbox" name="padd" value="${c.id}"><span class="grow ellipsis">${esc(c.name)}</span></label>`).join('') || '<div class="empty">No quedan socios.</div>'}</div>
    ${allDays}
    ${db.settings.silentAdminAdd ? '' : '<label class="check small" style="margin-top:6px"><input type="checkbox" id="pvt-notify" checked> Avisarles en la app de que tienen acceso</label>'}
    <button class="btn sm primary block" style="margin-top:6px" data-a="pvt-allow" data-id="${t.id}">Dar permiso a los marcados</button>
    <p class="muted small" style="margin:6px 0">Con permiso se apuntan y se quitan ellos. Si quieres que tengan plaza fija cada semana, añádelos además al grupo.</p>
    <button class="btn sm ghost block" data-a="slot-private" data-id="${t.id}" data-v="0">🔓 Hacerlo público (que lo vea todo el mundo)</button></div>`;
}
// el turno y, si se marca, los demás días a la misma hora y del mismo tipo
const pvtTargets = t => [t, ...[...document.querySelectorAll('input[name="pvt-day"]:checked')].map(x => getSlot(x.value)).filter(Boolean)];

function openGroupRemove(slotId, userId) {
  const t = getSlot(slotId), u = getUser(userId);
  openModal(`${modalHead('Quitar del grupo')}
    <p><b>${esc(u.name)}</b> dejará de estar en el grupo fijo de ${esc(slotLabel(t))}.</p>
    <label class="check"><input type="checkbox" id="g-future" checked> Quitarle también de las próximas clases ya reservadas de este horario</label>
    ${notifyChecks(false, true)}
    <div class="modal-actions"><button class="btn" data-a="${state.back === 'client' ? 'client-open' : 'slot-open'}" data-id="${state.back === 'client' ? userId : slotId}">Volver</button>
      <button class="btn danger" data-a="group-remove-ok" data-id="${slotId}" data-u="${userId}">Quitar del grupo</button></div>`);
}

function openBlockForm(userId) {
  const u = getUser(userId);
  openModal(`${modalHead('Bloquear cliente')}
    <p><b>${esc(u.name)}</b> no podrá reservar ni apuntarse a listas de espera hasta que lo desbloquees.</p>
    <form data-form="block" data-id="${userId}">
      <div class="field"><label>Motivo (lo verá el cliente)</label><input name="reason" value="Cuota pendiente de pago"></div>
      <label class="check"><input type="checkbox" name="cancelFuture"> Quitarle también de sus próximas clases y listas de espera</label>
      <label class="check"><input type="checkbox" name="email" checked> ✉️ Avisar por correo</label>
      <div class="modal-actions"><button type="button" class="btn" data-a="client-open" data-id="${userId}">Volver</button><button class="btn danger" type="submit">Bloquear</button></div>
    </form>`);
}

// Resumen de cuotas pendientes para el panel «Hoy»
const PAY_LABEL = { stay: ['✅ Sigue', 'ok'], leave: ['👋 Se da de baja', 'danger'] };
function paymentSummaryHTML() {
  // Mismo criterio que la tarjeta «Cuotas pendientes» de arriba: solo socios activos (no los dados de baja ni las plazas del centro)
  const due = realClients().filter(c => c.active && c.paymentDue);
  if (!due.length) return '';
  const order = { leave: 0, null: 1, stay: 2 };
  due.sort((a, b) => (order[a.paymentAnswer] ?? 1) - (order[b.paymentAnswer] ?? 1) || a.name.localeCompare(b.name));
  const n = k => due.filter(c => (c.paymentAnswer || null) === k).length;
  return `<div class="section-h row between"><span>💶 Cuotas pendientes · ${due.length}</span>
      <button class="btn sm" data-a="pay-remind">📣 Avisar</button></div>
    <div class="due-pills"><span class="pill ok">✅ ${n('stay')} ${n('stay') === 1 ? 'sigue' : 'siguen'}</span><span class="pill danger">👋 ${n('leave')} de baja</span><span class="pill warn">⏳ ${n(null)} sin responder</span></div>
    <div class="card list">${due.map(c => {
      const [txt, cls] = PAY_LABEL[c.paymentAnswer] || ['⏳ Sin responder', 'warn'];
      return `<div class="list-item clickable" data-a="client-open" data-id="${c.id}"><div class="avatar">${initials(c.name)}</div>
        <div class="grow"><div class="ellipsis">${esc(c.name)}</div><div class="muted small">${c.phone ? esc(c.phone) : esc(c.email)}</div></div>
        <span class="pill ${cls}">${txt}</span></div>`;
    }).join('')}</div>`;
}

// Lista de espera de clientes nuevos (solo administrador)
function viewProspects() {
  const list = [...(db.prospects || [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const q = norm2(state.search);
  const shown = list.filter(p => !q || norm2(`${p.name} ${p.lastName} ${p.phone} ${p.email}`).includes(q));
  return `
    <p class="muted small" style="margin-top:-4px">Personas que han preguntado por plaza, por orden de llegada. Solo la ves tú. Cuando quede un hueco, pulsa «Dar de alta» y pasa a ser cliente.</p>
    <div class="card list">${shown.length ? shown.map(p => `<div class="list-item prospect">
        <div class="avatar">${list.indexOf(p) + 1}</div>
        <div class="grow"><div style="font-weight:600">${esc(p.name)} ${esc(p.lastName)}</div>
          <div class="small contact">${p.phone ? `<a href="tel:${esc(p.phone.replace(/\s/g, ''))}">📞 ${esc(p.phone)}</a>` : ''}${p.email ? `<a href="mailto:${esc(p.email)}">✉️ ${esc(p.email)}</a>` : ''}</div>
          <div class="muted small">En espera desde el ${fmtDateShort(dateKey(new Date(p.createdAt)))}${p.note ? ' · ' + esc(p.note) : ''}</div></div>
        <div class="row prospect-actions"><button class="btn sm primary" data-a="prospect-convert" data-id="${p.id}">Dar de alta</button>
          <button class="btn sm" data-a="prospect-edit" data-id="${p.id}">Editar</button>
          <button class="btn sm ghost" data-a="prospect-del" data-id="${p.id}" title="Quitar de la lista">${icon('x', 'width="16" height="16"')}</button></div>
      </div>`).join('') : `<div class="empty">${list.length ? 'Nadie coincide con la búsqueda.' : 'Nadie en la lista de espera todavía.'}</div>`}</div>`;
}
function openProspectForm(id) {
  const p = id ? db.prospects.find(x => x.id === id) : { name: '', lastName: '', phone: '', email: '', note: '' };
  openModal(`${modalHead(id ? 'Editar persona' : 'Nueva persona en espera')}
    <form data-form="prospect" data-id="${id || ''}">
      <div class="fields-2">
        <div class="field"><label>Nombre</label><input name="name" required value="${esc(p.name)}"></div>
        <div class="field"><label>Apellidos</label><input name="lastName" value="${esc(p.lastName)}"></div>
        <div class="field"><label>Teléfono</label><input name="phone" type="tel" value="${esc(p.phone)}"></div>
        <div class="field"><label>Correo</label><input name="email" type="email" value="${esc(p.email)}"></div>
      </div>
      <div class="field"><label>Nota (opcional)</label><input name="note" value="${esc(p.note)}" placeholder="p. ej. prefiere tardes, 2 días"></div>
      <div class="modal-actions"><button type="button" class="btn" data-a="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
    </form>`);
}

function viewAdminClients() {
  const tabs = `<div class="tabs"><button class="${!['prospects', 'access'].includes(state.clientsTab) ? 'active' : ''}" data-a="clients-tab" data-t="clients">Clientes (${realClients().length})</button>
    <button class="${state.clientsTab === 'access' ? 'active' : ''}" data-a="clients-tab" data-t="access">📱 En la app (${realClients().filter(c => c.active && c.authId).length})</button>
    <button class="${state.clientsTab === 'prospects' ? 'active' : ''}" data-a="clients-tab" data-t="prospects">📝 Nuevos en espera (${(db.prospects || []).length})</button></div>`;
  if (state.clientsTab === 'access') return viewAppAccess(tabs);
  if (state.clientsTab === 'prospects') return `
    <div class="page-title"><h1>Nuevos en espera</h1><button class="btn primary" data-a="prospect-edit">${icon('plus', 'width="18" height="18"')}Añadir persona</button></div>
    ${tabs}
    <input class="search" placeholder="Buscar por nombre, teléfono o correo…" value="${esc(state.search)}" data-input="search">
    ${viewProspects()}`;
  return viewAdminClientsList(tabs);
}

function viewAdminClientsList(tabs = '') {
  const q = norm2(state.search);
  state.sel = state.sel || new Set();
  const filters = {
    all: ['Todos', () => true],
    noplan: ['Sin tarifa', c => !getPlan(c.planId)],
    nogroup: ['Sin grupo', c => !groupsOf(c.id).length],
    pay: ['💶 Cuota pendiente', c => c.paymentDue],
    blocked: ['Bloqueados', c => c.blocked],
    bademail: ['Email inválido', c => c.emailInvalid || !c.email],
    noapp: ['📱 Sin entrar todavía', c => c.active && !c.authId && !!c.email],
    ph: ['🃏 Comodines', c => c.isPlaceholder],
  };
  const fk = state.clientFilter || 'all', f = filters[fk] || filters.all;
  const pool = k => k === 'ph' ? placeholders() : realClients();
  const list = pool(fk).filter(c => (!q || norm2(c.name).includes(q) || norm2(c.email).includes(q)) && f[1](c)).sort((a, b) => a.name.localeCompare(b.name));
  state.clientListIds = list.map(c => c.id);   // para «Descargar» lo que estás viendo
  const selMode = !!state.selectMode && fk !== 'ph';
  return `
    <div class="page-title"><h1>Clientes <span class="muted" style="font-size:15px">(${realClients().length})</span></h1><div class="row wrap">
      <button class="btn" data-a="select-mode">${selMode ? 'Terminar selección' : '☑️ Seleccionar'}</button>
      <button class="btn" data-a="import">⬆️ Importar</button>
      <button class="btn" data-a="phones-open" title="Móviles de los socios e importación desde los contactos del iPhone">📱 Móviles</button>
      <button class="btn" data-a="clients-export" title="Descargar la lista de clientes en Excel o copiar sus correos">⬇️ Descargar</button>
      <button class="btn" data-a="ph-new" title="Usuario sin correo para reservar plazas tú mismo">🃏 Comodín</button>
      <button class="btn primary" data-a="client-edit">${icon('plus', 'width="18" height="18"')}Nuevo</button></div></div>
    ${tabs}
    <input class="search" placeholder="Buscar por nombre o email…" value="${esc(state.search)}" data-input="search">
    <div class="tabs">${Object.entries(filters).map(([k, [l, fn]]) => `<button class="${fk === k ? 'active' : ''}" data-a="client-filter" data-f="${k}">${l} (${pool(k).filter(fn).length})</button>`).join('')}</div>
    ${fk === 'ph' ? `<div class="card small ph-card" style="margin-bottom:10px">🃏 Los <b>comodines</b> son usuarios del centro sin correo ni tarifa: solo los usas tú para reservar plazas (desde la ventana de cada clase, «Reservar plaza del centro»). No reciben avisos ni cuentan como socios.</div>` : ''}
    ${selMode ? `<div class="card bulk-bar">
      <div class="row wrap"><b>${state.sel.size} seleccionados</b>
        <button class="btn sm" data-a="sel-all">Marcar los ${list.length} de la lista</button><button class="btn sm ghost" data-a="sel-none">Desmarcar</button></div>
      <div class="row wrap" style="margin-top:8px"><select class="search" style="margin:0;width:auto" id="bulk-plan">${db.plans.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
        <button class="btn primary sm" data-a="bulk-plan" ${state.sel.size ? '' : 'disabled'}>Asignar tarifa</button>
        <button class="btn sm danger" data-a="bulk-block" ${state.sel.size ? '' : 'disabled'}>🔒 Bloquear</button>
        <button class="btn sm" data-a="bulk-unblock" ${state.sel.size ? '' : 'disabled'}>🔓 Desbloquear</button></div>
      <div class="row wrap" style="margin-top:8px">
        <button class="btn sm" data-a="bulk-paydue" ${state.sel.size ? '' : 'disabled'}>💶 Marcar cuota pendiente</button>
        <button class="btn sm ok" data-a="bulk-paid" ${state.sel.size ? '' : 'disabled'}>✅ Marcar como pagada</button>
        <button class="btn sm primary" data-a="bulk-group" ${state.sel.size ? '' : 'disabled'}>👥 Meter en grupo</button>
        <button class="btn sm" data-a="bulk-invite" ${state.sel.size ? '' : 'disabled'}>✉️ Invitar a la app</button>
        <button class="btn sm danger" data-a="bulk-delete" ${state.sel.size ? '' : 'disabled'} style="margin-left:auto">🗑 Borrar ${state.sel.size || ''}</button></div>
    </div>` : ''}
    <div class="card list">${list.length ? list.map(c => {
      const p = getPlan(c.planId), ps = planStatus(c);
      if (c.isPlaceholder) {
        const nb = db.bookings.filter(b => b.userId === c.id && b.status === 'booked' && getSession(b.sessionId) && sessionStart(getSession(b.sessionId)) > new Date()).length;
        return `<div class="list-item clickable" data-a="client-open" data-id="${c.id}"><div class="avatar ph">🃏</div>
          <div class="grow"><div class="ellipsis" style="font-weight:600">${esc(c.name)} ${!c.active ? '<span class="pill">Inactivo</span>' : ''}</div><div class="muted small">Comodín · sin correo</div></div>
          <span class="pill">${nb} ${nb === 1 ? 'plaza reservada' : 'plazas reservadas'}</span></div>`;
      }
      return `<div class="list-item clickable" data-a="${selMode ? 'sel-toggle' : 'client-open'}" data-id="${c.id}">
        ${selMode ? `<input type="checkbox" ${state.sel.has(c.id) ? 'checked' : ''} style="pointer-events:none;width:18px;height:18px">` : ''}
        <div class="avatar">${initials(c.name)}</div>
        <div class="grow"><div class="ellipsis" style="font-weight:600">${esc(c.name)} ${!c.active ? '<span class="pill">Inactivo</span>' : ''}${c.blocked ? '<span class="pill danger">🔒 Bloqueado</span>' : ''}${c.paymentDue ? `<span class="pill ${(PAY_LABEL[c.paymentAnswer] || [, 'warn'])[1]}">💶 ${c.paymentAnswer === 'stay' ? 'Sigue' : c.paymentAnswer === 'leave' ? 'Baja' : 'Pendiente'}</span>` : ''}</div>
          <div class="muted small ellipsis">${esc(c.email) || 'sin email'}${c.emailInvalid ? ' · ⚠️ email inválido' : ''}${groupsOf(c.id).length ? ` · 📅 ${groupsOf(c.id).length} grupo(s)` : ''}</div></div>
        <div style="text-align:right"><span class="pill ${ps.ok ? 'ok' : 'danger'}">${planSummary(c)}</span>
          <div class="muted small">${p ? esc(p.name) : ''}</div></div></div>`;
    }).join('') : '<div class="empty">No hay clientes.</div>'}</div>`;
}

// Ficha de un comodín: solo nombre y plazas que tiene reservadas
function openPlaceholder(c) {
  state.back = 'client';
  const now = new Date();
  const next = db.bookings.filter(b => b.userId === c.id && ['booked', 'waitlist'].includes(b.status)).map(b => ({ b, s: getSession(b.sessionId) }))
    .filter(x => x.s && !x.s.cancelled && sessionStart(x.s) > now).sort((a, b) => sessionStart(a.s) - sessionStart(b.s));
  openModal(`${modalHead('🃏 ' + esc(c.name))}
    <p class="muted" style="margin-top:-8px">Usuario comodín del centro · sin correo, sin tarifa y sin avisos.</p>
    <div class="row wrap" style="margin-bottom:12px">
      <button class="btn primary" data-a="multi-add" data-id="${c.id}">${icon('plus', 'width="16" height="16"')}Reservar en clases</button>
      <button class="btn" data-a="ph-new" data-id="${c.id}">✏️ Cambiar nombre</button></div>
    <div class="section-h">Plazas reservadas (${next.length})</div>
    <div class="card list" style="margin-bottom:12px">${next.length ? next.map(({ b, s }) => `<div class="list-item"><span class="swatch" style="--c:${sessionColor(s)}"></span>
      <div class="grow">${esc(getClassType(s.classTypeId).name)}<div class="muted small">${fmtDateShort(s.date)} · ${s.time}</div></div>
      <button class="btn sm ghost" data-a="admin-unbook" data-id="${b.id}" title="Liberar plaza">${icon('x', 'width="16" height="16"')}</button></div>`).join('') : '<div class="empty">No tiene plazas reservadas.</div>'}</div>
    <div class="modal-actions"><button class="btn" data-a="ph-toggle" data-id="${c.id}">${c.active ? 'Desactivar comodín' : 'Activar comodín'}</button>
      <button class="btn primary" data-a="close">Hecho</button></div>`);
}
function openPlaceholderForm(id) {
  const c = id ? getUser(id) : null;
  openModal(`${modalHead(c ? 'Cambiar nombre' : '🃏 Nuevo usuario comodín')}
    <p class="muted small" style="margin-top:-8px">Un usuario sin correo para reservar plazas tú mismo (pruebas, invitados, un amigo, plazas que quieres guardar…). No necesita correo ni tarifa y no recibe avisos.</p>
    <form data-form="placeholder" data-id="${id || ''}">
      <div class="field"><label>Nombre que verás en las clases</label><input name="name" placeholder="p. ej. Plaza del centro, Invitado, Prueba…" value="${esc(c?.name || '')}"></div>
      <div class="modal-actions"><button type="button" class="btn" data-a="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
    </form>`);
}

// Día festivo: cancela de golpe todas las clases de un día (y se puede deshacer)
function openHoliday(day) {
  // también las clases del horario que aún no se han creado (fechas lejanas)
  const ss = [...sessionsOn(day), ...projectedSessions(day).map(p => ({ ...p, id: 'p-' + p.templateId }))].sort((a, b) => a.time.localeCompare(b.time));
  const active = ss.filter(s => !s.cancelled), off = ss.filter(s => s.cancelled);
  const count = s => s.projected ? { b: s.members, w: 0 } : { b: bookedIn(s.id).length, w: waitlistOf(s.id).length };
  const people = active.reduce((a, s) => a + count(s).b + count(s).w, 0);
  openModal(`${modalHead('🎉 Día festivo')}
    <div class="field"><label>Día</label><input type="date" value="${day}" data-change="holiday-day"></div>
    <p style="margin:-4px 0 10px"><b>${fmtDateLong(day)}</b></p>
    ${active.length ? `<div class="card list" style="margin-bottom:10px">${active.map(s => `<div class="list-item"><span class="swatch" style="--c:${sessionColor(s)}"></span>
      <div class="grow"><b>${s.time}</b> ${esc(getClassType(s.classTypeId).name)}</div><span class="muted small">${count(s).b} ${s.projected ? 'del grupo fijo' : 'apuntados'}${count(s).w ? ` · ${count(s).w} en espera` : ''}</span></div>`).join('')}</div>
      <p class="small">Se cancelan las <b>${active.length}</b> clases de ese día${people ? ` y se les devuelve la clase a las <b>${people}</b> personas apuntadas` : ''}. Si te equivocas, aquí mismo puedes deshacerlo y vuelven a quedar apuntadas.</p>
      <div class="field"><label>Motivo</label><input id="hol-reason" value="Festivo"></div>
      <div class="small">${notifyChecks(false, true)}</div>
      <div class="modal-actions"><button class="btn" data-a="close">Volver</button><button class="btn danger" data-a="holiday-ok" data-d="${day}">Cancelar las ${active.length} clases</button></div>`
    : `<div class="card empty">${off.length ? `Las ${off.length} clases de ese día ya están canceladas.` : 'Ese día no hay clases.'}</div>`}
    ${off.length ? `<div class="row between wrap" style="margin-top:12px;gap:8px"><span class="muted small">${off.length} ${off.length === 1 ? 'clase cancelada' : 'clases canceladas'} ese día</span>
      <button class="btn" data-a="holiday-undo" data-d="${day}">↩️ No era festivo: reactivarlas</button></div>` : ''}`);
}
document.addEventListener('change', e => { if (e.target.dataset?.change === 'holiday-day' && e.target.value) openHoliday(e.target.value); });

// Invitar a la app por correo: se ve el correo antes de enviarlo
function openInvite(ids) {
  const us = ids.map(getUser).filter(u => u && u.role === 'client' && !u.isPlaceholder);
  const noMail = us.filter(u => !u.email), inApp = us.filter(u => u.email && u.authId), done = us.filter(u => u.email && !u.authId && u.invitedAt), todo = us.filter(u => u.email && !u.authId && !u.invitedAt);
  const sample = todo[0] || done[0];
  openModal(`${modalHead('✉️ Invitar a la app')}
    <div class="grid-stats" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr));margin-bottom:10px">
      <div class="card stat"><div class="v">${todo.length}</div><div class="l">Se les envía</div></div>
      <div class="card stat"><div class="v">${done.length}</div><div class="l">Ya invitados antes</div></div>
      <div class="card stat"><div class="v">${inApp.length}</div><div class="l">Ya usan la app</div></div>
      <div class="card stat"><div class="v">${noMail.length}</div><div class="l">Sin correo</div></div></div>
    ${done.length ? `<label class="check"><input type="checkbox" id="inv-again"> Volver a enviarla también a los ${done.length} ya invitados</label>` : ''}
    ${ids.length > 60 ? '<p class="small" style="color:var(--warn)">⚠️ Son muchos de golpe. Mejor por tandas de unos 50: así no se te atascan los correos ni los códigos de entrada del día.</p>' : ''}
    ${sample ? `<div class="section-h">Así le llega${todo.length + done.length > 1 ? ' (ejemplo)' : ''}</div><div class="card invite-preview"><b>Asunto: Tu app de reservas de ${esc(db.settings.centerName || 'Onlysport Center')}</b><hr>${esc(inviteText(sample)).replace(/\n/g, '<br>')}</div>` : '<p class="muted">No hay nadie a quien enviarla (ya usan la app o no tienen correo).</p>'}
    <div class="modal-actions"><button class="btn" data-a="close">Cancelar</button>
      <button class="btn primary" data-a="invite-ok" data-ids='${esc(JSON.stringify(us.map(u => u.id)))}' ${sample ? '' : 'disabled'}>Enviar invitación</button></div>`, 'wide');
}

// Meter a varios clientes seleccionados en un grupo fijo: se elige la hora y los días (L-X-V 9:15…)
function openBulkGroup() {
  const n = state.sel.size;
  const times = [...new Set(db.schedule.map(t => t.time))].sort();
  if (!times.length) return toast('Primero crea los horarios en Clases', 'err');
  const time = times.includes(state.bgTime) ? state.bgTime : times[0];
  state.bgTime = time;
  const ord = w => (w + 6) % 7;
  const slots = db.schedule.filter(t => t.time === time && getClassType(t.classTypeId)).sort((a, b) => ord(a.weekday) - ord(b.weekday));
  const ids = [...state.sel];
  openModal(`${modalHead(`👥 Meter ${n} ${n === 1 ? 'cliente' : 'clientes'} en un grupo`)}
    <div class="field"><label>Hora del turno</label>
      <select data-change="bulk-group-time">${times.map(x => `<option ${x === time ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    <div class="field"><label>Días (marca los del grupo, p. ej. L-X-V)</label>
      <div class="bg-days">${slots.map(t => {
        const ct = getClassType(t.classTypeId), cap = slotCapacity(t), now = t.members.length;
        const extra = ids.filter(id => !t.members.includes(id)).length;
        const over = now + extra > cap;
        return `<label class="bg-day ${over ? 'over' : ''}" style="--c:${slotColor(t)}"><span class="bg-top"><input type="checkbox" name="bg-slot" value="${t.id}"><b>${DOW_LONG[t.weekday]}</b></span>
          <span class="small">${esc(ct.name)}</span><span class="muted small">👥 ${now}/${cap}${extra ? ` → ${now + extra}` : ''}${over ? ' · ⚠️ supera el aforo' : ''}</span></label>`;
      }).join('') || '<div class="muted small">No hay horarios a esa hora.</div>'}</div></div>
    <p class="muted small" style="margin:-4px 0 10px">Se les reservan ya las próximas clases de esos días y, a partir de ahí, todas las semanas. Los que ya estén en el grupo se quedan igual.</p>
    <div class="small">${addNotify(false, false)}</div>
    <div class="modal-actions"><button class="btn" data-a="close">Cancelar</button><button class="btn primary" data-a="bulk-group-ok">Meter en el grupo</button></div>`);
}
document.addEventListener('change', e => {
  if (e.target.dataset?.change === 'bulk-group-time') { state.bgTime = e.target.value; openBulkGroup(); }
});

// Aviso de penalización por faltas en la ficha del socio (esta semana y la siguiente)
function penaltyCard(c) {
  const lim = penaltyLimit();
  if (!lim || c.isPlaceholder || !hasFixedTurn(c.id)) return '';
  const today = new Date(), next = addDays(weekStart(today), 7);
  const rows = [[today, 'Esta semana'], [next, 'La semana que viene']].map(([d, label]) => {
    const n = noshowsInWeek(c.id, addDays(weekStart(d), -7));
    if (n < lim) return '';
    const waived = !!(c.weekExtras || {})[waiverKey(d)];
    return `<div class="row between wrap" style="gap:8px">
      <div><b style="color:var(--danger)">⛔ ${label} ${waived ? 'tenía penalización (perdonada)' : 'está penalizado'}</b>
        <div class="small">${n} faltas sin avisar la semana del ${fmtDateShort(weekKeyOf(addDays(weekStart(d), -7)))}: no puede cambiarse ni apuntarse a otras clases (mantiene sus clases fijas).</div></div>
      <button class="btn ${waived ? '' : 'ok'}" data-a="penalty-waive" data-id="${c.id}" data-d="${weekKeyOf(d)}" data-on="${waived ? '' : '1'}">${waived ? 'Volver a aplicar' : 'Quitar penalización'}</button></div>`;
  }).join('');
  return rows ? `<div class="card" style="background:var(--danger-bg);border-color:transparent;margin-bottom:12px">${rows}</div>` : '';
}

function openClient(id) {
  if (getUser(id)?.isPlaceholder) return openPlaceholder(getUser(id));
  const c = getUser(id), p = getPlan(c.planId), ps = planStatus(c);
  state.back = 'client';
  const now = new Date();
  const all = db.bookings.filter(b => b.userId === id && !['cancelled', 'late'].includes(b.status)).map(b => ({ b, s: getSession(b.sessionId) })).filter(x => x.s && !x.s.cancelled);
  const next = all.filter(x => sessionStart(x.s) > now).sort((a, b) => sessionStart(a.s) - sessionStart(b.s));
  const hist = all.filter(x => sessionStart(x.s) <= now).sort((a, b) => sessionStart(b.s) - sessionStart(a.s)).slice(0, 10);
  const lim = weeklyLimitFor(c);
  const attended = db.bookings.filter(b => b.userId === id && attendStatus(b) === 'attended').length;
  const noshow = db.bookings.filter(b => b.userId === id && b.status === 'noshow').length;
  const pays = (db.payments || []).filter(x => x.userId === id).sort((a, b) => String(b.month).localeCompare(String(a.month))).slice(0, 6);
  openModal(`<div class="cl-head">
      <div class="avatar" style="width:56px;height:56px;font-size:20px">${initials(c.name)}</div>
      <div class="grow"><h2 style="margin:0">${esc(c.name)}</h2>
        <div class="muted small">${[c.email ? esc(c.email) : 'sin correo', c.phone ? esc(c.phone) : '', c.createdAt ? 'alta ' + fmtDateShort(String(c.createdAt).slice(0, 10)) + ' ' + String(c.createdAt).slice(0, 4) : ''].filter(Boolean).join(' · ')}</div>
        <div class="row wrap" style="gap:6px;margin-top:6px">
          <span class="pill ${ps.ok ? 'ok' : 'danger'}">${p ? esc(p.name) : 'Sin tarifa'}</span>
          ${c.paymentDue ? '<span class="pill warn">💶 Cuota pendiente</span>' : '<span class="pill ok">Cuota al día</span>'}
          ${c.blocked ? '<span class="pill danger">🔒 Bloqueado</span>' : ''}${!c.active ? '<span class="pill">Cuenta desactivada</span>' : ''}
          ${groupsOf(c.id).length ? `<span class="pill">${groupsOf(c.id).length} grupo(s) fijo(s)</span>` : ''}
          ${c.authId ? '<span class="pill ok">📱 Ya usa la app</span>' : c.invitedAt ? `<span class="pill warn">✉️ Invitado el ${fmtDateShort(String(c.invitedAt).slice(0, 10))}, aún no ha entrado</span>` : '<span class="pill">Aún no ha entrado en la app</span>'}</div></div>
      <button class="btn ghost sm" data-a="close" aria-label="Cerrar">${icon('x', 'width="20" height="20"')}</button>
    </div>
    ${c.blocked ? `<div class="card row between wrap" style="background:var(--danger-bg);border-color:transparent;margin-bottom:12px">
        <div><b style="color:var(--danger)">🔒 Bloqueado</b><div class="small">${esc(c.blockedReason || 'Sin motivo')}</div></div>
        <button class="btn ok" data-a="client-unblock" data-id="${c.id}">Desbloquear</button></div>` : ''}
    ${penaltyCard(c)}
    ${c.paymentDue ? `<div class="card row between wrap" style="background:var(--warn-bg);border-color:transparent;margin-bottom:12px">
        <div><b>💶 Cuota de ${monthName(c.paymentMonth)} pendiente</b>
          <div class="small">${c.paymentAnswer === 'stay' ? '✅ Ha respondido que <b>sigue</b>' : c.paymentAnswer === 'leave' ? '👋 Ha respondido que <b>se da de baja</b>' : '⏳ Todavía no ha respondido'}${c.paymentAnsweredAt ? ` · ${fmtAgo(c.paymentAnsweredAt)}` : ''}</div></div>
        <button class="btn ok" data-a="pay-paid" data-id="${c.id}">✅ Marcar como pagada</button></div>` : ''}
    <div class="row wrap" style="margin-bottom:12px">
      <button class="btn primary" data-a="multi-add" data-id="${c.id}">${icon('plus', 'width="16" height="16"')}Apuntar a clases</button>
      ${c.email && !c.authId ? `<button class="btn" data-a="invite-one" data-id="${c.id}">✉️ ${c.invitedAt ? 'Reenviar invitación' : 'Invitar a la app'}</button>` : ''}
      ${!c.paymentDue ? `<button class="btn" data-a="pay-due" data-id="${c.id}">💶 Cuota pendiente</button>` : ''}
      ${!c.blocked ? `<button class="btn danger" data-a="client-block" data-id="${c.id}">🔒 Bloquear (impago)</button>` : ''}
    </div>
    <div class="cl-cols"><div class="cl-main">
    <div class="section-h" style="margin-top:4px">Grupos fijos (${groupsOf(c.id).length}${isWeekly(c) ? ` · tarifa de ${getPlan(c.planId).perWeek} por semana` : ''})</div>
    <div class="card list" style="margin-bottom:8px">${groupsOf(c.id).map(t => `<div class="list-item"><span class="swatch" style="--c:${slotColor(t)}"></span>
      <div class="grow">${esc(slotLabel(t))}</div>
      <button class="btn sm ghost" data-a="group-remove" data-id="${t.id}" data-u="${c.id}" title="Quitar del grupo">${icon('x', 'width="16" height="16"')}</button></div>`).join('') || '<div class="empty" style="padding:16px">Sin grupo fijo.</div>'}</div>
    ${isWeekly(c) && groupsOf(c.id).length > getPlan(c.planId).perWeek ? `<p class="small" style="color:var(--warn)">⚠️ Tiene más grupos que clases por semana en su tarifa.</p>` : ''}
    <div class="row" style="margin-bottom:12px"><select class="search" style="margin:0" id="client-group-sel"><option value="">Añadir a un grupo…</option>
      ${db.schedule.filter(t => !t.members.includes(c.id)).sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.time.localeCompare(b.time)).map(t => `<option value="${t.id}">${esc(slotLabel(t))} (${t.members.length}/${slotCapacity(t)})</option>`).join('')}</select>
      <button class="btn" data-a="client-group-add" data-id="${c.id}">Añadir</button></div>
    <div class="row wrap small" style="margin:-4px 0 8px">${addNotify()}</div>
    <div class="section-h" style="margin-top:4px">Próximas clases (${next.length})</div>
    <div class="card list" style="margin-bottom:12px">${next.length ? next.map(({ b, s }) => `<div class="list-item"><span class="swatch" style="--c:${sessionColor(s)}"></span>
      <div class="grow">${esc(getClassType(s.classTypeId).name)}<div class="muted small">${fmtDateShort(s.date)} · ${s.time}</div></div>
      <span class="pill ${b.status === 'waitlist' ? 'warn' : 'ok'}">${b.status === 'waitlist' ? 'Espera nº ' + waitlistPosition(b) : 'Reservada'}</span>
      <button class="btn sm ghost" data-a="admin-unbook" data-id="${b.id}" title="Quitar">${icon('x', 'width="16" height="16"')}</button></div>`).join('') : '<div class="empty">Sin clases próximas.</div>'}</div>
    <div class="section-h">Historial</div>
    <div class="card list">${hist.length ? hist.map(({ b, s }) => `<div class="list-item"><span class="swatch" style="--c:${sessionColor(s)}"></span>
      <div class="grow">${esc(getClassType(s.classTypeId).name)}<div class="muted small">${fmtDateShort(s.date)} · ${s.time}</div></div>
      <span class="pill ${attendStatus(b) === 'attended' ? 'ok' : b.status === 'noshow' ? 'danger' : ''}">${{ booked: 'Reservada', waitlist: 'En espera', attended: '✓ Asistió', noshow: '✗ No vino' }[attendStatus(b)]}</span></div>`).join('') : '<div class="empty">Sin reservas.</div>'}</div>
    </div><div class="cl-side">
    ${waClientCard(c)}
    <div class="grid-stats" style="grid-template-columns:1fr 1fr;margin:4px 0 12px">
      <div class="card stat"><div class="v">${attended}</div><div class="l">Asistencias</div></div>
      <div class="card stat"><div class="v">${noshow}</div><div class="l">Faltas</div></div></div>
    <div class="card" style="margin-bottom:12px">
      <div class="row between"><div><div class="muted small">Tarifa actual</div><b>${p ? esc(p.name) : 'Sin tarifa'}</b></div>
        <div style="text-align:right"><span class="pill ${ps.ok ? 'ok' : 'danger'}">${ps.ok ? 'Activa' : 'Inactiva'}</span><div class="muted small">Cuota de ${monthName()}: ${c.paymentDue ? '💶 pendiente' : '✅ al día'}</div></div></div>
      ${isWeekly(c) ? [0, 7].map(off => {
        const d = addDays(weekStart(new Date()), off), used = weekCount(c.id, d), all = weekAllowance(c, d), ex = weekExtra(c, d);
        return `<div class="week-row">
          <div class="grow"><div class="muted small">${off ? 'Semana que viene' : 'Esta semana'} (lun ${d.getDate()} ${MONTHS[d.getMonth()]})</div>
            <b>${used} de ${all} usadas</b>${ex > 0 ? ` <span class="pill ok">+${ex} extra</span>` : ex < 0 ? ` <span class="pill">${-ex} pasada(s) a la siguiente</span>` : ''}</div>
          <div class="row"><button class="btn sm" data-a="week-extra" data-id="${c.id}" data-k="${dateKey(d)}" data-d="-1" ${ex > 0 ? '' : 'disabled'} title="Quitar clase extra">−1</button>
            <button class="btn sm" data-a="week-extra" data-id="${c.id}" data-k="${dateKey(d)}" data-d="1" title="Añadir clase extra">+1 extra</button></div></div>`;
      }).join('') + (() => {
        const left = weekLeft(c, new Date());
        return `<div class="row wrap" style="margin-top:10px"><button class="btn sm" data-a="carry" data-id="${c.id}" ${left ? '' : 'disabled'}>➡️ Pasar ${left} sin usar a la semana que viene</button></div>
          <p class="muted small" style="margin:6px 0 0">Las clases no usadas se pierden al acabar la semana, salvo que las pases tú o le añadas extras.</p>`;
      })()
      : `<div class="row between" style="margin-top:10px">
        <div><div class="muted small">Clases disponibles</div><div style="font-size:24px;font-weight:700">${c.credits === null ? '∞' : c.credits}</div></div>
        ${c.credits !== null && p ? `<div class="row"><button class="btn sm" data-a="credits" data-id="${c.id}" data-d="-1">−1</button><button class="btn sm" data-a="credits" data-id="${c.id}" data-d="1">+1</button></div>` : ''}
      </div>`}
      <div class="row" style="margin-top:12px"><select class="search" style="margin:0" id="plan-sel">${db.plans.map(pl => `<option value="${pl.id}">${esc(pl.name)} · ${pl.price} €</option>`).join('')}</select>
        <button class="btn primary" data-a="assign-plan" data-id="${c.id}">Asignar / renovar</button></div>
      <p class="muted small" style="margin:6px 0 0">Las cuotas se apuntan en Pagos.</p>
      <div class="row wrap ${isWeekly(c) ? 'hidden' : ''}" style="margin-top:12px;border-top:1px solid var(--border);padding-top:12px">
        <div class="grow"><div class="muted small">Máximo de clases por semana</div><b>${lim ? lim : 'Sin límite'}</b> <span class="muted small">${c.weeklyLimit == null ? '(general del centro)' : '(personalizado)'}</span></div>
        <input type="number" min="0" max="30" style="width:80px" class="search" id="wl-input" placeholder="—" value="${c.weeklyLimit ?? ''}">
        <button class="btn sm" data-a="weekly-limit" data-id="${c.id}">Guardar</button>
      </div>
      <p class="muted small ${isWeekly(c) ? 'hidden' : ''}" style="margin:4px 0 0">Déjalo vacío para usar el límite general (Ajustes). 0 = sin límite.</p>
    </div>
    ${xOn() ? extraClientCard(c) : ''}
    <div class="section-h row between"><span>Últimos pagos</span><button class="btn sm ghost" data-a="pay-open" data-id="${c.id}" data-m="${monthKey()}">💶 Cobrar ${monthName()}</button></div>
    <div class="card list">${pays.length ? pays.map(x => `<div class="list-item"><div class="grow"><b>${capFirst(monthName(x.month))} ${x.month.slice(0, 4)}</b><div class="muted small">${x.status === 'absent' ? 'No vino ese mes' : `${esc(x.method || '')} · ${fmtPayDate(x.paidAt)}`}</div></div>
      ${x.status === 'absent' ? '<span class="pill">🏖</span>' : `<b>${euro(x.total)}</b>`}</div>`).join('') : '<div class="empty">Sin pagos apuntados.</div>'}</div>
    </div></div>
    <div class="modal-actions">
      <button class="btn" data-a="client-data" data-id="${c.id}" title="Por si te pide una copia de sus datos (RGPD)">⬇️ Sus datos</button>
      <button class="btn ghost danger" data-a="erasure-delete" data-id="${c.id}" title="Por si te pide que borres sus datos (RGPD). Los cobros se conservan.">🗑 Borrar sus datos</button>
      <button class="btn" data-a="client-toggle" data-id="${c.id}">${c.active ? 'Desactivar cuenta' : 'Activar cuenta'}</button>
      <button class="btn primary" data-a="client-edit" data-id="${c.id}">Editar datos</button></div>`, 'wide');
}

function openClientForm(id, prefill = null, prospectId = '') {
  const c = id ? getUser(id) : (prefill || { name: '', email: '', phone: '' });
  openModal(`${modalHead(id ? 'Editar cliente' : prospectId ? 'Dar de alta' : 'Nuevo cliente')}
    ${prospectId ? '<p class="muted small" style="margin-top:-8px">Al guardar, la persona sale de la lista de espera de nuevos y pasa a ser cliente.</p>' : ''}
    <form data-form="client" data-id="${id || ''}" data-prospect="${prospectId}">
      <div class="field"><label>Nombre y apellidos</label><input name="name" required value="${esc(c.name)}"></div>
      <div class="field"><label>Email</label><input name="email" type="email" required value="${esc(c.email)}"></div>
      <div class="field"><label>Móvil</label><input name="phone" inputmode="tel" placeholder="600 000 000" value="${esc(normPhone(c.phone) ? fmtPhone(c.phone) : c.phone)}"><div class="muted small">Se guarda con el prefijo +34.</div></div>
      ${!id ? `<div class="field"><label>Tarifa inicial (opcional)</label><select name="planId"><option value="">Sin tarifa</option>${db.plans.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>` : ''}
      <div class="modal-actions"><button type="button" class="btn" data-a="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
    </form>`);
}

function viewAdminSchedule() {
  const tab = state.schedTab;
  const order = [1, 2, 3, 4, 5, 6, 0].filter(w => !hideWeekend() || (w !== 6 && w !== 0));
  const wkndSlots = db.schedule.filter(t => t.weekday === 6 || t.weekday === 0).length;
  // La semana en curso, para situarse (el horario en sí es el mismo todas las semanas)
  const ws = weekStart(new Date()), today = dateKey(new Date());
  const dayOf = w => addDays(ws, (w + 6) % 7);
  // ¿La clase de este turno está cancelada esta semana? (si se puso otra a la misma hora, no cuenta)
  const offThisWeek = t => { const ss = sessionsOn(dateKey(dayOf(t.weekday)));
    return ss.some(s => s.templateId === t.id && s.cancelled) && !ss.some(s => !s.cancelled && s.time === t.time); };
  const dayClosed = w => { const l = db.schedule.filter(t => t.weekday === w); return l.length > 0 && l.every(offThisWeek); };
  return `
    <div class="page-title"><h1>Clases y horario</h1>${tab !== 'types' ? weekendToggle() : ''}</div>
    ${tab === 'week' && hideWeekend() && wkndSlots ? `<p class="small" style="color:var(--warn);margin:-6px 0 10px">⚠️ Hay ${wkndSlots} ${wkndSlots === 1 ? 'horario' : 'horarios'} en sábado o domingo que no se ven ahora.</p>` : ''}
    <div class="tabs"><button class="${tab === 'week' ? 'active' : ''}" data-a="sched-tab" data-t="week">Horario semanal</button>
      <button class="${tab === 'cal' ? 'active' : ''}" data-a="sched-tab" data-t="cal">📅 Calendario de la temporada</button>
      <button class="${tab === 'types' ? 'active' : ''}" data-a="sched-tab" data-t="types">Tipos de clase</button></div>
    ${tab === 'cal' ? viewSeasonCalendar() : tab === 'week' ? `
      <div class="row between wrap" style="margin-bottom:10px"><p class="muted small" style="margin:0"><b class="week-label">Esta semana: del ${weekSpan(ws)}</b>El horario se repite cada semana. Pulsa en un horario para gestionar su <b>grupo fijo</b>: sus clientes tendrán plaza reservada automáticamente cada semana.</p>
        <div class="row wrap"><button class="btn" data-a="auto-colors">🎨 Un color por turno</button>
        <button class="btn" data-a="season-all">📆 Temporada de todos los turnos</button>
        <button class="btn primary" data-a="slot-add">${icon('plus', 'width="18" height="18"')}Añadir horario</button></div></div>
      <div class="week-grid" style="--cols:${order.length}">${order.map(w => `<div class="week-col ${dateKey(dayOf(w)) === today ? 'today' : ''}"><h4>${DOW_LONG[w]} <span class="week-date">${dayOf(w).getDate()} ${MONTHS[dayOf(w).getMonth()]}</span>${dateKey(dayOf(w)) === today ? ' <span class="week-now">Hoy</span>' : ''}${dayClosed(w) ? ' <span class="week-off">Sin clases</span>' : ''}</h4>
        ${db.schedule.filter(t => t.weekday === w).sort((a, b) => a.time.localeCompare(b.time)).map(t => { const ct = getClassType(t.classTypeId); return ct ? `<div class="slot clickable ${ct.hidden ? 'is-hidden' : ''} ${offThisWeek(t) ? 'off-week' : ''}" style="--c:${slotColor(t)}" data-a="slot-open" data-id="${t.id}" title="Ver grupo fijo"><div><b>${t.time}</b> ${esc(ct.name)}${t.private ? ' 🔒' : ''}${ct.hidden ? ' 🙈' : ''}
          <div class="slot-members ${(t.members || []).length > slotCapacity(t) ? 'over' : ''}">👥 ${(t.members || []).length}/${slotCapacity(t)}${t.capacity ? ' plazas' : ''}</div>
          ${offThisWeek(t) ? '<div class="slot-members">❌ Cancelada esta semana</div>' : ''}
          ${t.startDate || t.endDate || (t.visibleDays != null && t.visibleDays !== '') ? `<div class="slot-members">📆 ${seasonText(t)}${t.visibleDays != null && t.visibleDays !== '' ? ` · 👁 ${t.visibleDays} d` : ''}</div>` : ''}</div><button class="x" data-a="slot-del" data-id="${t.id}" title="Quitar">×</button></div>` : ''; }).join('') || '<div class="muted small">—</div>'}
      </div>`).join('')}</div>` : `
      <div class="row between" style="margin-bottom:10px"><span></span><button class="btn primary" data-a="ct-edit">${icon('plus', 'width="18" height="18"')}Nuevo tipo de clase</button></div>
      <div class="card list">${db.classTypes.map(ct => `<div class="list-item clickable" data-a="ct-edit" data-id="${ct.id}">
        <span class="swatch" style="--c:${ct.color};width:18px;height:18px"></span>
        <div class="grow"><b>${esc(ct.name)}</b> ${ct.hidden ? '<span class="pill">🙈 Oculta</span>' : ''}<div class="muted small">${esc(ct.coach)} · ${ct.duration} min · ${ct.capacity} plazas</div></div>
        <span class="muted small">${db.schedule.filter(t => t.classTypeId === ct.id).length} horarios/sem</span></div>`).join('')}</div>`}`;
}

const weekSpan = ws => { const we = addDays(ws, 6); return ws.getMonth() === we.getMonth()
  ? `${ws.getDate()} al ${we.getDate()} de ${MONTHS_FULL[we.getMonth()]}`
  : `${ws.getDate()} de ${MONTHS_FULL[ws.getMonth()]} al ${we.getDate()} de ${MONTHS_FULL[we.getMonth()]}`; };
// Sábado y domingo en Clases (solo en el panel del administrador; a los socios se les quita en Ajustes)
const hideWeekend = () => !!db.settings.adminHideWeekend;
const weekendToggle = () => `<button class="silent-switch ${hideWeekend() ? '' : 'on'} wknd-switch" data-a="toggle-weekend" title="Solo cambia lo que ves tú en Clases">
  <span class="sw"><i></i></span>${hideWeekend() ? 'Sin sábado ni domingo' : 'Con sábado y domingo'}</button>`;
// Muestrario de colores para los turnos (al pulsar uno se copia al selector)
const colorSwatches = (current, name) => TURN_COLORS.map(c =>
  `<button type="button" class="swatch-btn ${String(current).toLowerCase() === c.toLowerCase() ? 'on' : ''}" style="--c:${c}" data-a="pick-color" data-c="${c}" data-target="${name}" title="${c}"></button>`).join('');
const monthLastDay = ym => { const [y, m] = ym.split('-').map(Number); return dateKey(new Date(y, m, 0)); };
const seasonText = t => !t.startDate && !t.endDate ? 'Todo el año'
  : `${t.startDate ? MONTHS_FULL[parseKey(t.startDate).getMonth()].slice(0, 3) : '…'}–${t.endDate ? MONTHS_FULL[parseKey(t.endDate).getMonth()].slice(0, 3) + ' ' + String(parseKey(t.endDate).getFullYear()).slice(2) : 'sin fin'}`;
// Calendario de toda la temporada, semana a semana (el administrador ve todo; marca lo que ya ven los socios)
const MONTHS_FULL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function viewSeasonCalendar() {
  const thisWeek = weekStart(new Date());
  const lastWeek = weekStart(parseKey(seasonEnd()));
  let ws = state.calWeek ? parseKey(state.calWeek) : thisWeek;
  if (ws < thisWeek) ws = thisWeek;
  if (ws > lastWeek) ws = lastWeek;
  state.calWeek = dateKey(ws);
  const we = addDays(ws, 6);
  const label = ws.getMonth() === we.getMonth()
    ? `${ws.getDate()} al ${we.getDate()} de ${MONTHS_FULL[we.getMonth()]}`
    : `${ws.getDate()} de ${MONTHS_FULL[ws.getMonth()]} al ${we.getDate()} de ${MONTHS_FULL[we.getMonth()]}`;
  const weeksLeft = Math.round((lastWeek - ws) / (7 * 86400000));
  const days = [0, 1, 2, 3, 4, 5, 6].filter(i => !hideWeekend() || i < 5).map(i => addDays(ws, i));
  const today = dateKey(new Date());
  return `
    <div class="cal-nav card">
      <button class="btn" data-a="cal-week" data-d="-1" ${ws <= thisWeek ? 'disabled' : ''}>‹ Anterior</button>
      <div class="cal-title"><b>Semana del ${label}</b><div class="muted small">${weeksLeft ? `Quedan ${weeksLeft} semanas de temporada (hasta el ${parseKey(seasonEnd()).getDate()} de ${MONTHS_FULL[parseKey(seasonEnd()).getMonth()]} de ${parseKey(seasonEnd()).getFullYear()})` : 'Última semana de la temporada'}</div></div>
      <button class="btn" data-a="cal-week" data-d="1" ${ws >= lastWeek ? 'disabled' : ''}>Siguiente ›</button>
    </div>
    <div class="row wrap" style="margin:8px 0 10px;gap:6px">
      <button class="btn sm" data-a="cal-week" data-d="0">Esta semana</button>
      <button class="btn sm" data-a="cal-week" data-d="4">+1 mes</button>
      <span class="muted small" style="margin-left:auto">👁 = ya lo ven los socios · 🔒 = todavía no</span>
    </div>
    <div class="week-grid" style="--cols:${days.length}">${days.map(d => {
      const k = dateKey(d);
      const real = sessionsOn(k);
      const items = [...real, ...projectedSessions(k)].sort((a, b) => a.time.localeCompare(b.time));
      return `<div class="week-col ${k === today ? 'today' : ''}"><h4>${DOW_LONG[d.getDay()]} ${d.getDate()}</h4>
        ${items.map(s => {
          const ct = getClassType(s.classTypeId); if (!ct) return '';
          const n = s.projected ? s.members : bookedIn(s.id).length;
          const vis = !s.cancelled && isVisibleToClients(s);
          const past = sessionStart(s) <= new Date();
          return `<div class="slot clickable ${s.cancelled ? 'cancelled' : ''} ${isHidden(s) ? 'is-hidden' : ''}" style="--c:${sessionColor(s)}"
              data-a="cal-open" ${s.projected ? `data-slot="${s.templateId}" data-k="${k}"` : `data-id="${s.id}"`} title="${s.projected ? 'Clase prevista: se crea al abrirla' : ''}">
            <div><b>${s.time}</b> ${esc(ct.name)}${isPrivate(s) ? ' 🔒' : ''}
              <div class="slot-members ${n > s.capacity ? 'over' : ''}">${s.cancelled ? '❌ Cancelada' : `👥 ${n}/${s.capacity}${s.projected ? ' previstos' : ''}`} ${past ? '' : vis ? '· 👁' : '· 🔒'}</div></div></div>`;
        }).join('') || '<div class="muted small">—</div>'}</div>`;
    }).join('')}</div>
    <p class="muted small" style="margin-top:10px">Los socios ven las clases con ${db.settings.publishMode === 'weekly' ? 'la publicación semanal de Ajustes' : `${db.settings.bookWindowDays} días de antelación`} (cada día aparece uno más), salvo los turnos con antelación propia. Tú las ves todas. Pulsa una clase para ver quién va, cambiar plazas o cancelarla.</p>`;
}

function openClassTypeForm(id) {
  const ct = id ? getClassType(id) : { name: '', color: '#e4572e', coach: '', capacity: 12, duration: 60, description: '' };
  openModal(`${modalHead(id ? 'Editar tipo de clase' : 'Nuevo tipo de clase')}
    <form data-form="ct" data-id="${id || ''}">
      <div class="field"><label>Nombre</label><input name="name" required value="${esc(ct.name)}"></div>
      <div class="fields-2">
        <div class="field"><label>Entrenador/a</label><input name="coach" required value="${esc(ct.coach)}"></div>
        <div class="field"><label>Color</label><input name="color" type="color" value="${ct.color}" style="height:44px;padding:4px"></div>
        <div class="field"><label>Aforo (plazas)</label><input name="capacity" type="number" min="1" required value="${ct.capacity}"></div>
        <div class="field"><label>Duración (min)</label><input name="duration" type="number" min="10" step="5" required value="${ct.duration}"></div>
      </div>
      <div class="field"><label>Descripción</label><textarea name="description">${esc(ct.description)}</textarea></div>
      <label class="check"><input type="checkbox" name="hidden" ${ct.hidden ? 'checked' : ''}> 🙈 Ocultar este tipo de clase a los clientes (no lo verán ni podrán reservarlo)</label>
      <div class="modal-actions">${id ? `<button type="button" class="btn danger" data-a="ct-del" data-id="${id}" style="margin-right:auto">Eliminar</button>` : ''}
        <button type="button" class="btn" data-a="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
    </form>`);
}

// Crear un turno nuevo (ventana grande): a la izquierda cómo es el turno, a la derecha quién va
function openTurnForm() {
  const col = TURN_COLORS[db.schedule.length ? new Set(db.schedule.map(t => t.time)).size % TURN_COLORS.length : 0];
  const ct0 = db.classTypes[0];
  const people = realClients().filter(c => c.active).sort((a, b) => a.name.localeCompare(b.name));
  openModal(`
    <div class="modal-h"><h2>➕ Nuevo turno</h2><button class="btn ghost sm" data-a="close" aria-label="Cerrar">${icon('x', 'width="20" height="20"')}</button></div>
    <form data-form="slot" class="turn-form">
      <div class="sx-cols turn-cols">
        <div>
          <div class="section-h" style="margin-top:0">Cómo es el turno</div>
          <div class="field"><label>Tipo de clase</label><select name="classTypeId">${db.classTypes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Días de la semana</label>
            <div class="row wrap" style="gap:6px">${[1, 2, 3, 4, 5, 6, 0].map(w => `<label class="tab-radio"><input type="checkbox" name="wd" value="${w}" data-turn-day><span>${DOW_LONG[w]}</span></label>`).join('')}</div>
            <div class="row wrap" style="gap:6px;margin-top:6px"><button type="button" class="btn sm ghost" data-a="turn-days" data-d="135">L-X-V</button><button type="button" class="btn sm ghost" data-a="turn-days" data-d="24">M-J</button><button type="button" class="btn sm ghost" data-a="turn-days" data-d="12345">L a V</button></div></div>
          <div class="fields-2">
            <div class="field"><label>Hora de inicio</label><input name="time" type="time" required value="18:00"></div>
            <div class="field"><label>Plazas</label><input name="capacity" type="number" min="1" max="200" value="${ct0?.capacity ?? 20}" data-turn-cap></div>
          </div>
          <div class="field"><label>Color del turno</label>
            <div class="row wrap">${colorSwatches(col, 'new-color')}
              <input type="color" name="color" id="new-color-custom" value="${col}" style="width:44px;height:32px;padding:2px;border-radius:8px;border:1px solid var(--border)"></div></div>
          <div class="fields-2">
            <div class="field"><label>Temporada: desde</label><input name="from" type="month" value="${dateKey(new Date()).slice(0, 7)}"></div>
            <div class="field"><label>Hasta</label><input name="to" type="month" value="${defaultSeasonEnd().slice(0, 7)}"></div>
          </div>
          <div class="field"><label>Días que lo ven los socios antes</label><input name="visibleDays" type="number" min="0" max="120" placeholder="Lo general: ${db.settings.bookWindowDays} días"></div>
          <p class="muted small" style="margin-top:-4px">Se repite todas las semanas de esos meses. Deja «Hasta» vacío si no tiene fin. Todo se puede cambiar luego.</p>
          <div class="card pvt-card" style="margin-top:10px">
            <label class="check"><input type="checkbox" name="private" data-turn-pvt> <b>🔒 Turno privado</b></label>
            <p class="muted small" style="margin:4px 0 0">Solo lo ven y lo reservan los socios que elijas a la derecha. Los demás ni saben que existe. Ideal para un grupo especial (p. ej. entrenamiento híbrido).</p>
            <div id="pvt-opts" hidden style="margin-top:8px">
              <label class="check small"><input type="checkbox" name="autobook" checked> Reservarles la plaza cada semana (grupo fijo)</label>
              <p class="muted small" style="margin:2px 0 0">Si lo quitas, solo tienen permiso: se apuntan y se quitan ellos desde la app.</p>
            </div>
          </div>
        </div>
        <div>
          <div class="section-h row between" style="margin-top:0"><span id="turn-people-h">Socios del turno</span><span id="turn-count">0 elegidos</span></div>
          <input class="search" placeholder="Buscar socio…" data-filter="#turn-people .multi-item" style="margin-bottom:6px">
          <label class="check small" style="margin-bottom:6px"><input type="checkbox" data-filter-nogroup="#turn-people .multi-item"> Mostrar solo los que no tienen ningún grupo</label>
          <div class="multi-list" id="turn-people" style="max-height:46vh">${people.map(c => {
            const ng = groupsOf(c.id).length, w = isWeekly(c) ? getPlan(c.planId).perWeek : null;
            return `<label class="multi-item" data-search="${esc(norm2(c.name + ' ' + (c.email || '')))}" data-groups="${ng}"><input type="checkbox" name="gnew" value="${c.id}">
              <span class="grow ellipsis">${esc(c.name)}</span><span class="muted small">${esc(getPlan(c.planId)?.name || 'sin tarifa')} · ${ng}${w ? '/' + w : ''} grupo(s)</span></label>`;
          }).join('') || '<div class="empty">No hay socios activos.</div>'}</div>
          <p class="small" id="turn-warn" style="margin:6px 0 0"></p>
          <div class="small" style="margin-top:6px">${addNotify(false, false)}</div>
          <p class="muted small" style="margin:4px 0 0">Opcional: también puedes crear el turno vacío y meter a la gente después.</p>
        </div>
      </div>
      <div class="modal-actions"><button type="button" class="btn" data-a="close">Cancelar</button><button class="btn primary" type="submit">Crear turno</button></div>
    </form>`, 'wide');
}
// contador de elegidos y aviso si se pasa de plazas
function turnFormUpdate() {
  const f = document.querySelector('.turn-form'); if (!f) return;
  const n = f.querySelectorAll('input[name="gnew"]:checked').length, cap = Number(f.capacity.value) || 0;
  const days = f.querySelectorAll('input[name="wd"]:checked').length;
  const cnt = $('#turn-count'); if (cnt) cnt.textContent = `${n} elegido${n === 1 ? '' : 's'}${cap ? ` · ${cap} plazas` : ''}`;
  const pvt = f.querySelector('[data-turn-pvt]')?.checked, auto = !pvt || f.autobook?.checked;
  const po = $('#pvt-opts'); if (po) po.hidden = !pvt;
  const ph = $('#turn-people-h'); if (ph) ph.textContent = pvt ? '🔒 Socios con permiso' : 'Socios del turno';
  const w = $('#turn-warn'); if (w) w.innerHTML = pvt && !n ? '<span class="muted">Elige quién puede ver y reservar este turno.</span>' : n > cap && cap && auto ?`<span style="color:var(--danger)">⚠️ Has elegido ${n} y el turno tiene ${cap} plazas.</span>` : !days ? '<span class="muted">Marca los días del turno.</span>' : '';
}
document.addEventListener('change', e => { if (e.target.closest?.('.turn-form')) turnFormUpdate(); });
document.addEventListener('input', e => { if (e.target.matches?.('[data-turn-cap]')) turnFormUpdate(); });

function openSlotForm(oneOff = false) {
  if (!oneOff) return openTurnForm();
  openModal(`${modalHead(oneOff ? 'Añadir clase extra' : 'Añadir horario semanal')}
    <form data-form="${oneOff ? 'oneoff' : 'slot'}">
      <div class="field"><label>Tipo de clase</label><select name="classTypeId">${db.classTypes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
      ${oneOff ? `<div class="field"><label>Fecha</label><input name="date" type="date" required value="${state.date}"></div>
        <label class="check"><input type="checkbox" name="hidden"> 🙈 Crearla oculta (no la verán los clientes)</label>`
      : `<div class="field"><label>Días de la semana</label><div class="row wrap">${[1, 2, 3, 4, 5, 6, 0].map(w => `<label class="check" style="margin:0 8px 4px 0"><input type="checkbox" name="wd" value="${w}"> ${DOW[w]}</label>`).join('')}</div></div>`}
      <div class="fields-2">
        <div class="field"><label>Hora de inicio</label><input name="time" type="time" required value="18:00"></div>
        <div class="field"><label>Plazas</label><input name="capacity" type="number" min="1" max="200" placeholder="${db.classTypes[0]?.capacity ?? 20}" value="${db.classTypes[0]?.capacity ?? 20}"></div>
      </div>
      <p class="muted small" style="margin-top:-4px">Las plazas se pueden cambiar luego en cada turno.</p>
      ${oneOff ? '' : `
      <div class="field"><label>Color del turno</label>
        <div class="row wrap">${colorSwatches(TURN_COLORS[db.schedule.length ? new Set(db.schedule.map(t => t.time)).size % TURN_COLORS.length : 0], 'new-color')}
          <input type="color" name="color" id="new-color-custom" value="${TURN_COLORS[db.schedule.length ? new Set(db.schedule.map(t => t.time)).size % TURN_COLORS.length : 0]}" style="width:44px;height:32px;padding:2px;border-radius:8px;border:1px solid var(--border)"></div></div>
      <div class="section-h" style="margin-top:4px">Temporada</div>
      <div class="fields-2">
        <div class="field"><label>Desde (mes)</label><input name="from" type="month" value="${dateKey(new Date()).slice(0, 7)}"></div>
        <div class="field"><label>Hasta (mes)</label><input name="to" type="month" value="${defaultSeasonEnd().slice(0, 7)}"></div>
      </div>
      <p class="muted small" style="margin-top:-4px">Se repite todas las semanas de esos meses. Deja «Hasta» vacío si no tiene fin.</p>
      <div class="field"><label>Los socios lo ven con estos días de antelación</label>
        <input name="visibleDays" type="number" min="0" max="120" placeholder="Lo general: ${db.settings.bookWindowDays} días"></div>
      <p class="muted small" style="margin-top:-4px">Vacío = lo que tengas en Ajustes. Cada día que pasa aparece un día más. Tú lo ves siempre todo.</p>`}
      <div class="modal-actions"><button type="button" class="btn" data-a="close">Cancelar</button><button class="btn primary" type="submit">Añadir</button></div>
    </form>`);
}

function openAnnouncementForm(id) {
  const a = id ? db.announcements.find(x => x.id === id) : { title: '', body: '', pinned: false };
  openModal(`${modalHead(id ? 'Editar anuncio' : 'Nuevo anuncio')}
    <form data-form="ann" data-id="${id || ''}">
      <div class="field"><label>Título</label><input name="title" required value="${esc(a.title)}"></div>
      <div class="field"><label>Mensaje</label><textarea name="body" required>${esc(a.body)}</textarea></div>
      <label class="check"><input type="checkbox" name="pinned" ${a.pinned ? 'checked' : ''}> Fijar arriba del tablón</label>
      ${!id ? '<p class="muted small">Todos los clientes recibirán una notificación.</p>' : ''}
      <div class="modal-actions"><button type="button" class="btn" data-a="close">Cancelar</button><button class="btn primary" type="submit">${id ? 'Guardar' : 'Publicar'}</button></div>
    </form>`);
}

// Ajustes en pestañas (Centro · Reservas · Avisos · Cuotas). Todo se pinta a la vez y solo se enseña la
// pestaña elegida: así el formulario de «settings» lleva siempre todos sus campos al guardar.
const SET_TABS = [['reservas', '📅', 'Reservas'], ['avisos', '🔔', 'Avisos'], ['cuotas', '💶', 'Cuotas'], ['centro', '🏷️', 'Centro']];
// Fila con interruptor: título, ayuda corta en gris y el interruptor a la derecha
const setSwitch = (name, on, title, help = '', ic = '') => `<label class="set-row">
    ${ic ? `<span class="set-ic">${ic}</span>` : ''}<span class="set-txt"><b>${title}</b>${help ? `<small>${help}</small>` : ''}</span>
    <input type="checkbox" class="switch" name="${name}" ${on ? 'checked' : ''}></label>`;
const setHead = (ic, title, extra = '') => `<div class="set-head"><span class="set-head-ic">${ic}</span><h2>${title}</h2>${extra}</div>`;
function viewAdminSettings() {
  const s = db.settings;
  const tab = SET_TABS.some(t => t[0] === state.setTab) ? state.setTab : 'reservas';
  return `<div class="settings-page" data-stab="${tab}">
    <div class="page-title"><h1>Ajustes</h1></div>
    <div class="set-tabs" role="tablist">${SET_TABS.map(([k, ic, l]) => `<button type="button" role="tab" class="${tab === k ? 'active' : ''}" data-a="set-tab" data-t="${k}"><span>${ic}</span>${l}</button>`).join('')}</div>

    <section data-sec="centro">
      ${brandSettingsHTML()}
      ${setHead('⚖️', 'Datos legales', '<button class="btn sm" data-a="privacy">Ver la privacidad</button>')}
      <form class="card" data-form="legal">
        <p class="set-note" style="margin-top:0">Salen en la información de privacidad que ven los socios.</p>
        <div class="fields-2">
          <div class="field"><label>NIF / CIF</label><input name="nif" value="${esc(legal().nif)}" placeholder="Opcional"></div>
          <div class="field"><label>Email de contacto</label><input name="email" type="email" value="${esc(legal().email)}"></div>
          <div class="field"><label>Teléfono</label><input name="phone" value="${esc(legal().phone)}"></div>
          <div class="field"><label>Dirección</label><input name="address" value="${esc(legal().address)}"></div>
        </div>
        <button class="btn primary" type="submit">Guardar datos legales</button>
      </form>
      ${window.SERVER ? '' : `${setHead('🧪', 'Prototipo')}
      <div class="card row between wrap"><span class="muted small">Borra todos los cambios y vuelve a los datos de ejemplo.</span><button class="btn danger" data-a="reset">Restablecer datos</button></div>`}
    </section>

    <form data-form="settings" data-sec="reservas avisos cuotas">
      <div data-sec="reservas">
        ${setHead('⏸️', 'Pausa de reservas')}
        <div class="card set-card">
          ${setSwitch('bookingPause', s.bookingPause, 'Pausar reservas de los socios', 'Pueden entrar y ver sus clases, pero no reservar, cancelar, cambiarse ni apuntarse a la lista de espera. Tú sí puedes desde el panel.', '⏸️')}
          <div class="field" style="margin-top:12px"><label>Mensaje que ven</label>
            <textarea name="bookingPauseMsg" rows="3" style="min-height:88px">${esc(s.bookingPauseMsg || PAUSE_MSG_DEFAULT)}</textarea></div>
          <div class="field"><label>Se quita sola el día (opcional)</label><input name="bookingPauseUntil" type="date" value="${esc(s.bookingPauseUntil ?? '2027-01-01')}"></div>
          <p class="set-info">${s.bookingPause ? (bookingPauseOn() ? `⏸️ <b>Activa</b>${s.bookingPauseUntil ? ` hasta el ${fmtDateLong(s.bookingPauseUntil)} (ese día ya pueden reservar)` : ' hasta que la quites'}.` : '✅ Ya ha terminado: llegó su fecha de fin.') : 'Ahora los socios reservan con normalidad.'}</p>
        </div>
        ${setHead('🗓️', 'Publicación de clases')}
        <div class="card set-card">
          <div class="field"><label>¿Cuándo ven los socios las clases?</label>
            <select name="publishMode" data-change="publish-mode">
              <option value="rolling" ${s.publishMode === 'rolling' ? 'selected' : ''}>Siempre X días por delante</option>
              <option value="weekly" ${s.publishMode === 'weekly' ? 'selected' : ''}>La semana siguiente, un día y hora fijos</option>
            </select></div>
          <div class="fields-2 ${s.publishMode === 'rolling' ? '' : 'hidden'}" id="pub-rolling">
            <div class="field"><label>Días que ven por delante</label><input name="bookWindowDays" type="number" min="1" max="120" value="${s.bookWindowDays}"></div>
          </div>
          <div class="fields-2 ${s.publishMode === 'weekly' ? '' : 'hidden'}" id="pub-weekly">
            <div class="field"><label>Día de publicación</label><select name="publishWeekday">${[1, 2, 3, 4, 5, 6, 0].map(w => `<option value="${w}" ${s.publishWeekday === w ? 'selected' : ''}>${DOW_LONG[w]}</option>`).join('')}</select></div>
            <div class="field"><label>Hora</label><input name="publishTime" type="time" value="${s.publishTime}"></div>
          </div>
          <p class="set-info">👀 Ahora ven las clases hasta el <b>${fmtDateLong(dateKey(addDays(visibleUntil(), -1)))}</b>.</p>
          <div class="field" style="margin:12px 0 0"><label>Días que salen en la app de los socios</label>
            <div class="row wrap">${[1, 2, 3, 4, 5, 6, 0].map(w => `<label class="tab-radio"><input type="checkbox" name="showDay" value="${w}" ${(s.hiddenWeekdays || []).map(Number).includes(w) ? '' : 'checked'}><span>${DOW[w]}</span></label>`).join('')}</div>
            <p class="set-note">Quita sábado y domingo si no hay clases. Tú los sigues viendo.</p></div>
        </div>

        ${setHead('🎟️', 'Reservas y cancelaciones')}
        <div class="card set-card">
          <div class="set-nums">
            <div class="field"><label>Cancelar gratis hasta</label><div class="num-unit"><input name="cancelHours" type="number" min="0" max="72" value="${s.cancelHours}"><span>h antes</span></div></div>
            <div class="field"><label>Recordatorio</label><div class="num-unit"><input name="reminderHours" type="number" min="0" max="48" value="${s.reminderHours}"><span>h antes</span></div></div>
            <div class="field"><label>Máx. por semana en bonos</label><div class="num-unit"><input name="weeklyLimit" type="number" min="0" max="30" value="${s.weeklyLimit}"><span>0 = sin límite</span></div></div>
          </div>
          ${setSwitch('onePerDay', s.onePerDay, 'Máximo una clase al día', 'Por socio.', '1️⃣')}
          <div class="field" style="margin:12px 0 0"><label>⛔ Penalizar faltas (solo turno fijo)</label>
            <select name="noshowPenalty">${[0, 2, 3, 4, 5].map(n => `<option value="${n}" ${penaltyLimit() === n ? 'selected' : ''}>${n ? `${n}+ faltas en una semana: la siguiente no se cambian` : 'No penalizar'}</option>`).join('')}</select>
            <p class="set-note">Solo cuentan los «✗ No vino» que marcas tú. Se quita desde la ficha del socio.</p></div>
        </div>

        ${setHead('⏳', 'Lista de espera')}
        <div class="card set-card">
          ${setSwitch('waitlistEnabled', s.waitlistEnabled, 'Lista de espera automática', 'Si alguien se quita, entra el primero de la lista.', '🔁')}
          <div class="set-nums" style="margin-top:12px"><div class="field"><label>Máximo en la lista</label><div class="num-unit"><input name="waitlistMax" type="number" min="1" max="50" value="${s.waitlistMax}"><span>personas</span></div></div></div>
        </div>
      </div>

      <div data-sec="avisos">
        ${setHead('🔕', 'Silencio')}
        <div class="card set-card">
          ${setSwitch('quietMode', s.quietMode, 'No avisar a nadie', 'Para probar o reorganizar: no sale ningún aviso ni correo (salvo las invitaciones que mandes tú).', '🔕')}
          ${setSwitch('silentAdminAdd', s.silentAdminAdd, 'No avisar cuando apunto yo', 'Al apuntar o quitar gente tú. Listas de espera, anulaciones y cuotas siguen avisando.', '🤫')}
        </div>
        ${setHead('✉️', 'Correos')}
        <div class="card set-card">
          ${setSwitch('emailOnPromote', s.emailOnPromote, 'Correo al entrar desde la lista de espera', 'El aviso en la app sale siempre.', '🎉')}
        </div>
      </div>

      <div data-sec="cuotas">
        ${setHead('💶', 'Aviso de impago', `<button type="button" class="btn sm" data-a="pay-remind">📣 Avisar a mano</button>`)}
        <div class="card set-card">
          ${setSwitch('autoMonthlyDue', s.autoMonthlyDue !== false, 'Aviso automático de impago', 'Desde el día elegido, a quien no haya pagado le sale una ventana al abrir la app (una vez al día). Apagado: solo avisas tú.', '🔔')}
          <div class="set-nums" style="margin-top:12px"><div class="field"><label>Salta a partir del día</label><div class="num-unit"><input name="autoMonthlyDay" type="number" min="1" max="28" value="${s.autoMonthlyDay || 1}"><span>de cada mes</span></div></div></div>
          <details class="pay-months" ${Object.keys(s.autoMonthlyDayByMonth || {}).length ? 'open' : ''}><summary>📅 Otro día en meses concretos</summary>
            <div class="pay-months-grid">${MONTHS_LONG.map((m, i) => `<label><span>${capFirst(m)}</span><input name="dayM${i + 1}" type="number" min="1" max="28" placeholder="${s.autoMonthlyDay || 1}" value="${(s.autoMonthlyDayByMonth || {})[i + 1] || ''}"></label>`).join('')}</div>
            <p class="set-note">Vacío = el día general. Se repite cada año (p. ej. enero por los festivos).</p></details>
          <p class="set-info">📆 ${payDueDaysInfo()}</p>
          ${setSwitch('autoMonthlyEmail', s.autoMonthlyEmail, 'Avisar también por correo', 'Si no, solo en la app.', '✉️')}
          ${setSwitch('payBlockBooking', s.payBlockBooking, 'Bloquear reservas con cuota pendiente', 'Desde el día de aviso no pueden reservar ni cambiarse. Sí quitarse; sus clases fijas siguen. Al pagar se desbloquea.', '🚫')}
          <p class="set-note">Las respuestas («Sigo» / «Me doy de baja») las ves en Hoy. Si lo activas a mitad de mes, empieza el mes que viene.</p>
        </div>
      </div>

      <div class="set-save"><button class="btn primary" type="submit">Guardar ajustes</button></div>
    </form>

    <section data-sec="avisos">
      ${setHead('📬', 'Correos enviados', `<button class="btn sm" data-a="emails">Ver bandeja (${db.emails.length})</button>`)}
      <p class="set-note" style="margin-top:-6px">${window.SERVER ? 'Salen desde tu Gmail en menos de un minuto. Aquí ves los de los últimos 30 días.' : 'En el prototipo los correos no salen de verdad: se guardan aquí.'}</p>
      ${waSettingsHTML()}
      ${window.pushSettingsHTML?.() || ''}
    </section>

    <section data-sec="cuotas">
      ${setHead('💳', 'Tarifas', `<button class="btn primary sm" data-a="plan-edit">${icon('plus', 'width="16" height="16"')}Nueva</button>`)}
      <div class="card list">${db.plans.map(p => `<div class="list-item clickable" data-a="plan-edit" data-id="${p.id}">
        <div class="grow"><b>${esc(p.name)}</b><div class="muted small">${planDesc(p)} · cuota mensual</div></div>
        <b class="set-price">${p.price} €</b></div>`).join('')}</div>
    </section>
  </div>`;
}

// En modo prueba todos cuentan como «enviados» (no salen de verdad)
const emailSent = e => !window.SERVER || !!e.sentAt;
function openEmails() {
  const list = [...db.emails].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  const sent = db.emails.filter(emailSent).length, pending = db.emails.length - sent;
  openModal(`${modalHead(window.SERVER ? 'Correos enviados' : 'Correos enviados (simulados)')}
    ${db.emails.length ? `<div class="row between wrap" style="margin:-6px 0 10px">
      <span class="muted small">${sent} ${sent === 1 ? 'enviado' : 'enviados'}${window.SERVER && pending ? ` · ${pending} pendiente(s) o con error` : ''}</span>
      ${sent ? `<button class="btn sm" data-a="emails-clear">🗑 Borrar los enviados (${sent})</button>` : ''}</div>` : ''}
    <div class="stack">${list.length ? list.map(e => `<div class="card email">
      <div class="row between" style="gap:8px"><b>${esc(e.subject)}</b><span class="row" style="gap:4px"><span class="muted small">${fmtAgo(e.date)}</span>
        <button class="btn sm ghost" data-a="email-del" data-id="${e.id}" title="${emailSent(e) ? 'Borrar' : 'Borrar (no se enviará)'}" aria-label="Borrar">${icon('x', 'width="16" height="16"')}</button></span></div>
      <div class="muted small">Para: ${esc(e.to)}${window.SERVER ? (e.sentAt ? ' · ✅ enviado' : e.error ? ` · ❌ error: ${esc(e.error)}` : ' · ⏳ pendiente') : ''}</div><pre>${esc(e.body)}</pre></div>`).join('') : '<div class="empty">No hay correos en la bandeja.</div>'}</div>`);
}

function openPlanForm(id) {
  const p = id ? getPlan(id) : { name: '', type: 'weekly', perWeek: 2, credits: 8, durationDays: 30, price: 50 };
  const w = p.type === 'weekly';
  openModal(`${modalHead(id ? 'Editar tarifa' : 'Nueva tarifa')}
    <form data-form="plan" data-id="${id || ''}">
      <div class="field"><label>Nombre</label><input name="name" required value="${esc(p.name)}" placeholder="p. ej. 2 días por semana"></div>
      <div class="field"><label>Tipo</label><select name="type" data-change="plan-type">
        <option value="weekly" ${w ? 'selected' : ''}>Clases por semana (no se acumulan)</option>
        <option value="bono" ${!w ? 'selected' : ''}>Bono de X clases en total (p. ej. clase suelta)</option></select></div>
      <div class="field ${w ? '' : 'hidden'}" id="pt-weekly"><label>Clases por semana</label><input name="perWeek" type="number" min="1" max="7" value="${p.perWeek ?? 2}"></div>
      <div id="pt-bono" class="${w ? 'hidden' : ''}">
        <label class="check"><input type="checkbox" name="unlimited" ${p.credits === null && !w ? 'checked' : ''}> Clases ilimitadas</label>
      </div>
      <div class="fields-2">
        <div class="field ${w ? 'hidden' : ''}" id="pt-credits"><label>Nº de clases</label><input name="credits" type="number" min="1" value="${p.credits ?? 8}"></div>
        <input type="hidden" name="durationDays" value="${p.durationDays || 30}">
        <div class="field"><label>Precio (€)</label><input name="price" type="number" min="0" step="0.5" required value="${p.price}"></div>
      </div>
      <div class="modal-actions">${id ? `<button type="button" class="btn danger" data-a="plan-del" data-id="${id}" style="margin-right:auto">Eliminar</button>` : ''}
        <button type="button" class="btn" data-a="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
    </form>`);
}

// ============================================================
//  EVENTOS
// ============================================================
const actions = {
  'login-as': d => login(d.id),
  logout: () => logout(),
  'penalty-waive': d => { waivePenalty(d.id, parseKey(d.d), !!d.on); toast(d.on ? 'Penalización quitada para esa semana.' : 'Penalización aplicada de nuevo.'); openClient(d.id); },
  nav: d => { if (state.view !== d.v) state.search = ''; state.view = d.v; if (d.v === 'c-book' || d.v === 'a-agenda') state.date = dateKey(new Date()); closeModal(); render(); setScrollY(0); },
  'nav-more': () => openNavMore(),
  'reload-page': () => location.reload(),
  'nav-go': d => actions.nav(d),
  // Al elegir un día, la tira de días se queda donde estaba (no vuelve al principio)
  day: d => { const sl = document.querySelector('.daystrip')?.scrollLeft; state.date = d.k; render(); const ns = document.querySelector('.daystrip'); if (ns && sl != null) ns.scrollLeft = sl; },
  close: () => closeModal(),
  bg: (d, el, e) => { if (e.target === el) closeModal(); },
  notifs: () => { document.querySelector('.notif-banner')?.remove(); openNotifications(); render(); },
  'mine-tab': d => { state.mineTab = d.t; render(); },
  privacy: () => openPrivacy(),
  'theme-pref': d => { setThemePref(d.v); render(); },
  // el administrador descarga los datos de un socio para enviárselos
  'client-data': async (d, el) => { el.disabled = true; try { await downloadMyData(d.id); toast('Descargado: envíaselo por correo (tienes un mes desde que te lo pidió)', 'ok'); } catch (e) { toast('No se pudo descargar', 'err'); } el.disabled = false; },
  'erasure-delete': d => confirmModal('Borrar sus datos', `Se borrará la ficha de ${esc(getUser(d.id)?.name || '')}, con sus reservas, grupos y avisos. Sus cobros se conservan (con su nombre) por obligación contable. No se puede deshacer.`, `data-a="erasure-delete-ok" data-id="${d.id}"`, 'Borrar sus datos'),
  'erasure-delete-ok': d => { const sess = new Set(db.bookings.filter(b => b.userId === d.id).map(b => b.sessionId)); purgeClients([d.id]); sess.forEach(s => { if (getSession(s)) promoteWaitlist(s); }); saveDB(); closeModal(); toast('Datos borrados', 'ok'); render(); },
  // modo claro / oscuro del panel: se guarda solo en este ordenador
  'admin-theme': () => { setThemePref(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); render(); },
  // vuelve a pedir los datos al servidor y redibuja la ventana abierta (clase o grupo)
  'refresh-modal': async (d, el) => {
    el.disabled = true; el.classList.add('spinning');
    try { if (window.reloadData) await window.reloadData(); } catch (e) { console.error(e); }
    const reopen = d.k === 'slot' ? (getSlot(d.id) && (() => openSlot(d.id))) : (getSession(d.id) && (() => openSession(d.id)));
    if (reopen) { reopen(); toast('Actualizado', 'ok'); } else { closeModal(); toast('Ya no existe', 'err'); }
    render();
  },
  'notif-clear': async (d, el) => { el.disabled = true; await deleteReadNotifications(state.userId); openNotifications(); render(); toast('Notificaciones leídas borradas', 'ok'); },
  'notif-del': async d => { await deleteNotification(d.id); openNotifications(); render(); },
  'set-tab': d => {
    state.setTab = d.t;
    const pg = document.querySelector('.settings-page'); if (!pg) return render();
    pg.dataset.stab = d.t;
    pg.querySelectorAll('.set-tabs button').forEach(b => b.classList.toggle('active', b.dataset.t === d.t));
    setScrollY(0);
  },
  'refresh-data': (d, el) => refreshData(el),
  'pay-answer': async (d, el) => {
    el.disabled = true;
    const r = await answerPayment(state.userId, d.v);
    toast(r.msg, r.ok ? 'ok' : 'err'); render();
  },

  book: async (d, el) => {
    const pz = pauseMsg(me());
    if (pz) return openPauseInfo(pz);   // reservas en pausa (Ajustes › Reservas)
    const lock = payLockMsg(me());
    if (lock) return openPayLock(lock);   // cuota pendiente: no deja reservar ni cambiarse (js/impago.js)
    el.disabled = true;
    const r = await book(state.userId, d.id);
    if (r.payLock || /cuota .* no está al día/.test(r.msg || '')) { render(); return openPayLock(r.msg); }
    toast(r.msg, r.ok ? (r.waitlist ? '' : 'ok') : 'err');
    render();
  },
  'cancel-booking': async d => {
    const pz = pauseMsg(me());
    if (pz) return openPauseInfo(pz);
    const b = db.bookings.find(x => x.id === d.id), s = getSession(b.sessionId);
    const ct = getClassType(s.classTypeId).name;
    if (b.status === 'waitlist') { const r = await cancelBooking(d.id); toast(r.msg); return render(); }
    const late = isLateCancel(s), xb = xOn() && extraOfBooking(b);
    confirmModal('¿Cancelar reserva?', `${esc(ct)} · ${fmtDateShort(s.date)} a las ${s.time}.<br><br>${late
      ? `<b style="color:var(--danger)">Estás fuera de plazo</b> (menos de ${db.settings.cancelHours} h): la clase <b>contará como gastada</b>${xb ? ' (y tu clase extra también)' : ''}.`
      : xb ? '🎁 Era con tu clase extra: <b>la recuperarás</b> para usarla otro día.'
      : (isWeekly(me()) ? 'Recuperarás la clase para usarla otro día de esa semana.' : 'La clase se devolverá a tu bono.')}`, `data-a="cancel-booking-ok" data-id="${d.id}"`, 'Sí, cancelar');
  },
  'cancel-booking-ok': async (d, el) => {
    el.disabled = true;
    const b0 = db.bookings.find(x => x.id === d.id), xb = xOn() && extraOfBooking(b0), late = b0 && isLateCancel(getSession(b0.sessionId));
    const r = await cancelBooking(d.id); closeModal();
    toast(r.ok && xb && !late ? 'Reserva cancelada. Recuperas tu clase extra.' : r.msg, r.ok ? 'ok' : 'err'); render();
  },

  // Admin: sesiones
  'session-open': d => openSession(d.id),
  'session-cancel': d => openModal(`${modalHead('Cancelar clase')}<p>Se les devuelve la clase a todos los apuntados. Si fue un error, luego puedes reactivarla y vuelven a quedar apuntados.</p>
    <div class="field"><label>Motivo (opcional)</label><input id="cancel-reason" placeholder="p. ej. festivo, entrenador enfermo…"></div>
    <div class="small">${notifyChecks(true, true)}</div>
    <div class="modal-actions"><button class="btn" data-a="session-open" data-id="${d.id}">Volver</button><button class="btn danger" data-a="session-cancel-ok" data-id="${d.id}">Cancelar clase</button></div>`),
  'session-cancel-ok': d => { const nt = readNotify(); cancelSession(d.id, $('#cancel-reason')?.value.trim(), nt.email, nt.app); toast(nt.email || nt.app ? 'Clase cancelada y clientes avisados' : 'Clase cancelada (sin avisos)', 'ok'); openSession(d.id); render(); },
  'session-restore': d => { restoreSession(d.id); toast('Clase reactivada: los apuntados vuelven a estarlo', 'ok'); openSession(d.id); render(); },
  holiday: d => openHoliday(d.d || state.date),
  'holiday-ok': d => {
    projectedSessions(d.d).forEach(p => materializeSession(p.templateId, d.d));   // se crean ya para poder cancelarlas
    const ids = sessionsOn(d.d).filter(s => !s.cancelled).map(s => s.id); const nt = readNotify(); const reason = ($('#hol-reason')?.value || '').trim() || 'Festivo';
    ids.forEach(id => cancelSession(id, reason, nt.email, nt.app));
    toast(`🎉 ${fmtDateShort(d.d)}: ${ids.length} ${ids.length === 1 ? 'clase cancelada' : 'clases canceladas'}`, 'ok'); closeModal(); render();
  },
  'holiday-undo': d => {
    const ids = sessionsOn(d.d).filter(s => s.cancelled).map(s => s.id);
    ids.forEach(id => restoreSession(id));
    toast(`${ids.length} ${ids.length === 1 ? 'clase reactivada' : 'clases reactivadas'}`, 'ok'); closeModal(); render();
  },
  'session-hide': d => { toggleSessionHidden(d.id); toast(getSession(d.id).hidden ? 'Clase oculta a los clientes' : 'Clase visible para los clientes'); openSession(d.id); render(); },
  attend: d => { const b = getBooking(d.id); setAttendance(d.id, d.s); openSession(b.sessionId); render(); },
  'admin-unbook': d => openRemoveConfirm(d.id),
  'wl-freeze': d => {
    const b = getBooking(d.id); if (!b) return;
    setFrozen(d.id, !!d.on);
    const nb = getBooking(d.id);
    toast(d.on ? 'Congelada: no entrará sola y no se le avisa' : nb.status === 'booked' ? 'Descongelada: había plaza y ha entrado' : 'Descongelada: vuelve a su sitio en la lista', 'ok');
    openSession(b.sessionId); render();
  },
  'admin-unbook-ok': d => {
    const b = getBooking(d.id);
    adminRemoveBooking(d.id, readNotify());
    toast('Cliente quitado de la clase', 'ok');
    state.back === 'client' ? openClient(b.userId) : openSession(b.sessionId); render();
  },
  'admin-book': d => {
    const cid = $('#add-client-sel').value;
    if (!cid) return toast('Elige un cliente', 'err');
    const r = adminAddToSessions(cid, [d.id], { mode: d.m, whenFull: 'force', ...readNotify() });
    toast(r.waitlist.length ? 'Puesto en lista de espera' : 'Cliente apuntado', 'ok'); openSession(d.id); render();
  },
  'ph-book': d => {
    const pid = freePlaceholderFor(d.id);
    adminAddToSessions(pid, [d.id], { mode: 'auto', whenFull: 'force', email: false, app: false });
    toast(`🃏 Plaza reservada (${getUser(pid).name})`, 'ok'); openSession(d.id); render();
  },
  'ph-new': d => openPlaceholderForm(d.id),
  'silent-toggle': () => toggleSilentAdd(),
  'toggle-weekend': () => { db.settings.adminHideWeekend = !db.settings.adminHideWeekend; saveDB(); render(); },
  'ph-toggle': d => { const c = getUser(d.id); c.active = !c.active; saveDB(); toast(c.active ? 'Comodín activado' : 'Comodín desactivado', 'ok'); openClient(d.id); render(); },
  'multi-add': d => openMultiAdd(d.id),
  'client-block': d => openBlockForm(d.id),
  'client-unblock': d => { unblockUser(d.id); toast('Cliente desbloqueado y avisado', 'ok'); openClient(d.id); render(); },
  'weekly-limit': d => {
    const v = $('#wl-input').value.trim();
    getUser(d.id).weeklyLimit = v === '' ? null : Math.max(0, Number(v));
    saveDB(); toast('Límite semanal guardado', 'ok'); openClient(d.id); render();
  },
  emails: () => openEmails(),
  'emails-clear': () => {
    const n = db.emails.filter(emailSent).length;
    db.emails = db.emails.filter(e => !emailSent(e)); saveDB();
    toast(`${n} correo(s) borrados de la bandeja`, 'ok'); openEmails(); render();
  },
  'email-del': d => { db.emails = db.emails.filter(e => e.id !== d.id); saveDB(); openEmails(); render(); },
  'client-filter': d => { state.clientFilter = d.f; render(); },
  'clients-tab': d => { state.clientsTab = d.t; state.search = ''; state.selectMode = false; render(); },
  'prospects-open': () => { state.view = 'a-clients'; state.clientsTab = 'prospects'; render(); setScrollY(0); },
  'prospect-edit': d => openProspectForm(d.id),
  'prospect-del': d => confirmModal('Quitar de la lista', 'Esta persona saldrá de la lista de espera de nuevos.', `data-a="prospect-del-ok" data-id="${d.id}"`, 'Quitar'),
  'prospect-del-ok': d => { deleteProspect(d.id); closeModal(); render(); },
  'prospect-convert': d => {
    const p = db.prospects.find(x => x.id === d.id);
    openClientForm(null, { name: `${p.name} ${p.lastName}`.trim(), email: p.email, phone: p.phone }, p.id);
  },
  'pay-due': d => {
    const c = getUser(d.id);
    openModal(`${modalHead('Cuota pendiente')}
      <p><b>${esc(c.name)}</b> verá un aviso en la app: <i>«Tu cuota de ${monthName()} está pendiente de pago. ¿Sigues con nosotros?»</i> con los botones <b>Sí, sigo</b> y <b>Me doy de baja</b>.</p>
      <p class="muted small">Puede seguir reservando con normalidad. Si quieres que no pueda, usa «Bloquear».</p>
      ${notifyChecks(false, true)}
      <div class="modal-actions"><button class="btn" data-a="client-open" data-id="${c.id}">Volver</button><button class="btn primary" data-a="pay-due-ok" data-id="${c.id}">Marcar cuota pendiente</button></div>`);
  },
  'pay-due-ok': d => { markPaymentDue(d.id, readNotify()); toast('Aviso de cuota enviado', 'ok'); openClient(d.id); render(); },
  'pay-paid': d => openPaymentModal(d.id, monthKey()),
  'bulk-paydue': () => openModal(`${modalHead('Cuota pendiente')}
      <p>Se marcará la cuota de ${monthName()} como pendiente a <b>${state.sel.size}</b> cliente(s). Verán un aviso en la app para decir si siguen o se dan de baja.</p>
      ${notifyChecks(false, true)}
      <div class="modal-actions"><button class="btn" data-a="close">Volver</button><button class="btn primary" data-a="bulk-paydue-ok">Marcar cuota pendiente</button></div>`),
  'bulk-paydue-ok': () => { const nt = readNotify(); state.sel.forEach(id => markPaymentDue(id, nt)); toast(`Aviso enviado a ${state.sel.size} cliente(s)`, 'ok'); state.sel.clear(); closeModal(); render(); },
  'bulk-group': () => openBulkGroup(),
  'invite-one': d => openInvite([d.id]),
  'bulk-invite': () => openInvite([...state.sel]),
  'invite-ok': (d, el) => {
    const ids = JSON.parse(el.dataset.ids || '[]'), again = !!$('#inv-again')?.checked;
    let n = 0; ids.forEach(id => { const u = getUser(id); if (u && u.email && !u.authId && (again || !u.invitedAt)) { if (inviteUser(id)) n++; } });
    saveDB(); closeModal(); state.sel?.clear?.();
    toast(n ? `✉️ ${n} ${n === 1 ? 'invitación enviada' : 'invitaciones enviadas'}` : 'No había nadie a quien enviar', n ? 'ok' : 'err'); render();
  },
  'bulk-group-ok': () => {
    const slots = [...document.querySelectorAll('input[name="bg-slot"]:checked')].map(x => x.value);
    if (!slots.length) return toast('Marca al menos un día', 'err');
    const nt = readNotify();
    let added = 0, reserved = 0;
    slots.forEach(sid => state.sel.forEach(uid_ => {
      const t = getSlot(sid);
      if (!t || t.members.includes(uid_) || getUser(uid_)?.role !== 'client') return;
      reserved += addGroupMember(sid, uid_, nt); added++;
    }));
    toast(`👥 ${state.sel.size} cliente(s) metidos en el grupo · ${reserved} clase(s) reservadas`, 'ok');
    state.sel.clear(); closeModal(); render();
  },
  'bulk-delete': () => {
    const n = state.sel.size; if (!n) return;
    const names = [...state.sel].map(getUser).filter(Boolean).map(u => esc(u.name));
    openModal(`${modalHead(`🗑 Borrar ${n} ${n === 1 ? 'cliente' : 'clientes'}`)}
      <p>Se borrarán del todo, con sus <b>reservas, grupos fijos y avisos</b>. Sus <b>cobros se conservan</b> (con su nombre), porque la contabilidad hay que guardarla 6 años. No se puede deshacer.</p>
      <div class="card list small" style="max-height:30vh;overflow:auto">${names.slice(0, 50).map(x => `<div class="list-item">${x}</div>`).join('')}${names.length > 50 ? `<div class="list-item muted">… y ${names.length - 50} más</div>` : ''}</div>
      <p class="muted small">Si solo quieres que no reserven, mejor «🔒 Bloquear» o «Desactivar cuenta»: así no pierdes su historial.</p>
      <div class="field"><label>Para confirmar, escribe <b>BORRAR</b></label><input id="del-confirm" autocomplete="off"></div>
      <div class="modal-actions"><button class="btn" data-a="close">Cancelar</button><button class="btn danger" data-a="bulk-delete-ok">Borrar ${n}</button></div>`);
  },
  'bulk-delete-ok': () => {
    if (($('#del-confirm')?.value || '').trim().toUpperCase() !== 'BORRAR') return toast('Escribe BORRAR para confirmar', 'err');
    const ids = [...state.sel].filter(id => getUser(id)?.role === 'client');
    const sessions = new Set(db.bookings.filter(b => ids.includes(b.userId)).map(b => b.sessionId));
    purgeClients(ids);
    sessions.forEach(sid => { if (getSession(sid)) promoteWaitlist(sid); });
    saveDB(); state.sel.clear(); closeModal(); toast(`${ids.length} ${ids.length === 1 ? 'cliente borrado' : 'clientes borrados'}`, 'ok'); render();
  },
  'bulk-paid': () => { state.sel.forEach(id => markPaid(id)); toast('Cuotas marcadas como pagadas', 'ok'); state.sel.clear(); render(); },
  'select-mode': () => { state.selectMode = !state.selectMode; state.sel = new Set(); render(); },
  'sel-toggle': d => { state.sel.has(d.id) ? state.sel.delete(d.id) : state.sel.add(d.id); liveRender(); },
  'sel-all': () => { document.querySelectorAll('[data-a="sel-toggle"]').forEach(el => state.sel.add(el.dataset.id)); render(); },
  'sel-none': () => { state.sel.clear(); render(); },
  'bulk-plan': () => {
    const pid = $('#bulk-plan').value, p = getPlan(pid);
    confirmModal('Asignar tarifa', `Se asignará <b>${esc(p.name)}</b> a <b>${state.sel.size}</b> cliente(s). No se les envía ningún aviso.`, `data-a="bulk-plan-ok" data-p="${pid}"`, 'Asignar', false);
  },
  'bulk-plan-ok': d => {
    const p = getPlan(d.p);
    state.sel.forEach(id => { const u = getUser(id); u.planId = p.id; u.credits = p.type === 'weekly' ? null : p.credits; u.planExpires = null; syncGroups(id); });
    saveDB(); toast(`Tarifa asignada a ${state.sel.size} cliente(s)`, 'ok'); state.sel.clear(); closeModal(); render();
  },
  'bulk-block': () => confirmModal('Bloquear clientes', `Se bloquearán ${state.sel.size} cliente(s) por cuota pendiente. No podrán reservar.`, 'data-a="bulk-block-ok"', 'Bloquear'),
  'bulk-block-ok': () => { state.sel.forEach(id => blockUser(id, 'Cuota pendiente de pago', { email: false })); toast('Clientes bloqueados', 'ok'); state.sel.clear(); closeModal(); render(); },
  'bulk-unblock': () => { state.sel.forEach(id => { if (getUser(id).blocked) unblockUser(id, false); }); toast('Clientes desbloqueados', 'ok'); state.sel.clear(); render(); },
  'slot-open': d => openSlot(d.id),
  'cal-week': d => {
    const n = Number(d.d);
    state.calWeek = n === 0 ? dateKey(weekStart(new Date())) : dateKey(addDays(parseKey(state.calWeek), 7 * n));
    render();
  },
  'cal-open': d => {
    if (d.id) return openSession(d.id);
    const s = materializeSession(d.slot, d.k);
    openSession(s.id); render();
  },
  'pick-color': d => {
    const inp = document.getElementById(d.target + '-custom'); if (inp) inp.value = d.c;
    document.querySelectorAll(`[data-a="pick-color"][data-target="${d.target}"]`).forEach(b => b.classList.toggle('on', b.dataset.c === d.c));
  },
  'turn-color-save': d => {
    setTurnColor(d.id, $('#turn-color-custom').value, $('#turn-color-all').checked);
    toast('Color del turno guardado', 'ok'); openSlot(d.id); render();
  },
  'auto-colors': () => confirmModal('Un color por turno', 'Cada hora de turno tendrá un color distinto (por ejemplo, todas las clases de las 19:30 en el mismo color). Luego puedes cambiar cualquiera.', 'data-a="auto-colors-ok"', 'Poner colores', false),
  'auto-colors-ok': () => { autoTurnColors(); closeModal(); toast('Colores repartidos', 'ok'); render(); },
  'season-all': () => openModal(`${modalHead('Temporada de todos los turnos')}
      <p>Se aplica a los <b>${db.schedule.length}</b> huecos del horario semanal. Luego puedes cambiar cualquier turno por separado.</p>
      <div class="fields-2">
        <div class="field"><label>Desde (mes)</label><input id="season-from" type="month" value="${dateKey(new Date()).slice(0, 7)}"></div>
        <div class="field"><label>Hasta (mes)</label><input id="season-to" type="month" value="${defaultSeasonEnd().slice(0, 7)}"></div>
      </div>
      <div class="field"><label>Días de antelación para los socios</label><input id="season-vis" type="number" min="0" max="120" placeholder="Vacío = lo general de Ajustes (${db.settings.bookWindowDays} días)"></div>
      <p class="muted small">Si una clase ya reservada queda fuera de la temporada, se cancela y se avisa a los apuntados.</p>
      <div class="modal-actions"><button class="btn" data-a="close">Cancelar</button><button class="btn primary" data-a="season-all-ok">Aplicar a todos</button></div>`),
  'season-all-ok': () => {
    const from = $('#season-from').value, to = $('#season-to').value, vd = $('#season-vis').value.trim();
    const season = { startDate: from ? from + '-01' : null, endDate: to ? monthLastDay(to) : null, visibleDays: vd === '' ? null : Math.max(0, Number(vd)) };
    if (season.startDate && season.endDate && season.endDate < season.startDate) return toast('«Hasta» no puede ser antes que «Desde»', 'err');
    db.schedule.forEach(t => setSlotSeason(t.id, season, { ensure: false }));
    ensureSessions();
    toast('Temporada aplicada a todos los turnos', 'ok'); closeModal(); render();
  },
  'slot-season': d => {
    const from = $('#season-from').value, to = $('#season-to').value, vd = $('#season-vis').value.trim();
    setSlotSeason(d.id, { startDate: from ? from + '-01' : null, endDate: to ? monthLastDay(to) : null, visibleDays: vd === '' ? null : Math.max(0, Number(vd)) });
    toast('Temporada del turno guardada', 'ok'); openSlot(d.id); render();
  },
  'slot-cap': d => {
    const t = getSlot(d.id), ct = getClassType(t.classTypeId);
    const v = Math.max(1, Number($('#slot-cap').value) || 0);
    setSlotCapacity(d.id, v === ct.capacity ? null : v);
    toast(`Turno con ${v} plazas`, 'ok'); openSlot(d.id); render();
  },
  'slot-private': d => {
    const t = getSlot(d.id); if (!t) return;
    const on = d.v === '1', ts = pvtTargets(t);
    if (!on) return confirmModal('Hacer público el turno', `Las clases de ${ts.map(x => DOW[x.weekday]).join(', ')} a las ${t.time} las verá y podrá reservar cualquier socio.`, `data-a="slot-private-ok" data-id="${t.id}" data-ids="${ts.map(x => x.id).join(',')}"`, 'Hacer público', false);
    ts.forEach(x => { x.private = true; x.allowed = [...new Set([...(x.allowed || []), ...x.members])]; });
    saveDB(); toast('🔒 Turno privado: ahora elige quién puede verlo', 'ok'); openSlot(d.id); render();
  },
  'slot-private-ok': d => {
    const t = getSlot(d.id); if (!t) return;
    d.ids.split(',').map(getSlot).filter(Boolean).forEach(x => { x.private = false; });
    saveDB(); toast('Turno público', 'ok'); openSlot(d.id); render();
  },
  'pvt-allow': d => {
    const t = getSlot(d.id); if (!t) return;
    const ids = [...document.querySelectorAll('input[name="padd"]:checked')].map(x => x.value);
    if (!ids.length) return toast('Marca al menos un socio', 'err');
    const app = !!$('#pvt-notify')?.checked, ts = pvtTargets(t);
    const label = slotsLabel(ts); ids.forEach(uid_ => ts.forEach((x, i) => allowInSlot(x.id, uid_, { email: false, app: app && i === 0, label })));
    toast(`Permiso dado a ${ids.length} socio(s)`, 'ok'); openSlot(d.id); render();
  },
  'pvt-disallow': d => {
    const t = getSlot(d.id), u = getUser(d.u); if (!t || !u) return;
    const ts = pvtTargets(t);
    confirmModal('Quitar permiso', `${esc(u.name)} dejará de ver este turno${ts.length > 1 ? ` (${ts.map(x => DOW[x.weekday]).join(', ')} a las ${t.time})` : ''}. Si está en el grupo fijo sale de él, y se le quitan sus próximas reservas en este turno (se le devuelve la clase).`, `data-a="pvt-disallow-ok" data-id="${t.id}" data-u="${u.id}" data-ids="${ts.map(x => x.id).join(',')}"`, 'Quitar permiso');
  },
  'session-workout': d => {
    const s = getSession(d.id); if (!s) return;
    const txt = d.clear ? '' : ($('#sess-workout')?.value || '').trim().slice(0, 4000);
    const list = [s];
    if (!d.clear && $('#wk-next')?.checked && s.templateId) list.push(...db.sessions.filter(x => x.templateId === s.templateId && x.id !== s.id && sessionStart(x) > sessionStart(s)));
    list.forEach(x => { x.workout = txt; });
    if (txt && $('#wk-notify')?.checked) bookedIn(s.id).forEach(b => notify(b.userId, `📋 Ya tienes el entrenamiento de ${classLabel(s)}. Míralo en «Mis clases».`));
    saveDB(); toast(d.clear ? 'Entrenamiento quitado' : `Entrenamiento guardado${list.length > 1 ? ` en ${list.length} clases` : ''}`, 'ok'); openSession(s.id); render();
  },
  'pvt-disallow-ok': d => {
    const t = getSlot(d.id); if (!t) return;
    const ts = d.ids.split(',').map(getSlot).filter(Boolean);
    const n = ts.reduce((a, x) => a + disallowInSlot(x.id, d.u), 0);
    toast(`Permiso quitado${n ? ` · ${n} reserva(s) anuladas` : ''}`, 'ok'); openSlot(d.id); render();
  },
  'group-add': d => {
    const ids = [...document.querySelectorAll('input[name="gadd"]:checked')].map(x => x.value);
    if (!ids.length) return toast('Marca al menos un cliente', 'err');
    const nt = readNotify();
    const n = ids.reduce((a, id) => a + addGroupMember(d.id, id, nt), 0);
    toast(`${ids.length} cliente(s) añadidos al grupo · ${n} clase(s) reservadas`, 'ok'); openSlot(d.id); render();
  },
  'client-group-add': d => {
    const sid = $('#client-group-sel').value;
    if (!sid) return toast('Elige un grupo', 'err');
    const n = addGroupMember(sid, d.id, readNotify());
    toast(`Añadido al grupo · ${n} clase(s) reservadas`, 'ok'); openClient(d.id); render();
  },
  'group-remove': d => openGroupRemove(d.id, d.u),
  'group-remove-ok': d => {
    const n = removeGroupMember(d.id, d.u, { removeFuture: $('#g-future').checked, ...readNotify() });
    toast(`Quitado del grupo${n ? ` y de ${n} clase(s)` : ''}`, 'ok');
    state.back === 'client' ? openClient(d.u) : openSlot(d.id); render();
  },
  'week-extra': d => { addWeekExtra(d.id, parseKey(d.k), Number(d.d)); toast(Number(d.d) > 0 ? 'Clase extra añadida a esa semana' : 'Clase extra quitada', 'ok'); openClient(d.id); render(); },
  carry: d => { const n = carryOverWeek(d.id, new Date()); toast(`${n} clase(s) pasadas a la semana que viene`, 'ok'); openClient(d.id); render(); },
  'extra-session': () => openSlotForm(true),

  // Admin: clientes
  'client-open': d => openClient(d.id),
  'client-edit': d => openClientForm(d.id),
  'client-toggle': d => { const c = getUser(d.id); c.active = !c.active; saveDB(); openClient(d.id); render(); },
  credits: d => { adjustCredits(d.id, Number(d.d)); openClient(d.id); render(); },
  'assign-plan': d => { assignPlan(d.id, $('#plan-sel').value); toast('Bono asignado', 'ok'); openClient(d.id); render(); },

  // Admin: horario
  'sched-tab': d => { state.schedTab = d.t; render(); },
  'slot-add': () => openSlotForm(false),
  'turn-days': d => { const f = document.querySelector('.turn-form'); if (!f) return; f.querySelectorAll('input[name="wd"]').forEach(i => { i.checked = d.d.includes(i.value); }); turnFormUpdate(); },
  'quiet-toggle': () => toggleQuiet(),
  'quiet-off-ok': () => { db.settings.quietMode = false; saveDB(); closeModal(); toast('🔔 Los socios vuelven a recibir avisos', 'ok'); render(); },
  'slot-del': d => openModal(`${modalHead('Quitar horario')}
    <p>Se eliminarán las próximas clases de este horario. Si hay clientes apuntados, se les cancela la reserva y se les devuelve la clase.</p>
    <div class="small">${notifyChecks(false, false)}</div>
    <p class="muted small">Si no marcas nada, no les llega ningún correo ni aviso.</p>
    <div class="modal-actions"><button class="btn" data-a="close">Volver</button><button class="btn danger" data-a="slot-del-ok" data-id="${d.id}">Quitar</button></div>`),
  'slot-del-ok': d => { const nt = readNotify(); removeScheduleSlot(d.id, nt); closeModal(); render(); toast(nt.email || nt.app ? 'Horario quitado y clientes avisados' : 'Horario quitado (sin avisos)', 'ok'); },
  'ct-edit': d => openClassTypeForm(d.id),
  'ct-del': d => confirmModal('Eliminar tipo de clase', 'Se eliminarán también todos sus horarios y próximas clases.', `data-a="ct-del-ok" data-id="${d.id}"`, 'Eliminar'),
  'ct-del-ok': d => { deleteClassType(d.id); closeModal(); render(); },

  // Admin: tablón
  'ann-edit': d => openAnnouncementForm(d.id),
  'ann-del': d => confirmModal('Eliminar anuncio', '¿Seguro que quieres eliminar este anuncio?', `data-a="ann-del-ok" data-id="${d.id}"`, 'Eliminar'),
  'ann-del-ok': d => { deleteAnnouncement(d.id); closeModal(); render(); },

  // Admin: ajustes
  'plan-edit': d => openPlanForm(d.id),
  'plan-del': d => { if (db.users.some(u => u.planId === d.id)) return toast('Hay clientes con este bono; no se puede eliminar.', 'err'); deletePlan(d.id); closeModal(); render(); },
  reset: () => confirmModal('Restablecer datos', 'Se borrarán todos los cambios del prototipo.', 'data-a="reset-ok"', 'Restablecer'),
  'reset-ok': () => { resetDB(); closeModal(); logout(); },
};

const forms = {
  login: (f) => {
    const u = db.users.find(x => x.email.toLowerCase() === f.get('email').trim().toLowerCase());
    if (!u) return toast('No encontramos ese email. Pide al centro que te dé de alta.', 'err');
    login(u.id);
  },
  placeholder: (f, form) => {
    const id = form.dataset.id, name = f.get('name').trim();
    if (id) { getUser(id).name = name || getUser(id).name; saveDB(); toast('Nombre cambiado', 'ok'); openClient(id); }
    else { createPlaceholder(name); toast('🃏 Comodín creado', 'ok'); state.clientFilter = 'ph'; closeModal(); }
    render();
  },
  client: (f, form) => {
    const id = form.dataset.id || null;
    const phone = normPhone(f.get('phone'));
    if (phone === null) return toast('El móvil no es válido: 9 cifras que empiecen por 6 o 7, o el número con su prefijo (+33…). Déjalo vacío si no lo tienes.', 'err');
    const data = { name: f.get('name').trim(), email: f.get('email').trim(), phone };
    if (id) data.id = id;
    const r = saveClient(data);
    if (!r.ok) return toast(r.msg, 'err');
    if (!id && f.get('planId')) { const nu = db.users.find(u => u.email === data.email); assignPlan(nu.id, f.get('planId')); }
    if (!id && form.dataset.prospect) deleteProspect(form.dataset.prospect);
    toast(form.dataset.prospect ? 'Dado de alta como cliente' : 'Cliente guardado', 'ok');
    if (id) openClient(id);
    else if (form.dataset.prospect) { const nu = db.users.find(u => u.email === data.email && u.name === data.name); nu ? openClient(nu.id) : closeModal(); }
    else closeModal();
    render();
  },
  legal: f => {
    db.settings.legal = { nif: f.get('nif').trim(), email: f.get('email').trim(), phone: f.get('phone').trim(), address: f.get('address').trim() };
    saveDB(); toast('Datos legales guardados', 'ok'); render();
  },
  prospect: (f, form) => {
    saveProspect({ id: form.dataset.id || undefined, name: f.get('name').trim(), lastName: f.get('lastName').trim(), phone: f.get('phone').trim(), email: f.get('email').trim(), note: f.get('note').trim() });
    toast(form.dataset.id ? 'Guardado' : 'Añadida a la lista de espera', 'ok'); closeModal(); render();
  },
  ct: (f, form) => {
    saveClassType({ id: form.dataset.id || undefined, name: f.get('name').trim(), coach: f.get('coach').trim(), color: f.get('color'),
      capacity: Number(f.get('capacity')), duration: Number(f.get('duration')), description: f.get('description').trim(), hidden: f.get('hidden') === 'on' });
    closeModal(); render();
  },
  slot: (f) => {
    const wds = f.getAll('wd').map(Number);
    if (!wds.length) return toast('Marca al menos un día', 'err');
    const ct = getClassType(f.get('classTypeId'));
    const cap = Number(f.get('capacity')) || null;
    // si coincide con el del tipo de clase, el turno sigue al tipo de clase
    const from = f.get('from'), to = f.get('to'), vd = String(f.get('visibleDays') || '').trim();
    const season = { startDate: from ? from + '-01' : null, endDate: to ? monthLastDay(to) : null, visibleDays: vd === '' ? null : Math.max(0, Number(vd)), color: f.get('color') || null };
    if (season.startDate && season.endDate && season.endDate < season.startDate) return toast('«Hasta» no puede ser antes que «Desde»', 'err');
    const pvt = !!f.get('private'), auto = !pvt || !!f.get('autobook');
    const people = f.getAll('gnew'); const nt = readNotify();
    if (pvt && !people.length) return toast('Elige al menos un socio con permiso para el turno privado', 'err');
    const ids = wds.map(w => addScheduleSlot(w, f.get('time'), f.get('classTypeId'), cap && cap !== ct.capacity ? cap : null, { ...season, private: pvt }));
    // socios elegidos: entran en el grupo de cada día y se les reservan sus clases
    // (en un turno privado sin reserva fija, solo reciben permiso y se apuntan ellos)
    if (auto) people.forEach(uid_ => ids.forEach(sid => addGroupMember(sid, uid_, nt)));
    else { const label = slotsLabel(ids.map(getSlot)); people.forEach(uid_ => ids.forEach((sid, i) => allowInSlot(sid, uid_, i === 0 ? { ...nt, label } : { email: false, app: false }))); }
    toast(`${pvt ? '🔒 Turno privado' : 'Turno'} creado (${wds.length} ${wds.length === 1 ? 'día' : 'días'})${people.length ? ` con ${people.length} socio${people.length === 1 ? '' : 's'}` : ''}`, 'ok'); closeModal(); render();
  },
  multiadd: (f, form) => {
    const ids = f.getAll('sid');
    if (!ids.length) return toast('Marca al menos una clase', 'err');
    const m = f.get('mode');
    const r = adminAddToSessions(form.dataset.id, ids, { mode: m === 'waitlist' ? 'waitlist' : 'auto', whenFull: m === 'force' ? 'force' : 'waitlist', ...readNotify() });
    toast(`Apuntado a ${r.booked.length} clase(s)${r.waitlist.length ? ` y ${r.waitlist.length} en lista de espera` : ''}`, 'ok');
    openClient(form.dataset.id); render();
  },
  block: (f, form) => {
    const n = blockUser(form.dataset.id, f.get('reason').trim(), { cancelFuture: f.get('cancelFuture') === 'on', email: f.get('email') === 'on' });
    toast(`Cliente bloqueado${n ? ` y quitado de ${n} clase(s)` : ''}`, 'ok'); openClient(form.dataset.id); render();
  },
  oneoff: (f) => {
    addOneOffSession(f.get('date'), f.get('time'), f.get('classTypeId'), f.get('hidden') === 'on');
    const cap = Number(f.get('capacity')); if (cap) { db.sessions[db.sessions.length - 1].capacity = cap; saveDB(); }
    state.date = f.get('date'); toast('Clase extra creada', 'ok'); closeModal(); render(); },
  ann: (f, form) => {
    saveAnnouncement({ id: form.dataset.id || undefined, title: f.get('title').trim(), body: f.get('body').trim(), pinned: f.get('pinned') === 'on' });
    toast(form.dataset.id ? 'Anuncio guardado' : 'Anuncio publicado y clientes avisados', 'ok'); closeModal(); render();
  },
  plan: (f, form) => {
    const weekly = f.get('type') === 'weekly';
    savePlan({ id: form.dataset.id || undefined, name: f.get('name').trim(), type: weekly ? 'weekly' : 'bono',
      perWeek: weekly ? Number(f.get('perWeek')) : null,
      credits: weekly || f.get('unlimited') === 'on' ? null : Number(f.get('credits')),
      durationDays: Number(f.get('durationDays')), price: Number(f.get('price')) });
    closeModal(); render();
  },
  settings: (f) => {
    Object.assign(db.settings, {
      bookWindowDays: Number(f.get('bookWindowDays')), cancelHours: Number(f.get('cancelHours')),
      reminderHours: Number(f.get('reminderHours')), waitlistMax: Number(f.get('waitlistMax')), waitlistEnabled: f.get('waitlistEnabled') === 'on',
      publishMode: f.get('publishMode'), publishWeekday: Number(f.get('publishWeekday')), publishTime: f.get('publishTime') || '20:00',
      weeklyLimit: Number(f.get('weeklyLimit')), emailOnPromote: f.get('emailOnPromote') === 'on', onePerDay: f.get('onePerDay') === 'on', noshowPenalty: Number(f.get('noshowPenalty')), silentAdminAdd: f.get('silentAdminAdd') === 'on', quietMode: f.get('quietMode') === 'on',
      hiddenWeekdays: [0, 1, 2, 3, 4, 5, 6].filter(w => !f.getAll('showDay').map(Number).includes(w)),
      bookingPause: f.get('bookingPause') === 'on', bookingPauseMsg: (f.get('bookingPauseMsg') || '').trim(), bookingPauseUntil: f.get('bookingPauseUntil') || '',
      autoMonthlyDue: f.get('autoMonthlyDue') === 'on', autoMonthlyDay: Math.min(28, Math.max(1, Number(f.get('autoMonthlyDay')) || 1)), autoMonthlyEmail: f.get('autoMonthlyEmail') === 'on',
      payBlockBooking: f.get('payBlockBooking') === 'on',
      autoMonthlyDayByMonth: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), Number(f.get('dayM' + (i + 1)))]).filter(([, v]) => v >= 1 && v <= 28)),
    });
    saveDB();
    ensureSessions(); toast('Ajustes guardados', 'ok'); render();
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  // evita que un clic dentro del modal dispare el cierre por fondo
  if (el.dataset.a === 'bg' && e.target !== el) return;
  e.preventDefault();
  actions[el.dataset.a]?.(el.dataset, el, e);
});
document.addEventListener('submit', e => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  forms[form.dataset.form]?.(new FormData(form), form);
});
// Filtro de listas dentro de ventanas (sin redibujar, para no perder lo marcado)
const norm2 = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function applyListFilter(sel) {
  const q = norm2(document.querySelector(`[data-filter="${sel}"]`)?.value || '');
  const onlyNo = document.querySelector(`[data-filter-nogroup="${sel}"]`)?.checked;
  document.querySelectorAll(sel).forEach(el => {
    const show = (!q || el.dataset.search.includes(q)) && (!onlyNo || el.dataset.groups === '0');
    el.style.display = show ? '' : 'none';
  });
}
document.addEventListener('input', e => { if (e.target.dataset.filter) applyListFilter(e.target.dataset.filter); });
document.addEventListener('change', e => { if (e.target.dataset.filterNogroup) applyListFilter(e.target.dataset.filterNogroup); });

document.addEventListener('input', e => {
  if (e.target.dataset.input === 'search') {
    state.search = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const inp = document.querySelector('[data-input="search"]');
    inp.focus(); inp.setSelectionRange(pos, pos);
  }
});
document.addEventListener('change', e => {
  if (e.target.dataset.change === 'plan-type') {
    const w = e.target.value === 'weekly';
    ['#pt-bono', '#pt-credits'].forEach(s => $(s).classList.toggle('hidden', w));
    $('#pt-weekly').classList.toggle('hidden', !w);
  }
  if (e.target.dataset.change === 'publish-mode') {
    $('#pub-rolling').classList.toggle('hidden', e.target.value !== 'rolling');
    $('#pub-weekly').classList.toggle('hidden', e.target.value !== 'weekly');
  }
  if (e.target.dataset.change === 'capacity') {
    const v = Math.max(1, Number(e.target.value) || 1);
    updateSessionCapacity(e.target.dataset.id, v);
    openSession(e.target.dataset.id); render();
  }
});

// Buscador de clientes (ventana de la clase): se escribe y salen los que coinciden
function cpickRender(box) {
  const list = JSON.parse(box.dataset.cpick || '[]');
  const q = norm2(box.querySelector('[data-cpick-q]').value).trim();
  const res = box.querySelector('.cpick-res');
  if (!q) { res.innerHTML = `<div class="muted small cpick-hint">${list.length} clientes se pueden apuntar. Escribe parte del nombre, apellido o teléfono.</div>`; return; }
  const terms = q.split(/\s+/);
  const hits = list.filter(c => terms.every(t => c.s.includes(t)));
  res.innerHTML = hits.slice(0, 8).map((c, i) => `<button type="button" class="cpick-item ${i === 0 ? 'first' : ''}" data-a="cpick-choose" data-id="${c.id}">
      <span class="avatar sm">${c.p ? '🃏' : esc(initials(c.n))}</span><span class="grow ellipsis"><b>${esc(c.n)}</b>${c.pl ? `<span class="muted small"> · ${esc(c.pl)}</span>` : ''}</span>
      ${c.b ? '<span class="mtag danger">🔒 Bloqueado</span>' : ''}${c.p ? '<span class="mtag ph">Comodín</span>' : ''}</button>`).join('')
    + (hits.length > 8 ? `<div class="muted small cpick-hint">… y ${hits.length - 8} más: sigue escribiendo</div>` : '')
    + (!hits.length ? '<div class="muted small cpick-hint">Nadie coincide (o ya está apuntado a esta clase).</div>' : '');
}
function cpickChoose(box, id) {
  const c = JSON.parse(box.dataset.cpick || '[]').find(x => x.id === id); if (!c) return;
  box.querySelector('#add-client-sel').value = id;
  const sel = box.querySelector('.cpick-sel');
  sel.innerHTML = `<span class="avatar sm">${c.p ? '🃏' : esc(initials(c.n))}</span><b class="grow ellipsis">${esc(c.n)}</b><button type="button" class="btn sm ghost" data-a="cpick-clear" title="Elegir otro">Cambiar</button>`;
  sel.hidden = false;
  box.querySelector('[data-cpick-q]').hidden = true; box.querySelector('.cpick-res').innerHTML = '';
}
document.addEventListener('input', e => { if (e.target.matches?.('[data-cpick-q]')) cpickRender(e.target.closest('.cpick')); });
document.addEventListener('focusin', e => { if (e.target.matches?.('[data-cpick-q]')) cpickRender(e.target.closest('.cpick')); });
document.addEventListener('keydown', e => {
  if (!e.target.matches?.('[data-cpick-q]')) return;
  const box = e.target.closest('.cpick'), items = [...box.querySelectorAll('.cpick-item')];
  if (e.key === 'Enter') { e.preventDefault(); const f = items.find(i => i.classList.contains('first')) || items[0]; if (f) cpickChoose(box, f.dataset.id); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); if (!items.length) return;
    let i = items.findIndex(x => x.classList.contains('first')); items[i]?.classList.remove('first');
    i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[i].classList.add('first'); items[i].scrollIntoView({ block: 'nearest' });
  }
});
Object.assign(actions, {
  'cpick-choose': (d, el) => cpickChoose(el.closest('.cpick'), d.id),
  'cpick-clear': (d, el) => { const box = el.closest('.cpick'); box.querySelector('#add-client-sel').value = ''; box.querySelector('.cpick-sel').hidden = true; const q = box.querySelector('[data-cpick-q]'); q.hidden = false; q.value = ''; q.focus(); },
});

// Se arranca cuando han cargado todos los scripts (marca, importación…)
// (remote.js sustituye init() cuando hay servidor configurado)
document.addEventListener('DOMContentLoaded', () => window.init());
