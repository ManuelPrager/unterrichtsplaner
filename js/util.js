// Kleine Hilfsfunktionen: DOM-Aufbau (ohne innerHTML), Datum, IDs.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk, sv);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = Boolean(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

// Inhalt ersetzen (überspringt null/false wie h())
export function setKids(el, ...children) { el.replaceChildren(); append(el, children); return el; }

// Version der App (bei jedem Update erhöhen)
export const VERSION = '2.11';

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const now = () => Date.now();

export function debounce(fn, ms) {
  let t;
  const wrapped = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  wrapped.flush = (...a) => { clearTimeout(t); fn(...a); };
  wrapped.cancel = () => clearTimeout(t);
  return wrapped;
}

// Textarea wächst mit dem Inhalt
export function autoGrow(ta) {
  const fit = () => { ta.style.setProperty('height', 'auto'); ta.style.setProperty('height', ta.scrollHeight + 2 + 'px'); };
  ta.addEventListener('input', fit);
  requestAnimationFrame(fit);
  return ta;
}

export const SUBJECT_COLORS = ['#2F5FD0', '#C0661F', '#2E8B62', '#8A4FC8', '#C23B5A', '#0E8A9A', '#8A6D1F', '#5B6472'];

// Etikettfarben für Klassen (weiße Schrift gut lesbar)
export const CLASS_COLORS = ['#A8467C', '#6E4DC9', '#2B7D50', '#2563B8', '#8A6A00', '#0F6E7C', '#B3401E', '#5B6472'];

// Nur sichere Link-Arten zulassen
export function safeUrl(url) {
  const u = String(url || '').trim();
  if (/^#\/stunde\/\d{4}-\d{2}-\d{2}\/\d+$/.test(u)) return u;
  if (/^(https?:|onenote:)/i.test(u)) return u;
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)) return 'https://' + u;
  return null;
}

export function fmtSize(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
  return (n / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
}

export function toast(msg) {
  for (const old of document.querySelectorAll('.toast')) old.remove(); // nie zwei übereinander
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
}

// Startseite pro Gerät ('woche' | 'heute')
export function getStart() {
  return localStorage.getItem('planer.start') || sessionStorage.getItem('planer.start') || 'woche';
}
export function setStart(v, shared = false) {
  localStorage.removeItem('planer.start'); sessionStorage.removeItem('planer.start');
  (shared ? sessionStorage : localStorage).setItem('planer.start', v);
}
