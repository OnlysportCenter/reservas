// Prueba de Turnos › Huecos (modo prueba, sin servidor).
// Uso: abre la demo (config.js vacío), entra como Administrador y pega esto en la consola (todas OK).
// Cambia datos de ejemplo del navegador durante la prueba y al acabar los deja como estaban.
(() => {
  const R = [], ok = (c, m) => R.push((c ? 'OK  ' : 'FAIL') + ' ' + m);
  const copy = JSON.stringify(db), nid = (n, p = 'h') => Array.from({ length: n }, (_, i) => p + i);
  const day = n => dateKey(addDays(new Date(), n));
  db.users = db.users.filter(u => u.role === 'admin').concat(nid(40).map(id => ({ id, name: 'Socio ' + id, email: '', role: 'client', active: true, weekExtras: {}, planId: 'w3' })));
  db.sessions = []; db.bookings = [];
  db.classTypes = [{ id: 'A', name: 'Funcional', capacity: 20, duration: 60 }, { id: 'B', name: 'Otra', capacity: 8, duration: 60 }, { id: 'O', name: 'Oculta', capacity: 10, duration: 60, hidden: true }];
  const T = (id, weekday, time, members, more = {}) => ({ id, weekday, time, classTypeId: 'A', capacity: null, members, allowed: [], ...more });
  const set = (...l) => { db.schedule = l; return buildHoles(); };
  const row = (H, time) => H.main.concat(H.apart).filter(h => h.time === time).map(h => h.days.join('') + ':' + h.free).join(' ');

  let H = set(T('a', 1, '17:30', nid(15)), T('b', 3, '17:30', nid(15)), T('c', 5, '17:30', nid(12)), T('d', 1, '18:30', nid(20)), T('e', 3, '18:30', nid(20)));
  ok(row(H, '17:30') === '135:5' && row(H, '18:30') === '13:0', 'cinco huecos a las 17:30 (el día más lleno manda) y cero a las 18:30');
  ok(H.total === 5 && H.loose === 18, 'el total no suma los días: 5 personas, 18 plazas sueltas');
  H = set(T('a', 1, '09:15', nid(4)), T('b', 3, '09:15', nid(4)), T('c', 2, '09:15', nid(7, 'h1')), T('d', 4, '09:15', nid(7, 'h1')));
  ok(row(H, '09:15') === '13:16 24:13' && H.total === 29, 'L-X y M-J a la misma hora: dos turnos que sí se suman');
  H = set(T('a', 1, '10:30', nid(23)), T('b', 3, '10:30', nid(23)), T('c', 1, '11:30', nid(18)));
  ok(H.total === 2 && H.main[0].over.length === 2, 'por encima del aforo cuenta 0, no resta, y se avisa');
  H = set(T('a', 1, '10:30', nid(20)), T('b', 3, '10:30', nid(17)));
  ok(H.total === 0 && H.loose === 3, 'un día lleno: 0 para el turno entero y 3 plazas sueltas');
  H = set(T('a', 1, '10:30', nid(3), { capacity: 6 }), T('b', 2, '11:30', nid(3), { capacity: '' }), T('c', 3, '12:30', nid(3), { classTypeId: 'B' }));
  ok(row(H, '10:30') === '1:3' && row(H, '11:30') === '2:17' && row(H, '12:30') === '3:5', 'plazas propias del turno o heredadas del tipo de clase');
  getUser('h0').active = false; getUser('h1').isPlaceholder = true;
  H = set(T('a', 1, '10:30', [...nid(3), 'borrado']));
  ok(H.total === 17 && H.main[0].inactive.length === 1, 'desactivados y comodines ocupan plaza; un borrado, no');
  getUser('h0').active = true;
  H = set(T('a', 1, '10:30', [], { private: true }), T('b', 1, '11:30', [], { classTypeId: 'O' }), T('c', 1, '12:30', [], { endDate: day(-1) }), T('d', 1, '13:30', [], { startDate: day(1) }), T('e', 1, '14:30', [], { startDate: day(0), endDate: day(0) }), T('f', 1, '15:30', [], { classTypeId: 'no-existe' }));
  ok(H.total === 20 && H.main.length === 1 && H.apart.length === 4, 'privados, ocultos y fuera de temporada salen aparte y no suman');
  H = set(T('a', 1, '10:30', nid(5)), T('b', 1, '10:30', nid(2), { classTypeId: 'B' }));
  ok(H.main.length === 2 && H.total === 21, 'dos clases el mismo día y a la misma hora: no se pierde ninguna');
  H = set(); ok(H.total === 0 && !H.main.length, 'sin horarios: 0');

  // la pantalla y la ventana del turno dicen lo mismo, también después de cambiar algo
  const same = () => { state.view = 'a-turns'; state.turnsTab = 'holes'; state.turnOpen = null; render();
    return db.schedule.every(t => { const n = document.querySelector(`.hole-days [data-id="${t.id}"] b`)?.textContent; openSlot(t.id);
      const m = document.querySelector('.sx-stats > div:nth-child(2) b').textContent; closeModal(); return n === m; }) && document.querySelector('.hole-total > b').textContent === String(buildHoles().total); };
  set(T('a', 1, '17:30', nid(15)), T('b', 3, '17:30', nid(22)), T('c', 5, '17:30', nid(12)), T('d', 2, '18:30', nid(4)));
  ok(same(), 'cada día coincide con «Huecos libres» de su ventana');
  addGroupMember('d', 'h9', { email: false, app: false }); ok(buildHoles().total === 15 && same(), 'añadir un socio: baja uno');
  removeGroupMember('d', 'h9', { app: false }); ok(buildHoles().total === 16 && same(), 'quitarlo: vuelve');
  setSlotCapacity('d', 10); ok(buildHoles().total === 6 && same(), 'cambiar las plazas del turno: se recalcula');

  db = JSON.parse(copy); saveDB(); render();
  const out = R.join('\n'); console.log(out);
  return R.some(x => x.startsWith('FAIL')) ? out : `Todo OK (${R.length})\n${out}`;
})();
