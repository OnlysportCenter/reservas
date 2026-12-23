// ============================================================
// Aviso de impago
// - Socio: si tiene la cuota pendiente, al abrir la app le sale una ventana (una vez al día, o de nuevo
//   si el centro le manda otro aviso). Lleva la misma pregunta «¿Sigues con nosotros?» del aviso fijo.
// - Administrador: lista de socios sin pagar este mes para mandarles el aviso a uno, a varios o a todos.
// El aviso automático (día del mes y excepciones por mes) se configura en Ajustes › Cuota mensual.
// ============================================================
const PAY_POP_KEY = 'reservas-pay-popup';   // { [userId]: { day: 'AAAA-MM-DD', at: ISO } } en este móvil
const payPopRead = () => { try { return JSON.parse(localStorage.getItem(PAY_POP_KEY)) || {}; } catch (e) { return {}; } };
const payPopSave = (uid_, v) => { try { const all = payPopRead(); all[uid_] = v; localStorage.setItem(PAY_POP_KEY, JSON.stringify(all)); } catch (e) {} };
// Último aviso de cuota (💶) que le ha llegado al socio
const lastPayNotice = uid_ => notificationsFor(uid_).find(n => (n.text || '').startsWith('💶'));

function payPopupDue(u) {
  if (!u || u.role !== 'client' || !u.paymentDue || u.paymentAnswer === 'leave') return false;
  if (payWallOn(u)) return false;   // ya ve el aviso fijo encima de la app borrosa
  if (db.settings.quietMode) return false;
  const seen = payPopRead()[u.id];
  if (!seen || seen.day !== dateKey(new Date())) return true;
  const last = lastPayNotice(u.id);
  return !!(last && last.date > seen.at);   // el centro le ha vuelto a avisar después de verla hoy
}

function openPayPopup(u) {
  payPopSave(u.id, { day: dateKey(new Date()), at: new Date().toISOString() });
  const m = monthName(u.paymentMonth);
  const first = esc((u.name || '').trim().split(/\s+/)[0]);
  const stay = u.paymentAnswer === 'stay';
  openModal(`<div class="pay-pop">
      <div class="pay-pop-ic">💶</div>
      <h2>Cuota de ${m} pendiente</h2>
      <p>Hola${first ? ` ${first}` : ''}, todavía no nos consta el pago de tu cuota de <b>${m}</b>.</p>
      <p class="muted small">Si ya la has pagado, no te preocupes: lo apuntamos en el centro y este aviso desaparece.</p>
      ${stay
        ? `<p>Nos dijiste que <b>sigues</b> con nosotros 💪 Recuerda pagarla en el centro.</p>
           <div class="pay-pop-actions"><button class="btn primary block" data-a="close">Entendido</button></div>`
        : `<p style="font-weight:600;margin-top:14px">¿Sigues con nosotros?</p>
           <div class="pay-pop-actions">
             <button class="btn primary block" data-a="pay-pop-answer" data-v="stay">Sí, sigo</button>
             <button class="btn block" data-a="pay-pop-answer" data-v="leave">Me doy de baja</button>
             <button class="btn ghost block" data-a="close">Ahora no</button></div>`}
    </div>`, 'pay-pop-modal');
}

// Se llama después de cada pintado de pantalla (desde render)
function payPopupAfterRender(u) {
  if (!payPopupDue(u)) return;
  // un momento después, y solo si no hay otra ventana abierta (p. ej. los avisos al tocar una notificación)
  setTimeout(() => { const cur = me(); if (cur && payPopupDue(cur) && !$('#modal-root').innerHTML) openPayPopup(cur); }, 400);
}

// ---------- Panel: enviar aviso de pago a mano ----------
const PAY_STATE = c => !c.paymentDue ? ['Sin avisar', '']
  : c.paymentAnswer === 'stay' ? ['Dice que sigue', 'ok'] : c.paymentAnswer === 'leave' ? ['Se da de baja', 'danger'] : ['Avisado · sin responder', 'warn'];
// Socios activos que aún no han pagado (ni marcado «No viene») el mes en curso
const unpaidThisMonth = () => { const mk = monthKey(); return payersFor(mk).filter(c => c.active && !c.isPlaceholder && !paymentOf(c.id, mk)).sort((a, b) => a.name.localeCompare(b.name)); };

function openPayRemind() {
  const list = unpaidThisMonth();
  const pushOnNow = !!(window.PUSH_DB && db.settings.pushEnabled);
  openModal(`${modalHead('📣 Enviar aviso de pago')}
    <p class="small" style="margin-top:0">Socios sin pagar <b>${monthName()}</b> (${list.length}). A los que marques les saldrá una ventana al abrir la app avisándoles de que no consta su pago${pushOnNow ? ' y, si tienen las notificaciones activadas, también en la pantalla del móvil' : ''}.</p>
    ${!list.length ? '<div class="card empty">🎉 Todos han pagado este mes.</div>' : `
    <div class="row wrap" style="gap:6px;margin-bottom:8px">
      <button type="button" class="btn sm" data-a="pr-sel" data-w="all">Todos</button>
      <button type="button" class="btn sm" data-a="pr-sel" data-w="new">Solo sin avisar</button>
      <button type="button" class="btn sm" data-a="pr-sel" data-w="noans">Sin responder</button>
      <button type="button" class="btn sm ghost" data-a="pr-sel" data-w="none">Ninguno</button></div>
    <input class="search" placeholder="Buscar socio…" data-filter=".pr-item" style="margin-bottom:8px">
    <div class="card list pr-list">${list.map(c => {
      const [txt, cls] = PAY_STATE(c), last = c.paymentDue ? lastPayNotice(c.id) : null;
      return `<label class="list-item pr-item" data-search="${esc(norm2(c.name + ' ' + (c.email || '')))}" data-st="${!c.paymentDue ? 'new' : c.paymentAnswer || 'noans'}">
        <input type="checkbox" class="pr-check" value="${c.id}">
        <div class="grow"><div class="ellipsis" style="font-weight:600">${esc(c.name)}</div>
          <div class="muted small ellipsis">${esc(getPlan(c.planId)?.name || 'Sin tarifa')}${last ? ` · último aviso ${fmtAgo(last.date)}` : ''}</div></div>
        <span class="pill ${cls}">${txt}</span></label>`;
    }).join('')}</div>
    ${notifyChecks(false, true)}
    <p class="muted small">A quien ya estaba avisado se le manda un recordatorio sin borrar lo que haya respondido.${pushOnNow ? '' : ' Las notificaciones push están apagadas: lo verán al abrir la app.'}</p>
    <div class="modal-actions"><button class="btn" data-a="close">Cancelar</button><button class="btn primary" data-a="pr-send" id="pr-send" disabled>Enviar aviso de pago</button></div>`}`);
}
function payRemindCount() {
  const n = document.querySelectorAll('.pr-check:checked').length, b = $('#pr-send');
  if (b) { b.disabled = !n; b.textContent = n ? `Enviar aviso de pago (${n})` : 'Enviar aviso de pago'; }
}
document.addEventListener('change', e => { if (e.target.classList?.contains('pr-check')) payRemindCount(); });

// Texto para Ajustes: qué día salta este mes y el que viene
function payDueDaysInfo() {
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return `Este mes (${monthName(monthKey(now))}) salta el día <b>${monthlyDueDay(now)}</b> · ${monthName(monthKey(next))}: día <b>${monthlyDueDay(next)}</b>`;
}

Object.assign(actions, {
  'pay-pop-answer': async (d, el) => {
    el.disabled = true;
    const r = await answerPayment(state.userId, d.v);
    closeModal(); toast(r.msg, r.ok ? 'ok' : 'err'); render();
  },
  'pay-remind': () => openPayRemind(),
  'pr-sel': d => {
    document.querySelectorAll('.pr-item').forEach(el => {
      const cb = el.querySelector('.pr-check'), visible = el.style.display !== 'none';
      cb.checked = visible && (d.w === 'all' || (d.w === 'new' && el.dataset.st === 'new') || (d.w === 'noans' && el.dataset.st === 'noans'));
    });
    payRemindCount();
  },
  'pr-send': (d, el) => {
    const ids = [...document.querySelectorAll('.pr-check:checked')].map(x => x.value);
    if (!ids.length) return;
    const nt = readNotify();
    el.disabled = true;
    ids.forEach(id => sendPaymentReminder(id, nt));
    closeModal();
    toast(`Aviso de pago enviado a ${ids.length} ${ids.length === 1 ? 'socio' : 'socios'}`, 'ok');
    render();
  },
});

// ---------- Bloqueo de reservas con cuota pendiente ----------
// App borrosa: con el mismo interruptor y el mismo día que el bloqueo de reservas (payLockMsg), el socio
// ve la app desenfocada y sin poder tocarla, con un aviso fijo encima. Solo cambia lo que ve: sus clases
// fijas, sus reservas y la lista de espera (también los «congelados») siguen igual en el servidor.
// La campana, «Actualizar» y «Salir» de arriba siguen funcionando.
const payWallOn = u => !!u && u.role === 'client' && !!payLockMsg(u);
function payWallHtml(u, inner) {
  const m = monthName(u.paymentMonth || monthKey());
  const first = esc((u.name || '').trim().split(/\s+/)[0]);
  const ans = u.paymentAnswer;
  return `<div class="paywall-blur" aria-hidden="true" inert>${inner}</div>
    <div class="paywall-card card" role="dialog" aria-labelledby="paywall-h">
      <div class="pay-pop">
        <div class="pay-pop-ic">💶</div>
        <h2 id="paywall-h">Tienes la cuota de ${m} pendiente</h2>
        <p>Hola${first ? ` ${first}` : ''}, hasta que nos conste el pago no puedes ver tus clases ni reservar.</p>
        <p class="small"><b>Cómo pagar:</b> en el centro, antes o después de tu clase, o habla con Rafa. En cuanto lo apuntemos, la app se desbloquea sola.</p>
        <p class="muted small">Tus clases fijas siguen guardadas: no pierdes tu sitio.</p>
        ${ans === 'stay' ? '<p style="margin-top:10px">Nos dijiste que <b>sigues</b> con nosotros 💪</p>'
          : ans === 'leave' ? '<p style="margin-top:10px">Nos dijiste que <b>te das de baja</b>. ¡Gracias por entrenar con nosotros!</p>'
          : `<p style="font-weight:600;margin-top:14px">¿Sigues con nosotros?</p>
             <div class="pay-pop-actions">
               <button class="btn primary block" data-a="pay-pop-answer" data-v="stay">Sí, sigo</button>
               <button class="btn block" data-a="pay-pop-answer" data-v="leave">Me doy de baja</button></div>`}
        <div class="pay-pop-actions">
          ${ans === 'leave' ? '<button class="btn block" data-a="pay-pop-answer" data-v="stay">Al final sigo</button>' : ''}
          <button class="btn ghost block" data-a="refresh-data">Ya la he pagado: actualizar</button></div>
      </div>
    </div>`;
}
// Aviso al socio cuando intenta reservar o cambiarse de clase sin tener la cuota al día (payLockMsg en store.js)
function openPayLock(msg) {
  const u = me();
  openModal(`<div class="pay-pop">
      <div class="pay-pop-ic">🚫</div>
      <h2>No puedes hacer cambios</h2>
      <p>${esc(msg)}</p>
      <p class="muted small">Si ya la has pagado, díselo al centro y lo apuntamos enseguida.</p>
      <div class="pay-pop-actions">
        ${u && u.paymentDue && !u.paymentAnswer ? '<button class="btn block" data-a="pay-pop-answer" data-v="stay">Sigo con vosotros, la pago en el centro</button>' : ''}
        <button class="btn primary block" data-a="close">Entendido</button></div>
    </div>`, 'pay-pop-modal');
}
