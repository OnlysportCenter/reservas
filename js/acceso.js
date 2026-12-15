// ============================================================
// Clientes › «📱 En la app»: quién está ya dentro de la app y cómo entró.
// - Entró solo (QR): tiene la cuenta vinculada y nunca le mandaste la invitación.
// - Entró tras la invitación: tiene la cuenta vinculada y le mandaste la invitación antes
//   (la invitación solo se puede mandar a quien aún no ha entrado, así que entró después).
// - Invitado, sin entrar: le mandaste la invitación pero todavía no ha entrado.
// - Sin acceso: ni ha entrado ni le has invitado (o no tiene correo).
// La fecha de entrada (claimedAt) solo sale si se ha aplicado la actualización 10 de la base de datos.
// ============================================================
const ACCESS = {
  qr: { label: 'Entró solo (QR)', short: 'Con el QR', ic: '📷', cls: 'ok', k: '#1F7A45' },
  inv: { label: 'Entró con invitación', short: 'Con invitación', ic: '✉️', cls: 'ok', k: '#2F5D8A' },
  pend: { label: 'Invitado, sin entrar', short: 'Invitados', ic: '⏳', cls: 'warn', k: '#E8890C' },
  none: { label: 'Sin acceso', short: 'Sin acceso', ic: '🚫', cls: '', k: '#8A867E' },
};
const accessOf = u => u.authId ? (u.invitedAt ? 'inv' : 'qr') : (u.invitedAt ? 'pend' : 'none');
const accessPeople = () => realClients().filter(c => c.active);

function viewAppAccess(tabs) {
  const all = accessPeople();
  const by = k => all.filter(c => accessOf(c) === k);
  const f = state.accessFilter && (state.accessFilter === 'in' || ACCESS[state.accessFilter]) ? state.accessFilter : 'all';
  const q = norm2(state.search);
  const list = all.filter(c => (f === 'all' || (f === 'in' ? !!c.authId : accessOf(c) === f)) && (!q || norm2(`${c.name} ${c.email} ${c.phone || ''}`).includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const inside = all.filter(c => c.authId).length;
  const pct = all.length ? Math.round(inside * 100 / all.length) : 0;
  const toInvite = all.filter(c => !c.authId && c.email).map(c => c.id);
  const day = iso => iso ? fmtDateShort(String(iso).slice(0, 10)) : '';
  const row = c => {
    const k = accessOf(c), a = ACCESS[k];
    const sub = [
      c.authId ? (c.claimedAt ? `entró el ${day(c.claimedAt)}` : 'ya usa la app') : '',
      c.invitedAt ? `invitado el ${day(c.invitedAt)}` : '',
      !c.email ? 'sin correo' : '',
    ].filter(Boolean).join(' · ');
    const btn = !c.authId && c.email ? `<button class="btn sm" data-a="invite-one" data-id="${c.id}">${c.invitedAt ? 'Reenviar' : 'Invitar'}</button>` : '';
    return `<div class="list-item acc-row">
      <div class="avatar">${initials(c.name)}</div>
      <div class="grow clickable" data-a="client-open" data-id="${c.id}"><div class="ellipsis" style="font-weight:600">${esc(c.name)}</div>
        <div class="muted small ellipsis">${esc(sub || c.email || '')}</div></div>
      <span class="pill ${a.cls} acc-pill">${a.ic} ${a.short}</span>${btn}</div>`;
  };
  return `
    <div class="page-title"><h1>En la app</h1><div class="row wrap">
      ${toInvite.length ? `<button class="btn primary" data-a="access-invite" title="Mandar la invitación a quien aún no ha entrado">✉️ Invitar a ${toInvite.length}</button>` : ''}</div></div>
    ${tabs}
    <div class="card acc-hero">
      <div class="acc-hero-top"><div><div class="acc-big">${inside}<small>/${all.length}</small></div><div class="muted small">socios activos ya están dentro de la app</div></div>
        <div class="acc-pct">${pct}%</div></div>
      <div class="acc-bar">${['qr', 'inv', 'pend'].map(k => { const n = by(k).length; return n ? `<i style="--k:${ACCESS[k].k};flex:${n}" title="${ACCESS[k].label}: ${n}"></i>` : ''; }).join('')}<i class="rest" style="flex:${Math.max(by('none').length, all.length ? 0 : 1)}"></i></div>
    </div>
    <div class="grid-stats acc-stats">${Object.entries(ACCESS).map(([k, a]) => `
      <button class="card kpi acc-kpi ${f === k ? 'on' : ''}" style="--k:${a.k}" data-a="access-filter" data-f="${f === k ? 'all' : k}">
        <div class="kpi-ic">${a.ic}</div><div><div class="v">${by(k).length}</div><div class="l">${a.label}</div></div></button>`).join('')}</div>
    <div class="tabs">${[['all', `Todos (${all.length})`], ['in', `📱 Dentro (${inside})`], ...Object.entries(ACCESS).map(([k, a]) => [k, `${a.ic} ${a.short} (${by(k).length})`])]
      .map(([k, l]) => `<button class="${f === k ? 'active' : ''}" data-a="access-filter" data-f="${k}">${l}</button>`).join('')}</div>
    <input class="search" placeholder="Buscar socio…" value="${esc(state.search)}" data-input="search">
    ${list.length ? `<div class="card list">${list.map(row).join('')}</div>` : '<div class="card empty">Nadie en esta lista.</div>'}
    <p class="muted small acc-note">📷 <b>Con el QR</b>: entró él solo con su correo, sin que le mandaras la invitación. ✉️ <b>Con invitación</b>: entró después de que le mandaras el correo.${window.SERVER && !accessPeople().some(c => c.claimedAt) ? ' La fecha de entrada saldrá cuando se aplique la actualización 10 de la base de datos.' : ''}</p>`;
}

Object.assign(actions, {
  'access-filter': d => { state.accessFilter = d.f; render(); },
  'access-invite': () => openInvite(accessPeople().filter(c => !c.authId && c.email).map(c => c.id)),
});
