// Prueba de las clases extra (modo prueba, sin servidor). El servidor tiene sus propias pruebas
// (fuera del repo, con 14-clases-extra.sql).
// Uso: abre la demo (config.js vacío), pega esto en la consola del navegador y mira el resultado (todas OK).
// Cambia datos de ejemplo del navegador: es solo para la demo.
(async () => {
  const R = [], ok = (c, m) => R.push((c ? 'OK  ' : 'FAIL') + ' ' + m);
  db.settings.onePerDay = true; db.settings.cancelHours = 0; db.settings.payBlockBooking = false; db.settings.bookingPause = false; db.settings.noshowPenalty = 2;
  // semana que viene: 5 clases (lun-vie) solo para la prueba
  const ws = addDays(weekStart(new Date()), 7);
  db.sessions = db.sessions.filter(s => !s.xtest);
  const mk = (n, time = '12:00', cap = 10) => { const s = { id: 'xt' + n + time, xtest: true, templateId: null, classTypeId: db.classTypes[0].id, date: dateKey(addDays(ws, n)), time, duration: 60, capacity: cap, coach: '', cancelled: false, hidden: false }; db.sessions.push(s); return s; };
  const [L, M, X, J, V] = [0, 1, 2, 3, 4].map(n => mk(n)); const V2 = mk(4, '13:00'); J.capacity = 1;
  const u = clients().find(c => isWeekly(c) && getPlan(c.planId).perWeek === 2 && !c.blocked);
  const other = clients().find(c => c.id !== u.id && isWeekly(c) && !c.blocked);
  const reset = () => {
    db.bookings = db.bookings.filter(b => !db.sessions.some(s => s.xtest && s.id === b.sessionId) && !(b.userId === u.id && parseKey(getSession(b.sessionId)?.date || '2000-01-01') >= ws));
    db.extraClasses = []; u.blocked = false; u.paymentDue = false; u.weekExtras = {};
    db.sessions.filter(s => s.xtest).forEach(s => s.cancelled = false);
  };
  const st = s => userBookingIn(u.id, s.id)?.status || db.bookings.filter(b => b.userId === u.id && b.sessionId === s.id).pop()?.status;
  const left = () => extraFree(u.id).length;

  reset(); grantExtras([u.id], { expires: extraDefaultExpiry(), reason: 'prueba', app: false });
  ok(left() === 1, 'dar 1 clase extra');
  ok(!(await bookExtra(u.id, L.id)).extra && left() === 1, 'con hueco normal: reserva normal y no gasta la extra');
  await bookExtra(u.id, M.id);
  ok(canUseExtra(u, X) && !canUseFor(u, X).ok, 'semana completa: puede usar la extra');
  const r = await bookExtra(u.id, X.id);
  ok(r.ok && r.extra && st(X) === 'booked' && left() === 0, 'reserva la 3ª con la clase extra');
  ok(weekCount(u.id, parseKey(X.date)) - extraUsedInWeek(u.id, parseKey(X.date)) === 2, 'la píldora de la semana separa normales y extra');
  ok((await bookExtra(u.id, V.id)).waitlist && left() === 0, 'sin más extras: lista de espera como siempre');
  cancelBooking(userBookingIn(u.id, V.id).id);
  cancelBooking(userBookingIn(u.id, X.id).id);
  ok(st(X) === 'cancelled' && left() === 1, 'cancelar a tiempo: vuelve la clase extra');
  // cancelar una normal: la extra deja de hacer falta
  await bookExtra(u.id, X.id); cancelBooking(userBookingIn(u.id, L.id).id);
  ok(left() === 1 && st(X) === 'booked', 'cancela una normal: recupera la extra (primero las normales)');
  // tarde
  reset(); grantExtras([u.id], { expires: extraDefaultExpiry(), app: false });
  for (const s of [L, M, X]) await bookExtra(u.id, s.id);
  db.settings.cancelHours = 100000; cancelBooking(userBookingIn(u.id, X.id).id); db.settings.cancelHours = 0;
  ok(st(X) === 'late' && left() === 0, 'cancelar tarde: queda gastada');
  // falta
  reset(); grantExtras([u.id], { expires: extraDefaultExpiry(), app: false });
  for (const s of [L, M, X]) await bookExtra(u.id, s.id);
  setAttendance(userBookingIn(u.id, X.id).id, 'noshow');
  ok(left() === 0, 'no vino: queda gastada');
  // el centro anula la clase
  reset(); grantExtras([u.id], { expires: extraDefaultExpiry(), app: false });
  for (const s of [L, M, X]) await bookExtra(u.id, s.id);
  cancelSession(X.id, '', false, false);
  ok(left() === 1, 'el centro anula la clase reservada con extra: vuelve');
  // caducada
  reset(); grantExtras([u.id], { expires: M.date, app: false });
  for (const s of [L, M]) await bookExtra(u.id, s.id);
  ok(!canUseExtra(u, X) && (await bookExtra(u.id, X.id)).waitlist, 'caducada para esa clase: no se usa');
  // cuota pendiente con bloqueo / bloqueado / una al día / llena
  reset(); grantExtras([u.id], { expires: extraDefaultExpiry(), app: false });
  for (const s of [L, M]) await bookExtra(u.id, s.id);
  db.settings.payBlockBooking = true; u.paymentDue = true; u.paymentMonth = monthKey(addDays(new Date(), -40));
  ok(!canUseExtra(u, X), 'cuota pendiente bloqueada: no puede usarla');
  db.settings.payBlockBooking = false; u.paymentDue = false;
  u.blocked = true; ok(!canUseExtra(u, X), 'bloqueado: no'); u.blocked = false;
  await bookExtra(u.id, V.id);
  ok(!canUseExtra(u, V2) && left() === 0, 'una clase al día: la extra no se salta esa norma');
  reset(); grantExtras([u.id], { expires: extraDefaultExpiry(), app: false });
  for (const s of [L, M]) await bookExtra(u.id, s.id);
  db.bookings.push({ id: uid(), sessionId: J.id, userId: other.id, status: 'booked', createdAt: new Date().toISOString() });
  ok(!canUseExtra(u, J) && (await bookExtra(u.id, J.id)).waitlist && left() === 1, 'clase llena: a la lista de espera sin gastar la extra');
  // quitar
  reset(); grantExtras([u.id], { expires: extraDefaultExpiry(), app: false });
  ok(removeExtra(extrasOf(u.id)[0].id) && left() === 0, 'el admin puede quitar una sin usar');
  grantExtras([u.id], { expires: extraDefaultExpiry(), app: false });
  for (const s of [L, M, X]) await bookExtra(u.id, s.id);
  ok(!removeExtra(extrasOf(u.id)[0].id), 'una ya usada no se quita');
  // sin extras: el botón no aparece y todo igual
  reset();
  for (const s of [L, M]) await bookExtra(u.id, s.id);
  ok(!canUseExtra(u, X) && (await bookExtra(u.id, X.id)).waitlist, 'sin clases extra: igual que antes (lista de espera)');
  // a quién se le da al anular
  reset(); for (const s of [L]) await bookExtra(u.id, s.id);
  db.bookings.push({ id: uid(), sessionId: L.id, userId: other.id, status: 'waitlist', createdAt: new Date().toISOString() });
  ok(extraRecipients([L.id]).map(r => r.u.id).join() === u.id, 'al anular se le da a los apuntados, no a la lista de espera');
  reset(); db.sessions = db.sessions.filter(s => !s.xtest); saveDB();
  console.log(R.join('\n')); return R.filter(x => x.startsWith('FAIL')).length ? R.join('\n') : 'Todo OK (' + R.length + ')\n' + R.join('\n');
})();
