// Abgleich mit OneDrive (App-Ordner) über Microsoft Graph.
//
// Ablauf: Datei-Infos holen → falls sich die Datei geändert hat, laden
// und mit dem lokalen Stand zusammenführen → Ergebnis hochladen, aber
// nur wenn sich die Datei seitdem nicht geändert hat (If-Match). Hat ein
// anderes Gerät dazwischen gespeichert, beginnt der Ablauf von vorn.

import { CONFIG } from './config.js';
import { getToken, reLogin, LoginNeeded } from './auth.js';
import { store, merge, normalize, hasSusData } from './store.js';
import { debounce } from './util.js';

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';

const meta = {
  eTag: null,
  dirty: false,
  lastOk: 0,
  lastError: '',
  load() {
    if (store.mode !== 'own') return;
    try { Object.assign(this, JSON.parse(localStorage.getItem('planer.meta') || '{}')); } catch { /* egal */ }
  },
  save() {
    if (store.mode === 'own') localStorage.setItem('planer.meta', JSON.stringify({ eTag: this.eTag, dirty: this.dirty, lastOk: this.lastOk, lastError: this.lastError }));
  },
};

let status = 'idle'; // idle | syncing | ok | offline | error | pending | login
let statusListeners = new Set();
let running = false;
let again = false;

export const onStatus = (fn) => { statusListeners.add(fn); fn(status, meta.dirty); };
function setStatus(s) { status = s; for (const fn of statusListeners) fn(s, meta.dirty); }
export const isDirty = () => meta.dirty;
export const syncInfo = () => ({ status, dirty: meta.dirty, lastOk: meta.lastOk, lastError: meta.lastError, startedAt });

// Nichts darf ewig hängen bleiben („speichert …“): jede Anfrage bekommt eine Frist.
class Timeout extends Error {}
function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new Timeout(`${what}: keine Antwort nach ${Math.round(ms / 1000)} s`)), ms); })]).finally(() => clearTimeout(t));
}
async function timedFetch(url, opts = {}, ms = 30_000, what = 'OneDrive') {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  catch (e) { if (e.name === 'AbortError') throw new Timeout(`${what}: keine Antwort nach ${Math.round(ms / 1000)} s`); throw e; }
  finally { clearTimeout(t); }
}

async function graph(path, opts = {}, ms) {
  const token = await withTimeout(getToken(), 25_000, 'Anmeldung');
  return timedFetch(GRAPH + path, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } }, ms);
}

const filePath = () => `:/${encodeURIComponent(CONFIG.fileName)}`;

async function fetchRemote() {
  const r = await graph(filePath());
  if (r.status === 404) return { exists: false };
  if (!r.ok) throw new Error(`OneDrive: ${r.status}`);
  const item = await r.json();
  // Einmalig vollständig laden, damit alte SuS-Daten (Version 2.5) sicher auch in OneDrive gelöscht werden
  if (item.eTag === meta.eTag && localStorage.getItem('planer.susGone')) return { exists: true, eTag: item.eTag, unchanged: true };
  const url = item['@microsoft.graph.downloadUrl'];
  const c = url ? await timedFetch(url, {}, 60_000, 'OneDrive Download') : await graph(filePath() + ':/content', {}, 60_000);
  if (!c.ok) throw new Error(`OneDrive Download: ${c.status}`);
  const raw = await c.json();
  return { exists: true, eTag: item.eTag, doc: normalize(raw), purge: hasSusData(raw) };
}

async function upload(doc, eTag) {
  const headers = { 'Content-Type': 'application/json' };
  if (eTag) headers['If-Match'] = eTag;
  else headers['If-None-Match'] = '*';
  const r = await graph(filePath() + ':/content', { method: 'PUT', headers, body: JSON.stringify(doc) }, 90_000);
  if (r.status === 412 || r.status === 409) return { conflict: true };
  if (!r.ok) throw new Error(`OneDrive Upload: ${r.status}`);
  const item = await r.json();
  return { eTag: item.eTag };
}

let startedAt = 0;

export async function syncNow() {
  if (store.mode === 'demo') return;
  // Sicherheitsnetz: hängt ein Durchlauf länger als 3 Minuten, neu beginnen
  if (running && Date.now() - startedAt > 180_000) running = false;
  if (running) { again = true; return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  running = true;
  startedAt = Date.now();
  setStatus('syncing');
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const remote = await fetchRemote();
      let local = store.doc;
      if (remote.doc) {
        const merged = merge(local, remote.doc);
        // Fremde Änderungen sofort anzeigen
        if (JSON.stringify(merged) !== JSON.stringify(local)) store.replace(merged, { remote: true });
        local = store.doc;
        meta.eTag = remote.eTag;
        const needsUpload = remote.purge || JSON.stringify(local) !== JSON.stringify(remote.doc);
        if (!needsUpload) { meta.dirty = false; localStorage.setItem('planer.susGone', '1'); break; }
      } else if (remote.unchanged && !meta.dirty) {
        break;
      }
      const up = await upload(local, remote.exists ? remote.eTag : null);
      if (up.conflict) { meta.eTag = null; continue; }
      meta.eTag = up.eTag;
      meta.dirty = false;
      localStorage.setItem('planer.susGone', '1');
      break;
    }
    if (!meta.dirty) { meta.lastOk = Date.now(); meta.lastError = ''; }
    meta.save();
    setStatus(meta.dirty ? 'pending' : 'ok');
  } catch (e) {
    console.error(e);
    meta.lastError = `${new Date().toLocaleString('de-AT')}: ${e?.message || e}`;
    meta.save();
    if (e instanceof LoginNeeded) setStatus('login');
    else setStatus(navigator.onLine ? 'error' : 'offline');
  } finally {
    running = false;
    if (again) { again = false; queued = true; setTimeout(() => { queued = false; syncNow(); }, 300); }
    else { firstDone = true; const ws = waiters; waiters = []; ws.forEach((r) => r()); }
  }
}

let queued = false;
let waiters = [];
let firstDone = false;
const whenIdle = () => (running || queued ? new Promise((r) => waiters.push(r)) : Promise.resolve());
export const firstSyncDone = () => firstDone;

// Alles sofort speichern und warten, bis es wirklich fertig ist (z. B. vor dem Abmelden).
// Ergebnis: true = alles in OneDrive
export async function saveNow(maxMs = 60_000) {
  if (store.mode === 'demo') return true;
  document.activeElement?.blur?.(); // offene Eingabe abschließen (löst „change“ aus)
  await new Promise((r) => setTimeout(r, 50));
  scheduleSync.cancel();
  const done = (async () => { await whenIdle(); await syncNow(); await whenIdle(); })();
  await Promise.race([done, new Promise((r) => setTimeout(r, maxMs))]);
  return !meta.dirty;
}

const scheduleSync = debounce(syncNow, 1500);

export function startSync() {
  meta.load();
  store.onLocalChange = () => {
    if (store.mode === 'demo') return;
    meta.dirty = true;
    meta.save();
    setStatus(navigator.onLine ? 'pending' : 'offline');
    scheduleSync();
  };
  addEventListener('online', () => syncNow());
  addEventListener('offline', () => setStatus('offline'));
  // Beim Zurückkehren zur App (z. B. iPhone) neuesten Stand holen
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60_000);
  return syncNow();
}

export const flushSync = () => scheduleSync.flush();
export const loginAgain = () => reLogin();
