// Prueba de «Cuota + menú» (modo prueba, sin servidor).
// Uso: abre la demo (config.js vacío), pega esto en la consola del navegador y mira el resultado (todas OK).
(() => {
  const R = [], ok = (c, m) => R.push((c ? 'OK  ' : 'FAIL') + ' ' + m);
  const u = clients().find(c => !c.isPlaceholder && c.planId), mk = monthKey();
  db.payments = db.payments.filter(p => p.userId !== u.id); u.menu = false; u.fee = 40; u.feeIva = false;
  ok(feeOf(u).base === 40 && !feeOf(u).menu, 'sin menú: cuota normal');
  recordPayment(u.id, mk, { base: 43, menu: true, saveFee: true });
  const p = paymentOf(u.id, mk);
  ok(p.menu === true && p.total === 43, 'cobro con menú: 43 € y marcado');
  ok(u.fee === 40 && u.menu === true, 'cuota habitual sin el menú (40) y el socio queda con menú');
  ok(feeOf(u).base === 43 && feeOf(u).menu, 'el próximo «Cobrar» sale con menú (43)');
  recordPayment(u.id, shiftMonth(mk, 1));
  ok(paymentOf(u.id, shiftMonth(mk, 1)).menu === true, 'cobro rápido sin datos: hereda el menú');
  recordPayment(u.id, shiftMonth(mk, 2), { base: 40, menu: false });
  ok(paymentOf(u.id, shiftMonth(mk, 2)).menu === false && u.menu === false, 'desmarcar el menú lo quita del socio');
  recordPayment(u.id, shiftMonth(mk, 3), { status: 'absent' });
  ok(paymentOf(u.id, shiftMonth(mk, 3)).menu === false, '«no viene» nunca lleva menú');
  console.log(R.join('\n'));
  return R.every(r => r.startsWith('OK')) ? 'TODO OK' : 'HAY FALLOS';
})();
