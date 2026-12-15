import { h, getStart } from './util.js';
import { isConfigured } from './config.js';
import { store } from './store.js';
import { getMode, setMode, initAuth, login, logout, startIdleTimer, currentAccount } from './auth.js';
import { startSync, onStatus, syncNow, isDirty, syncInfo, loginAgain, saveNow, firstSyncDone } from './sync.js';
import { dialog } from './views/dialogs.js';
import { applyTheme, toggleTheme } from './theme.js';
import { weekKey } from './dates.js';
import { renderWeek } from './views/week.js';
import { renderLesson } from './views/lesson.js';
import { renderTemplate } from './views/template.js';
import { renderSettings } from './views/settings.js';
import { renderToday } from './views/today.js';
import { renderJahresplan, maybeYearEnd } from './views/jahresplan.js';
import { renderIdeas } from './views/ideas.js';
import { renderSus } from './views/sus.js';
import { openSearch } from './views/search.js';
import { feature } from './views/layout.js';
import { dayTiles, slotTime } from './store.js';
import { ymd, parseYmd } from './dates.js';
import { isSchoolDay } from './ferien.js';
import { toast, VERSION } from './util.js';

const app = document.getElementById('app');
let main;

async function boot() {
  const mode = getMode();
  if (!mode) return renderStart();

  if (mode !== 'demo') {
    if (!isConfigured()) { setMode(null); return renderStart(); }
    const acc = await initAuth(mode);
    // Anmelde-Rückgabe aus der Adresse entfernen
    if (/[#&](code|state|error)=/.test(location.hash)) history.replaceState(null, '', location.pathname);
    if (!acc) return renderLogin(mode);
  }

  store.load(mode);
  renderShell(mode);
  addEventListener('hashchange', route);
  route();
  // Suche: Strg+K (Mac: ⌘K)
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
  });
  store.subscribe((info) => {
    // Fremde Änderung: neu zeichnen, außer man tippt gerade
    if (info.remote && main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    route();
  });

  if (mode !== 'demo') startSync();
  // Heute-Ansicht jede Minute aktualisieren (außer man tippt gerade)
  setInterval(() => {
    const onToday = /^#\/heute/.test(location.hash) || (!location.hash.replace(/^#\/?/, '') && getStart() === 'heute');
    if (onToday && document.visibilityState === 'visible' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) route();
  }, 60_000);
  if (mode === 'shared') {
    // Inaktiv: erst alles speichern; klappt das nicht, angemeldet bleiben (sonst gingen Daten verloren)
    startIdleTimer(async () => { if (await saveNow()) await logout(); else toast('Noch nicht gespeichert – bitte „Jetzt speichern“ und dann abmelden'); });
    addEventListener('beforeunload', (e) => { if (isDirty()) { syncNow(); e.preventDefault(); e.returnValue = ''; } });
  }
  // Dateien, die daneben fallen gelassen werden, nicht im Browser öffnen
  for (const ev of ['dragover', 'drop']) addEventListener(ev, (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js');
  // Nach einem Update kurz Bescheid geben
  try {
    const last = localStorage.getItem('planer.version');
    if (last && last !== VERSION) setTimeout(() => toast(`Aktualisiert auf Version ${VERSION}`), 800);
    localStorage.setItem('planer.version', VERSION);
  } catch { /* egal */ }
}

// ── Start & Anmeldung ───────────────────────────────────────

function renderStart() {
  const configured = isConfigured();
  const choose = (mode) => { setMode(mode); location.hash = ''; location.reload(); };
  const deviceStep = h('div', { class: 'stack gap10', hidden: true },
    h('b', null, 'Ist das dein eigenes Gerät?'),
    h('button', { class: 'choice', onclick: () => choose('own') },
      h('b', null, 'Ja – mein iPhone / mein PC'),
      h('span', null, 'Angemeldet bleiben, funktioniert auch offline.')),
    h('button', { class: 'choice', onclick: () => choose('shared') },
      h('b', null, 'Nein – Schul-PC oder fremdes Gerät'),
      h('span', null, `Nichts bleibt gespeichert, Abmeldung beim Schließen bzw. nach Inaktivität.`)),
  );
  const loginBtn = h('button', { class: 'btn big', onclick: () => { loginBtn.hidden = true; deviceStep.hidden = false; } }, 'Mit Schulkonto anmelden');
  app.replaceChildren(h('div', { class: 'start-screen' }, h('div', { class: 'start-card stack gap16' },
    h('div', { class: 'logo', 'aria-hidden': 'true' }),
    h('h1', null, 'Mein Unterrichtsplaner'),
    h('p', { class: 'muted' }, 'Wochenplanung, Reflexion und Notizen – gespeichert in deinem OneDrive.'),
    configured ? loginBtn : h('p', { class: 'notice small' }, 'Die Anmeldung ist noch nicht eingerichtet (siehe ANLEITUNG.md, Schritt 3). Du kannst die App aber schon ausprobieren.'),
    configured ? deviceStep : null,
    h('button', { class: 'btn ghost', onclick: () => choose('demo') }, 'Ohne Anmeldung ausprobieren (Demo)'),
  )));
}

function renderLogin(mode) {
  app.replaceChildren(h('div', { class: 'start-screen' }, h('div', { class: 'start-card stack gap16' },
    h('div', { class: 'logo', 'aria-hidden': 'true' }),
    h('h1', null, 'Anmelden'),
    h('p', { class: 'muted' }, mode === 'own' ? 'Eigenes Gerät: Du bleibst angemeldet.' : 'Schul-PC: Nach dem Schließen bist du abgemeldet.'),
    h('button', { class: 'btn big', onclick: () => login() }, 'Mit Microsoft anmelden'),
    h('button', { class: 'link-btn', onclick: () => { setMode(null); location.reload(); } }, 'Zurück'),
  )));
}

// ── Grundgerüst ─────────────────────────────────────────────

const NAV = [
  ['heute', 'Heute', 'M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'],
  ['woche', 'Woche', 'M3 5h18v15H3zM3 10h18M8 3v4M16 3v4'],
  ['jahresplan', 'Jahresplan', 'M4 19V5M4 19h16M8 15l3-4 3 2 5-6M17 7h2v2'],
  ['ideen', 'Ideen', 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z'],
  ['sus', 'SuS', 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8'],
  ['vorlage', 'Vorlage A/B', 'M4 4h16v16H4zM4 9h16M4 14h16M9 4v16M14 4v16'],
  ['einstellungen', 'Einstellungen', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'],
];

const icon = (d) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ico');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  svg.appendChild(p);
  return svg;
};

const SEARCH = 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5';
const MOON = 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z';

function openSyncInfo() {
  const i = syncInfo();
  const when = (t) => (t ? new Date(t).toLocaleString('de-AT', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'noch nie (auf diesem Gerät)');
  const text = { idle: 'Bereit', syncing: 'Speichert gerade …', ok: 'Alles in OneDrive gespeichert', pending: 'Änderungen warten aufs Speichern', offline: 'Offline – wird gespeichert, sobald Internet da ist', error: 'Speichern fehlgeschlagen', login: 'Die Anmeldung ist abgelaufen' }[i.status];
  const acc = currentAccount();
  dialog('Speichern in OneDrive',
    h('p', null, h('b', null, text)),
    h('p', { class: 'small' }, 'Zuletzt erfolgreich gespeichert: ', h('b', null, when(i.lastOk))),
    acc ? h('p', { class: 'small muted' }, 'Angemeldet als ', acc.username || acc.name || '?', ' – Daten in: OneDrive → Apps → Planer') : null,
    i.dirty ? h('p', { class: 'small' }, 'Deine Änderungen sind auf diesem Gerät sicher und werden nach OneDrive übertragen, sobald es klappt.') : null,
    i.lastError ? h('p', { class: 'small warn' }, 'Letzter Fehler: ', i.lastError) : null,
    i.status === 'login' ? h('p', { class: 'small' }, 'Nach einiger Zeit verlangt Microsoft eine neue Anmeldung. Danach wird automatisch weitergespeichert.') : null,
    h('div', { class: 'row gap8 end wrap' },
      h('button', { class: 'btn ghost', value: 'close' }, 'Schließen'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => loginAgain() }, 'Neu anmelden'),
      h('button', { class: 'btn', value: 'ok', onclick: () => { syncNow(); toast('Speichern gestartet'); } }, 'Jetzt speichern')));
}

function renderShell(mode) {
  const syncPill = h('button', { type: 'button', class: 'sync', role: 'status', title: 'Speicherstatus anzeigen', onclick: () => mode !== 'demo' && openSyncInfo() });
  const labels = { idle: '', syncing: 'speichert …', ok: '✓ in OneDrive', pending: 'Änderungen warten', offline: 'offline – wird später gespeichert', error: '⚠ Speichern fehlgeschlagen', login: '⚠ Neu anmelden' };
  // Hinweis beim ersten Laden (v. a. Schul-PC: dort ist anfangs nichts auf dem Gerät)
  const banner = h('div', { class: 'load-banner', role: 'status', hidden: true });
  const isEmpty = () => !Object.keys(store.doc.lessons || {}).length && !Object.keys(store.doc.template?.A || {}).length && !Object.keys(store.doc.template?.B || {}).length;
  if (mode === 'demo') { syncPill.textContent = 'Demo – nur in diesem Browser'; syncPill.className = 'sync demo'; }
  else onStatus((s) => {
    syncPill.textContent = labels[s]; syncPill.className = `sync s-${s}`;
    const empty = isEmpty();
    if (empty && !firstSyncDone() && (s === 'syncing' || s === 'idle' || s === 'pending')) {
      banner.hidden = false; banner.className = 'load-banner';
      banner.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Deine Daten werden aus OneDrive geladen …');
      document.body.classList.add('loading-data'); // nichts anklicken, bevor die Daten da sind
      return;
    }
    document.body.classList.remove('loading-data');
    if (empty && (s === 'error' || s === 'login' || s === 'offline')) {
      const i = syncInfo();
      banner.hidden = false; banner.className = 'load-banner bad';
      banner.replaceChildren(
        h('span', { class: 'grow' }, h('b', null, 'Deine Daten konnten nicht geladen werden. '),
          s === 'login' ? 'Bitte neu anmelden.' : s === 'offline' ? 'Kein Internet.' : (i.lastError || '')),
        h('button', { class: 'btn small', onclick: () => syncNow() }, 'Nochmal versuchen'),
        h('button', { class: 'btn ghost small', onclick: () => loginAgain() }, 'Neu anmelden'));
    } else banner.hidden = true;
  });

  const nav = h('nav', { class: 'nav', 'aria-label': 'Hauptnavigation' }, NAV.map(([id, label, d]) =>
    h('a', { href: `#/${id}`, 'data-nav': id, title: label }, icon(d), h('span', { class: 'lbl-long' }, label), h('span', { class: 'lbl-short' }, { einstellungen: 'Optionen', jahresplan: 'Jahr' }[id] || label))));

  main = h('main', { id: 'main' });
  app.replaceChildren(
    h('div', { class: 'shell' },
      h('header', { class: 'topbar' },
        h('a', { class: 'brand', href: '#/woche' }, h('span', { class: 'logo sm', 'aria-hidden': 'true' }), 'Mein Planer'),
        nav,
        h('div', { class: 'grow' }),
        h('button', { class: 'icon-btn search-btn', 'aria-label': 'Suchen (Strg+K)', title: 'Suchen (Strg+K)', onclick: () => openSearch() }, icon(SEARCH)),
        h('button', { class: 'btn small now-btn', title: 'Direkt in die aktuelle (oder nächste) Stunde', onclick: goNow }, '▶ Jetzt'),
        syncPill,
        mode === 'shared' ? h('span', { class: 'badge' }, 'Schul-PC') : null,
        mode === 'shared' ? h('button', { class: 'btn ghost small', onclick: async (e) => {
          const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'speichert …';
          const ok = await saveNow();
          if (!ok && !confirm('Noch nicht alles ist in OneDrive gespeichert. Trotzdem abmelden? Dann gehen die letzten Änderungen verloren.')) { btn.disabled = false; btn.textContent = 'Abmelden'; return; }
          await logout();
        } }, 'Abmelden') : null,
        h('button', { class: 'icon-btn', 'aria-label': 'Hell/Dunkel umschalten', onclick: toggleTheme }, icon(MOON)),
      ),
      banner,
      main,
    ),
  );
  if (currentAccount()) document.title = 'Mein Planer';
}

// „▶ Jetzt“: aktuelle Stunde, sonst die nächste heute, sonst die letzte heute
export function nowTarget(d = new Date()) {
  const date = ymd(d);
  if (!isSchoolDay(date)) return null;
  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const doc = store.doc;
  const tiles = dayTiles(doc, date).filter((t) => !t.slot.lesson?.entfaellt).map((t) => ({
    t, start: slotTime(doc, t.periods[0])?.start || '', end: slotTime(doc, t.periods[t.periods.length - 1])?.end || '',
  }));
  const hit = tiles.find((x) => x.start <= hhmm && hhmm < x.end) || tiles.find((x) => x.start > hhmm) || tiles.at(-1);
  return hit ? `#/stunde/${date}/${hit.t.periods[0]}` : null;
}

function goNow() {
  const target = nowTarget();
  if (target) location.hash = target;
  else { toast('Heute keine Stunden'); location.hash = '#/heute'; }
}

// Zuletzt angesehene Woche merken (z. B. beim Planen am Wochenende für die nächste Woche).
// Nach 6 Stunden ohne Nutzung beginnt die Woche-Ansicht wieder bei der aktuellen Woche.
const LAST_WEEK = 'planer.lastWeek';
function rememberWeek(wk) { try { localStorage.setItem(LAST_WEEK, JSON.stringify({ wk, t: Date.now() })); } catch { /* egal */ } }
function rememberedWeek() {
  try {
    const r = JSON.parse(localStorage.getItem(LAST_WEEK) || 'null');
    if (r && /^\d{4}-W\d{2}$/.test(r.wk) && Date.now() - r.t < 6 * 3600_000) return r.wk;
  } catch { /* egal */ }
  return null;
}

function route() {
  const raw = location.hash.replace(/^#\/?/, '').split('#')[0];
  const [view, a, b, c] = raw.split('/');
  const active = view === 'stunde' ? 'woche' : view || getStart();
  for (const el of document.querySelectorAll('[data-nav]')) {
    el.classList.toggle('on', el.dataset.nav === active);
    if (el.dataset.nav === 'sus') el.hidden = !feature('susnotizen');
  }
  const scrollY = window.scrollY;
  switch (view) {
    case 'stunde': if (/^\d{4}-\d{2}-\d{2}$/.test(a || '')) rememberWeek(weekKey(parseYmd(a))); renderLesson(main, a, b); break;
    case 'vorlage': renderTemplate(main); break;
    case 'einstellungen': renderSettings(main); break;
    case 'heute': renderToday(main); break;
    case 'jahresplan': renderJahresplan(main, a, b, c); break;
    case 'ideen': renderIdeas(main); break;
    case 'sus': renderSus(main, a); break;
    case 'woche':
      if (a && /^\d{4}-W\d{2}$/.test(a)) { rememberWeek(a); renderWeek(main, a); break; }
    // fallthrough
    default:
      if (!view && getStart() === 'heute') renderToday(main);
      else { const wk = rememberedWeek() || weekKey(new Date()); rememberWeek(wk); renderWeek(main, wk); }
  }
  if (route.last === raw) window.scrollTo(0, scrollY); else window.scrollTo(0, 0);
  if (!route.yearChecked) { route.yearChecked = true; try { maybeYearEnd(); } catch (e) { console.warn(e); } }
  route.last = raw;
}

// Häufige Anmeldefehler verständlich erklären
function loginHelp(msg) {
  const code = (/AADSTS(\d+)/.exec(msg) || [])[1];
  const text = {
    50011: 'Die Adresse passt nicht zur App-Registrierung. Öffne den Planer genau über die gewohnte Adresse (ohne „index.html“ am Ende).',
    50020: 'Dieses Konto gehört nicht zur Schule. Bitte mit dem Schulkonto anmelden.',
    700016: 'Die App ist in diesem Microsoft-Konto nicht registriert. Bitte mit dem Schulkonto anmelden.',
    65001: 'Die App ist für dein Konto noch nicht freigegeben. Bitte einmal am eigenen Gerät anmelden und zustimmen – oder die Schul-IT um Freigabe bitten.',
    90094: 'Die Schul-IT muss die App einmal freigeben (Administratorzustimmung).',
    90095: 'Die Schul-IT muss die App einmal freigeben (Administratorzustimmung).',
    53003: 'Eine Richtlinie der Schule blockiert die Anmeldung auf diesem Gerät. Das kann nur die Schul-IT ändern.',
    53000: 'Dieses Gerät erfüllt die Vorgaben der Schule nicht (verwaltetes Gerät nötig). Das kann nur die Schul-IT ändern.',
  }[code];
  return h('p', null, text || 'Die Anmeldung hat nicht geklappt. Bitte „Neu starten“ und noch einmal anmelden. Klappt es weiterhin nicht, schick einen Screenshot dieser Seite.');
}

// Start (am Ende, damit alle Konstanten oben schon definiert sind)
applyTheme();
boot().catch((e) => {
  console.error(e);
  app.replaceChildren(h('div', { class: 'start-screen' }, h('div', { class: 'start-card stack gap12' },
    h('h1', null, 'Da ist etwas schiefgelaufen'),
    loginHelp(String(e?.errorMessage || e?.message || e)),
    h('details', { class: 'small muted' }, h('summary', null, 'Technische Meldung'), h('p', null, String(e?.errorCode || ''), ' ', String(e?.message || e))),
    h('button', { class: 'btn', onclick: () => { setMode(null); sessionStorage.clear(); location.hash = ''; location.replace(location.pathname.replace(/index\.html$/, '')); } }, 'Neu starten'))));
});
