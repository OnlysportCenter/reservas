// ============================================================
//  1) INSTALAR LA APP ANTES DE ENTRAR
//  En el móvil (fuera de la app instalada) se enseña primero «Instala la app» y después el correo.
//  Así el socio pide el código una sola vez, ya dentro de la app instalada: en iPhone (y en algunos
//  Android) el navegador y la app instalada NO comparten la sesión.
//  - Android (Chrome, Edge, Samsung Internet): botón «Instalar la app» (evento beforeinstallprompt).
//  - iPhone/iPad: Apple no deja instalar con un botón: guía corta (Compartir › Añadir a pantalla de inicio).
//  - Ya instalada (display-mode: standalone): no se enseña nada.
//
//  2) CABECERA EN SU SITIO
//  En la app instalada, el iPhone (y a veces Android) puede dejar la página «colgada» desplazada hacia
//  abajo después del rebote del scroll o de cerrar el teclado, sobre todo si la pantalla se repinta en
//  ese momento: queda una franja vacía encima de la cabecera negra. Aquí se quita el rebote del todo y,
//  si aun así la cabecera no está arriba del todo, se recoloca sola.
// ============================================================
const INSTALL = { prompt: null, installed: false };
const SKIP_KEY = 'reservas-sin-instalar';            // «prefiero el navegador» (solo esta visita)
const CARD_KEY = 'reservas-instalar-luego';          // «ahora no» en la tarjeta de dentro (7 días)
const ua = () => navigator.userAgent || '';
const isAndroid = () => /Android/i.test(ua());
const isMobileDevice = () => isIOS() || isAndroid();
const iosVer = () => { const m = ua().match(/OS (\d+)_(\d+)/); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };
const iosAtLeast = (a, b) => { const [x, y] = iosVer(); return x > a || (x === a && y >= b); };
// Navegadores dentro de otras apps (Instagram, Facebook, Google…): ahí no se puede instalar
const inAppBrowser = () => /FBAN|FBAV|FB_IAB|FBIOS|Instagram|WhatsApp|Line\/|GSA\/|Snapchat|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Pinterest|Twitter|; wv\)/i.test(ua());
const iosBrowser = () => /CriOS/.test(ua()) ? 'Chrome' : /EdgiOS/.test(ua()) ? 'Edge' : /FxiOS/.test(ua()) ? 'Firefox' : inAppBrowser() ? 'app' : 'Safari';
const IOS_ADD = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>';
// Abrir esta misma página en Chrome desde el navegador de otra app (Android)
const chromeIntent = () => `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(location.href)};end`;
const DOTS = '<b style="font-size:17px;line-height:0">⋮</b>';

if (isStandalone()) document.documentElement.classList.add('standalone');

// Android: el navegador avisa de que se puede instalar; se guarda para el botón
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL.prompt = e; installRefresh(); });
window.addEventListener('appinstalled', () => { INSTALL.installed = true; INSTALL.prompt = null; installRefresh(); });

// ¿Se enseña la pantalla de instalar antes del correo?
window.installGate = () => isMobileDevice() && !isStandalone() && !sessionGet(SKIP_KEY);
function sessionGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }

// Pasos según el móvil y el navegador
function installHow() {
  if (INSTALL.installed) return `<div class="install-ok">✅ <b>¡Instalada!</b> Cierra el navegador y abre <b>Reservas</b> desde tu pantalla de inicio. Entra allí con tu correo.</div>`;
  if (isIOS()) {
    const br = iosBrowser();
    if (br === 'app') return `<div class="install-warn">⚠️ <b>Ábrelo en Safari.</b> Estás dentro de otra app (Instagram, WhatsApp, Google…) y desde aquí no se puede instalar.</div>
      <p class="install-p">Toca el menú <b>···</b> (arriba o abajo a la derecha) y elige «Abrir en Safari» o «Abrir en el navegador». Si no sale, copia el enlace y pégalo en Safari.</p>
      <button class="btn block" data-a="install-copy" style="margin-top:10px">📋 Copiar el enlace</button>`;
    // Desde iOS 16.4, Chrome y Edge también pueden añadir a la pantalla de inicio
    if (br !== 'Safari' && !(iosAtLeast(16, 4) && (br === 'Chrome' || br === 'Edge'))) return `<p class="install-p">En iPhone solo se puede instalar desde <b>Safari</b>. Abre esta página en Safari y sigue los pasos.</p>
      <button class="btn block" data-a="install-copy">Copiar el enlace</button>`;
    return `<ol class="install-steps">
      <li>Toca <b>Compartir</b> <span class="install-ic">${IOS_SHARE}</span> ${br === 'Safari' ? '(abajo; si no lo ves, toca antes <b>···</b>)' : '(arriba, junto a la dirección)'}.</li>
      <li>Baja y elige <b>Añadir a pantalla de inicio</b> <span class="install-ic">${IOS_ADD}</span>.</li>
      <li>Pulsa <b>Añadir</b>.</li>
      <li>Abre <b>Reservas</b> desde el icono nuevo y entra allí con tu correo.</li></ol>`;
  }
  if (INSTALL.prompt) return `<button class="btn primary block install-btn" data-a="install-now">📲 Instalar la app</button>
    <p class="muted small install-p">Después ábrela desde el icono de tu pantalla de inicio y entra allí con tu correo.</p>`;
  // Android dentro de otra app (Instagram, Facebook, WhatsApp, TikTok…): no se puede instalar
  if (inAppBrowser()) return `<div class="install-warn">⚠️ <b>Ábrelo en Chrome.</b> Estás dentro de otra app (Instagram, WhatsApp, TikTok…) y desde aquí no se puede instalar.</div>
    <a class="btn primary block install-btn" href="${chromeIntent()}">Abrir en Chrome</a>
    <button class="btn block" data-a="install-copy" style="margin-top:8px">📋 Copiar el enlace</button>
    <p class="muted small install-p">Si el botón no hace nada, toca el menú ${DOTS} de arriba y elige «Abrir en Chrome» (o «Abrir en el navegador»), o pega el enlace en Chrome.</p>`;
  const steps = /SamsungBrowser/.test(ua())
    ? '<li>Toca el menú <b>≡</b> (abajo a la derecha).</li><li>Elige <b>Añadir página a › Pantalla de inicio</b> (o <b>Instalar</b> si sale en la barra de la dirección).</li>'
    : /Firefox\//.test(ua())
    ? `<li>Toca el menú ${DOTS} (arriba o abajo a la derecha).</li><li>Elige <b>Añadir a pantalla de inicio</b> (o <b>Instalar</b>) y confirma.</li>`
    : `<li>Toca el menú ${DOTS} (arriba a la derecha).</li><li>Elige <b>Instalar aplicación</b> o <b>Añadir a pantalla de inicio</b> y confirma.</li>`;
  return `<ol class="install-steps">${steps}
    <li>Abre <b>Reservas</b> desde el icono nuevo y entra allí con tu correo.</li></ol>
    <p class="muted small install-p">¿No te sale? Ábrela en <b>Chrome</b>: es donde mejor se instala.</p>`;
}

// Pantalla antes del correo (la usa renderLogin de remote.js)
window.installScreenHTML = () => `<div class="install-screen" data-install="screen">
    <h2 class="install-h">Primero, instala la app</h2>
    <p class="muted install-p">Así entras con tu correo <b>una sola vez</b>, ya desde el icono de tu pantalla de inicio.</p>
    ${installHow()}
    <button class="btn ghost sm block install-skip" data-a="install-skip">Prefiero usarla en el navegador</button>
    ${isIOS() ? '<p class="muted small install-p">En iPhone, el navegador y la app instalada no comparten la sesión: si entras aquí, tendrás que volver a entrar desde el icono.</p>' : ''}
  </div>`;
// Recordatorio encima del correo para quien eligió el navegador
window.installHintHTML = () => isMobileDevice() && !isStandalone() ? `<div class="install-hint">📲 ¿La vas a instalar? Hazlo <b>antes</b> de entrar. <button class="legal-link" data-a="install-show">Ver cómo</button></div>` : '';

// Tarjeta dentro de la app (socio que entró desde el navegador del móvil)
function installLater() { try { const t = Number(localStorage.getItem(CARD_KEY) || 0); return t && Date.now() - t < 7 * 86400000; } catch (e) { return false; } }
window.installCard = u => {
  if (!u || u.role !== 'client' || !isMobileDevice() || isStandalone() || installLater()) return '';
  return `<div class="card push-ask" data-install="card" style="margin-bottom:12px">
    <div class="row" style="gap:10px;align-items:flex-start"><span style="font-size:24px;line-height:1">📲</span>
      <div class="grow"><b>Instala la app en tu pantalla de inicio</b>
        <p class="muted small" style="margin:2px 0 8px">Se abre como una app y te llegan los avisos. ${isIOS() ? 'En iPhone tendrás que poner tu correo una vez más al abrirla desde el icono.' : 'Si al abrirla te pide el correo, entra una vez más y ya no te lo volverá a pedir.'}</p>
        ${installHow()}
        <div class="row wrap" style="gap:8px;margin-top:10px"><button class="btn ghost sm" data-a="install-later">Ahora no</button></div></div></div></div>`;
};

// Repinta solo el trozo de instalar (sin tocar lo que el socio esté escribiendo)
function installRefresh() {
  const el = document.querySelector('[data-install]');
  if (!el) return;
  const html = el.dataset.install === 'screen' ? window.installScreenHTML() : window.installCard(typeof me === 'function' ? me() : null);
  if (html) el.outerHTML = html; else el.remove();
}

Object.assign(actions, {
  'install-now': async () => {
    const p = INSTALL.prompt; if (!p) return;
    INSTALL.prompt = null;
    try { p.prompt(); const r = await p.userChoice; if (r && r.outcome === 'accepted') INSTALL.installed = true; } catch (e) { console.error(e); }
    installRefresh();
  },
  'install-skip': () => { try { sessionStorage.setItem(SKIP_KEY, '1'); } catch (e) {} window.renderLogin(); },
  'install-show': () => { try { sessionStorage.removeItem(SKIP_KEY); } catch (e) {} window.renderLogin(); },
  'install-later': () => { try { localStorage.setItem(CARD_KEY, String(Date.now())); } catch (e) {} render(); },
  'install-copy': async () => {
    const url = location.origin + location.pathname;
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado: pégalo en Safari', 'ok'); }
    catch (e) { toast(url); }
  },
});

// En la app instalada, que el móvil no borre la sesión guardada por falta de espacio
if (isStandalone() && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- 2) Cabecera en su sitio ----------
(function () {
  let t = 0, touching = false;
  function fixViewport() {
    if (touching) return;
    if (document.activeElement && document.activeElement.matches && document.activeElement.matches('input, textarea, select')) return;   // teclado abierto
    const y = window.scrollY;
    const bar = document.querySelector('.topbar');
    const off = bar ? bar.getBoundingClientRect().top : 0;
    const vv = window.visualViewport;
    const vvOff = vv && vv.scale <= 1.01 ? vv.offsetTop : 0;   // con zoom de dos dedos no se toca
    // App instalada en el móvil: la página no se desplaza nunca (solo el contenido de en medio), así que va a 0
    const fixed = typeof scrollBox === 'function' && !!scrollBox();
    if (y < 0 || off > 1 || vvOff > 1 || (fixed && y > 0)) {
      const to = fixed ? 0 : Math.max(0, y);
      window.scrollTo(0, to + 1);   // un empujón: con el mismo valor algunos iPhone no se mueven
      window.scrollTo(0, to);
    }
  }
  const later = (ms = 250) => { clearTimeout(t); t = setTimeout(fixViewport, ms); };
  window.fixViewport = fixViewport;
  document.addEventListener('touchstart', () => { touching = true; }, { passive: true });
  document.addEventListener('touchend', () => { touching = false; later(450); }, { passive: true });
  document.addEventListener('touchcancel', () => { touching = false; later(450); }, { passive: true });
  window.addEventListener('scroll', () => later(), { passive: true });
  document.addEventListener('focusout', () => later(350));             // al cerrar el teclado
  window.addEventListener('pageshow', () => later(100));
  window.addEventListener('orientationchange', () => later(400));
  window.addEventListener('resize', () => later());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later(150); });   // al volver de segundo plano
  if (window.visualViewport) { visualViewport.addEventListener('resize', () => later()); visualViewport.addEventListener('scroll', () => later()); }
  // Cada vez que se repinta la pantalla
  document.addEventListener('DOMContentLoaded', () => {
    const app = document.getElementById('app');
    if (app && window.MutationObserver) new MutationObserver(() => later(60)).observe(app, { childList: true });
  });
})();
