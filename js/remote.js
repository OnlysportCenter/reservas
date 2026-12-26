// ============================================================
//  MODO SERVIDOR (Supabase)
//  Se activa solo si config.js tiene la dirección y la clave.
//  - Clientes: entran con un código de 6 cifras que les llega al email.
//  - Administrador: entra con email y contraseña.
//  - Las acciones de los clientes (reservar, quitarse, lista de espera) las
//    hace el servidor, que comprueba todas las reglas.
//  - Lo que cambia el administrador se guarda en el servidor automáticamente.
//  - Todo se actualiza en tiempo real en todos los móviles.
// ============================================================
(function () {
  const cfg = window.RESERVAS_CONFIG || {};
  window.SERVER = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
  if (!window.SERVER) {
    // La app real (con config.js relleno) NUNCA cae en el modo prueba: si no carga la conexión, avisa y reintenta
    if (cfg.supabaseUrl) {
      console.warn('No se pudo cargar Supabase: no se usa el modo prueba.');
      window.init = function () {
        document.getElementById('app').innerHTML = `<div class="login"><div class="card" style="text-align:center">
          <h2 style="margin-bottom:8px">No hemos podido cargar la app</h2>
          <p class="muted">Comprueba tu conexión a internet y vuelve a intentarlo.</p>
          <button class="btn primary block" data-a="reload-page">Reintentar</button></div></div>`;
      };
      window.render = window.init; window.renderLogin = window.init;
    }
    return;
  }

  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
  window.sb = sb;
  let role = null;          // 'admin' | 'client'
  let snapshot = {};        // última versión guardada en el servidor de cada fila (para saber qué ha cambiado)
  let settingsSnap = '';
  let queue = Promise.resolve();
  const enqueue = fn => (queue = queue.then(fn).catch(e => { console.error(e); toast('Error de conexión: ' + (e.message || e), 'err'); showSaveError(e); }));
  // Si un guardado falla, se avisa de forma fija: lo que se ve en pantalla puede no estar guardado
  function showSaveError(e) {
    if (role !== 'admin' || document.getElementById('save-error')) return;
    const el = document.createElement('div');
    el.id = 'save-error';
    el.className = 'save-error';
    el.innerHTML = `<div><b>⚠️ No se han podido guardar los últimos cambios.</b><div class="small">Recarga la página: verás lo que de verdad está guardado. (${esc(e.message || e)})</div></div>
      <button class="btn sm" data-a="reload-page">Recargar</button>`;
    document.body.appendChild(el);
  }

  // ---------- Columnas de cada tabla (y valor por defecto si falta) ----------
  const TODAY = () => dateKey(new Date());
  const NOW = () => new Date().toISOString();
  const TABLES = {
    plans: { db: 'plans', cols: { id: null, name: '', type: 'weekly', per_week: null, credits: null, duration_days: 30, price: 0 } },
    classTypes: { db: 'class_types', cols: { id: null, name: '', color: '#2F5D8A', coach: '', capacity: 20, duration: 60, description: '', hidden: false } },
    schedule: { db: 'schedule', cols: { id: null, weekday: 1, time: '09:00', class_type_id: null, members: [], capacity: null, start_date: null, end_date: null, visible_days: null, color: null, private: false, allowed: [] } },
    users: { db: 'members', cols: { id: null, auth_id: null, name: '', email: '', phone: '', role: 'client', active: true, blocked: false, blocked_reason: '', weekly_limit: null, week_extras: {}, plan_id: null, credits: null, plan_expires: null, email_invalid: false, imported: false, created_at: TODAY, payment_due: false, payment_month: null, payment_answer: null, payment_answered_at: null, is_placeholder: false, fee: null, fee_iva: false, import_source: '', invited_at: null } },
    payments: { db: 'payments', cols: { id: null, user_id: null, month: null, status: 'paid', paid_at: null, method: 'Efectivo', base: 0, iva: false, total: 0, note: '', payer_name: '', created_at: NOW } },
    cashMoves: { db: 'cash_moves', cols: { id: null, date: null, concept: '', method: 'Efectivo', base: 0, iva: false, amount: 0, created_at: NOW } },
    workouts: { db: 'workouts', cols: { id: null, week_start: null, position: 1, title: '', rounds: null, work_secs: null, rest_secs: null, notes: '', exercises: [], created_at: NOW } },
    exercises: { db: 'exercises', cols: { id: null, name: '', created_at: NOW } },
    ptClients: { db: 'pt_clients', cols: { id: null, member_id: null, name: '', phone: '', email: '', goal: '', days: '', notes: '', active: true, health_consent_at: null, created_at: NOW } },
    importLogs: { db: 'import_logs', cols: { id: null, at: NOW, file: '', created: [], updated: [], group_adds: [] } },
    ptSessions: { db: 'pt_sessions', cols: { id: null, client_id: null, date: null, routine: '', notes: '', exercises: [], created_at: NOW } },
    prospects: { db: 'prospects', cols: { id: null, name: '', last_name: '', phone: '', email: '', note: '', created_at: NOW } },
    sessions: { db: 'sessions', cols: { id: null, template_id: null, class_type_id: null, date: null, time: '09:00', duration: 60, capacity: 20, coach: '', cancelled: false, hidden: false, workout: '' } },
    bookings: { db: 'bookings', cols: { id: null, session_id: null, user_id: null, status: 'booked', source: null, created_at: NOW, reminded: false, block_removed: false, group_removed: false, cancelled_from: null } },
    announcements: { db: 'announcements', cols: { id: null, title: '', body: '', date: NOW, pinned: false } },
    notifications: { db: 'notifications', cols: { id: null, user_id: null, text: '', type: 'info', date: NOW, read: false } },
    emails: { db: 'emails', cols: { id: null, user_id: null, to_email: '', subject: '', body: '', date: NOW, sent_at: null, error: null } },
  };
  const ORDER = ['plans', 'classTypes', 'schedule', 'users', 'sessions', 'bookings', 'announcements', 'notifications', 'emails', 'prospects', 'payments', 'cashMoves', 'exercises', 'workouts', 'ptClients', 'ptSessions', 'importLogs'];
  const TS = new Set(['members.invited_at', 'import_logs.at', 'pt_clients.health_consent_at',  'cash_moves.created_at', 'workouts.created_at', 'exercises.created_at', 'pt_clients.created_at', 'pt_sessions.created_at','bookings.created_at', 'announcements.date', 'notifications.date', 'emails.date', 'emails.sent_at', 'members.payment_answered_at', 'prospects.created_at', 'payments.created_at']);
  // Avisos por WhatsApp (6-avisos-whatsapp.sql). Solo se usan si la base de datos ya los tiene:
  // así la app sigue funcionando igual mientras no se aplique la actualización.
  window.WA_DB = false;
  function enableWaTables() {
    if (window.WA_DB) return;
    Object.assign(TABLES.users.cols, { whatsapp_optin: false, whatsapp_optin_at: null, whatsapp_optin_source: '', whatsapp_optout_at: null });
    TABLES.classCancellations = { db: 'class_cancellations', cols: { id: null, at: NOW, date: null, session_ids: [], labels: '', message: '', counts: {} } };
    TABLES.waMessages = { db: 'whatsapp_messages', cols: { id: null, cancellation_id: null, user_id: null, to_phone: '', template: '', params: [], body: '', test: false, status: 'queued', created_at: NOW, sent_at: null, provider_msg_id: null, error: null, fallback_done: false } };
    ORDER.push('classCancellations', 'waMessages');
    ['members.whatsapp_optin_at', 'members.whatsapp_optout_at', 'class_cancellations.at', 'whatsapp_messages.created_at', 'whatsapp_messages.sent_at'].forEach(k => TS.add(k));
    window.WA_DB = true;
  }
  // Notificaciones push (7-notificaciones-push.sql). Igual que WhatsApp: solo si la base de datos ya las tiene.
  window.PUSH_DB = false;
  async function detectPush() {
    const { error } = await sb.from('push_subscriptions').select('id').limit(1);
    window.PUSH_DB = !error;
    if (error) console.info('Notificaciones push: aún no están en el servidor');
    return !error;
  }
  // El administrador ve qué socios tienen algún móvil con push (para la vista previa de «Anular clases»)
  const fetchPushSubs = () => fetchAll(() => sb.from('push_subscriptions').select('id, member_id, user_agent, last_ok_at, created_at').order('id'));
  function applyPushSubs(rows) {
    if (Array.isArray(rows)) {
      db.pushSubs = rows.map(r => ({ id: r.id, userId: r.member_id, ua: r.user_agent, lastOkAt: r.last_ok_at, createdAt: r.created_at }));
      window.PUSH_DB = true;
    } else { window.PUSH_DB = false; db.pushSubs = []; }
  }
  async function loadPushSubs() {
    let rows = null;
    try { rows = await fetchPushSubs(); } catch (e) { rows = null; }
    applyPushSubs(rows);
  }
  const pushLive = () => window.PUSH_DB && !!db?.settings?.pushEnabled;
  // Da un toque a la función para que mande ya lo que haya en cola (si no, lo hace la tarea cada minuto)
  function kickPush() {
    if (!pushLive()) return;
    sb.functions.invoke('enviar-push', { body: {} }).catch(e => console.warn('enviar-push', e));
  }
  window.kickPush = kickPush;
  window.savePushSub = async function (s) {
    const { data, error } = await sb.rpc('save_push_subscription', { ep: s.endpoint, k: s.p256dh, a: s.auth, ua: s.ua || '' });
    if (role === 'admin') await loadPushSubs();
    return error ? { ok: false, msg: error.message } : (data || { ok: true });
  };
  window.deletePushSub = async function (endpoint) {
    const { error } = await sb.rpc('delete_push_subscription', { ep: endpoint });
    if (role === 'admin') await loadPushSubs();
    return error ? { ok: false, msg: error.message } : { ok: true };
  };
  window.testPush = async function () {
    if (role !== 'admin' || !window.PUSH_DB) return { ok: false, msg: 'No disponible' };
    try {
      const { data, error } = await sb.functions.invoke('enviar-push', { body: { test: true } });
      if (error) return { ok: false, msg: error.message };
      return data && data.error ? { ok: false, msg: data.error } : { ok: true };
    } catch (e) { return { ok: false, msg: e.message || String(e) }; }
  };
  window.loadPushLog = async function () {
    if (role !== 'admin' || !window.PUSH_DB) return [];
    const rows = await fetchAll(() => sb.from('push_messages').select('*').gte('created_at', addDays(new Date(), -7).toISOString()).order('created_at', { ascending: false }).limit(200));
    return rows.map(r => ({ id: r.id, userId: r.user_id, body: r.body, tag: r.tag, status: r.status, devices: r.devices, error: r.error, createdAt: r.created_at }));
  };
  const waSince = () => addDays(new Date(), -90).toISOString();
  async function loadWaRows() {
    const [cc, wm] = await Promise.all([
      fetchAll(() => sb.from('class_cancellations').select('*').gte('at', waSince()).order('id')),
      fetchAll(() => sb.from('whatsapp_messages').select('*').gte('created_at', waSince()).order('id')),
    ]);
    return { classCancellations: cc, waMessages: wm };
  }
  // «Congelar» en la lista de espera (12-congelar-lista-espera.sql). Igual que WhatsApp: solo si la tabla
  // existe en el servidor; si no, el botón no sale y todo sigue igual.
  window.FREEZE_DB = false;
  function enableFreezeTable() {
    if (window.FREEZE_DB) return;
    TABLES.waitlistFreezes = { db: 'waitlist_freezes', cols: { id: null, created_at: NOW } };
    ORDER.push('waitlistFreezes');
    TS.add('waitlist_freezes.created_at');
    window.FREEZE_DB = true;
  }
  // Clases extra (14-clases-extra.sql). Igual que «Congelar»: solo si la tabla existe en el servidor;
  // si no, no aparece nada y todo sigue igual. Las clases extra que se gastan o vuelven las cambia el
  // servidor (book_session_extra y su disparador); el panel solo las da (alta) o quita (baja) sin usar.
  window.EXTRA_DB = false;
  function enableExtraTable() {
    if (window.EXTRA_DB) return;
    TABLES.extraClasses = { db: 'extra_classes', cols: { id: null, member_id: null, expires: null, reason: '', from_session: null, booking_id: null, used_at: null, created_at: NOW } };
    ORDER.push('extraClasses');
    TS.add('extra_classes.used_at'); TS.add('extra_classes.created_at');
    window.EXTRA_DB = true;
  }
  const fetchExtras = () => sb.from('extra_classes').select('*').order('id').then(r => { if (r.error) throw r.error; return r.data; });
  const toCamel = s => s === 'to_email' ? 'to' : s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
  const toJS = (t, row) => {
    const o = {};
    for (const [k, v] of Object.entries(row)) {
      o[toCamel(k)] = (TS.has(TABLES[t].db + '.' + k) && v) ? new Date(v).toISOString() : v;
    }
    return o;
  };
  const toDB = (t, o) => {
    const r = {};
    for (const [col, def] of Object.entries(TABLES[t].cols)) {
      let v = o[toCamel(col)];
      if (v === undefined) v = typeof def === 'function' ? def() : def;
      if (col === 'price' || col === 'capacity' || col === 'duration' || col === 'visible_days' || col === 'fee') v = (v === null || v === '' || v === undefined) ? null : Number(v);
      if (col === 'base' || col === 'total' || col === 'amount') v = Number(v) || 0;
      if (col === 'rounds' || col === 'work_secs' || col === 'rest_secs' || col === 'position') v = (v === null || v === '' || v === undefined || isNaN(Number(v))) ? (col === 'position' ? 1 : null) : Math.round(Number(v));
      if (col === 'paid_at' && v === '') v = null;
      if ((col === 'start_date' || col === 'end_date') && v === '') v = null;
      r[col] = v;
    }
    return r;
  };

  // El servidor da como mucho 1000 filas por consulta. Si la primera página viene llena, las siguientes
  // se piden de 4 en 4 a la vez (antes, una detrás de otra: las reservas del administrador eran 4 viajes).
  async function fetchAll(build) {
    const step = 1000;
    const page = async from => { const { data, error } = await build().range(from, from + step - 1); if (error) throw error; return data; };
    const out = await page(0);
    for (let next = step; out.length === next; next += 4 * step) {
      const pages = await Promise.all([0, 1, 2, 3].map(i => page(next + i * step)));
      for (const d of pages) { out.push(...d); if (d.length < step) return out; }
    }
    return out;
  }

  // ---------- Carga de datos ----------
  async function loadSettings() {
    const { data, error } = await sb.from('settings').select('data').eq('id', 1).single();
    if (error) throw error;
    return data.data;
  }
  async function loadAdmin(pre) { applyAdmin(await (pre || fetchAdmin())); }
  async function fetchAdmin() {
    const from = dateKey(addDays(new Date(), -60));
    // WhatsApp y push van a la vez que todo lo demás (antes, después y una detrás de otra). Si sus tablas no
    // existen en el servidor, su error se guarda y no para la carga.
    const soft = pr => pr.then(v => v, e => ({ error: e }));
    const waP = soft(loadWaRows()), pushP = soft(fetchPushSubs());
    const frzP = soft(sb.from('waitlist_freezes').select('*').order('id').then(r => { if (r.error) throw r.error; return r.data; }));
    const xtrP = soft(fetchExtras());
    const [settings, plans, cts, sched, members, sessions, bookings, anns, notifs, emails, prospects, payments, cashMoves, workouts, exercises, ptClients, ptSessions, importLogs] = await Promise.all([
      loadSettings(),
      fetchAll(() => sb.from('plans').select('*').order('id')),
      fetchAll(() => sb.from('class_types').select('*').order('id')),
      fetchAll(() => sb.from('schedule').select('*').order('id')),
      fetchAll(() => sb.from('members').select('*').order('id')),
      fetchAll(() => sb.from('sessions').select('*').gte('date', from).order('id')),
      fetchAll(() => sb.from('bookings').select('*, sessions!inner(date)').gte('sessions.date', from).order('id')),
      fetchAll(() => sb.from('announcements').select('*').order('id')),
      fetchAll(() => sb.from('notifications').select('*').gte('date', addDays(new Date(), -60).toISOString()).order('id')),
      fetchAll(() => sb.from('emails').select('*').gte('date', addDays(new Date(), -30).toISOString()).order('id')),
      fetchAll(() => sb.from('prospects').select('*').order('id')),
      fetchAll(() => sb.from('payments').select('*').order('id')),
      fetchAll(() => sb.from('cash_moves').select('*').order('id')),
      fetchAll(() => sb.from('workouts').select('*').order('id')),
      fetchAll(() => sb.from('exercises').select('*').order('id')),
      fetchAll(() => sb.from('pt_clients').select('*').order('id')),
      fetchAll(() => sb.from('pt_sessions').select('*').order('id')),
      fetchAll(() => sb.from('import_logs').select('*').order('id')),
    ]);
    bookings.forEach(b => delete b.sessions);
    const raw = { plans, classTypes: cts, schedule: sched, users: members, sessions, bookings, announcements: anns, notifications: notifs, emails, prospects, payments, cashMoves, workouts, exercises, ptClients, ptSessions, importLogs };
    const [wa, push, frz, xtr] = await Promise.all([waP, pushP, frzP, xtrP]);
    return { settings, raw, wa, push, frz, xtr };
  }
  function applyAdmin({ settings, raw, wa, push, frz, xtr }) {
    if (Array.isArray(frz)) { enableFreezeTable(); raw.waitlistFreezes = frz; }
    if (Array.isArray(xtr)) { enableExtraTable(); raw.extraClasses = xtr; }
    // ¿Está aplicada la actualización de WhatsApp? (columnas en members y las dos tablas nuevas)
    if (raw.users.some(m => 'whatsapp_optin' in m)) {
      if (wa && !wa.error) { Object.assign(raw, wa); enableWaTables(); }
      else console.warn('Avisos por WhatsApp: faltan tablas en el servidor', wa && wa.error);
    }
    applyLoaded(settings, raw);
    applyPushSubs(push && !push.error ? push : null);
  }
  // El socio solo descarga lo que usa: las clases que puede ver (desde el lunes de esta semana hasta
  // donde llega la antelación), su historial reciente, su ficha, sus grupos y los últimos avisos.
  async function loadClient() {
    const d = await fetchClient();
    applyClient(d);
    saveClientCache(d);
  }
  async function fetchClient() {
    const histFrom = dateKey(addDays(new Date(), -35));
    const xtrP = fetchExtras().then(v => v, () => null);   // sin el SQL 14 no existe: no pasa nada
    const [settings, plans, cts, sched, me, mine, anns, notifs] = await Promise.all([
      loadSettings(),
      fetchAll(() => sb.from('plans').select('*')),
      fetchAll(() => sb.from('class_types').select('*')),
      sb.rpc('client_schedule').then(r => { if (r.error) throw r.error; return r.data || []; }),
      fetchAll(() => sb.from('members').select('*')),
      sb.rpc('my_bookings', { since: histFrom }).then(r => { if (r.error) throw r.error; return r.data; }),
      fetchAll(() => sb.from('announcements').select('*').order('date', { ascending: false }).limit(20)),
      fetchAll(() => sb.from('notifications').select('*').order('date', { ascending: false }).limit(60)),
    ]);
    // hasta dónde ven los socios (la antelación general o la de algún turno, la mayor) + margen
    const horizon = Math.max(Number(settings.bookWindowDays) || 7, ...sched.map(t => Number(t.visible_days) || 0)) + 2;
    const from = dateKey(weekStart(new Date())), to = dateKey(addDays(new Date(), horizon));
    const myId = me[0]?.id;
    const [sessions, stats] = await Promise.all([
      fetchAll(() => sb.from('sessions').select('*').gte('date', from).lte('date', to)),
      fetchAll(() => sb.from('session_stats').select('session_id, booked, waitlist, sessions!inner(date)').gte('sessions.date', from).lte('sessions.date', to)),
    ]);
    const myGroups = sched.filter(t => t.mine);
    // clases pasadas de su historial (solo las suyas)
    const inWin = new Set(sessions.map(s => s.id));
    const pastIds = [...new Set(mine.map(b => b.session_id).filter(id => !inWin.has(id)))];
    if (pastIds.length) {
      for (let i = 0; i < pastIds.length; i += 80) {
        const { data, error } = await sb.from('sessions').select('*').in('id', pastIds.slice(i, i + 80));
        if (error) throw error;
        sessions.push(...data);
      }
    }
    const mineSet = new Set(myGroups.map(g => g.id));
    sched.forEach(t => { t.members = mineSet.has(t.id) && myId ? [myId] : []; t.allowed = t.allowed_me && myId ? [myId] : []; delete t.mine; delete t.allowed_me; });
    const sesIds = new Set(sessions.map(s => s.id));
    const bookings = mine.filter(b => sesIds.has(b.session_id)).map(b => ({ ...b, wait_position: b.wait_position }));
    const st = Object.fromEntries(stats.map(x => [x.session_id, { booked: x.booked, waitlist: x.waitlist }]));
    const raw = { plans, classTypes: cts, schedule: sched, users: me, sessions, bookings, announcements: anns, notifications: notifs };
    const xtr = await xtrP;
    if (Array.isArray(xtr)) raw.extraClasses = xtr;
    return { settings, raw, st };
  }
  function applyClient(d) {
    if (Array.isArray(d.raw.extraClasses)) enableExtraTable();
    applyLoaded(d.settings, d.raw);
    db.sessions.forEach(s => s.stats = d.st[s.id] || { booked: 0, waitlist: 0 });
  }
  // ---------- Arranque rápido del socio ----------
  // Lo último que se descargó (solo lo suyo: su ficha, sus reservas, las clases y los avisos) se guarda en
  // este móvil. Al abrir la app se enseña al momento y se actualiza por detrás. Nunca para el administrador.
  const CACHE_KEY = 'reservas_cache_socio';
  const storedAuthId = () => { try { return JSON.parse(localStorage.getItem(sb.auth.storageKey) || 'null')?.user?.id || null; } catch (e) { return null; } };
  function saveClientCache(d) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ v: 1, at: Date.now(), authId: storedAuthId(), userId: state.userId, ...d })); } catch (e) {}
  }
  function readClientCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      return c && c.v === 1 && c.authId && c.authId === storedAuthId() && Date.now() - c.at < 14 * 864e5 ? c : null;
    } catch (e) { return null; }
  }
  const clearClientCache = () => { try { localStorage.removeItem(CACHE_KEY); } catch (e) {} };
  function applyLoaded(settings, raw) {
    const fresh = { version: 2, settings, emails: [], notifications: [] };
    snapshot = {};
    for (const t of ORDER) {
      fresh[t] = (raw[t] || []).map(r => toJS(t, r));
      snapshot[t] = new Map(fresh[t].map(o => [o.id, JSON.stringify(toDB(t, o))]));
    }
    settingsSnap = JSON.stringify(settings);
    db = fresh;
    migrateServer();
  }
  // Campos que la app espera aunque el servidor no los tenga
  function migrateServer() {
    db.users.forEach(u => { u.weekExtras = u.weekExtras || {}; });
    if (db.settings && db.settings.importLog) delete db.settings.importLog;   // nunca en los ajustes: los lee cualquiera
    db.schedule.forEach(t => { t.members = t.members || []; t.allowed = t.allowed || []; });
  }
  const reload = () => enqueue(async () => { await flushNow(); role === 'admin' ? await loadAdmin() : await loadClient(); });
  window.reloadData = () => reload();   // botón «Actualizar» del panel

  // ---------- Guardar cambios del administrador ----------
  let flushTimer = null;
  async function flushNow() {
    if (role !== 'admin' || !db) return;
    // ajustes
    const sj = JSON.stringify(db.settings);
    if (sj !== settingsSnap) {
      const { error } = await sb.from('settings').update({ data: db.settings }).eq('id', 1);
      if (error) throw error;
      settingsSnap = sj;
    }
    // altas y cambios (en orden, para respetar las relaciones entre tablas)
    const deletes = [];
    let newNotifs = false;
    for (const t of ORDER) {
      const snap = snapshot[t] || new Map();
      const now = new Map();
      const changed = [];
      for (const o of db[t] || []) {
        const row = toDB(t, o); const j = JSON.stringify(row);
        now.set(o.id, j);
        // La unión de la ficha con la cuenta del socio (auth_id) la hace solo el servidor al entrar.
        // Si el panel la enviara, podría borrarla con un dato viejo justo cuando el socio acaba de entrar.
        if (snap.get(o.id) !== j) { if (t === 'users') delete row.auth_id; changed.push(row); }
      }
      for (let i = 0; i < changed.length; i += 500) {
        const { error } = await sb.from(TABLES[t].db).upsert(changed.slice(i, i + 500));
        if (error) throw error;
      }
      // avisos nuevos para los socios: el servidor los pone en la cola de push (disparador)
      if (t === 'notifications' && changed.some(r => !snap.has(r.id))) newNotifs = true;
      const gone = [...snap.keys()].filter(id => !now.has(id));
      if (gone.length) deletes.push([t, gone]);
      snapshot[t] = now;
    }
    // bajas (al revés: primero lo que depende de otras tablas)
    for (const [t, ids] of deletes.reverse()) {
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await sb.from(TABLES[t].db).delete().in('id', ids.slice(i, i + 200));
        if (error) throw error;
      }
    }
    if (newNotifs) kickPush();
  }

  // ---------- Sustituir funciones de la capa de datos ----------
  window.saveDB = function () {
    if (role !== 'admin') return;
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => enqueue(flushNow), 250);
  };
  window.loadDB = function () { return db; };             // los datos ya están cargados
  window.resetDB = function () { toast('Con servidor no se pueden restablecer los datos.', 'err'); return db; };
  window.generateReminders = function () {};              // los recordatorios los crea el servidor
  window.ensureSessions = function () {
    if (role !== 'admin') return;
    enqueue(async () => {
      await flushNow();
      const { data: n, error } = await sb.rpc('ensure_sessions'); if (error) throw error;
      // antes se volvía a descargar todo siempre (también al abrir el panel); ahora solo si se han creado clases
      if (Number(n) > 0) { await loadAdmin(); liveRenderSafe(); }
    });
  };

  // Acciones de los clientes: las hace el servidor
  window.book = async function (userId, sessionId) {
    const { data, error } = await sb.rpc('book_session', { sid: sessionId });
    if (!error) kickPush();
    await reload();
    return error ? { ok: false, msg: error.message } : data;
  };
  // Reservar gastando una clase extra (si no hace falta o no se puede, el servidor hace una reserva normal)
  window.bookExtra = async function (userId, sessionId) {
    const { data, error } = await sb.rpc('book_session_extra', { sid: sessionId });
    if (!error) kickPush();
    await reload();
    return error ? { ok: false, msg: error.message } : data;
  };
  window.cancelBooking = async function (bookingId) {
    const { data, error } = await sb.rpc('cancel_booking', { bid: bookingId });
    if (!error) kickPush();
    await reload();
    return error ? { ok: false, msg: error.message } : data;
  };
  window.answerPayment = async function (userId, answer) {
    const { data, error } = await sb.rpc('answer_payment', { ans: answer });
    await reload();
    return error ? { ok: false, msg: error.message } : data;
  };
  // Borrar notificaciones: el cliente solo puede borrar las suyas (lo comprueba el servidor)
  window.deleteReadNotifications = async function () {
    if (role === 'admin') { window.saveDB(); return; }
    await sb.rpc('mark_notifications_read');
    const { error } = await sb.rpc('delete_read_notifications');
    if (error) toast(error.message, 'err');
    await reload();
  };
  window.deleteNotification = async function (id) {
    const { error } = await sb.rpc('delete_notification', { nid: id });
    if (error) toast(error.message, 'err');
    await reload();
  };
  // WhatsApp: el envío lo hace la función «enviar-whatsapp» (cada minuto con la tarea programada).
  // Tras anular clases se le da un toque para que no espere al minuto. Si falla, no pasa nada: lo hará la tarea.
  window.kickWhatsapp = function () {
    if (role !== 'admin' || !window.WA_DB) return;
    enqueue(async () => {
      await flushNow();
      try { await sb.functions.invoke('enviar-whatsapp', { body: {} }); } catch (e) { console.warn('enviar-whatsapp', e); }
    });
  };
  window.refreshWaLog = async function () {
    if (role !== 'admin' || !window.WA_DB) return;
    await enqueue(async () => {
      await flushNow();
      const raw = await loadWaRows();
      for (const t of ['classCancellations', 'waMessages']) {
        db[t] = raw[t].map(r => toJS(t, r));
        snapshot[t] = new Map(db[t].map(o => [o.id, JSON.stringify(toDB(t, o))]));
      }
    });
  };
  // El socio marca o quita el permiso desde su perfil (solo si el centro lo ha activado en Ajustes)
  window.setMyWhatsapp = async function (on, phone) {
    const { data, error } = await sb.rpc('set_my_whatsapp', { on_: !!on, ph: phone || '' });
    await reload();
    return error ? { ok: false, msg: error.message } : data;
  };
  // Bandeja de correos: antes de abrirla se trae el estado real (enviado / pendiente / error)
  const _openEmails = window.openEmails;
  window.openEmails = async function () {
    if (role === 'admin') {
      try {
        await enqueue(async () => {
          await flushNow();
          const rows = await fetchAll(() => sb.from('emails').select('*').gte('date', addDays(new Date(), -30).toISOString()).order('id'));
          db.emails = rows.map(r => toJS('emails', r));
          snapshot.emails = new Map(db.emails.map(o => [o.id, JSON.stringify(toDB('emails', o))]));
        });
      } catch (e) { console.error(e); }
    }
    _openEmails();
  };
  const _openNotifications = window.openNotifications;
  window.openNotifications = function () {
    _openNotifications();
    if (role === 'client') sb.rpc('mark_notifications_read').then(() => {});
  };

  // ---------- Tiempo real ----------
  let rtTimer = null, paintTimer = null, channel = null;
  function liveRenderSafe() { if (me() && !$('#modal-root').innerHTML) liveRender(); }
  // Recarga tras un cambio. Cada móvil espera un poco distinto para que, si entran 100 a la vez,
  // no pidan todos los datos en el mismo segundo.
  function scheduleReload() {
    clearTimeout(rtTimer);
    const wait = role === 'admin' ? 2500 : 1500 + Math.random() * 3000;
    rtTimer = setTimeout(() => reload().then(liveRenderSafe), wait);
  }
  function subscribe() {
    if (channel) sb.removeChannel(channel);
    channel = sb.channel('reservas');
    // Las plazas libres de cada clase: el aviso ya trae el número nuevo, así que el socio
    // lo pinta sin pedir nada al servidor (es lo que más cambia cuando hay mucha gente).
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'session_stats' }, payload => {
      if (role === 'admin') return scheduleReload();
      const row = payload.new && payload.new.session_id ? payload.new : null;
      const s = row && db?.sessions.find(x => x.id === row.session_id);
      if (!s) return;
      s.stats = { booked: row.booked, waitlist: row.waitlist };
      clearTimeout(paintTimer);
      paintTimer = setTimeout(liveRenderSafe, 300);
    });
    ['bookings', 'notifications', 'sessions', 'announcements', 'members', 'schedule'].forEach(t =>
      channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, scheduleReload));
    channel.subscribe();
  }

  // ---------- Acceso ----------
  // El acceso con contraseña (administrador) solo aparece en la dirección …/#admin
  const adminEntry = () => /^#admin/i.test(location.hash) || new URLSearchParams(location.search).has('admin');
  const freshStep = () => ({ email: '', mode: adminEntry() ? 'password' : 'code', sent: false });
  let loginStep = freshStep();
  window.addEventListener('hashchange', () => { if (!role) { loginStep = freshStep(); renderLogin(); } });
  window.renderLogin = function () {
    const b = brand();
    const s = loginStep;
    $('#app').innerHTML = `
      <div class="login"><div class="card">
        <div class="login-logo">${brandMark(64)}</div>
        <h1 style="font-size:26px">${esc(db?.settings?.centerName || 'Onlysport Center')}</h1>
        ${s.mode === 'password' ? `
          <p class="muted">Acceso del centro</p>
          <form data-form="login-pass">
            <div class="field"><label>Email</label><input name="email" type="email" required autocomplete="username" value="${esc(s.email)}"></div>
            <div class="field"><label>Contraseña</label><input name="password" type="password" required autocomplete="current-password"></div>
            <button class="btn primary block" type="submit">Entrar</button>
          </form>
          <div class="row between wrap" style="margin-top:14px">
            <button class="btn ghost sm" data-a="login-mode" data-m="code">Entrar con un código</button>
            <button class="btn ghost sm" data-a="login-forgot">He olvidado la contraseña</button>
          </div>`
        : !s.sent && window.installGate?.() ? window.installScreenHTML()
        : !s.sent ? `
          ${window.installHintHTML?.() || ''}
          <p class="muted">Escribe tu email y te enviaremos un código para entrar. Sin contraseñas.</p>
          <form data-form="login-code-send">
            <div class="field"><label>Email</label><input name="email" type="email" required autocomplete="email" inputmode="email" value="${esc(s.email)}" placeholder="tu@email.com"></div>
            <button class="btn primary block" type="submit">Enviarme el código</button>
          </form>
          <p class="muted small" style="margin-top:12px">Usa el email que diste en el centro. Solo tendrás que hacerlo una vez en cada móvil: la app recuerda tu sesión.</p>
          ${adminEntry() ? '<div style="margin-top:8px;text-align:right"><button class="btn ghost sm" data-a="login-mode" data-m="password">Entrar con contraseña</button></div>' : ''}`
        : `
          <p class="muted">Te hemos enviado un código a <b>${esc(s.email)}</b>. Mira también en «Spam» o «Promociones».</p>
          <form data-form="login-code-verify">
            <div class="field"><label>Código</label><input name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Código" style="font-size:24px;letter-spacing:6px;text-align:center"></div>
            <button class="btn primary block" type="submit">Entrar</button>
          </form>
          <div class="row between wrap" style="margin-top:14px">
            <button class="btn ghost sm" data-a="login-back">← Cambiar email</button>
            <button class="btn ghost sm" data-a="login-resend">Reenviar código</button>
          </div>`}
        <p class="muted small" style="margin:16px 0 0;border-top:1px solid var(--border);padding-top:12px">Responsable: ${esc(db?.settings?.centerName || 'Onlysport Center')}. Finalidad: gestionar tus clases y cuotas. Derechos: ver, corregir, borrar y llevarte tus datos. <button class="legal-link" data-a="privacy">Más información</button></p>
      </div></div>`;
  };

  // Pantalla de «sin conexión»: NUNCA se cierra la sesión por un error; se reintenta
  function renderOffline(msg) {
    $('#app').innerHTML = `<div class="login"><div class="card" style="text-align:center">
      <div class="login-logo" style="display:flex;justify-content:center">${brandMark(56)}</div>
      <h2 style="margin-bottom:8px">No hemos podido conectar</h2>
      <p class="muted">Comprueba tu conexión a internet. Tu sesión sigue abierta.</p>
      <p class="muted small">${esc(msg || '')}</p>
      <button class="btn primary block" data-a="retry-load">Reintentar</button></div></div>`;
  }
  // Solo se recuerda el papel (administrador o socio) de esta sesión, ningún dato.
  const ROLE_KEY = 'reservas_ultimo_rol';
  async function afterSignIn(quiet) {
    let early = null;
    try { if (localStorage.getItem(ROLE_KEY) === 'admin:' + storedAuthId()) early = fetchAdmin(); } catch (e) {}
    if (early) early.catch(() => {});     // si al final no es administrador, se descarta sin avisar
    const { data, error } = await sb.rpc('claim_member');
    if (error) throw error;                       // error de conexión: se reintenta, no se cierra la sesión
    if (!data) {
      // el email no está dado de alta (o la ficha está desactivada): solo entonces se sale
      clearClientCache(); try { localStorage.removeItem(ROLE_KEY); } catch (e) {}
      document.documentElement.classList.remove('stale'); role = null; state.userId = null;
      await sb.auth.signOut();
      toast('Ese email no está dado de alta en el centro. Pregunta en recepción.', 'err');
      loginStep = freshStep();
      return renderLogin();
    }
    // «quiet»: ya se ven los datos guardados de este mismo socio; se actualizan sin quitarlos de la pantalla
    quiet = quiet && data.role === 'client' && state.userId === data.id;
    role = data.role;
    state.userId = data.id;
    if (!quiet) {
      // se cierra el teclado del código y la página vuelve arriba (si no, el iPhone puede dejarla desplazada)
      try { document.activeElement?.blur?.(); setScrollY(0); } catch (e) {}
      $('#app').innerHTML = '<div class="login"><div class="card loading-card" role="status"><span class="spinner" aria-hidden="true"></span>Cargando…</div></div>';
    }
    // los datos y la comprobación de las notificaciones push van a la vez (antes, una detrás de otra)
    try { localStorage.setItem(ROLE_KEY, data.role + ':' + storedAuthId()); } catch (e) {}
    await Promise.all([
      role === 'admin' ? loadAdmin(early) : loadClient(),
      role !== 'admin' ? detectPush().catch(() => { window.PUSH_DB = false; }) : null,
    ]);
    if (role === 'admin') clearClientCache();
    applyBrand();
    if (role === 'admin') ensureSessions();
    subscribe();
    document.documentElement.classList.remove('stale');
    if (quiet) return liveRenderSafe();
    state.view = role === 'admin' ? 'a-today' : 'c-book';
    state.date = dateKey(new Date());
    render();
    setScrollY(0);
  }

  Object.assign(actions, {
    'login-mode': d => { loginStep = { ...loginStep, mode: d.m, sent: false }; renderLogin(); },
    'retry-load': async () => {
      $('#app').innerHTML = '<div class="login"><div class="card loading-card" role="status"><span class="spinner" aria-hidden="true"></span>Cargando…</div></div>';
      try { await afterSignIn(); } catch (e) { renderOffline(e.message); }
    },
    'login-back': () => { loginStep.sent = false; renderLogin(); },
    'login-resend': async () => {
      const { error } = await sb.auth.signInWithOtp({ email: loginStep.email, options: { shouldCreateUser: true } });
      toast(error ? error.message : 'Código reenviado', error ? 'err' : 'ok');
    },
    'login-forgot': async () => {
      const email = document.querySelector('[data-form="login-pass"] [name="email"]').value.trim();
      if (!email) return toast('Escribe primero tu email', 'err');
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      toast(error ? error.message : 'Te hemos enviado un correo para cambiar la contraseña', error ? 'err' : 'ok');
    },
  });
  Object.assign(forms, {
    'login-code-send': async f => {
      const email = f.get('email').trim().toLowerCase();
      const btn = document.querySelector('[data-form="login-code-send"] button'); if (btn) btn.disabled = true;
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (error) { toast('No se pudo enviar el código: ' + error.message, 'err'); if (btn) btn.disabled = false; return; }
      loginStep = { email, mode: 'code', sent: true };
      renderLogin();
    },
    'login-code-verify': async f => {
      const token = f.get('code').replace(/\s/g, '');
      const { error } = await sb.auth.verifyOtp({ email: loginStep.email, token, type: 'email' });
      if (error) return toast('Código incorrecto o caducado. Pide uno nuevo.', 'err');
      try { await afterSignIn(); } catch (e) { renderOffline(e.message); }
    },
    'login-pass': async f => {
      const email = f.get('email').trim();
      const { error } = await sb.auth.signInWithPassword({ email, password: f.get('password') });
      if (error) return toast('Email o contraseña incorrectos', 'err');
      try { await afterSignIn(); } catch (e) { renderOffline(e.message); }
    },
    'new-password': async f => {
      const { error } = await sb.auth.updateUser({ password: f.get('password') });
      if (error) return toast(error.message, 'err');
      closeModal(); toast('Contraseña cambiada', 'ok');
    },
  });

  window.logout = async function () {
    await enqueue(flushNow);
    if (window.PUSH_DB && typeof window.pushOnLogout === 'function') await window.pushOnLogout();
    if (channel) sb.removeChannel(channel);
    await sb.auth.signOut();
    clearClientCache(); try { localStorage.removeItem(ROLE_KEY); } catch (e) {}
    role = null; state.userId = null; closeModal();
    loginStep = freshStep();
    renderLogin();
  };

  window.init = async function () {
    applyBrand();
    const blankDB = () => ({ settings: { centerName: 'Onlysport Center' }, users: [], plans: [], classTypes: [], schedule: [], sessions: [], bookings: [], announcements: [], notifications: [], emails: [] });
    sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setTimeout(() => openModal(`${modalHead('Nueva contraseña')}
        <form data-form="new-password"><div class="field"><label>Contraseña nueva</label><input name="password" type="password" minlength="8" required autocomplete="new-password"></div>
        <button class="btn primary block" type="submit">Guardar</button></form>`), 300);
    });
    // Socio con sesión guardada y datos de la última vez: se enseñan YA y se actualizan por detrás
    // (html.stale hace girar el botón de actualizar mientras tanto).
    let painted = false;
    const cached = readClientCache();
    if (cached) {
      try {
        role = 'client'; state.userId = cached.userId;
        applyClient(cached); applyBrand();
        state.view = 'c-book'; state.date = dateKey(new Date());
        document.documentElement.classList.add('stale');
        render();
        painted = true;
      } catch (e) { console.error(e); role = null; state.userId = null; db = null; document.documentElement.classList.remove('stale'); }
    }
    if (!painted) {
      if (!db) db = blankDB();
      $('#app').innerHTML = '<div class="login"><div class="card loading-card" role="status"><span class="spinner" aria-hidden="true"></span>Cargando…</div></div>';
    }
    let session = null, sessErr = null;
    try { ({ data: { session }, error: sessErr } = await sb.auth.getSession()); } catch (e) { console.error(e); sessErr = e; }
    const offlinePainted = e => { console.error(e); document.documentElement.classList.remove('stale'); toast('Sin conexión: ves los datos de la última vez', 'err'); };
    // hay sesión guardada → se entra directamente (sin pedir código). Si falla la conexión, se reintenta.
    if (session) {
      try { await afterSignIn(painted); }
      catch (e) { if (painted && role) offlinePainted(e); else { console.error(e); renderOffline(e.message); } }
    } else if (painted && sessErr) {
      offlinePainted(sessErr);          // no se pudo renovar la sesión por falta de conexión: se sigue viendo lo guardado
    } else {
      if (painted) { clearClientCache(); role = null; state.userId = null; document.documentElement.classList.remove('stale'); }
      db = blankDB();
      try {
        // la marca del centro se ve también en la pantalla de entrada (solo hace falta si no hay sesión)
        const { data: s } = await sb.from('settings').select('data').eq('id', 1).maybeSingle();
        if (s?.data) { db.settings = s.data; applyBrand(); }
      } catch (e) { /* se usa la marca por defecto */ }
      renderLogin();
    }
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
      // La app se abre con los archivos guardados en el móvil. Si mientras tanto se ha publicado una versión nueva,
      // se recarga cuando el socio sale de la app (nunca a mitad de algo ni durante la entrada con el código).
      const hadSW = !!navigator.serviceWorker.controller;
      let updated = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadSW) updated = true; });
      document.addEventListener('visibilitychange', () => { if (document.hidden && updated && role === 'client' && !$('#modal-root').innerHTML) location.reload(); });
    }
    // Por si se pierde el tiempo real (móvil en reposo): al volver a la app se recarga (si hace más de 20 s
    // de la última vez) y, con la app abierta, un repaso cada 2 min (administrador) o 4 min (socios).
    let lastLoad = Date.now();
    const refresh = () => { lastLoad = Date.now(); return reload().then(liveRenderSafe); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && role && Date.now() - lastLoad > 20000) refresh(); });
    setInterval(() => { if (role && !document.hidden && Date.now() - lastLoad > (role === 'admin' ? 115000 : 235000)) refresh(); }, 30000);
  };
})();
