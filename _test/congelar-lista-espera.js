// Prueba de «Congelar» en la lista de espera (modo prueba, sin servidor).
// Uso: abre la demo (config.js vacío), pega esto en la consola del navegador y mira el resultado (todas OK).
// Cambia datos de ejemplo del navegador (una clase de mañana o pasado): es solo para la demo.
(() => {
  const s = db.sessions.filter(x => !x.cancelled && sessionStart(x) > new Date(Date.now() + 864e5) && !isHidden(x) && isVisibleToClients(x) && !(slotOf(x)?.private)).sort((a, b) => sessionStart(a) - sessionStart(b))[0];
  const R = [], ok = (c, m) => R.push((c ? 'OK  ' : 'FAIL') + ' ' + m);
  db.settings.onePerDay = false;
  const all = clients().filter(u => !u.isPlaceholder && u.active !== false && planStatus(u).ok);
  all.forEach(u => { u.weekExtras = { ...(u.weekExtras || {}), [weekKeyOf(parseKey(s.date))]: 3 }; u.paymentDue = false; });
  const setup = () => {
    db.bookings = db.bookings.filter(b => b.sessionId !== s.id); db.waitlistFreezes = []; s.capacity = 4; db.settings.waitlistMax = 5;
    all.slice(0, 4).forEach((u, i) => db.bookings.push({ id: 'f' + i, sessionId: s.id, userId: u.id, status: 'booked', createdAt: new Date(Date.now() - 1e6).toISOString(), reminded: false }));
    all.slice(4, 8).forEach((u, i) => db.bookings.push({ id: 'w' + i, sessionId: s.id, userId: u.id, status: 'waitlist', createdAt: new Date(Date.now() - 5e5 + i * 1000).toISOString(), reminded: false }));
  };
  const pos = id => waitlistPosition(getBooking(id));
  const nAv = uid => db.notifications.filter(n => n.userId === uid).length + db.emails.filter(e => e.userId === uid).length;
  setup();
  const u0 = getBooking('w0').userId, a0 = nAv(u0);
  setFrozen('w0', true);
  ok(isFrozen(getBooking('w0')) && nAv(u0) === a0, 'congelar no avisa');
  ok(['w0', 'w1', 'w2', 'w3'].map(pos).join() === '1,1,2,3', 'puestos: congelada 1; los demás 1,2,3');
  cancelBooking('f0');
  ok(getBooking('w0').status === 'waitlist' && getBooking('w1').status === 'booked' && nAv(u0) === a0, 'plaza libre: entra el siguiente, a la congelada no le llega nada');
  ok(pos('w0') === 1 && pos('w2') === 1, 'congelada sigue nº1; el de detrás pasa a nº1');
  setFrozen('w2', true); cancelBooking('f1');
  ok(getBooking('w2').status === 'waitlist' && getBooking('w3').status === 'booked' && pos('w0') === 1 && pos('w2') === 2, 'varias congeladas');
  cancelBooking('f2');
  ok(freeSpots(s) === 1 && getBooking('w0').status === 'waitlist', 'solo congeladas: la plaza queda libre');
  const prev = state.userId;
  state.userId = u0; ok(clientFreeSpots(s) === 0, 'la congelada ve la clase completa');
  state.userId = all[10].id; ok(clientFreeSpots(s) === 1, 'otro socio ve la plaza libre');
  state.userId = prev;
  setFrozen('w0', false); ok(getBooking('w0').status === 'booked', 'descongelar con plaza libre: entra');
  setup(); setFrozen('w1', true); cancelBooking('f0'); setFrozen('w1', false);
  ok(getBooking('w1').status === 'waitlist' && pos('w1') === 1 && pos('w2') === 2, 'descongelar sin plaza: vuelve a su sitio por hora');
  setup(); setFrozen('w0', true);
  ok(/nº 4/.test(book(all[8].id, s.id).msg) && /nº 5/.test(book(all[9].id, s.id).msg), 'la congelada no ocupa sitio en el máximo');
  ok(/completa/.test(book(all[10].id, s.id).msg), 'con 5 activos la lista está completa');
  ok(cancelBooking('w0').ok, 'la congelada puede salir de la lista');
  setup();
  console.log(R.join('\n'));
  return R.filter(x => x.startsWith('FAIL')).length ? 'HAY FALLOS' : 'TODO OK';
})();
