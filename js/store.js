// Protección contra clickjacking: la app nunca funciona metida dentro de otra web (marco / iframe)
if (window.top !== window.self) {
  document.documentElement.style.display = 'none';
  try { window.top.location = window.location.href; } catch (e) { /* el marco no deja salir: se queda oculta */ }
  throw new Error('La app no se puede abrir dentro de otra página.');
}
// ============================================================
//  CAPA DE DATOS (prototipo: guarda todo en localStorage)
//  Más adelante se sustituirá por un servidor/base de datos real
//  manteniendo estas mismas funciones.
// ============================================================

const DB_KEY = 'reservas_centro_db_v1';
let db = null;

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- Fechas ----------
const pad = n => String(n).padStart(2, '0');
const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const sessionStart = s => { const [h, m] = s.time.split(':').map(Number); const d = parseKey(s.date); d.setHours(h, m, 0, 0); return d; };
const sessionEnd = s => new Date(sessionStart(s).getTime() + s.duration * 60000);
// Semana de lunes a domingo
const weekStart = d => { const x = startOfDay(d); const off = (x.getDay() + 6) % 7; return addDays(x, -off); };

// ---------- Carga / guardado ----------
function loadDB() {
  try { db = JSON.parse(localStorage.getItem(DB_KEY)); } catch (e) { db = null; }
  if (!db || !db.version) { db = seedDB(); saveDB(); }
  migrate();
  ensureSessions();
  runMonthlyDue();
  return db;
}
// Modo prueba: el día de cobro marca a todos «cuota pendiente» (con servidor lo hace mark_month_due cada mañana).
// La primera vez solo apunta el mes en curso: empieza a funcionar el mes siguiente.
function runMonthlyDue() {
  const s = db.settings;
  if (s.autoMonthlyDue === false) return;
  if (new Date().getDate() < monthlyDueDay()) return;
  const mk = monthKey();
  if (!db.autoDueMonth) { db.autoDueMonth = mk; saveDB(); return; }
  if (db.autoDueMonth === mk) return;
  db.autoDueMonth = mk;
  clients().filter(c => c.active && !c.isPlaceholder && c.planId && (c.paymentMonth || '') !== mk && !paymentOf(c.id, mk))
    .forEach(c => markPaymentDue(c.id, { email: !!s.autoMonthlyEmail, app: true }));
  saveDB();
}
// Día del mes a partir del cual salta el aviso de impago: el general o, si lo hay, el de ese mes
// (p. ej. enero el 8 por los festivos). settings.autoMonthlyDayByMonth = { "1": 8 } (mes 1-12).
function monthlyDueDay(d = new Date()) {
  const s = db.settings, ex = Number((s.autoMonthlyDayByMonth || {})[d.getMonth() + 1]);
  return ex >= 1 && ex <= 28 ? ex : (Number(s.autoMonthlyDay) || 1);
}
// Bloqueo de reservas con cuota pendiente (Ajustes › «Bloquear reservas con cuota pendiente»).
// Bloquea si la cuota está pendiente y: es de un mes anterior, o ya ha llegado el día de aviso de este mes.
// Solo frena reservar y apuntarse a listas de espera (o sea, cambiarse de clase); quitarse sí puede,
// y sus clases fijas siguen. El administrador puede apuntarle igual. El servidor lo repite (SQL 9).
function payLockMsg(u) {
  if (!u || u.role !== 'client' || u.isPlaceholder || !u.paymentDue || !db.settings.payBlockBooking) return '';
  const now = new Date(), mk = monthKey(now);
  if ((u.paymentMonth || '') >= mk && now.getDate() < monthlyDueDay(now)) return '';
  return `Tu cuota de ${monthName(u.paymentMonth || mk)} no está al día, así que de momento no puedes reservar ni cambiarte de clase. Págala en el centro o habla con Rafa y podrás volver a reservar al momento. Tus clases fijas siguen como están.`;
}
// Pausa de reservas (Ajustes › Reservas): mientras está activa, los socios ven la app pero no pueden reservar,
// cancelar, cambiarse ni apuntarse a la lista de espera. El administrador sí. Se acaba sola el día «hasta».
const PAUSE_MSG_DEFAULT = 'Las reservas desde la app empiezan en enero. Hasta entonces, apúntate en el centro o habla con Rafa.';
function bookingPauseOn(d = new Date()) {
  const s = db.settings;
  if (!s.bookingPause) return false;
  return !s.bookingPauseUntil || dateKey(d) < s.bookingPauseUntil;   // el día «hasta» ya no aplica
}
function pauseMsg(u) {
  if (!u || u.role !== 'client' || u.isPlaceholder || !bookingPauseOn()) return '';
  return (db.settings.bookingPauseMsg || '').trim() || PAUSE_MSG_DEFAULT;
}
function saveDB() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) { console.warn('No se pudo guardar', e); }
}
function resetDB() { localStorage.removeItem(DB_KEY); db = null; return loadDB(); }

// Añade campos nuevos a datos guardados con versiones anteriores
function migrate() {
  const s = db.settings;
  const def = { publishMode: 'rolling', publishWeekday: 0, publishTime: '20:00', weeklyLimit: 0, emailOnPromote: true, onePerDay: true };
  let changed = false;
  for (const k in def) if (s[k] === undefined) { s[k] = def[k]; changed = true; }
  if (!db.emails) { db.emails = []; changed = true; }
  db.users.forEach(u => { if (u.blocked === undefined) { u.blocked = false; u.blockedReason = ''; u.weeklyLimit = null; changed = true; } });
  db.users.forEach(u => { if (!u.weekExtras) { u.weekExtras = {}; changed = true; } });
  db.users.forEach(u => { if (u.paymentDue === undefined) { u.paymentDue = false; u.paymentAnswer = null; changed = true; } });
  if (!db.prospects) { db.prospects = []; changed = true; }
  if (!db.waitlistFreezes) { db.waitlistFreezes = []; changed = true; }
  if (!db.payments) { db.payments = []; changed = true; }
  if (!db.cashMoves) { db.cashMoves = []; changed = true; }
  if (!db.workouts) { db.workouts = []; changed = true; }
  if (!db.exercises) { db.exercises = []; changed = true; }
  if (!db.ptClients) { db.ptClients = []; changed = true; }
  if (!db.importLogs) { db.importLogs = db.settings.importLog || []; changed = true; }
  if (db.settings.importLog) { delete db.settings.importLog; changed = true; }   // ya no va en los ajustes (los ve cualquiera)
  if (!db.ptSessions) { db.ptSessions = []; changed = true; }
  db.users.forEach(u => { if (u.planExpires) { u.planExpires = null; changed = true; } });   // ya no hay caducidad
  db.plans.forEach(p => { if (!p.type) { p.type = 'bono'; p.perWeek = null; changed = true; } });
  if (!db.plans.some(p => p.type === 'weekly')) {
    db.plans.unshift({ id: 'w2', name: '2 días por semana', type: 'weekly', perWeek: 2, credits: null, durationDays: 30, price: 50 },
      { id: 'w3', name: '3 días por semana', type: 'weekly', perWeek: 3, credits: null, durationDays: 30, price: 65 });
    changed = true;
  }
  db.classTypes.forEach(c => { if (c.hidden === undefined) { c.hidden = false; changed = true; } });
  db.schedule.forEach(t => { if (!t.members) { t.members = []; changed = true; } });
  if (!s.brand) { s.brand = { logo: null, primary: '#0E0E0D', theme: 'light', subtitle: 'Center' }; changed = true; }
  if (s.centerName === 'Mi Box CrossFit') { s.centerName = 'Onlysport Center'; changed = true; }
  // aforo real de Onlysport: 20 plazas por turno
  const fun = db.classTypes.find(c => c.id === 'ct_fun');
  if (fun && fun.capacity === 10) {
    fun.capacity = 20;
    db.sessions.filter(x => x.classTypeId === 'ct_fun' && x.capacity === 10).forEach(x => x.capacity = 20);
    changed = true;
  }
  db.sessions.forEach(x => { if (x.hidden === undefined) { x.hidden = false; changed = true; } });
  if (changed) saveDB();
}

// ---------- Datos de ejemplo ----------
function seedDB() {
  // type 'weekly': X clases cada semana (lunes a domingo), no se acumulan
  // type 'bono':   X clases en total hasta la caducidad (opcional, p. ej. clase suelta)
  const plans = [
    { id: 'w2', name: '2 días por semana', type: 'weekly', perWeek: 2, credits: null, durationDays: 30, price: 50 },
    { id: 'w3', name: '3 días por semana', type: 'weekly', perWeek: 3, credits: null, durationDays: 30, price: 65 },
    { id: 'p1', name: 'Clase suelta', type: 'bono', perWeek: null, credits: 1, durationDays: 15, price: 12 },
  ];
  // Onlysport Center: entrenamiento funcional en grupos reducidos, sesiones de 1 hora
  const classTypes = [
    { id: 'ct_fun', name: 'Entrenamiento funcional', color: '#2F5D8A', coach: 'Entrenador', capacity: 20, duration: 60, description: 'Fuerza, resistencia y movilidad en grupo reducido, guiado por entrenador.', hidden: false },
  ];
  const schedule = [];
  // members = clientes del grupo fijo: se les reserva automáticamente cada semana
  const slot = (weekdays, time, ct = 'ct_fun') => weekdays.forEach(w => schedule.push({ id: uid(), weekday: w, time, classTypeId: ct, members: [] }));
  // Turnos de la web de Onlysport (L=1, M=2, X=3, J=4, V=5)
  slot([1, 3, 5], '09:15');
  slot([2, 4], '09:15');
  slot([1, 3, 5], '10:30');
  slot([1, 3, 5], '17:30');
  slot([1, 3, 5], '18:30');
  slot([2, 4], '18:30');
  slot([1, 2, 4], '19:30');
  slot([1, 2, 4], '20:30');
  slot([1, 2, 4], '21:30');
  const times = [...new Set(schedule.map(t => t.time))].sort();
  schedule.forEach(t => t.color = TURN_COLORS[times.indexOf(t.time) % TURN_COLORS.length]);

  const today = startOfDay(new Date());
  const exp = n => dateKey(addDays(today, n));
  const names = ['Laura Gómez', 'Carlos Ruiz', 'Ana Martín', 'Javier López', 'Lucía Sánchez', 'Pablo Díaz', 'Elena Torres',
    'Sergio Navarro', 'Marina Gil', 'David Romero', 'Sara Molina', 'Raúl Castro', 'Irene Ortega', 'Hugo Delgado'];
  const users = [
    { id: 'admin', name: 'Administrador', email: 'admin@centro.com', phone: '', role: 'admin', active: true, blocked: false, blockedReason: '', weeklyLimit: null, planId: null, credits: 0, planExpires: null, createdAt: exp(-200) },
  ];
  names.forEach((n, i) => {
    const plan = i === 13 ? plans[2] : i >= 11 ? plans[0] : plans[1];
    const email = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' ')[0] + '@demo.com';
    users.push({
      id: 'u' + i, name: n, email, phone: '6' + String(10000000 + i * 7654321).slice(0, 8), role: 'client', active: true,
      blocked: i === 7, blockedReason: i === 7 ? 'Cuota de este mes pendiente de pago' : '', weeklyLimit: null, weekExtras: {},
      planId: plan.id, credits: plan.credits,
      paymentDue: i === 4 || i === 9, paymentMonth: i === 4 || i === 9 ? monthKey() : null, paymentAnswer: i === 9 ? 'leave' : null,
      planExpires: null, createdAt: exp(-30 - i * 5),
      // datos de ejemplo para «En la app»: unos entraron solos (QR), otros tras la invitación, otros invitados sin entrar
      authId: [0, 1, 2, 5, 6, 9].includes(i) ? 'demo-' + i : null,
      invitedAt: [5, 6, 3, 10, 12].includes(i) ? addDays(today, -6 + i % 3).toISOString() : null,
      claimedAt: [0, 1, 2, 5, 6, 9].includes(i) ? addDays(today, -i % 5).toISOString() : null,
    });
  });

  db = {
    version: 2,
    settings: {
      centerName: 'Onlysport Center',
      brand: { logo: null, primary: '#0E0E0D', theme: 'light', subtitle: 'Center' },
      cancelHours: 2,          // horas mínimas para cancelar con devolución
      publishMode: 'rolling',  // 'rolling' = X días por delante | 'weekly' = se publica la semana siguiente un día y hora fijos
      bookWindowDays: 14,      // modo rolling: días visibles/reservables por delante (como en Bookyway: 2 semanas)
      publishWeekday: 0,       // modo weekly: día en que se publica la semana siguiente (0 = domingo)
      publishTime: '20:00',    // modo weekly: hora de publicación
      weeklyLimit: 0,          // solo bonos por nº de clases: máximo por semana (0 = sin límite)
      onePerDay: true,         // como máximo una clase al día por cliente
      reminderHours: 3,
      waitlistEnabled: true,
      waitlistMax: 5,
      emailOnPromote: true,    // correo al entrar desde la lista de espera
    },
    plans, classTypes, schedule, users,
    sessions: [], bookings: [], emails: [],
    prospects: [
      { id: uid(), name: 'Rocío', lastName: 'Fernández Luque', phone: '611 223 344', email: 'rocio@demo.com', note: 'Prefiere tardes', createdAt: addDays(new Date(), -6).toISOString() },
      { id: uid(), name: 'Antonio', lastName: 'Jiménez', phone: '622 334 455', email: '', note: '', createdAt: addDays(new Date(), -2).toISOString() },
    ],
    announcements: [
      { id: uid(), title: '¡Bienvenid@s a la nueva app de Onlysport!', body: 'Tu turno ya está reservado cada semana. Si un día no puedes venir, quítate de la clase para dejar el hueco libre, y si quieres, cámbiate a otro turno con plazas o apúntate a su lista de espera.', date: new Date().toISOString(), pinned: true },
      { id: uid(), title: 'Ejemplo · Horario de Navidad', body: 'Así se verá un aviso del centro. Los escribes desde la pestaña Tablón de tu panel y a todos les llega una notificación.', date: addDays(new Date(), -1).toISOString(), pinned: false },
    ],
    notifications: [],
  };
  // Grupos fijos de ejemplo
  const join = (uidx, days, time) => days.forEach(w => schedule.find(x => x.weekday === w && x.time === time).members.push('u' + uidx));
  [0, 1, 2, 3, 4, 5, 6, 8, 9, 10].forEach(i => join(i, [1, 2, 4], '19:30'));  // turno L-M-J 19:30 (10 de 20)
  join(7, [1, 3, 5], '18:30');                                               // cliente bloqueado
  [11, 12].forEach(i => join(i, [2, 4], '18:30'));                           // 2 días: M-J 18:30
  ensureSessions();
  return db;
}

// ---------- Generación de sesiones a partir del horario semanal ----------
// ¿Está el turno activo esa fecha? (temporada desde / hasta)
const slotInSeason = (t, key) => (!t.startDate || key >= t.startDate) && (!t.endDate || key <= t.endDate);
function ensureSessions() {
  const today = startOfDay(new Date());
  const horizon = Math.max(db.settings.bookWindowDays, 14, ...db.schedule.map(t => Number(t.visibleDays) || 0)) + 7;
  const existing = new Set(db.sessions.filter(s => s.templateId).map(s => s.templateId + '|' + s.date));
  let added = false;
  for (let d = 0; d <= horizon; d++) {
    const date = addDays(today, d);
    const key = dateKey(date);
    const wd = date.getDay();
    db.schedule.filter(t => t.weekday === wd && slotInSeason(t, key)).forEach(t => {
      if (existing.has(t.id + '|' + key)) return;
      const ct = getClassType(t.classTypeId);
      if (!ct) return;
      const s = { id: uid(), templateId: t.id, classTypeId: ct.id, date: key, time: t.time, duration: ct.duration, capacity: slotCapacity(t), coach: ct.coach, cancelled: false, hidden: false };
      db.sessions.push(s);
      (t.members || []).forEach(m => groupBook(m, s));
      added = true;
    });
  }
  if (added) saveDB();
}

// ---------- Grupos fijos ----------
// Reserva automática de un miembro del grupo en una sesión (si no tiene ya ningún registro en ella:
// si se quitó de esa clase concreta, no se le vuelve a apuntar)
function groupBook(userId, s) {
  const u = getUser(userId);
  if (!u || !u.active || !planStatus(u).ok) return false;
  if (sessionStart(s) <= new Date() || s.cancelled) return false;
  // las reservas quitadas por un bloqueo o al salir del grupo no impiden volver a reservar
  // (pero si el cliente se quitó él mismo de ese día, se respeta)
  if (db.bookings.some(b => b.userId === userId && b.sessionId === s.id && !b.blockRemoved && !b.groupRemoved)) return false;
  spendCredit(u);
  db.bookings.push({ id: uid(), sessionId: s.id, userId, status: 'booked', source: 'group', createdAt: new Date(0).toISOString(), reminded: false });
  return true;
}
const getSlot = id => db.schedule.find(t => t.id === id);
// Color del turno: el suyo propio o, si no tiene, el del tipo de clase
const TURN_COLORS = ['#2F5D8A', '#C0392B', '#6B7A2E', '#E07B39', '#6D4C9F', '#2A9D8F', '#9A4B2E', '#D4A017', '#C2185B', '#455A64', '#1F8F4E', '#5D4037'];
const slotColor = t => (t && t.color) || getClassType(t?.classTypeId)?.color || '#2F5D8A';
const sessionColor = s => { const t = s.templateId && db.schedule.find(x => x.id === s.templateId); return t ? slotColor(t) : (getClassType(s.classTypeId)?.color || '#2F5D8A'); };
// Pone el color a todos los días del mismo turno (misma hora y tipo de clase)
function setTurnColor(slotId, color, allDays = true) {
  const t = getSlot(slotId);
  (allDays ? db.schedule.filter(x => x.time === t.time && x.classTypeId === t.classTypeId) : [t]).forEach(x => x.color = color || null);
  saveDB();
}
// Un color distinto para cada hora de turno
function autoTurnColors() {
  const times = [...new Set(db.schedule.map(t => t.time))].sort();
  db.schedule.forEach(t => t.color = TURN_COLORS[times.indexOf(t.time) % TURN_COLORS.length]);
  saveDB();
}
// Plazas del turno: las suyas propias o, si no tiene, las del tipo de clase
const slotCapacity = t => (t.capacity ?? null) !== null && t.capacity !== '' ? Number(t.capacity) : (getClassType(t.classTypeId)?.capacity ?? 20);
function setSlotCapacity(slotId, cap) {
  const t = getSlot(slotId);
  t.capacity = cap;
  const n = slotCapacity(t);
  db.sessions.filter(s => s.templateId === slotId && !s.cancelled && sessionStart(s) > new Date()).forEach(s => {
    s.capacity = n;
    promoteWaitlist(s.id);
  });
  saveDB();
}
const slotLabel = t => `${DOW_LONG[t.weekday]} ${t.time} · ${getClassType(t.classTypeId)?.name}`;
const groupsOf = userId => db.schedule.filter(t => (t.members || []).includes(userId)).sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.time.localeCompare(b.time));
function addGroupMember(slotId, userId, { email = true, app = true } = {}) {
  if (db.settings.silentAdminAdd) email = app = false;   // «No avisar cuando apunto yo»
  const t = getSlot(slotId), u = getUser(userId);
  if (!t.members.includes(userId)) t.members.push(userId);
  if (t.private && !(t.allowed || []).includes(userId)) t.allowed = [...(t.allowed || []), userId];   // en un turno privado, quien es fijo también tiene permiso
  let n = 0;
  db.sessions.filter(s => s.templateId === slotId).forEach(s => { if (groupBook(userId, s)) n++; });
  const txt = `El centro te ha apuntado al grupo fijo de ${slotLabel(t)}. Tendrás plaza reservada cada semana; si algún día no puedes venir, quítate desde la app.`;
  if (app) notify(userId, '📅 ' + txt, 'success');
  if (email) sendEmail(userId, 'Te hemos apuntado a un grupo', `Hola ${u.name.split(' ')[0]},\n\n${txt}\n\n${db.settings.centerName}`);
  saveDB();
  return n;
}
// Turno privado: dar o quitar permiso a una persona (ve el turno y se apunta ella misma)
function allowInSlot(slotId, userId, { email = true, app = true, label = null } = {}) {
  if (db.settings.silentAdminAdd) email = app = false;
  const t = getSlot(slotId), u = getUser(userId);
  if (!t || !u) return false;
  t.allowed = t.allowed || [];
  if (t.allowed.includes(userId)) return false;
  t.allowed.push(userId);
  const txt = `Tienes acceso al turno especial de ${label || slotLabel(t)}. Lo verás en «Reservar» y podrás apuntarte o quitarte cuando quieras.`;
  if (app) notify(userId, '🔒 ' + txt, 'success');
  if (email) sendEmail(userId, 'Tienes acceso a un turno especial', `Hola ${u.name.split(' ')[0]},\n\n${txt}\n\n${db.settings.centerName}`);
  saveDB();
  return true;
}
// Quitar el permiso: sale del grupo fijo y de sus próximas reservas en ese turno
function disallowInSlot(slotId, userId) {
  const t = getSlot(slotId); if (!t) return 0;
  t.allowed = (t.allowed || []).filter(x => x !== userId);
  t.members = (t.members || []).filter(x => x !== userId);
  let n = 0; const touched = new Set();
  db.bookings.filter(b => b.userId === userId && ['booked', 'waitlist'].includes(b.status)).forEach(b => {
    const s = getSession(b.sessionId);
    if (!s || s.templateId !== slotId || sessionStart(s) <= new Date()) return;
    if (b.status === 'booked') refundCredit(getUser(userId));
    b.status = 'cancelled'; b.groupRemoved = true; n++; touched.add(s.id);
  });
  touched.forEach(sid => promoteWaitlist(sid));
  saveDB();
  return n;
}
// Vuelve a reservar los grupos de un cliente (p. ej. al desbloquearlo o renovar su cuota)
function syncGroups(userId) {
  let n = 0;
  groupsOf(userId).forEach(t => db.sessions.filter(s => s.templateId === t.id).forEach(s => { if (groupBook(userId, s)) n++; }));
  return n;
}
function removeGroupMember(slotId, userId, { removeFuture = true, email = false, app = true } = {}) {
  const t = getSlot(slotId), u = getUser(userId);
  t.members = t.members.filter(m => m !== userId);
  let n = 0;
  if (removeFuture) {
    db.bookings.filter(b => b.userId === userId && b.status === 'booked' && b.source === 'group').forEach(b => {
      const s = getSession(b.sessionId);
      if (s && s.templateId === slotId && sessionStart(s) > new Date()) { refundCredit(u); b.status = 'cancelled'; b.groupRemoved = true; promoteWaitlist(s.id); n++; }
    });
  }
  const txt = `Ya no formas parte del grupo fijo de ${slotLabel(t)}.`;
  if (app) notify(userId, txt, 'info');
  if (email) sendEmail(userId, 'Cambio en tu grupo', `Hola ${u.name.split(' ')[0]},\n\n${txt}\n\n${db.settings.centerName}`);
  saveDB();
  return n;
}

// ---------- Publicación (hasta cuándo ven los clientes las clases) ----------
function visibleUntil(now = new Date()) {
  const s = db.settings;
  if (s.publishMode === 'weekly') {
    const ws = weekStart(now);
    const [h, m] = s.publishTime.split(':').map(Number);
    const pub = addDays(ws, (s.publishWeekday + 6) % 7); pub.setHours(h, m, 0, 0);
    return addDays(ws, now >= pub ? 14 : 7);   // exclusivo
  }
  return addDays(startOfDay(now), s.bookWindowDays + 1);
}
function publishDescription() {
  const s = db.settings;
  if (s.publishMode === 'weekly') return `Las clases de la semana siguiente se publican cada ${DOW_LONG[s.publishWeekday].toLowerCase()} a las ${s.publishTime}.`;
  return `Puedes ver y reservar clases con hasta ${s.bookWindowDays} días de antelación.`;
}
function isHidden(s) { return s.hidden || getClassType(s.classTypeId)?.hidden; }
// Hasta cuándo ven los socios esta clase: antelación propia del turno o la general de Ajustes
function sessionVisibleUntil(s) {
  const t = s.templateId && db.schedule.find(x => x.id === s.templateId);
  const vd = t && t.visibleDays !== null && t.visibleDays !== undefined && t.visibleDays !== '' ? Number(t.visibleDays) : null;
  return vd !== null ? addDays(startOfDay(new Date()), vd + 1) : visibleUntil();
}
function isVisibleToClients(s) { return !isHidden(s) && sessionStart(s) < sessionVisibleUntil(s); }
// Turnos privados: solo los ven y reservan las personas con permiso (y las fijas del grupo)
function slotOf(s) { return s && s.templateId ? db.schedule.find(x => x.id === s.templateId) : null; }
function isPrivate(s) { return !!slotOf(s)?.private; }
function slotAllows(t, userId) { return !t || !t.private || (t.allowed || []).includes(userId) || (t.members || []).includes(userId); }
function canSeeSession(userId, s) { const u = getUser(userId); return (u && u.role === 'admin') || slotAllows(slotOf(s), userId); }

// ---------- Consultas ----------
const getUser = id => db.users.find(u => u.id === id);
const getPlan = id => db.plans.find(p => p.id === id);
const getClassType = id => db.classTypes.find(c => c.id === id);
const getSession = id => db.sessions.find(s => s.id === id);
const getBooking = id => db.bookings.find(b => b.id === id);
const clients = () => db.users.filter(u => u.role === 'client');
const sessionsOn = key => db.sessions.filter(s => s.date === key).sort((a, b) => a.time.localeCompare(b.time));
const bookedIn = sid => db.bookings.filter(b => b.sessionId === sid && ['booked', 'attended', 'noshow'].includes(b.status));
const waitlistOf = sid => db.bookings.filter(b => b.sessionId === sid && b.status === 'waitlist').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
// «Congelar» (solo administrador): la persona sigue en la lista y ve su número como siempre, pero no entra
// sola cuando se libera plaza (entra el siguiente). No se le avisa de nada. Se guarda aparte (waitlistFreezes,
// una fila por reserva) para que el socio no reciba ningún cambio en su reserva.
const isFrozen = b => !!b && (db.waitlistFreezes || []).some(f => f.id === b.id);
// Los congelados no ocupan sitio en el máximo de la lista ni en el número de los demás
const activeWaitlistOf = sid => waitlistOf(sid).filter(b => !isFrozen(b));
// Con servidor, el cliente recibe su puesto ya calculado en b.waitPosition.
// Puesto: el congelado cuenta a todos los que se apuntaron antes que él (su número no se mueve porque
// entren los de detrás); los demás no cuentan a los congelados (la cola avanza normal para ellos).
const waitlistPosition = b => b.waitPosition ?? ((isFrozen(b) ? waitlistOf(b.sessionId) : activeWaitlistOf(b.sessionId)).findIndex(x => x.id === b.id) + 1);
function setFrozen(bookingId, on) {
  const b = getBooking(bookingId); if (!b || b.status !== 'waitlist') return;
  db.waitlistFreezes = (db.waitlistFreezes || []).filter(f => f.id !== bookingId);
  if (on) db.waitlistFreezes.push({ id: bookingId, createdAt: new Date().toISOString() });
  else promoteWaitlist(b.sessionId);   // al descongelar vuelve a su sitio; si hay plaza libre, entra ya
  saveDB();
}
const userBookingIn = (uid_, sid) => db.bookings.find(b => b.sessionId === sid && b.userId === uid_ && ['booked', 'waitlist', 'attended', 'noshow'].includes(b.status));
// (con servidor, el cliente no ve las reservas de otros: usa el recuento s.stats)
const freeSpots = s => Math.max(0, s.capacity - (s.stats ? s.stats.booked : bookedIn(s.id).length));

// Estado general de la tarifa (sin mirar una semana concreta)
function planStatus(u) {
  if (u.isPlaceholder) return { ok: true };   // comodín del centro: siempre puede ocupar plaza
  if (u.blocked) return { ok: false, blocked: true, msg: `Tu cuenta está bloqueada${u.blockedReason ? ': ' + u.blockedReason : ''}. Habla con el centro.` };
  if (!u.planId || !getPlan(u.planId)) return { ok: false, msg: 'No tienes ninguna tarifa activa. Habla con el centro.' };
  if (!isWeekly(u) && u.credits !== null && u.credits <= 0) return { ok: false, msg: 'No te quedan clases en tu bono.' };
  return { ok: true };
}

// ---------- Tarifas semanales (2 / 3 días por semana) ----------
// Cada semana (lunes a domingo) el cliente tiene X clases. Lo que no use se pierde,
// salvo que el administrador le añada clases extra a una semana concreta.
const isWeekly = u => getPlan(u.planId)?.type === 'weekly';
const weekKeyOf = d => dateKey(weekStart(d));
const weekExtra = (u, d) => (u.weekExtras || {})[weekKeyOf(d)] || 0;
// Clases que cuentan en una semana: reservadas, asistidas, faltas y cancelaciones tardías.
// Las listas de espera NO cuentan: solo cuenta la clase en la que finalmente entra.
function weekCount(userId, refDate) {
  const ws = weekStart(refDate), we = addDays(ws, 7);
  return db.bookings.filter(b => b.userId === userId && ['booked', 'attended', 'noshow', 'late'].includes(b.status)).filter(b => {
    const s = getSession(b.sessionId); if (!s || s.cancelled) return false;
    const d = parseKey(s.date); return d >= ws && d < we;
  }).length;
}
// Límite semanal general (solo para bonos por número de clases)
const weeklyLimitFor = u => isWeekly(u) ? 0 : ((u.weeklyLimit ?? db.settings.weeklyLimit) || 0);
// Clases disponibles en la semana de la fecha d (tarifas semanales)
function weekAllowance(u, d) { return (getPlan(u.planId)?.perWeek || 0) + weekExtra(u, d); }
function weekLeft(u, d) { return Math.max(0, weekAllowance(u, d) - weekCount(u.id, d)); }

// ---------- Penalización por faltas ----------
// Socios con turno fijo: si la semana anterior tienen N o más «No vino» (marcados por el centro),
// esa semana no pueden cambiarse ni apuntarse a otras clases (sí quitarse y volver a las suyas).
// Cancelar tarde NO cuenta como falta. N = ajuste noshowPenalty (0 = desactivado, por defecto 3).
const penaltyLimit = () => { const n = db.settings.noshowPenalty; return n === undefined || n === null ? 3 : Number(n) || 0; };
const hasFixedTurn = userId => db.schedule.some(t => (t.members || []).includes(userId));
const waiverKey = d => 'perdon:' + weekKeyOf(d);
function noshowsInWeek(userId, d) {
  const ws = weekStart(d), we = addDays(ws, 7);
  return db.bookings.filter(b => b.userId === userId && b.status === 'noshow').filter(b => {
    const s = getSession(b.sessionId); if (!s || s.cancelled) return false;
    const x = parseKey(s.date); return x >= ws && x < we;
  }).length;
}
// ¿Está penalizado en la semana de la fecha d? Devuelve el nº de faltas de la semana anterior o 0.
function penaltyFor(u, d) {
  const lim = penaltyLimit();
  if (!u || !lim || u.isPlaceholder || !hasFixedTurn(u.id)) return 0;
  if ((u.weekExtras || {})[waiverKey(d)]) return 0;
  const n = noshowsInWeek(u.id, addDays(weekStart(d), -7));
  return n >= lim ? n : 0;
}
const penaltyMsg = (n, d) => `Esta semana no puedes cambiarte ni apuntarte a otras clases: tuviste ${n} faltas sin avisar la semana del ${fmtDateShort(weekKeyOf(addDays(weekStart(d), -7)))}. Tus clases fijas siguen reservadas.`;
// La clase es de uno de sus turnos fijos (siempre puede volver a la suya)
const isOwnTurnSession = (userId, s) => !!(s.templateId && (getSlot(s.templateId)?.members || []).includes(userId));
function waivePenalty(userId, d, on = true) {
  const u = getUser(userId); u.weekExtras = u.weekExtras || {};
  if (on) u.weekExtras[waiverKey(d)] = 1; else delete u.weekExtras[waiverKey(d)];
  saveDB();
}

// ¿Puede este cliente gastar una clase en esta sesión concreta?
function canUseFor(u, s) {
  if (u.isPlaceholder) return { ok: true };   // comodín: sin límites semanales ni de un día
  const ps = planStatus(u);
  if (!ps.ok) return ps;
  const d = parseKey(s.date);
  const pen = isOwnTurnSession(u.id, s) ? 0 : penaltyFor(u, d);
  if (pen) return { ok: false, msg: penaltyMsg(pen, d), penalty: true };
  if (isWeekly(u)) {
    if (weekLeft(u, d) <= 0) return { ok: false, msg: `Ya tienes tus ${weekAllowance(u, d)} clases de la semana del ${fmtDateShort(weekKeyOf(d))}. Si quieres cambiarte, quítate primero de otra clase de esa semana.` };
  } else {
    const lim = weeklyLimitFor(u);
    if (lim && weekCount(u.id, d) >= lim) return { ok: false, msg: `Has llegado a tu límite de ${lim} ${lim === 1 ? 'clase' : 'clases'} esa semana.` };
  }
  if (db.settings.onePerDay && db.bookings.some(b => b.userId === u.id && ['booked', 'attended', 'noshow'].includes(b.status) && getSession(b.sessionId)?.date === s.date && b.sessionId !== s.id && !getSession(b.sessionId).cancelled))
    return { ok: false, msg: 'Ya tienes una clase ese día (máximo una clase al día).' };
  return { ok: true };
}

// Tras entrar en una clase: quita al cliente de las listas de espera en las que ya no podría entrar
// (porque ha gastado sus clases de esa semana, ya tiene clase ese día, o se le acabó el bono).
function cleanupWaitlists(u, enteredSession) {
  const now = new Date(), removed = [];
  db.bookings.filter(b => b.userId === u.id && b.status === 'waitlist').forEach(b => {
    const s = getSession(b.sessionId);
    if (!s || sessionStart(s) <= now) return;
    if (!canUseFor(u, s).ok) { b.status = 'cancelled'; removed.push(s); }
  });
  if (removed.length) {
    notify(u.id, `Como ya has entrado en ${classLabel(enteredSession)}, te hemos quitado de la lista de espera de: ${removed.map(classLabel).join('; ')}.`, 'info');
  }
  return removed;
}

// Añadir/quitar clases extra a una semana concreta
function addWeekExtra(userId, d, delta) {
  const u = getUser(userId), k = weekKeyOf(d);
  u.weekExtras = u.weekExtras || {};
  u.weekExtras[k] = (u.weekExtras[k] || 0) + delta;
  if (!u.weekExtras[k]) delete u.weekExtras[k];
  if (delta > 0) promoteMemberWaitlists(userId);
  saveDB();
}
// Pasar las clases no usadas de una semana a la siguiente
function carryOverWeek(userId, d, { email = false, app = true } = {}) {
  const u = getUser(userId);
  const n = weekLeft(u, d);
  if (!n) return 0;
  const next = addDays(weekStart(d), 7);
  addWeekExtra(userId, next, n);
  // se restan de la semana de origen para que no se puedan usar ni pasar dos veces
  const k = weekKeyOf(d);
  u.weekExtras[k] = (u.weekExtras[k] || 0) - n;
  if (!u.weekExtras[k]) delete u.weekExtras[k];
  const txt = `Se te ${n === 1 ? 'ha pasado 1 clase' : `han pasado ${n} clases`} sin usar a la semana del ${fmtDateShort(dateKey(next))}.`;
  if (app) notify(userId, '➕ ' + txt, 'success');
  if (email) sendEmail(userId, 'Clases pasadas a la semana siguiente', `Hola ${u.name.split(' ')[0]},\n\n${txt}\n\n${db.settings.centerName}`);
  saveDB();
  return n;
}

// ---------- Notificaciones y correo ----------
// Modo «No avisar a nadie»: mientras está activo no se manda ningún aviso ni correo a los socios
// (salvo lo que el administrador envía a propósito, como la invitación a la app). El servidor hace lo mismo.
const quietMode = () => !!db.settings.quietMode;
function notify(userId, text, type = 'info') {
  if (quietMode()) return;
  if (getUser(userId)?.isPlaceholder) return;   // los comodines no tienen app
  db.notifications.push({ id: uid(), userId, text, type, date: new Date().toISOString(), read: false });
}
// El cliente borra sus notificaciones (con servidor lo sustituye remote.js)
function deleteReadNotifications(userId) { db.notifications = db.notifications.filter(n => !(n.userId === userId && n.read)); saveDB(); }
function deleteNotification(id) { db.notifications = db.notifications.filter(n => n.id !== id); saveDB(); }
function notificationsFor(userId) {
  return db.notifications.filter(n => n.userId === userId).sort((a, b) => b.date.localeCompare(a.date));
}
// Prototipo: el correo se guarda en una bandeja simulada. Con servidor real se enviará de verdad.
function sendEmail(userId, subject, body, { force = false } = {}) {
  if (quietMode() && !force) return;
  const u = getUser(userId);
  if (!u || u.isPlaceholder || !u.email) return;   // sin correo (comodines)
  db.emails.push({ id: uid(), userId, to: u.email, subject, body, date: new Date().toISOString() });
}
// Invitación a la app por correo (desde el panel)
const appUrl = () => (db.settings.appUrl || 'https://reservas.onlysportcenter.es').replace(/\/+$/, '');
function inviteText(u) {
  const name = db.settings.centerName || 'Onlysport Center';
  return `Hola ${String(u.name || '').split(' ')[0]},\n\nYa puedes reservar tus clases de ${name} desde el móvil con nuestra app:\n\n${appUrl()}\n\n`
    + `CÓMO ENTRAR\n1. Abre el enlace.\n2. Escribe este correo: ${u.email}\n3. Te llegará un código de 6 cifras: escríbelo y ya estás dentro. No hace falta contraseña y la app se acuerda de ti.\n\n`
    + `CÓMO TENERLA COMO UNA APP\n· iPhone: ábrela con Safari, pulsa el botón Compartir (el cuadrado con la flecha) y «Añadir a pantalla de inicio».\n· Android: ábrela con Chrome, pulsa el menú ⋮ y «Instalar aplicación» (o «Añadir a pantalla de inicio»).\n\n`
    + `Desde la app puedes ver tus clases, quitarte si vas a faltar, cambiarte de clase y apuntarte a la lista de espera.\n\n¡Nos vemos en el centro!\n${name}`;
}
function inviteUser(userId) {
  const u = getUser(userId);
  if (!u || u.isPlaceholder || !u.email || u.role !== 'client') return false;
  sendEmail(userId, `Tu app de reservas de ${db.settings.centerName || 'Onlysport Center'}`, inviteText(u), { force: true });   // la invitación la mandas tú a propósito
  u.invitedAt = new Date().toISOString();
  return true;
}
function generateReminders(userId) {
  const now = new Date();
  const limit = now.getTime() + db.settings.reminderHours * 3600000;
  let changed = false;
  db.bookings.filter(b => b.userId === userId && b.status === 'booked' && !b.reminded).forEach(b => {
    const s = getSession(b.sessionId);
    if (!s || s.cancelled) return;
    const st = sessionStart(s).getTime();
    if (st > now.getTime() && st <= limit) {
      b.reminded = true; changed = true;
      notify(userId, `⏰ Recordatorio: tienes ${getClassType(s.classTypeId).name} hoy a las ${s.time}.`, 'reminder');
    }
  });
  if (changed) saveDB();
}
const classLabel = s => `${getClassType(s.classTypeId).name} · ${fmtDateShort(s.date)} a las ${s.time}`;

// ---------- Créditos ----------
// (en tarifas semanales el consumo se calcula a partir de las reservas de la semana)
const spendCredit = u => { if (!isWeekly(u) && u.credits !== null) u.credits = Math.max(0, u.credits - 1); };
const refundCredit = u => { if (!isWeekly(u) && u.credits !== null) u.credits += 1; };

// ---------- Reservar (cliente) ----------
function book(userId, sessionId) {
  const u = getUser(userId), s = getSession(sessionId);
  if (!u || !s) return { ok: false, msg: 'Datos no válidos' };
  const pz = pauseMsg(u);
  if (pz) return { ok: false, paused: true, msg: pz };
  const ps = planStatus(u);
  if (ps.blocked) return ps;
  const lock = payLockMsg(u);
  if (lock) return { ok: false, payLock: true, msg: lock };
  if (userBookingIn(userId, sessionId)) return { ok: false, msg: 'Ya estás apuntad@ a esta clase.' };
  if (!canSeeSession(userId, s)) return { ok: false, msg: 'Esta clase es solo para un grupo concreto.' };
  if (s.cancelled) return { ok: false, msg: 'Esta clase ha sido cancelada.' };
  if (!isVisibleToClients(s)) return { ok: false, msg: 'Esta clase todavía no está disponible.' };
  if (sessionStart(s) <= new Date()) return { ok: false, msg: 'Esta clase ya ha empezado.' };
  const pen = isOwnTurnSession(userId, s) ? 0 : penaltyFor(u, parseKey(s.date));
  if (pen) return { ok: false, msg: penaltyMsg(pen, parseKey(s.date)) };
  const cu = canUseFor(u, s);
  // Lista de espera: clase completa, o el cliente ya tiene sus clases (semana completa / clase ese día).
  // En el segundo caso no gasta clase ni entra hasta que se quite de una de las suyas.
  if (freeSpots(s) <= 0 || !cu.ok) {
    if (!db.settings.waitlistEnabled) return cu.ok ? { ok: false, msg: 'La clase está completa.' } : cu;
    if (activeWaitlistOf(s.id).length >= db.settings.waitlistMax) return { ok: false, msg: 'La lista de espera está completa.' };
    const b = { id: uid(), sessionId, userId, status: 'waitlist', createdAt: new Date().toISOString(), reminded: false };
    db.bookings.push(b);
    saveDB();
    return { ok: true, waitlist: true, msg: !cu.ok
      ? `Te hemos apuntado a la lista de espera (vas el nº ${waitlistPosition(b)}). Como ya tienes tus clases, entrarás en cuanto te quites de otra ${/ese día/.test(cu.msg) ? 'de ese día' : 'de esa semana'}.`
      : `Clase completa: estás el nº ${waitlistPosition(b)} en la lista de espera. Si se libera una plaza entrarás automáticamente y te avisaremos.` };
  }
  spendCredit(u);
  db.bookings.push({ id: uid(), sessionId, userId, status: 'booked', createdAt: new Date().toISOString(), reminded: false });
  const removed = cleanupWaitlists(u, s);
  saveDB();
  return { ok: true, msg: `¡Reserva confirmada! ${classLabel(s)}${removed.length ? ` · Te hemos quitado de ${removed.length} lista(s) de espera.` : ''}` };
}

// ---------- Apuntar desde administración (una o varias clases) ----------
// whenFull: 'force' (apuntar aunque supere el aforo) | 'waitlist' (poner en lista de espera)
// mode: 'auto' (plaza si hay, si no según whenFull) | 'waitlist' (siempre a lista de espera)
function adminAddToSessions(userId, sessionIds, { whenFull = 'waitlist', mode = 'auto', email = true, app = true } = {}) {
  if (db.settings.silentAdminAdd) email = app = false;   // «No avisar cuando apunto yo»
  const u = getUser(userId);
  const res = { booked: [], waitlist: [], skipped: [] };
  sessionIds.map(getSession).filter(Boolean).sort((a, b) => sessionStart(a) - sessionStart(b)).forEach(s => {
    if (userBookingIn(userId, s.id)) return res.skipped.push(s);
    const tp = slotOf(s); if (tp && tp.private && !slotAllows(tp, userId)) tp.allowed = [...(tp.allowed || []), userId];   // si le apunto yo a un turno privado, le doy permiso
    const full = freeSpots(s) <= 0;
    if (mode === 'waitlist' || (full && whenFull === 'waitlist')) {
      db.bookings.push({ id: uid(), sessionId: s.id, userId, status: 'waitlist', createdAt: new Date().toISOString(), reminded: false });
      res.waitlist.push(s);
      if (freeSpots(s) > 0) promoteWaitlist(s.id);   // si hay hueco y ya puede, entra directamente
    } else {
      if (planStatus(u).ok) spendCredit(u);
      db.bookings.push({ id: uid(), sessionId: s.id, userId, status: 'booked', createdAt: new Date().toISOString(), reminded: false });
      res.booked.push(s);
      cleanupWaitlists(u, s);
    }
  });
  const lines = [];
  res.booked.forEach(s => lines.push(`✅ ${classLabel(s)}`));
  res.waitlist.forEach(s => lines.push(`⏳ ${classLabel(s)} (lista de espera, nº ${waitlistPosition(userBookingIn(userId, s.id))})`));
  if (lines.length) {
    if (app) notify(userId, `El centro te ha apuntado a:\n${lines.join('\n')}`, 'success');
    if (email) sendEmail(userId, lines.length > 1 ? `Te hemos apuntado a ${lines.length} clases` : 'Te hemos apuntado a una clase',
      `Hola ${u.name.split(' ')[0]},\n\nEl centro te ha apuntado a:\n${lines.join('\n')}\n\nPuedes ver tus clases en la app.\n\n${db.settings.centerName}`);
  }
  saveDB();
  return res;
}

// ---------- Cancelar ----------
function isLateCancel(s) { return sessionStart(s).getTime() - Date.now() < db.settings.cancelHours * 3600000; }
function cancelBooking(bookingId) {
  const b = getBooking(bookingId);
  if (!b) return { ok: false, msg: 'Reserva no encontrada' };
  const s = getSession(b.sessionId), u = getUser(b.userId);
  const pz = pauseMsg(u);
  if (pz) return { ok: false, paused: true, msg: pz };
  if (b.status === 'waitlist') { b.status = 'cancelled'; saveDB(); return { ok: true, msg: 'Has salido de la lista de espera.' }; }
  if (sessionStart(s) <= new Date()) return { ok: false, msg: 'No se puede cancelar una clase que ya ha empezado.' };
  const late = isLateCancel(s);
  // Fuera de plazo: la clase cuenta como gastada (estado 'late')
  b.status = late ? 'late' : 'cancelled';
  let msg = isWeekly(u) ? 'Reserva cancelada. Recuperas la clase para esa semana.' : 'Reserva cancelada. Se te ha devuelto la clase al bono.';
  if (!late) refundCredit(u);
  else msg = `Reserva cancelada fuera de plazo (menos de ${db.settings.cancelHours} h): la clase cuenta como gastada.`;
  promoteWaitlist(s.id);
  promoteMemberWaitlists(u.id);   // si esperaba en otra clase, ahora quizá ya puede entrar
  saveDB();
  return { ok: true, msg };
}
// Quitar a un cliente desde administración (siempre devuelve la clase)
function adminRemoveBooking(bookingId, { email = false, app = true } = {}) {
  const b = getBooking(bookingId); if (!b) return;
  const s = getSession(b.sessionId), u = getUser(b.userId);
  const wasWait = b.status === 'waitlist';
  if (!wasWait && b.status === 'booked') refundCredit(u);
  b.status = 'cancelled';
  const txt = wasWait ? `El centro te ha quitado de la lista de espera de ${classLabel(s)}.` : `El centro ha anulado tu reserva de ${classLabel(s)}. Se te ha devuelto la clase.`;
  if (app) notify(u.id, txt, 'warn');
  if (email) sendEmail(u.id, 'Cambio en tu reserva', `Hola ${u.name.split(' ')[0]},\n\n${txt}\n\n${db.settings.centerName}`);
  if (!wasWait) { promoteWaitlist(s.id); promoteMemberWaitlists(u.id); }
  saveDB();
}

// Cuando se libera una plaza, entra automáticamente el primero de la lista de espera (por orden)
function promoteWaitlist(sessionId) {
  const s = getSession(sessionId);
  if (!s || s.cancelled || sessionStart(s) <= new Date()) return;
  // entra el primero de la lista que PUEDA entrar; quien aún no puede sigue esperando
  for (const b of waitlistOf(sessionId)) {
    if (freeSpots(s) <= 0) break;
    if (b.status !== 'waitlist') continue;
    if (isFrozen(b)) continue;     // congelada por el centro: sigue en la lista sin entrar (entra el siguiente)
    const u = getUser(b.userId);
    if (payLockMsg(u)) continue;   // cuota pendiente con el bloqueo activo: se salta y sigue en la lista sin entrar
    const cu = canUseFor(u, s);
    if (cu.ok) {
      spendCredit(u);
      b.status = 'booked';
      const removed = cleanupWaitlists(u, s);
      const extra = removed.length ? `\n\nComo ya no te quedan clases libres para ello, te hemos quitado de la lista de espera de:\n${removed.map(classLabel).join('\n')}` : '';
      notify(u.id, `🎉 ¡Ya tienes plaza! Has pasado de la lista de espera a ${classLabel(s)}.`, 'success');
      if (db.settings.emailOnPromote) sendEmail(u.id, '¡Has entrado en la clase!', `Hola ${u.name.split(' ')[0]},\n\nSe ha liberado una plaza y has pasado de la lista de espera a la clase:\n${classLabel(s)}${extra}\n\nSi no puedes asistir, quítate desde la app.\n\n${db.settings.centerName}`);
    }
  }
}
// Cuando a un cliente se le libera una clase, se miran sus listas de espera por orden
function promoteMemberWaitlists(userId) {
  const now = new Date();
  db.bookings.filter(b => b.userId === userId && b.status === 'waitlist')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .forEach(b => { const s = getSession(b.sessionId); if (s && !s.cancelled && sessionStart(s) > now) promoteWaitlist(s.id); });
}

// ---------- Administración de sesiones ----------
function cancelSession(sessionId, reason = '', email = true, app = true) {
  const s = getSession(sessionId);
  s.cancelled = true;
  db.bookings.filter(b => b.sessionId === sessionId && ['booked', 'waitlist'].includes(b.status)).forEach(b => {
    if (b.status === 'booked') refundCredit(getUser(b.userId));
    b.cancelledFrom = b.status;   // para poder deshacerlo (p. ej. si se marcó festivo por error)
    b.status = 'cancelled';
    const txt = `❌ La clase ${classLabel(s)} ha sido cancelada${reason ? ': ' + reason : ''}. Se te ha devuelto la clase.`;
    if (app) notify(b.userId, txt, 'warn');
    if (email) sendEmail(b.userId, 'Clase cancelada', `Hola,\n\n${txt}\n\n${db.settings.centerName}`);
  });
  saveDB();
}
// Reactivar una clase cancelada: los que estaban apuntados vuelven a estarlo
function restoreSession(sessionId, { app = true } = {}) {
  const s = getSession(sessionId);
  s.cancelled = false;
  db.bookings.filter(b => b.sessionId === sessionId && b.status === 'cancelled' && b.cancelledFrom).forEach(b => {
    const u = getUser(b.userId); if (!u) return;
    if (b.cancelledFrom === 'booked') spendCredit(u);
    b.status = b.cancelledFrom; b.cancelledFrom = null;
    if (app) notify(b.userId, `✅ Al final la clase ${classLabel(s)} sí se hace: sigues apuntad@.`, 'success');
  });
  // y los del grupo fijo que aún no tenían reserva (p. ej. festivo marcado con meses de antelación)
  const t = s.templateId && getSlot(s.templateId);
  if (t) t.members.forEach(m => { if (getUser(m)) groupBook(m, s); });
  saveDB();
}
function toggleSessionHidden(sessionId) { const s = getSession(sessionId); s.hidden = !s.hidden; saveDB(); }
// Asistencia automática: una reserva de una clase ya terminada cuenta como «asistió»
// salvo que el centro marque «no vino».
function attendStatus(b) {
  if (b.status === 'booked') { const s = getSession(b.sessionId); if (s && !s.cancelled && sessionEnd(s) <= new Date()) return 'attended'; }
  return b.status;
}
function setAttendance(bookingId, status) { getBooking(bookingId).status = status; saveDB(); }
function updateSessionCapacity(sessionId, cap) { getSession(sessionId).capacity = cap; promoteWaitlist(sessionId); saveDB(); }

// ---------- Horario semanal ----------
function addScheduleSlot(weekday, time, classTypeId, capacity = null, { startDate = null, endDate = null, visibleDays = null, color = null, private: priv = false, allowed = [] } = {}) {
  const id = uid();
  db.schedule.push({ id, weekday, time, classTypeId, members: [], capacity, startDate, endDate, visibleDays, color, private: !!priv, allowed: [...allowed] });
  ensureSessions(); saveDB();
  return id;
}
// Cambiar temporada y antelación de un turno: quita las clases que quedan fuera y crea las que entran
function setSlotSeason(slotId, { startDate = null, endDate = null, visibleDays = null }, { ensure = true } = {}) {
  const t = getSlot(slotId);
  Object.assign(t, { startDate, endDate, visibleDays });
  const now = new Date();
  db.sessions.filter(s => s.templateId === slotId && sessionStart(s) > now && !slotInSeason(t, s.date)).forEach(s => {
    if (bookedIn(s.id).length || waitlistOf(s.id).length) cancelSession(s.id, 'fuera de la temporada del turno');
    else db.sessions = db.sessions.filter(x => x.id !== s.id);
  });
  saveDB();
  if (ensure) ensureSessions();
}
// Clases lejanas que aún no existen: se calculan a partir del horario (para el calendario del administrador)
function projectedSessions(key) {
  const d = parseKey(key);
  return db.schedule.filter(t => t.weekday === d.getDay() && slotInSeason(t, key) && getClassType(t.classTypeId))
    .filter(t => !db.sessions.some(s => s.templateId === t.id && s.date === key))
    .map(t => ({ projected: true, templateId: t.id, classTypeId: t.classTypeId, date: key, time: t.time, capacity: slotCapacity(t),
      duration: getClassType(t.classTypeId).duration, coach: getClassType(t.classTypeId).coach, members: t.members.length }));
}
// Crear ya una clase futura del horario (al abrirla desde el calendario) con sus reservas de grupo
function materializeSession(slotId, key) {
  const t = getSlot(slotId), ct = getClassType(t.classTypeId);
  const found = db.sessions.find(s => s.templateId === slotId && s.date === key);
  if (found) return found;
  const s = { id: uid(), templateId: t.id, classTypeId: ct.id, date: key, time: t.time, duration: ct.duration, capacity: slotCapacity(t), coach: ct.coach, cancelled: false, hidden: false };
  db.sessions.push(s);
  t.members.forEach(m => groupBook(m, s));
  saveDB();
  return s;
}
// Hasta dónde llega la temporada (para el calendario): la fecha de fin más lejana, o un año
function seasonEnd() {
  const ends = db.schedule.map(t => t.endDate).filter(Boolean).sort();
  const noEnd = db.schedule.some(t => !t.endDate);
  const yearAhead = dateKey(addDays(new Date(), 365));
  return noEnd || !ends.length ? yearAhead : ends[ends.length - 1];
}
// Temporada por defecto: hasta el 30 de junio que viene
function defaultSeasonEnd() {
  const d = new Date(); const y = d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear();
  return `${y}-06-30`;
}
function removeScheduleSlot(slotId, { email = true, app = true } = {}) {
  const now = new Date();
  db.sessions.filter(s => s.templateId === slotId && sessionStart(s) > now).forEach(s => {
    if (bookedIn(s.id).length || waitlistOf(s.id).length) cancelSession(s.id, 'cambio de horario', email, app);
    else db.sessions = db.sessions.filter(x => x.id !== s.id);
  });
  db.schedule = db.schedule.filter(t => t.id !== slotId);
  saveDB();
}
function addOneOffSession(date, time, classTypeId, hidden = false) {
  const ct = getClassType(classTypeId);
  db.sessions.push({ id: uid(), templateId: null, classTypeId, date, time, duration: ct.duration, capacity: ct.capacity, coach: ct.coach, cancelled: false, hidden });
  saveDB();
}
function saveClassType(data) {
  if (data.id) {
    const ct = getClassType(data.id);
    Object.assign(ct, data);
    db.sessions.filter(s => s.classTypeId === ct.id && sessionStart(s) > new Date()).forEach(s => {
      s.coach = ct.coach; s.duration = ct.duration;
      const t = s.templateId && getSlot(s.templateId);
      const hasOwn = t && t.capacity !== null && t.capacity !== undefined && t.capacity !== '';
      if (!hasOwn && bookedIn(s.id).length <= ct.capacity) s.capacity = ct.capacity;
      promoteWaitlist(s.id);
    });
  } else {
    db.classTypes.push({ ...data, id: uid() });
  }
  saveDB();
}
function deleteClassType(id) {
  db.schedule.filter(t => t.classTypeId === id).forEach(t => removeScheduleSlot(t.id));
  db.classTypes = db.classTypes.filter(c => c.id !== id);
  saveDB();
}

// ---------- Clientes y bonos ----------
function saveClient(data) {
  if (data.email && db.users.some(u => u.email && u.email.toLowerCase() === data.email.toLowerCase() && u.id !== data.id)) return { ok: false, msg: 'Ya existe un usuario con ese email.' };
  if (data.id) Object.assign(getUser(data.id), data);
  else db.users.push({ id: uid(), role: 'client', active: true, blocked: false, blockedReason: '', weeklyLimit: null, planId: null, credits: 0, planExpires: null, createdAt: dateKey(new Date()), ...data });
  saveDB();
  return { ok: true };
}
// Usuario comodín: ficha del centro sin correo ni tarifa, para que el administrador reserve plazas
const placeholders = () => db.users.filter(u => u.role === 'client' && u.isPlaceholder);
const realClients = () => db.users.filter(u => u.role === 'client' && !u.isPlaceholder);
function createPlaceholder(name) {
  const n = (name || '').trim() || `Plaza del centro ${placeholders().length + 1}`;
  const id = uid();
  db.users.push({ id, role: 'client', isPlaceholder: true, name: n, email: '', phone: '', active: true, blocked: false, blockedReason: '', weeklyLimit: null, planId: null, credits: null, planExpires: null, weekExtras: {}, createdAt: dateKey(new Date()) });
  saveDB();
  return id;
}
// Un comodín libre en esa clase (crea uno nuevo si todos están ya dentro)
function freePlaceholderFor(sessionId) {
  const p = placeholders().find(u => u.active && !userBookingIn(u.id, sessionId));
  return p ? p.id : createPlaceholder();
}
function blockUser(userId, reason, { cancelFuture = false, email = true } = {}) {
  const u = getUser(userId);
  u.blocked = true; u.blockedReason = reason;
  let n = 0;
  if (cancelFuture) {
    db.bookings.filter(b => b.userId === userId && ['booked', 'waitlist'].includes(b.status)).forEach(b => {
      const s = getSession(b.sessionId);
      if (s && sessionStart(s) > new Date()) { adminRemoveBooking(b.id, { app: false }); b.blockRemoved = true; n++; }
    });
  }
  const txt = `Tu cuenta ha sido bloqueada${reason ? ': ' + reason : ''}. No podrás reservar hasta que se regularice. Habla con el centro.`;
  notify(userId, '🔒 ' + txt, 'warn');
  if (email) sendEmail(userId, 'Cuenta bloqueada', `Hola ${u.name.split(' ')[0]},\n\n${txt}\n\n${db.settings.centerName}`);
  saveDB();
  return n;
}
function unblockUser(userId, email = true) {
  const u = getUser(userId);
  u.blocked = false; u.blockedReason = '';
  syncGroups(userId);
  promoteMemberWaitlists(userId);
  notify(userId, '🔓 Tu cuenta vuelve a estar activa. Ya puedes reservar.', 'success');
  if (email) sendEmail(userId, 'Cuenta desbloqueada', `Hola ${u.name.split(' ')[0]},\n\nTu cuenta vuelve a estar activa. Ya puedes reservar tus clases.\n\n${db.settings.centerName}`);
  saveDB();
}
// ---------- Cuota pendiente ----------
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const monthName = key => { const [y, m] = (key || monthKey()).split('-').map(Number); return MONTHS_LONG[m - 1]; };
function markPaymentDue(userId, { email = false, app = true } = {}) {
  const u = getUser(userId);
  u.paymentDue = true; u.paymentMonth = monthKey(); u.paymentAnswer = null; u.paymentAnsweredAt = null;
  const txt = `Tu cuota de ${monthName(u.paymentMonth)} está pendiente de pago. Entra en la app y dinos si sigues con nosotros.`;
  if (app) notify(userId, '💶 ' + txt, 'warn');
  if (email) sendEmail(userId, `Cuota de ${monthName(u.paymentMonth)} pendiente`, `Hola ${u.name.split(' ')[0]},\n\n${txt}\n\nSi ya la has pagado, ignora este mensaje.\n\n${db.settings.centerName}`);
  saveDB();
}
// Aviso de pago enviado a mano desde el panel: a quien aún no está marcado se le marca la cuota pendiente;
// a quien ya lo está se le recuerda sin borrar lo que haya respondido. En los dos casos le vuelve a salir
// la ventana al abrir la app (se fija en el aviso 💶 nuevo).
function sendPaymentReminder(userId, { email = false, app = true } = {}) {
  const u = getUser(userId);
  if (!u || u.isPlaceholder) return;
  if (!u.paymentDue) return markPaymentDue(userId, { email, app });
  const m = monthName(u.paymentMonth);
  const txt = `Recordatorio: todavía no nos consta el pago de tu cuota de ${m}. Si ya la has pagado, no hagas caso a este mensaje.`;
  if (app) notify(userId, '💶 ' + txt, 'warn');
  if (email) sendEmail(userId, `Cuota de ${m} pendiente`, `Hola ${u.name.split(' ')[0]},\n\n${txt}\n\n${db.settings.centerName}`);
  saveDB();
}
// Marcar como pagada la cuota del mes en curso (con los datos habituales si no se dan otros)
function markPaid(userId, data = {}) {
  recordPayment(userId, monthKey(), data);
}

// ---------- Pagos (cuotas mensuales) ----------
const PAY_METHODS = ['Efectivo', 'Bizum', 'Tarjeta', 'Transferencia'];
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const IVA_RATE = 0.21;
const withIva = (base, iva) => round2(iva ? base * (1 + IVA_RATE) : base);
// «Cuota + menú»: los socios con la app de menús pagan esto de más cada mes (Ajustes › menuPrice, 3 € por defecto)
const menuPrice = () => { const v = Number(db.settings?.menuPrice); return v > 0 ? v : 3; };
// Cuota habitual del socio: la suya propia o, si no tiene, el precio de su tarifa (+ el menú si lo tiene)
function feeOf(u) {
  const own = u.fee != null && u.fee !== '' ? Number(u.fee) : Number(getPlan(u.planId)?.price) || 0;
  const menu = !!u.menu;
  return { base: round2(own + (menu ? menuPrice() : 0)), iva: !!u.feeIva, menu };
}
const paymentOf = (userId, month) => db.payments.find(p => p.userId === userId && p.month === month);
const paymentsIn = month => db.payments.filter(p => p.month === month);
// Registra (o corrige) el pago de un mes. Si es el mes en curso o uno futuro, le quita el aviso de cuota pendiente.
function recordPayment(userId, month, { paidAt, method, base, iva, note, menu, status = 'paid', saveFee = false, noSave = false } = {}) {
  const u = getUser(userId), def = feeOf(u);
  const b = base == null || base === '' ? def.base : round2(base);
  const i = iva == null ? def.iva : !!iva;
  const m = menu == null ? def.menu : !!menu;   // ¿esta cuota incluye la app de menús?
  let p = paymentOf(userId, month);
  if (!p) { p = { id: uid(), userId, month, createdAt: new Date().toISOString() }; db.payments.push(p); }
  p.payerName = u.name;   // se guarda el nombre: el cobro se conserva aunque luego se borre al socio
  Object.assign(p, status === 'absent'
    ? { status: 'absent', paidAt: null, method: '', base: 0, iva: false, total: 0, note: note || '', menu: false }
    : { status: 'paid', paidAt: paidAt || dateKey(new Date()), method: method || p.method || 'Efectivo', base: b, iva: i, total: withIva(b, i), note: note ?? p.note ?? '', menu: m });
  // la cuota habitual se guarda sin el menú (el menú va aparte, en u.menu)
  if (saveFee && status !== 'absent') { u.fee = round2(b - (m ? menuPrice() : 0)); u.feeIva = i; }
  // lo que se marque al cobrar se queda para los meses siguientes (el «Cobrar» ya saldrá con o sin menú)
  if (menu != null && status !== 'absent') u.menu = m;
  if (month >= monthKey()) {
    if (u.paymentDue && (u.paymentMonth || monthKey()) <= month) {
      const wasLocked = !!payLockMsg(u);
      u.paymentDue = false; u.paymentAnswer = null; u.paymentAnsweredAt = null;
      if (wasLocked) promoteMemberWaitlists(userId);   // se desbloquea: puede entrar desde sus listas de espera
    }
    if ((u.paymentMonth || '') < month) u.paymentMonth = month;   // para que no se le vuelva a marcar ese mes
  }
  if (!noSave) saveDB();
  return p;
}
// Deshacer un pago. Si era del mes en curso, vuelve a quedar con la cuota pendiente (sin avisarle).
function undoPayment(paymentId) {
  const p = db.payments.find(x => x.id === paymentId); if (!p) return;
  db.payments = db.payments.filter(x => x.id !== paymentId);
  const u = getUser(p.userId);
  if (u && p.month === monthKey() && p.status === 'paid') { u.paymentDue = true; u.paymentMonth = p.month; u.paymentAnswer = null; u.paymentAnsweredAt = null; }
  saveDB();
}
// Socios que deberían pagar ese mes (activos, con tarifa o cuota, sin contar comodines)
const payersFor = month => realClients().filter(c => (c.active || paymentOf(c.id, month)) && (c.planId || c.fee != null || paymentOf(c.id, month)));
function monthSummary(month) {
  const ps = paymentsIn(month).filter(p => p.status === 'paid');
  const byMethod = {};
  ps.forEach(p => { byMethod[p.method] = round2((byMethod[p.method] || 0) + p.total); });
  const payers = payersFor(month);
  const absent = paymentsIn(month).filter(p => p.status === 'absent').length;
  const paidN = payers.filter(c => paymentOf(c.id, month)?.status === 'paid').length;
  const pending = payers.filter(c => !paymentOf(c.id, month));
  return {
    total: round2(ps.reduce((a, p) => a + p.total, 0)), base: round2(ps.reduce((a, p) => a + p.base, 0)),
    ivaTotal: round2(ps.reduce((a, p) => a + (p.total - p.base), 0)), byMethod, paidN, absent, pending,
    expected: round2(pending.reduce((a, c) => { const f = feeOf(c); return a + withIva(f.base, f.iva); }, 0)), payers: payers.length,
  };
}
const shiftMonth = (mk, n) => { const [y, m] = mk.split('-').map(Number); return monthKey(new Date(y, m - 1 + n, 1)); };
// El cliente responde: 'stay' (sigo) | 'leave' (me doy de baja). Con servidor lo sustituye remote.js.
function answerPayment(userId, answer) {
  const u = getUser(userId);
  if (!u.paymentDue) return { ok: false, msg: 'No tienes ninguna cuota pendiente.' };
  u.paymentAnswer = answer; u.paymentAnsweredAt = new Date().toISOString();
  saveDB();
  return { ok: true, msg: answer === 'stay' ? '¡Genial! Se lo hemos dicho al centro. Recuerda pagar la cuota.' : 'De acuerdo, se lo hemos dicho al centro. ¡Gracias por entrenar con nosotros!' };
}

// ---------- Lista de espera de clientes nuevos (solo administrador) ----------
function saveProspect(data) {
  if (data.id) Object.assign(db.prospects.find(p => p.id === data.id), data);
  else db.prospects.push({ ...data, id: uid(), createdAt: new Date().toISOString() });
  saveDB();
}
function deleteProspect(id) { db.prospects = db.prospects.filter(p => p.id !== id); saveDB(); }

function assignPlan(userId, planId) {
  const u = getUser(userId), p = getPlan(planId);
  u.planId = p.id;
  u.credits = p.type === 'weekly' ? null : p.credits;
  u.planExpires = null;   // la cuota es mensual: la tarifa no caduca
  syncGroups(userId);
  promoteMemberWaitlists(userId);
  notify(u.id, `✅ Tu tarifa ahora es: ${p.name}.`, 'success');
  saveDB();
}
function adjustCredits(userId, delta) { const u = getUser(userId); if (u.credits !== null) u.credits = Math.max(0, u.credits + delta); saveDB(); }
function savePlan(data) { if (data.id) Object.assign(getPlan(data.id), data); else db.plans.push({ ...data, id: uid() }); saveDB(); }
function deletePlan(id) { db.plans = db.plans.filter(p => p.id !== id); saveDB(); }

// ---------- Tablón ----------
function saveAnnouncement(data) {
  if (data.id) Object.assign(db.announcements.find(a => a.id === data.id), data);
  else {
    db.announcements.push({ ...data, id: uid(), date: new Date().toISOString() });
    clients().filter(c => c.active).forEach(c => notify(c.id, `📢 Nuevo anuncio: ${data.title}`, 'info'));
  }
  saveDB();
}
function deleteAnnouncement(id) { db.announcements = db.announcements.filter(a => a.id !== id); saveDB(); }

// ---------- Formato ----------
const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DOW_LONG = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function fmtDateShort(key) { const d = parseKey(key); return `${DOW[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; }
function fmtDateLong(key) { const d = parseKey(key); return `${DOW_LONG[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`; }
function fmtAgo(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 60000;
  if (diff < 1) return 'ahora';
  if (diff < 60) return `hace ${Math.floor(diff)} min`;
  if (diff < 1440) return `hace ${Math.floor(diff / 60)} h`;
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
// «Lunes y miércoles 20:30 · Funcional» para avisar de un turno de varios días
function slotsLabel(ts) {
  const ds = [...ts].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7)).map(x => DOW_LONG[x.weekday].toLowerCase());
  const days = ds.length > 1 ? ds.slice(0, -1).join(', ') + ' y ' + ds.at(-1) : ds[0];
  return `${days} ${ts[0].time} · ${getClassType(ts[0].classTypeId)?.name}`;
}
