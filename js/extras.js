// ============================================================
//  CLASES EXTRA (créditos de recuperación)
//  Si el centro no puede dar una clase, la anula y a los apuntados les da 1 «clase extra» para gastar
//  cuando quieran (hasta una fecha, por defecto el 30 de junio) en una clase más, aunque ya tengan
//  las de su semana. Con servidor necesita 14-clases-extra.sql: sin él, nada de esto aparece.
//  - Solo se gasta si ya ha llegado a sus clases de la semana (primero las normales) y hay plaza.
//  - Cancelar a tiempo la devuelve; cancelar tarde o faltar la gasta (y la falta cuenta como siempre).
//  - Cuota pendiente bloqueada, bloqueo, penalización y «una clase al día» siguen mandando.
//  - La lista de espera no gasta clases extra.
//  Datos: db.extraClasses = [{ id, memberId, expires 'AAAA-MM-DD', reason, fromSession, bookingId, usedAt, createdAt }]
//  bookingId vacío = sin usar. Con servidor, las que se gastan o vuelven las cambia el servidor.
// ============================================================

const extrasOn = () => !window.SERVER || !!window.EXTRA_DB;
const EXTRA_ACTIVE = ['booked', 'attended', 'noshow', 'late'];
const extraRows = () => db.extraClasses || (db.extraClasses = []);
const extrasOf = userId => extraRows().filter(e => e.memberId === userId);
// Sin usar y válidas para una clase del día «key» (por defecto, hoy)
const extraFree = (userId, key = dateKey(new Date())) => extrasOf(userId).filter(e => !e.bookingId && e.expires >= key)
  .sort((a, b) => a.expires.localeCompare(b.expires) || String(a.createdAt).localeCompare(String(b.createdAt)));
const extraOfBooking = b => !!b && extraRows().find(e => e.bookingId === b.id);
// Por defecto: 30 de junio de este año (si ya ha pasado, del que viene)
function extraDefaultExpiry(d = new Date()) {
  const y = d.getMonth() > 5 ? d.getFullYear() + 1 : d.getFullYear();
  return `${y}-06-30`;
}
const fmtExpiry = key => { const d = parseKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
// Clases de esa semana reservadas con clase extra (para enseñar «3 de 3 + 1 extra»)
function extraUsedInWeek(userId, d) {
  const ws = weekStart(d), we = addDays(ws, 7);
  return extrasOf(userId).filter(e => {
    const b = e.bookingId && getBooking(e.bookingId), s = b && getSession(b.sessionId);
    if (!s || s.cancelled || !EXTRA_ACTIVE.includes(b.status)) return false;
    const x = parseKey(s.date); return x >= ws && x < we;
  }).length;
}

// ¿Puede reservar esta clase gastando una clase extra? Lo mismo que comprueba el servidor (extra_can_use):
// solo si lo ÚNICO que se lo impide es que ya tiene sus clases de la semana.
function canUseExtra(u, s) {
  if (!extrasOn() || !u || !s || u.isPlaceholder || u.role !== 'client' || !isWeekly(u)) return false;
  if (!extraFree(u.id, s.date).length) return false;
  if (!planStatus(u).ok || payLockMsg(u) || pauseMsg(u)) return false;
  if (s.cancelled || (typeof isHidden === 'function' && isHidden(s)) || !isVisibleToClients(s) || !canSeeSession(u.id, s)) return false;
  if (sessionStart(s) <= new Date() || freeSpots(s) <= 0) return false;
  if (userBookingIn(u.id, s.id)) return false;
  const d = parseKey(s.date);
  if (!isOwnTurnSession(u.id, s) && penaltyFor(u, d)) return false;
  if (weekCount(u.id, d) < weekAllowance(u, d)) return false;   // aún tiene hueco normal
  if (db.settings.onePerDay && db.bookings.some(b => b.userId === u.id && ['booked', 'attended', 'noshow'].includes(b.status)
    && b.sessionId !== s.id && getSession(b.sessionId)?.date === s.date && !getSession(b.sessionId).cancelled)) return false;
  return true;
}

// ---------- Modo prueba (sin servidor): lo que en el servidor hace book_session_extra y el disparador ----------
function bookExtraLocal(userId, sessionId) {
  const u = getUser(userId), s = getSession(sessionId);
  if (!canUseExtra(u, s)) return book(userId, sessionId);   // no hace falta o no se puede: reserva normal
  const e = extraFree(userId, s.date)[0];
  const b = { id: uid(), sessionId, userId, status: 'booked', createdAt: new Date().toISOString(), reminded: false };
  db.bookings.push(b);
  e.bookingId = b.id; e.usedAt = new Date().toISOString();
  const removed = cleanupWaitlists(u, s);
  const left = extraFree(userId).length;
  saveDB();
  return { ok: true, extra: true, msg: `¡Reserva confirmada con tu clase extra! ${classLabel(s)}${left ? ` · Te ${left === 1 ? 'queda 1 clase extra' : `quedan ${left} clases extra`}.` : ''}${removed.length ? ` · Te hemos quitado de ${removed.length} lista(s) de espera.` : ''}` };
}
// Devuelve las clases extra que ya no están gastadas: su reserva se canceló a tiempo (o se anuló la clase),
// o esa semana ya le caben todas en sus clases normales (primero se gastan las normales).
function extraReconcile() {
  if (window.SERVER || !db || !db.extraClasses) return;
  const linked = db.extraClasses.filter(e => e.bookingId);
  linked.forEach(e => {
    const b = getBooking(e.bookingId), s = b && getSession(b.sessionId);
    if (!b || !s || s.cancelled || !EXTRA_ACTIVE.includes(b.status)) { e.bookingId = null; e.usedAt = null; }
  });
  db.extraClasses.filter(e => e.bookingId).forEach(e => {
    if (!e.bookingId) return;
    const u = getUser(e.memberId), s = getSession(getBooking(e.bookingId).sessionId);
    if (!u || !isWeekly(u)) return;
    const d = parseKey(s.date);
    if (weekCount(u.id, d) - extraUsedInWeek(u.id, d) < weekAllowance(u, d)) { e.bookingId = null; e.usedAt = null; }
  });
}
if (!window.SERVER) {
  const _saveDB = saveDB;
  saveDB = function () { try { extraReconcile(); } catch (e) { console.warn('clases extra', e); } return _saveDB(); };
}
// Con servidor, remote.js pone aquí la llamada a book_session_extra
window.bookExtra = window.bookExtra || (async (userId, sessionId) => bookExtraLocal(userId, sessionId));

// ---------- Administración: dar y quitar ----------
function grantExtras(userIds, { expires, reason = '', fromSession = null, app = true, email = false } = {}) {
  const ids = [...new Set(userIds)].filter(id => { const u = getUser(id); return u && !u.isPlaceholder && u.role === 'client'; });
  ids.forEach(id => {
    extraRows().push({ id: uid(), memberId: id, expires, reason, fromSession, bookingId: null, usedAt: null, createdAt: new Date().toISOString() });
    const u = getUser(id);
    const txt = `🎁 Tienes 1 clase extra${reason ? ` (${reason})` : ''}. Úsala cuando quieras hasta el ${fmtExpiry(expires)}: reserva una clase más aunque ya tengas las de tu semana.`;
    if (app) notify(id, txt, 'success');
    if (email) sendEmail(id, 'Tienes 1 clase extra', `Hola ${String(u.name || '').split(' ')[0]},\n\n${txt}\n\n${db.settings.centerName}`);
  });
  saveDB();
  return ids.length;
}
function removeExtra(id) {
  const e = extraRows().find(x => x.id === id);
  if (!e || e.bookingId) return false;   // las ya usadas no se quitan (la reserva sigue)
  db.extraClasses = extraRows().filter(x => x.id !== id);
  saveDB();
  return true;
}
// A quién se le da al anular estas clases: los apuntados (no la lista de espera ni las plazas del centro)
function extraRecipients(sessionIds) {
  const out = [];
  sessionIds.forEach(sid => db.bookings.filter(b => b.sessionId === sid && b.status === 'booked').forEach(b => {
    const u = getUser(b.userId);
    if (u && !u.isPlaceholder && u.role === 'client' && !out.some(x => x.u.id === u.id)) out.push({ u, s: getSession(sid) });
  }));
  return out.sort((a, b) => a.u.name.localeCompare(b.u.name));
}
const extraReasonFor = sessions => {
  const s = sessions.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  return s ? `por la clase anulada del ${fmtDateShort(s.date)}` : '';
};

// Bloque para las ventanas de anular (una clase o un día): casilla, fecha y a quién le llega
// (lo marcado se recuerda mientras la ventana se repinta, p. ej. al marcar otra hora en «Anular clases»)
const xgState = { on: null, exp: null };
const extraGiveReset = () => { xgState.on = null; xgState.exp = null; };
document.addEventListener('change', e => {
  if (e.target.id === 'xg-on') xgState.on = e.target.checked;
  if (e.target.id === 'xg-exp') xgState.exp = e.target.value;
});
function extraGiveBlock(sessionIds, checked = false) {
  if (!extrasOn()) return '';
  const rec = extraRecipients(sessionIds);
  if (!rec.length) return '';
  const on = xgState.on ?? checked, exp = xgState.exp || extraDefaultExpiry();
  return `<div class="card extra-give">
    <label class="check"><input type="checkbox" id="xg-on" ${on ? 'checked' : ''}> 🎁 <span><b>Dar 1 clase extra a ${rec.length === 1 ? 'la persona apuntada' : `los ${rec.length} apuntados`}</b><br>
      <span class="muted small">Para que la recuperen otro día, aparte de las de su semana.</span></span></label>
    <div class="field" style="margin:10px 0 6px"><label>Pueden usarla hasta el</label><input type="date" id="xg-exp" value="${exp}" min="${dateKey(new Date())}"></div>
    <div class="xg-names small">${rec.map(r => `<span class="xg-name">${esc(r.u.name)}</span>`).join('')}</div>
    <p class="muted small" style="margin:6px 0 0">No se le da a la lista de espera ni a las plazas del centro.</p></div>`;
}
const readExtraGive = () => ({ on: !!$('#xg-on')?.checked, expires: $('#xg-exp')?.value || extraDefaultExpiry() });

// ---------- Vistas ----------
// Socio · Reservar: franja con sus clases extra
function extraBanner(u) {
  if (!extrasOn() || !u || u.role !== 'client') return '';
  const free = extraFree(u.id);
  if (!free.length) return '';
  const n = free.length, until = fmtExpiry(free[0].expires);
  return `<div class="extra-banner" role="status"><span class="extra-ic">🎁</span><div><b>Tienes ${n === 1 ? '1 clase extra' : `${n} clases extra`}</b> <span class="extra-until">hasta el ${until}</span>
    <div class="small">Úsala para apuntarte a una clase más cuando ya tengas las de tu semana: busca el botón «Usar clase extra».</div></div></div>`;
}
// Socio · tarjeta de una clase: botón «Usar clase extra» si toca (si no, devuelve null y se pinta lo de siempre)
function extraSessionAct(u, s) {
  if (!canUseExtra(u, s)) return null;
  const n = extraFree(u.id, s.date).length;
  return { act: `<button class="btn btn-big btn-extra" data-a="book-extra" data-id="${s.id}">🎁 Usar clase extra</button>`,
    extra: `<div class="muted small" style="margin-top:4px">Ya tienes tus clases de esta semana. Puedes reservarla con tu clase extra (te ${n === 1 ? 'queda 1' : `quedan ${n}`}).</div>` };
}
const extraPill = b => extraOfBooking(b) && EXTRA_ACTIVE.includes(b.status) ? '<span class="pill extra-pill">🎁 Clase extra</span>' : '';
// Socio · Perfil: línea en la tarjeta de la tarifa
function extraProfileLine(u) {
  if (!extrasOn()) return '';
  const free = extraFree(u.id);
  if (!free.length) return '';
  return `<div class="small extra-line">🎁 Clases extra: <b>${free.length}</b> · ${free.map(e => 'hasta el ' + fmtExpiry(e.expires)).filter((x, i, a) => a.indexOf(x) === i).join(', ')}</div>`;
}
// Socio · píldora de la semana: «3 de 3 clases» + «🎁 +1 extra»
const extraWeekPill = (u, d) => { const n = extrasOn() ? extraUsedInWeek(u.id, d) : 0; return n ? `<span class="pill extra-pill">🎁 +${n} extra</span>` : ''; };

// Admin · ficha del socio
function extraClientCard(c) {
  if (!extrasOn() || c.isPlaceholder || c.role !== 'client') return '';
  const today = dateKey(new Date());
  const rows = extrasOf(c.id).slice().sort((a, b) => (a.bookingId ? 1 : 0) - (b.bookingId ? 1 : 0) || a.expires.localeCompare(b.expires));
  const line = e => {
    const b = e.bookingId && getBooking(e.bookingId), s = b && getSession(b.sessionId);
    const st = e.bookingId ? `<span class="pill ${b?.status === 'noshow' ? 'danger' : 'ok'}">Usada${s ? ' · ' + fmtDateShort(s.date) + ' ' + s.time : ''}${b?.status === 'noshow' ? ' (no vino)' : b?.status === 'late' ? ' (canceló tarde)' : ''}</span>`
      : e.expires < today ? '<span class="pill">Caducada</span>' : '<span class="pill extra-pill">Sin usar</span>';
    return `<div class="list-item"><div class="grow"><div class="small"><b>Hasta el ${fmtExpiry(e.expires)}</b>${e.reason ? ' · ' + esc(e.reason) : ''}</div>${st}</div>
      ${!e.bookingId ? `<button class="btn sm ghost" data-a="extra-del" data-id="${e.id}" data-u="${c.id}" title="Quitar esta clase extra">${icon('x', 'width="16" height="16"')}</button>` : ''}</div>`;
  };
  const free = extraFree(c.id).length;
  return `<div class="section-h row between"><span>🎁 Clases extra${free ? ` · ${free} sin usar` : ''}</span><button class="btn sm ghost" data-a="extra-add" data-id="${c.id}">+1 clase extra</button></div>
    <div class="card list" style="margin-bottom:12px">${rows.length ? rows.map(line).join('') : '<div class="empty" style="padding:14px">Sin clases extra.</div>'}</div>
    ${!isWeekly(c) && rows.length ? '<p class="muted small" style="margin:-6px 2px 12px">Solo se pueden usar con tarifa semanal.</p>' : ''}`;
}

// ---------- Acciones ----------
Object.assign(actions, {
  // Socio
  'book-extra': d => {
    const u = me(), s = getSession(d.id);
    const pz = pauseMsg(u); if (pz) return openPauseInfo(pz);
    const lock = payLockMsg(u); if (lock) return openPayLock(lock);
    const n = extraFree(u.id, s.date).length;
    confirmModal('¿Usar tu clase extra?', `${esc(getClassType(s.classTypeId).name)} · ${fmtDateShort(s.date)} a las ${s.time}.<br><br>
      Te ${n - 1 === 1 ? 'quedará 1 clase extra' : `quedarán ${n - 1} clases extra`}. Si cancelas a tiempo, la recuperas; si cancelas tarde o faltas, cuenta como gastada.`,
      `data-a="book-extra-ok" data-id="${s.id}"`, '🎁 Sí, usarla', false);
  },
  'book-extra-ok': async (d, el) => {
    el.disabled = true;
    const r = await window.bookExtra(state.userId, d.id);
    closeModal();
    if (r.payLock || /cuota .* no está al día/.test(r.msg || '')) { render(); return openPayLock(r.msg); }
    toast(r.msg, r.ok ? (r.waitlist ? '' : 'ok') : 'err');
    render();
  },
  // Admin: anular una clase y dar la clase extra
  'session-noclass': d => {
    const s = getSession(d.id);
    extraGiveReset();
    openModal(`${modalHead('No puedo dar esta clase')}
      <p>Se anula <b>${esc(classLabel(s))}</b>: a los apuntados se les devuelve la clase y, si lo marcas, se les da 1 clase extra para recuperarla otro día.</p>
      <div class="field"><label>Motivo (opcional, lo ven los socios)</label><input id="cancel-reason" value="Rafa no puede dar la clase"></div>
      ${extraGiveBlock([s.id], true)}
      <div class="small">${notifyChecks(true, true)}</div>
      <div class="modal-actions"><button class="btn" data-a="session-open" data-id="${s.id}">Volver</button><button class="btn danger" data-a="session-noclass-ok" data-id="${s.id}">Anular clase</button></div>`);
  },
  'session-noclass-ok': d => {
    const s = getSession(d.id), nt = readNotify(), xg = readExtraGive();
    if (xg.on && (!xg.expires || xg.expires < s.date)) return toast('La fecha de caducidad tiene que ser después de la clase.', 'err');
    const reason = ($('#cancel-reason')?.value || '').trim();
    const rec = xg.on ? extraRecipients([s.id]).map(r => r.u.id) : [];
    if (!rec.length) cancelSession(s.id, reason, nt.email, nt.app);   // sin clase extra: lo de siempre
    else {
      // un solo aviso por socio: «se anula… y tienes 1 clase extra hasta el…» (a la lista de espera, el aviso normal)
      const who = db.bookings.filter(b => b.sessionId === s.id && ['booked', 'waitlist'].includes(b.status)).map(b => b.userId);
      cancelSession(s.id, reason, false, false);
      const lbl = classLabel(s), center = db.settings.centerName;
      [...new Set(who)].forEach(id => {
        const u = getUser(id); if (!u) return;
        const txt = rec.includes(id)
          ? `❌ Se anula la clase ${lbl}${reason ? ': ' + reason : ''}. 🎁 Te damos 1 clase extra para recuperarla: úsala cuando quieras hasta el ${fmtExpiry(xg.expires)}, aparte de las de tu semana.`
          : `❌ La clase ${lbl} ha sido cancelada${reason ? ': ' + reason : ''}. Se te ha devuelto la clase.`;
        if (nt.app) notify(id, txt, rec.includes(id) ? 'success' : 'warn');
        if (nt.email) sendEmail(id, rec.includes(id) ? 'Clase anulada: tienes 1 clase extra' : 'Clase cancelada', `Hola ${String(u.name || '').split(' ')[0]},\n\n${txt}\n\n${center}`);
      });
    }
    const n = rec.length ? grantExtras(rec, { expires: xg.expires, reason: extraReasonFor([s]), fromSession: s.id, app: false, email: false }) : 0;
    toast(`Clase anulada${n ? ` · ${n} ${n === 1 ? 'clase extra dada' : 'clases extra dadas'} (hasta el ${fmtExpiry(xg.expires)})` : ''}`, 'ok');
    openSession(s.id); render();
  },
  // Admin: ficha del socio
  'extra-add': d => {
    const c = getUser(d.id);
    openModal(`${modalHead('Dar 1 clase extra')}
      <p><b>${esc(c.name)}</b> podrá reservar una clase más aunque ya tenga las de su semana.</p>
      ${!isWeekly(c) ? '<p class="small" style="color:var(--warn)">⚠️ No tiene tarifa semanal: no podrá usarla hasta que la tenga.</p>' : ''}
      <div class="field"><label>Puede usarla hasta el</label><input type="date" id="xa-exp" value="${extraDefaultExpiry()}" min="${dateKey(new Date())}"></div>
      <div class="field"><label>Motivo (opcional, lo ve el socio)</label><input id="xa-reason" maxlength="80" placeholder="p. ej. por la clase anulada del viernes"></div>
      <div class="small">${notifyChecks(false, true)}</div>
      <div class="modal-actions"><button class="btn" data-a="client-open" data-id="${c.id}">Volver</button><button class="btn primary" data-a="extra-add-ok" data-id="${c.id}">🎁 Dar clase extra</button></div>`);
  },
  'extra-add-ok': d => {
    const exp = $('#xa-exp')?.value;
    if (!exp || exp < dateKey(new Date())) return toast('Elige una fecha de hoy en adelante.', 'err');
    const nt = readNotify();
    grantExtras([d.id], { expires: exp, reason: ($('#xa-reason')?.value || '').trim(), app: nt.app, email: nt.email });
    toast('Clase extra dada', 'ok'); openClient(d.id); render();
  },
  'extra-del': d => {
    if (!removeExtra(d.id)) toast('Esa clase extra ya está usada: no se puede quitar.', 'err');
    else toast('Clase extra quitada', 'ok');
    openClient(d.u); render();
  },
});
