// ============================================================
//  MÓVILES, PERMISO DE WHATSAPP Y «ANULAR CLASES»
//  - Móvil de cada socio (normalizado a +34) y casilla «acepta avisos por WhatsApp».
//  - Importar móviles desde los contactos del iPhone (.vcf): se lee SOLO en el
//    navegador, el archivo no se sube a ningún sitio.
//  - Anular varias clases de un día con un mensaje libre: aviso en la app y, según
//    el socio, WhatsApp (si tiene móvil y permiso) o correo.
//  - WhatsApp va APAGADO por defecto (Ajustes › Avisos por WhatsApp). El envío real
//    lo hace una función del servidor (enviar-whatsapp) con el token como secreto:
//    aquí solo se deja el mensaje en la cola.
//  Con servidor, lo nuevo de la base de datos solo se usa si ya está aplicada la
//  actualización (window.WA_DB lo decide remote.js). Sin ella, el permiso y el
//  WhatsApp se ocultan, y anular clases avisa por la app y por correo.
// ============================================================

const WA_TEMPLATE_DEFAULT = 'clase_anulada';
const CANCEL_EXAMPLE = 'No me encuentro bien y hoy no puedo dar clase. Perdonad las molestias.';

// En modo prueba (sin servidor) todo está disponible. Con servidor, solo si la base de datos ya lo tiene.
const waReady = () => !window.SERVER || window.WA_DB === true;
const waOn = () => waReady() && !!db.settings.whatsappEnabled;
const waTest = () => waReady() && !!db.settings.whatsappTestMode;
function waLists() {
  if (!db.waMessages) db.waMessages = [];
  if (!db.classCancellations) db.classCancellations = [];
}

// ---------- Teléfonos ----------
// Devuelve el móvil en formato internacional (+34600111222), '' si está vacío o null si no es válido.
// España: 9 cifras que empiezan por 6 o 7 (los fijos no tienen WhatsApp). Otros países: +código y 8 a 15 cifras.
function normPhone(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  s = s.replace(/[^\d+]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (!s.startsWith('+')) {
    if (/^34[67]\d{8}$/.test(s)) s = '+' + s;
    else if (/^[67]\d{8}$/.test(s)) s = '+34' + s;
    else return null;
  }
  s = '+' + s.slice(1).replace(/\+/g, '');
  if (s.startsWith('+34')) return /^\+34[67]\d{8}$/.test(s) ? s : null;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}
// Para leerlo: +34 600 11 22 33
function fmtPhone(p) {
  const n = normPhone(p);
  if (!n) return String(p || '');
  if (n.startsWith('+34')) { const d = n.slice(3); return `+34 ${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7)}`; }
  return n;
}
const hasMobile = u => !!normPhone(u.phone);
const waAccepted = u => !!u.whatsappOptin && !u.whatsappOptoutAt;
const waEligible = u => waReady() && hasMobile(u) && waAccepted(u);
const activeMembers = () => realClients().filter(c => c.active);

function setMemberPhone(userId, raw) {
  const n = normPhone(raw);
  if (n === null) return { ok: false, msg: 'Ese móvil no es válido. Escribe 9 cifras (empieza por 6 o 7) o el número con su prefijo, p. ej. +33…' };
  const u = getUser(userId);
  u.phone = n;
  saveDB();
  return { ok: true, phone: n };
}
// El centro marca el permiso cuando el socio le da el OK (se guarda la fecha)
function setWhatsappOptin(userId, on, source = 'centro') {
  const u = getUser(userId);
  if (!u) return;
  u.whatsappOptin = !!on;
  if (on) { u.whatsappOptinAt = new Date().toISOString(); u.whatsappOptoutAt = null; u.whatsappOptinSource = source; }
  else u.whatsappOptoutAt = new Date().toISOString();
  saveDB();
}

// ---------- vCard (.vcf) ----------
// Lee las tarjetas de contacto de un archivo exportado del iPhone / iCloud (vCard 3.0, y la 2.1 antigua).
function parseVCards(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const unfolded = [];
  for (const l of lines) {
    if (/^[ \t]/.test(l) && unfolded.length) unfolded[unfolded.length - 1] += l.slice(1);   // línea partida
    else if (unfolded.length && /=$/.test(unfolded[unfolded.length - 1]) && /QUOTED-PRINTABLE/i.test(unfolded[unfolded.length - 1])) unfolded[unfolded.length - 1] = unfolded[unfolded.length - 1].slice(0, -1) + l;
    else unfolded.push(l);
  }
  const unesc = v => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  const qp = v => { try { return decodeURIComponent(v.replace(/%/g, '%25').replace(/=([0-9A-F]{2})/gi, '%$1')); } catch (e) { return v; } };
  const out = []; let cur = null;
  for (const raw of unfolded) {
    const line = raw.trim();
    if (/^BEGIN:VCARD$/i.test(line)) { cur = { fn: '', n: '', nick: '', org: '', tels: [] }; continue; }
    if (/^END:VCARD$/i.test(line)) { if (cur) out.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    let key = line.slice(0, i), val = line.slice(i + 1);
    const params = key.split(';'); const prop = params.shift().replace(/^item\d+\./i, '').toUpperCase();
    if (params.some(p => /QUOTED-PRINTABLE/i.test(p))) val = qp(val);
    if (prop === 'FN') cur.fn = unesc(val);
    else if (prop === 'N') { const [fam = '', giv = '', mid = ''] = val.split(';').map(unesc); cur.n = [giv, mid, fam].filter(Boolean).join(' '); }
    else if (prop === 'NICKNAME') cur.nick = unesc(val);
    else if (prop === 'ORG') cur.org = unesc(val.split(';')[0] || '');
    else if (prop === 'TEL') {
      const type = params.join(';').toUpperCase();
      cur.tels.push({ raw: unesc(val.replace(/^tel:/i, '')), mobile: /CELL|IPHONE|MOBILE/.test(type) });
    }
  }
  // un contacto por nombre, con sus móviles válidos (primero los marcados como «móvil»)
  return out.map(c => {
    const name = (c.fn || c.n || c.nick || c.org || '').replace(/\s+/g, ' ').trim();
    const phones = [...new Set(c.tels.sort((a, b) => b.mobile - a.mobile).map(t => normPhone(t.raw)).filter(Boolean))];
    return { name, alt: c.n && c.n !== c.fn ? c.n : '', phones };
  }).filter(c => c.name && c.phones.length);
}

// ---------- Emparejar contactos con socios ----------
const NAME_STOP = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'el', 'da', 'dos', 'van', 'von']);
const nameTokens = s => norm2(s).replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter(t => t && !NAME_STOP.has(t));
function editDist(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// Dos palabras «coinciden» si son iguales o casi (una letra de diferencia en palabras largas: Jose/Josefa no, Gonzalez/Gonzales sí)
const tokSame = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && editDist(a, b) <= 1);
// Puntuación de 0 a 1. Tiene que coincidir el nombre de pila; luego cuenta cuántos apellidos coinciden.
function nameScore(memberName, contactName) {
  const m = nameTokens(memberName), c = nameTokens(contactName);
  if (!m.length || !c.length) return 0;
  const used = new Set(); let hits = 0, firstOk = false;
  m.forEach((t, i) => {
    const j = c.findIndex((x, k) => !used.has(k) && tokSame(t, x));
    if (j >= 0) { used.add(j); hits++; if (i === 0) firstOk = true; }
  });
  if (!firstOk) return 0;
  if (m.length >= 2 && hits < 2) return 0.35 * (1 / c.length);   // solo el nombre de pila: casi seguro que no
  return 0.7 * (hits / m.length) + 0.3 * (hits / c.length);
}
// Para cada socio sin móvil: candidatos ordenados y propuesta (uno a uno: un contacto no se da a dos socios)
function matchContacts(contacts, members) {
  const pairs = [];
  members.forEach(u => contacts.forEach((c, ci) => {
    const sc = Math.max(nameScore(u.name, c.name), c.alt ? nameScore(u.name, c.alt) : 0);
    if (sc >= 0.5) pairs.push({ uid: u.id, ci, sc });
  }));
  pairs.sort((a, b) => b.sc - a.sc);
  const takenU = new Set(), takenC = new Set(), pick = {};
  pairs.forEach(p => { if (!takenU.has(p.uid) && !takenC.has(p.ci)) { takenU.add(p.uid); takenC.add(p.ci); pick[p.uid] = p; } });
  return members.map(u => {
    const cands = pairs.filter(p => p.uid === u.id).slice(0, 5);
    const best = pick[u.id] || null;
    const second = cands.find(p => !best || p.ci !== best.ci);
    // «seguro»: nombre y al menos un apellido, y sin otro contacto casi igual de parecido
    const sure = !!best && best.sc >= 0.8 && (!second || best.sc - second.sc >= 0.15);
    return { u, best, cands, sure };
  });
}

// ---------- Ventana «Móviles y WhatsApp» ----------
const vcf = { contacts: null, rows: null, file: '' };
function openPhones() {
  const act = activeMembers();
  const withPh = act.filter(hasMobile), withWa = act.filter(waEligible);
  const without = act.filter(c => !hasMobile(c)).sort((a, b) => a.name.localeCompare(b.name));
  openModal(`${modalHead('📱 Móviles y WhatsApp')}
    <div class="grid-stats" style="grid-template-columns:1fr 1fr;margin:0 0 12px">
      <div class="card stat"><div class="v">${withPh.length}<small style="font-size:14px"> / ${act.length}</small></div><div class="l">Socios activos con móvil</div></div>
      <div class="card stat"><div class="v">${waReady() ? withWa.length : '—'}</div><div class="l">${waReady() ? 'Aceptan avisos por WhatsApp' : 'Permiso de WhatsApp: falta activarlo en el servidor'}</div></div></div>
    <div class="card" style="margin-bottom:12px">
      <b>Importar desde los contactos del iPhone</b>
      <p class="muted small" style="margin:4px 0 10px">Elige el archivo <b>.vcf</b> con tus contactos. Se lee aquí, en tu navegador: <b>no se sube a ningún sitio</b>. Te propondremos el móvil de cada socio y tú confirmas.</p>
      <label class="btn primary" style="cursor:pointer">📇 Elegir archivo .vcf<input type="file" id="vcf-file" accept=".vcf,text/vcard,text/x-vcard" hidden></label>
      <details class="small" style="margin-top:12px"><summary><b>¿Cómo saco el archivo .vcf del iPhone?</b></summary>
        <ol style="margin:8px 0 0;padding-left:20px;line-height:1.5">
          <li>Abre la app <b>Contactos</b> y pulsa <b>‹ Listas</b> (arriba a la izquierda).</li>
          <li>Mantén pulsado <b>Todos los contactos</b> (o «Todos iCloud») y elige <b>Exportar</b>.</li>
          <li>Guárdalo en <b>Archivos</b> (o mándatelo por AirDrop o correo).</li>
          <li>Aquí, pulsa «Elegir archivo .vcf» y selecciónalo.</li>
        </ol>
        <p class="muted" style="margin:8px 0 0">Desde el ordenador: entra en <b>icloud.com › Contactos</b>, selecciona todos (Ctrl+A o Cmd+A), pulsa el botón de compartir o la rueda y elige <b>Exportar vCard</b>.</p>
        <p class="muted" style="margin:6px 0 0">Da igual que haya muchos contactos que no son socios: solo se usan los que se parecen al nombre de un socio. Cuando termines, puedes borrar el archivo.</p>
      </details>
    </div>
    <div class="section-h">Sin móvil (${without.length}) · escríbelo a mano</div>
    ${without.length ? `<input class="search" placeholder="Buscar socio…" data-filter="ph-list" data-input-filter="ph-list">
    <div class="card list" data-list="ph-list">${without.map(c => `<div class="list-item ph-row" data-name="${esc(norm2(c.name))}">
      <div class="grow" style="min-width:0"><div class="ellipsis" style="font-weight:600">${esc(c.name)}</div>${c.phone ? `<div class="muted small">Ahora: «${esc(c.phone)}» (no es un móvil válido)</div>` : ''}</div>
      <input class="search" style="margin:0;width:140px" inputmode="tel" placeholder="600 000 000" id="ph-${c.id}">
      <button class="btn sm" data-a="phone-save" data-id="${c.id}" data-from="phones">Guardar</button></div>`).join('')}</div>`
      : '<div class="card empty">Todos los socios activos tienen móvil. 🎉</div>'}
    <p class="muted small" style="margin-top:10px">Guardar el móvil <b>no</b> da permiso para escribirle por WhatsApp: eso se marca en la ficha de cada socio cuando te dé el OK.</p>`, 'wide');
}

function openVcfMatches() {
  const rows = vcf.rows || [];
  const found = rows.filter(r => r.best), none = rows.filter(r => !r.best);
  const opt = (r, p) => { const c = vcf.contacts[p.ci]; return c.phones.map(ph => `<option value="${esc(ph)}" ${r.best && p.ci === r.best.ci && ph === c.phones[0] ? 'selected' : ''}>${esc(c.name)} · ${esc(fmtPhone(ph))}</option>`).join(''); };
  openModal(`${modalHead('📇 Revisa los móviles')}
    <p class="muted small" style="margin-top:-6px">${esc(vcf.file)}: ${vcf.contacts.length} contactos con móvil. Propuestas para <b>${found.length}</b> de ${rows.length} socios sin móvil. Marcadas solo las claras: revisa las demás.</p>
    <div class="row wrap" style="margin-bottom:8px;gap:6px"><button class="btn sm" data-a="vcf-all">Marcar todas</button><button class="btn sm ghost" data-a="vcf-none">Desmarcar todas</button></div>
    <div class="card list vcf-list">${found.map(r => `<label class="list-item vcf-row">
      <input type="checkbox" name="vcf-ok" value="${r.u.id}" ${r.sure ? 'checked' : ''} style="width:20px;height:20px;flex:none">
      <div class="grow" style="min-width:0">
        <div class="row between" style="gap:6px"><b class="ellipsis">${esc(r.u.name)}</b><span class="pill ${r.sure ? 'ok' : 'warn'}">${r.sure ? 'Clara' : 'Revisa'}</span></div>
        <select class="search vcf-sel" style="margin:6px 0 0" id="vcf-${r.u.id}">${r.cands.map(p => opt(r, p)).join('')}<option value="">— Ninguno —</option></select>
      </div></label>`).join('') || '<div class="empty">No hemos encontrado ningún socio en ese archivo.</div>'}</div>
    ${none.length ? `<details class="small" style="margin-top:10px"><summary><b>${none.length} socios sin coincidencia</b> (se quedan para meterlos a mano)</summary>
      <p class="muted" style="margin:6px 0 0">${none.map(r => esc(r.u.name)).join(' · ')}</p></details>` : ''}
    <div class="modal-actions"><button class="btn" data-a="phones-open">Volver</button><button class="btn primary" data-a="vcf-save">Guardar los marcados</button></div>`, 'wide');
}

async function loadVcfFile(file) {
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) return toast('El archivo es demasiado grande (más de 20 MB).', 'err');
  let text;
  try { text = await file.text(); } catch (e) { return toast('No se ha podido leer el archivo.', 'err'); }
  if (!/BEGIN:VCARD/i.test(text)) return toast('Ese archivo no parece un .vcf de contactos.', 'err');
  const contacts = parseVCards(text);
  text = null;
  const members = activeMembers().filter(c => !hasMobile(c));
  vcf.contacts = contacts; vcf.file = file.name; vcf.rows = matchContacts(contacts, members);
  openVcfMatches();
}

// ---------- Ficha del socio: móvil y permiso ----------
function waClientCard(c) {
  const since = c.whatsappOptinAt ? fmtDateShort(String(c.whatsappOptinAt).slice(0, 10)) + ' ' + String(c.whatsappOptinAt).slice(0, 4) : '';
  return `<div class="card" style="margin-bottom:12px">
    <b>📱 Móvil y WhatsApp</b>
    <div class="row" style="margin-top:8px;gap:8px"><input class="search" style="margin:0" inputmode="tel" id="ph-${c.id}" value="${esc(hasMobile(c) ? fmtPhone(c.phone) : c.phone || '')}" placeholder="600 000 000">
      <button class="btn sm" data-a="phone-save" data-id="${c.id}" data-from="client">Guardar</button></div>
    ${c.phone && !hasMobile(c) ? '<p class="small" style="color:var(--warn);margin:4px 0 0">⚠️ No es un móvil válido: no le llegaría un WhatsApp.</p>' : ''}
    ${waReady() ? `<label class="check" style="margin-top:10px"><input type="checkbox" data-a="wa-optin" data-id="${c.id}" ${waAccepted(c) ? 'checked' : ''}> <span>Acepta avisos por WhatsApp<br><span class="muted small">${waAccepted(c) ? `Desde el ${esc(since)}${c.whatsappOptinSource === 'app' ? ' (lo marcó en la app)' : ' (lo marcó el centro)'}` : c.whatsappOptoutAt ? `Se dio de baja el ${esc(fmtDateShort(String(c.whatsappOptoutAt).slice(0, 10)))}` : 'Márcalo solo cuando te haya dado el OK.'}</span></span></label>`
      : '<p class="muted small" style="margin:8px 0 0">La casilla de permiso de WhatsApp aparecerá cuando se active en el servidor.</p>'}
  </div>`;
}

// ---------- Perfil del socio (desactivado por defecto: Ajustes › «Que los socios lo vean en su perfil») ----------
// Lo que el socio va escribiendo, para que el refresco automático de la pantalla no lo borre
const waDraft = { phone: null, on: null };
function waProfileCard(u) {
  if (!waReady() || !db.settings.whatsappClientOptin || !('whatsappOptin' in u || !window.SERVER)) return '';
  return `<div class="card" style="margin-bottom:12px">
    <b>📱 Avisos por WhatsApp</b>
    <p class="muted small" style="margin:4px 0 8px">Si se anula una de tus clases, te avisamos por WhatsApp desde el número del centro. Solo avisos de clases, nada de publicidad. Puedes quitarlo cuando quieras.</p>
    <div class="field"><label>Tu móvil</label><input id="my-phone" inputmode="tel" value="${esc(waDraft.phone ?? (hasMobile(u) ? fmtPhone(u.phone) : u.phone || ''))}" placeholder="600 000 000"></div>
    <label class="check"><input type="checkbox" id="my-wa" ${(waDraft.on ?? waAccepted(u)) ? 'checked' : ''}> Quiero recibir avisos del centro por WhatsApp (anulaciones y cambios de clase)</label>
    <button class="btn sm primary" data-a="my-wa-save">Guardar</button>
  </div>`;
}

// ---------- Anular clases ----------
const cancelState = { day: null, ids: new Set(), msg: '' };
const futureOn = day => sessionsOn(day).filter(s => !s.cancelled && sessionStart(s) > new Date());
// Quién recibe qué: un aviso por socio aunque esté en varias de las clases
function cancelRecipients(ids) {
  const map = new Map();
  ids.forEach(id => {
    const s = getSession(id); if (!s) return;
    db.bookings.filter(b => b.sessionId === id && ['booked', 'waitlist'].includes(b.status)).forEach(b => {
      const u = getUser(b.userId); if (!u || u.isPlaceholder) return;
      if (!map.has(u.id)) map.set(u.id, { u, sessions: [], waitlist: false });
      const r = map.get(u.id); r.sessions.push(s); if (b.status === 'waitlist') r.waitlist = true;
    });
  });
  const ord = { whatsapp: 0, app: 1, email: 2 };
  return [...map.values()].map(r => ({ ...r, channel: cancelChannel(r.u) })).sort((a, b) => ord[a.channel] - ord[b.channel] || a.u.name.localeCompare(b.u.name));
}
function cancelChannel(u) {
  if (waOn() && !waTest() && waEligible(u)) return 'whatsapp';
  if (u.email && !u.emailInvalid) return 'email';
  return 'app';
}
// ¿Le llegará además una notificación push? (js/push.js; si no está cargado o no está activado, no)
const pushReadyHere = () => typeof pushReady === 'function' && pushReady();
const pushOnHere = () => typeof pushOn === 'function' && pushOn();
const pushFor = u => pushOnHere() && typeof hasPush === 'function' && hasPush(u.id);
const CH_LABEL = { whatsapp: ['💬 WhatsApp + app', 'ok'], email: ['✉️ Correo + app', ''], app: ['🔔 Solo en la app (sin correo)', 'warn'] };
// «lunes 14 de diciembre a las 19:30 y 20:30»
function whenText(sessions) {
  const byDay = {};
  sessions.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).forEach(s => (byDay[s.date] = byDay[s.date] || []).push(s.time));
  return Object.entries(byDay).map(([k, ts]) => { const d = parseKey(k);
    return `${DOW_LONG[d.getDay()].toLowerCase()} ${d.getDate()} de ${MONTHS_LONG[d.getMonth()]} a las ${ts.length > 1 ? ts.slice(0, -1).join(', ') + ' y ' + ts[ts.length - 1] : ts[0]}`; }).join('; ');
}
// Los parámetros de una plantilla de WhatsApp no pueden llevar saltos de línea ni muchos espacios seguidos
const waParam = s => String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 300);

function openCancelClasses(day) {
  if (day && day !== cancelState.day) { cancelState.day = day; cancelState.ids = new Set(); }
  if (!cancelState.day) cancelState.day = dateKey(new Date());
  const list = futureOn(cancelState.day);
  cancelState.ids = new Set([...cancelState.ids].filter(id => list.some(s => s.id === id)));
  openModal(`${modalHead('📵 Anular clases')}
    <div class="field"><label>Día</label><input type="date" value="${cancelState.day}" min="${dateKey(new Date())}" data-change="cancel-day"></div>
    <p style="margin:-4px 0 8px"><b>${fmtDateLong(cancelState.day)}</b></p>
    ${list.length ? `<div class="section-h" style="margin-top:0">Grupos u horas que se anulan</div>
      <div class="card list" style="margin-bottom:10px">${list.map(s => `<label class="list-item clickable"><input type="checkbox" name="cc-sess" value="${s.id}" ${cancelState.ids.has(s.id) ? 'checked' : ''} style="width:20px;height:20px">
        <span class="swatch" style="--c:${sessionColor(s)}"></span><div class="grow"><b>${s.time}</b> ${esc(getClassType(s.classTypeId).name)}</div>
        <span class="muted small">${bookedIn(s.id).length} apuntados${waitlistOf(s.id).length ? ` · ${waitlistOf(s.id).length} en espera` : ''}</span></label>`).join('')}</div>
      <div class="field"><label>Mensaje para los socios (el motivo)</label>
        <textarea id="cc-msg" rows="3" maxlength="300" placeholder="Ej.: ${esc(CANCEL_EXAMPLE)}">${esc(cancelState.msg)}</textarea>
        <div class="muted small">Va dentro del aviso: «Se anula tu clase del … Motivo: <i>tu mensaje</i>. Te hemos devuelto la clase en la app.»</div></div>
      <div id="cc-preview">${cancelPreviewHTML()}</div>`
    : `<div class="card empty">Ese día no quedan clases por delante.</div>`}`, 'wide');
}
function cancelPreviewHTML() {
  const ids = [...cancelState.ids];
  if (!ids.length) return '<p class="muted small">Marca una o varias clases para ver a quién se avisa.</p>';
  const rec = cancelRecipients(ids);
  const n = ch => rec.filter(r => r.channel === ch).length;
  const quiet = quietMode();
  const nPush = rec.filter(r => pushFor(r.u)).length;
  return `<div class="section-h">A quién le llega (${rec.length})</div>
    ${quiet ? '<div class="quiet-note">🔕 <b>No avisar a nadie</b> está activado: se anulan las clases pero no se avisa a nadie.</div>' : `
    <p class="small" style="margin:0 0 8px">${n('whatsapp') ? `💬 <b>${n('whatsapp')}</b> por WhatsApp · ` : ''}✉️ <b>${n('email')}</b> por correo${n('app') ? ` · 🔔 <b>${n('app')}</b> solo en la app` : ''}. Todos lo ven también en la app.</p>
    ${!waReady() ? '<p class="muted small" style="margin:-4px 0 8px">WhatsApp: aún no está activado en el servidor. Se avisa por correo y en la app.</p>'
      : !db.settings.whatsappEnabled ? '<p class="muted small" style="margin:-4px 0 8px">💬 WhatsApp está <b>desactivado</b> (Ajustes): se avisa por correo y en la app.</p>'
      : waTest() ? '<p class="small" style="margin:-4px 0 8px;color:var(--warn)">🧪 WhatsApp en <b>modo prueba</b>: a los socios les llega por correo y a tu número 1 WhatsApp de prueba.</p>' : ''}
    ${!pushReadyHere() ? '' : pushOnHere() ? `<p class="small" style="margin:-4px 0 8px">📲 <b>${nPush}</b> de ${rec.length} ${nPush === 1 ? 'lo recibe' : 'lo reciben'} además como <b>notificación push</b> en el móvil${nPush < rec.length ? ' (los demás no las han activado)' : ''}.</p>`
      : '<p class="muted small" style="margin:-4px 0 8px">📲 Notificaciones push <b>desactivadas</b> (Ajustes).</p>'}`}
    <div class="card list cc-rec" style="max-height:300px;overflow:auto">${rec.map(r => `<div class="list-item"><div class="grow" style="min-width:0"><div class="ellipsis"><b>${esc(r.u.name)}</b>${r.waitlist ? ' <span class="muted small">(lista de espera)</span>' : ''}</div>
      <div class="muted small">${r.sessions.map(s => s.time).join(', ')}${r.channel === 'whatsapp' ? ' · ' + esc(fmtPhone(r.u.phone)) : r.channel === 'email' ? ' · ' + esc(r.u.email) : ''}</div></div>
      ${quiet ? '' : `<div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-end"><span class="pill ${CH_LABEL[r.channel][1]}">${CH_LABEL[r.channel][0]}</span>${pushFor(r.u) ? '<span class="pill ok" title="Le llega también a la pantalla del móvil">📲 Push</span>' : ''}</div>`}</div>`).join('') || '<div class="empty">No hay nadie apuntado.</div>'}</div>
    <p class="muted small">Se les devuelve la clase. Si te equivocas, abre cada clase en la Agenda y pulsa «Reactivar clase».</p>
    ${typeof extraGiveBlock === 'function' ? extraGiveBlock(ids) : ''}
    <div class="modal-actions"><button class="btn" data-a="close">Volver</button>
      <button class="btn danger" data-a="cc-ok">Anular ${ids.length} ${ids.length === 1 ? 'clase' : 'clases'}${!quiet && rec.length ? ' y avisar' : ''}</button></div>`;
}
function refreshCancelPreview() {
  const box = document.getElementById('cc-preview'); if (box) box.innerHTML = cancelPreviewHTML();
}

// Anula las clases y avisa a cada socio una sola vez, por el canal que le toca
// extra (opcional): { ids: Set de socios a los que se da 1 clase extra, note: frase para su correo }
function cancelSessionsAndNotify(ids, message, extra = null) {
  waLists();
  const msg = waParam(message).replace(/[.\s]+$/, '');   // sin punto final: la plantilla y el aviso ya ponen el suyo
  const rec = cancelRecipients(ids);
  const center = db.settings.centerName || 'Onlysport Center';
  const sess = ids.map(getSession).filter(Boolean);
  ids.forEach(id => cancelSession(id, msg, false, true));   // devuelve la clase y avisa en la app (como ya hacía)
  const cc = { id: uid(), at: new Date().toISOString(), date: sess[0]?.date || null, sessionIds: ids, labels: whenText(sess), message: msg,
    counts: { total: rec.length, whatsapp: 0, email: 0, app: 0, test: 0 } };
  if (!quietMode()) {
    rec.forEach(r => {
      const first = String(r.u.name || '').split(' ')[0];
      const when = whenText(r.sessions);
      const body = `Se anula tu clase del ${when}.${msg ? `\nMotivo: ${msg}.` : ''}\n\nTe hemos devuelto la clase en la app.${extra && extra.ids.has(r.u.id) ? '\n\n' + extra.note : ''}`;
      if (r.channel === 'whatsapp') {
        db.waMessages.push({ id: uid(), cancellationId: cc.id, userId: r.u.id, toPhone: normPhone(r.u.phone), template: db.settings.whatsappTemplate || WA_TEMPLATE_DEFAULT,
          params: [waParam(first), waParam(when), msg || 'imprevisto del centro'], body: `Hola ${first},\n\n${body}\n\n${center}`, test: false, status: 'queued', createdAt: new Date().toISOString() });
        cc.counts.whatsapp++;
      } else if (r.channel === 'email') { sendEmail(r.u.id, 'Clase anulada', `Hola ${first},\n\n${body}\n\n${center}`); cc.counts.email++; }
      else cc.counts.app++;
    });
    // Modo prueba: un solo WhatsApp a tu número (lo pone el servidor), con los datos del primer socio
    if (waTest() && db.settings.whatsappEnabled) {
      const r = rec[0]; const first = r ? String(r.u.name).split(' ')[0] : 'Prueba';
      db.waMessages.push({ id: uid(), cancellationId: cc.id, userId: null, toPhone: '', template: db.settings.whatsappTemplate || WA_TEMPLATE_DEFAULT,
        params: [waParam(first), waParam(whenText(r ? r.sessions : sess)), msg || 'imprevisto del centro'], body: '(prueba)', test: true, status: 'queued', createdAt: new Date().toISOString() });
      cc.counts.test = 1;
    }
  }
  if (waReady()) db.classCancellations.push(cc);
  saveDB();
  if (cc.counts.whatsapp + cc.counts.test && typeof window.kickWhatsapp === 'function') window.kickWhatsapp();
  return cc;
}

// ---------- Ajustes › Avisos por WhatsApp ----------
function waSettingsHTML() {
  const s = db.settings;
  const act = activeMembers();
  if (!waReady()) return `<div class="page-title" style="margin-top:26px"><h1 style="font-size:18px">Avisos por WhatsApp</h1></div>
    <div class="card small"><b>💬 Avisos por WhatsApp: desactivado</b><p class="muted" style="margin:4px 0 0">Falta aplicar la actualización de la base de datos (permiso de WhatsApp y registro de envíos). Mientras tanto, «Anular clases» avisa por correo y en la app, y los móviles se pueden ir guardando.</p>
      <p style="margin:8px 0 0"><button class="btn sm" data-a="phones-open">📱 Móviles de los socios (${act.filter(hasMobile).length} de ${act.length})</button></p></div>`;
  return `<div class="page-title" style="margin-top:26px"><h1 style="font-size:18px">Avisos por WhatsApp</h1><button class="btn sm" data-a="wa-log">Registro de envíos</button></div>
    <form class="card" data-form="wa-settings">
      <label class="check silent-check"><input type="checkbox" name="whatsappEnabled" ${s.whatsappEnabled ? 'checked' : ''}> 💬 <span><b>Avisos por WhatsApp: ${s.whatsappEnabled ? 'activado' : 'desactivado'}</b><br><span class="muted small">Al anular clases, a quien tenga móvil y haya aceptado le llega un WhatsApp en vez del correo. Si el WhatsApp falla, le llega el correo. Necesita la cuenta de WhatsApp Business conectada en el servidor.</span></span></label>
      <label class="check silent-check"><input type="checkbox" name="whatsappTestMode" ${s.whatsappTestMode ? 'checked' : ''}> 🧪 <span><b>Modo prueba</b>: solo se envía a tu número<br><span class="muted small">Los socios siguen recibiendo correo. Tu número se guarda en el servidor (secreto WHATSAPP_TEST_TO), no aquí.</span></span></label>
      <label class="check silent-check"><input type="checkbox" name="whatsappClientOptin" ${s.whatsappClientOptin ? 'checked' : ''}> 📱 <span><b>Que los socios lo vean en su perfil</b><br><span class="muted small">Podrán dejar su móvil y marcar o quitar el permiso ellos mismos.</span></span></label>
      <div class="fields-2"><div class="field"><label>Plantilla aprobada en WhatsApp</label><input name="whatsappTemplate" value="${esc(s.whatsappTemplate || WA_TEMPLATE_DEFAULT)}"></div>
        <div class="field"><label>Idioma de la plantilla</label><input name="whatsappLang" value="${esc(s.whatsappLang || 'es')}"></div></div>
      <p class="muted small" style="margin-top:-4px">Texto de la plantilla (tipo «utility»): «Hola {{1}}, se anula tu clase del {{2}}. Motivo: {{3}}. Te hemos devuelto la clase en la app. Onlysport Center.»</p>
      <div class="row wrap"><button class="btn primary" type="submit">Guardar</button><button type="button" class="btn" data-a="phones-open">📱 Móviles (${act.filter(hasMobile).length} de ${act.length}) · ${act.filter(waEligible).length} aceptan WhatsApp</button></div>
    </form>`;
}
const WA_ST = { queued: ['⏳ En cola', 'warn'], sending: ['⏳ Enviando', 'warn'], sent: ['✅ Enviado', 'ok'], delivered: ['✅ Entregado', 'ok'], read: ['👀 Leído', 'ok'], failed: ['❌ Falló', 'danger'], skipped: ['⏭ No enviado', ''] };
async function openWaLog() {
  if (typeof window.refreshWaLog === 'function') { try { await window.refreshWaLog(); } catch (e) { console.error(e); } }
  waLists();
  const ccs = [...db.classCancellations].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 20);
  openModal(`${modalHead('Registro de anulaciones y WhatsApp')}
    <div class="stack">${ccs.length ? ccs.map(cc => { const ms = db.waMessages.filter(m => m.cancellationId === cc.id); const k = cc.counts || {};
      return `<div class="card"><div class="row between wrap" style="gap:6px"><b>${esc(cc.labels || '')}</b><span class="muted small">${fmtAgo(cc.at)}</span></div>
        ${cc.message ? `<div class="small" style="margin-top:4px">«${esc(cc.message)}»</div>` : ''}
        <div class="muted small" style="margin-top:4px">${k.total || 0} avisados: ${k.whatsapp || 0} por WhatsApp · ${k.email || 0} por correo${k.app ? ` · ${k.app} solo en la app` : ''}${k.test ? ' · 1 WhatsApp de prueba' : ''}</div>
        ${ms.length ? `<div class="list" style="margin-top:8px">${ms.map(m => { const u = getUser(m.userId); const st = WA_ST[m.status] || [m.status, ''];
          return `<div class="list-item small"><div class="grow" style="min-width:0"><div class="ellipsis">${m.test ? '🧪 Prueba a tu número' : esc(u ? u.name : 'Socio borrado')}</div>
            ${m.error ? `<div class="muted ellipsis" title="${esc(m.error)}">${esc(m.error)}</div>` : ''}${m.fallbackDone ? '<div class="muted">✉️ Se le mandó el correo de respaldo</div>' : ''}</div>
            <span class="pill ${st[1]}">${st[0]}</span></div>`; }).join('')}</div>` : ''}</div>`; }).join('') : '<div class="card empty">Todavía no has anulado clases con este botón.</div>'}</div>`, 'wide');
}

// ---------- Acciones ----------
Object.assign(actions, {
  'phones-open': () => openPhones(),
  'cancel-classes': d => { cancelState.msg = ''; if (typeof extraGiveReset === 'function') extraGiveReset(); openCancelClasses(d.d || state.date); },
  'cc-ok': (d, el) => {
    const ids = [...cancelState.ids];
    if (!ids.length) return toast('Marca al menos una clase', 'err');
    el.disabled = true;
    const msg = $('#cc-msg')?.value.trim() || '';
    // Clases extra (js/extras.js): se mira a quién antes de anular (después ya no están apuntados)
    const xg = typeof readExtraGive === 'function' && $('#xg-on') ? readExtraGive() : { on: false };
    const day = getSession(ids[0])?.date;
    if (xg.on && (!xg.expires || xg.expires < day)) { el.disabled = false; return toast('La fecha de caducidad tiene que ser después de la clase.', 'err'); }
    const xRec = xg.on ? extraRecipients(ids) : [];
    const xNote = xRec.length ? `🎁 Además te damos 1 clase extra para recuperarla: úsala cuando quieras hasta el ${fmtExpiry(xg.expires)}, aparte de las de tu semana.` : '';
    const cc = cancelSessionsAndNotify(ids, msg, xRec.length ? { ids: new Set(xRec.map(r => r.u.id)), note: xNote } : null);
    const nx = xRec.length ? grantExtras(xRec.map(r => r.u.id), { expires: xg.expires, reason: extraReasonFor(ids.map(getSession).filter(Boolean)), fromSession: ids[0], app: true, email: false }) : 0;
    cancelState.ids = new Set(); cancelState.msg = '';
    closeModal(); render();
    const k = cc.counts;
    toast((quietMode() ? `${ids.length} clase(s) anulada(s) sin avisar a nadie` : `${ids.length} clase(s) anulada(s). Avisados: ${k.total}${k.whatsapp ? ` (${k.whatsapp} por WhatsApp)` : ''}`)
      + (nx ? ` · 🎁 ${nx} ${nx === 1 ? 'clase extra' : 'clases extra'}` : ''), 'ok');
  },
  'phone-save': d => {
    const r = setMemberPhone(d.id, $('#ph-' + d.id)?.value || '');
    if (!r.ok) return toast(r.msg, 'err');
    toast(r.phone ? 'Móvil guardado: ' + fmtPhone(r.phone) : 'Móvil borrado', 'ok');
    if (d.from === 'client') openClient(d.id);
    else { const row = $('#ph-' + d.id)?.closest('.ph-row'); if (row && r.phone) row.remove(); }
    render();
  },
  'wa-optin': d => {
    const c = getUser(d.id);
    if (!waAccepted(c) && !hasMobile(c)) { toast('Guarda primero su móvil.', 'err'); return openClient(d.id); }
    setWhatsappOptin(d.id, !waAccepted(c), 'centro');
    toast(waAccepted(c) ? 'Apuntado: acepta avisos por WhatsApp' : 'Quitado el permiso de WhatsApp', 'ok');
    openClient(d.id); render();
  },
  'my-wa-save': async (d, el) => {
    const n = normPhone($('#my-phone')?.value || '');
    const on = !!$('#my-wa')?.checked;
    if (n === null) return toast('Ese móvil no es válido.', 'err');
    if (on && !n) return toast('Escribe tu móvil para recibir los avisos.', 'err');
    el.disabled = true;
    let r;
    if (typeof window.setMyWhatsapp === 'function') r = await window.setMyWhatsapp(on, n);
    else { const u = me(); u.phone = n; setWhatsappOptin(u.id, on, 'app'); r = { ok: true }; }
    el.disabled = false;
    if (r.ok) { waDraft.phone = null; waDraft.on = null; }
    toast(r.ok ? (on ? 'Listo: te avisaremos por WhatsApp' : 'Guardado: no te escribiremos por WhatsApp') : (r.msg || 'No se ha podido guardar'), r.ok ? 'ok' : 'err');
    render();
  },
  'vcf-all': () => document.querySelectorAll('input[name="vcf-ok"]').forEach(i => { i.checked = true; }),
  'vcf-none': () => document.querySelectorAll('input[name="vcf-ok"]').forEach(i => { i.checked = false; }),
  'vcf-save': () => {
    let n = 0;
    document.querySelectorAll('input[name="vcf-ok"]:checked').forEach(i => {
      const ph = normPhone($('#vcf-' + i.value)?.value || '');
      const u = getUser(i.value);
      if (u && ph) { u.phone = ph; n++; }
    });
    saveDB();
    vcf.contacts = null; vcf.rows = null;   // se olvida el archivo
    toast(n ? `Guardados ${n} móviles` : 'No has marcado ninguno', n ? 'ok' : 'err');
    render(); openPhones();
  },
  'wa-log': () => openWaLog(),
});
Object.assign(forms, {
  'wa-settings': f => {
    Object.assign(db.settings, {
      whatsappEnabled: f.get('whatsappEnabled') === 'on', whatsappTestMode: f.get('whatsappTestMode') === 'on',
      whatsappClientOptin: f.get('whatsappClientOptin') === 'on',
      whatsappTemplate: (f.get('whatsappTemplate') || '').trim() || WA_TEMPLATE_DEFAULT, whatsappLang: (f.get('whatsappLang') || '').trim() || 'es',
    });
    saveDB(); toast('Ajustes de WhatsApp guardados', 'ok'); render();
  },
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'vcf-file') { loadVcfFile(t.files && t.files[0]); t.value = ''; }
  else if (t.dataset?.change === 'cancel-day' && t.value) { cancelState.msg = $('#cc-msg')?.value || cancelState.msg; openCancelClasses(t.value); }
  else if (t.id === 'my-wa') waDraft.on = t.checked;
  else if (t.name === 'cc-sess') { t.checked ? cancelState.ids.add(t.value) : cancelState.ids.delete(t.value); refreshCancelPreview(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'cc-msg') cancelState.msg = e.target.value;
  if (e.target.id === 'my-phone') waDraft.phone = e.target.value;
  if (e.target.dataset?.inputFilter === 'ph-list') {
    const q = norm2(e.target.value);
    document.querySelectorAll('[data-list="ph-list"] .ph-row').forEach(r => { r.hidden = !!q && !r.dataset.name.includes(q); });
  }
});
