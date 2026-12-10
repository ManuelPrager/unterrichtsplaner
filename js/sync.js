// Abgleich mit OneDrive (App-Ordner) über Microsoft Graph.
//
// Ablauf: Datei-Infos holen → falls sich die Datei geändert hat, laden
// und mit dem lokalen Stand zusammenführen → Ergebnis hochladen, aber
// nur wenn sich die Datei seitdem nicht geändert hat (If-Match). Hat ein
// anderes Gerät dazwischen gespeichert, beginnt der Ablauf von vorn.

import { CONFIG } from './config.js';
import { getToken } from './auth.js';
import { store, merge, normalize, hasSusData } from './store.js';
import { debounce } from './util.js';

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';

const meta = {
  eTag: null,
  dirty: false,
  load() {
    if (store.mode !== 'own') return;
    try { Object.assign(this, JSON.parse(localStorage.getItem('planer.meta') || '{}')); } catch { /* egal */ }
  },
  save() {
    if (store.mode === 'own') localStorage.setItem('planer.meta', JSON.stringify({ eTag: this.eTag, dirty: this.dirty }));
  },
};

let status = 'idle'; // idle | syncing | ok | offline | error | pending
let statusListeners = new Set();
let running = false;
let again = false;

export const onStatus = (fn) => { statusListeners.add(fn); fn(status, meta.dirty); };
function setStatus(s) { status = s; for (const fn of statusListeners) fn(s, meta.dirty); }
export const isDirty = () => meta.dirty;

async function graph(path, opts = {}) {
  const token = await getToken();
  return fetch(GRAPH + path, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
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
  const c = url ? await fetch(url) : await graph(filePath() + ':/content');
  if (!c.ok) throw new Error(`OneDrive Download: ${c.status}`);
  const raw = await c.json();
  return { exists: true, eTag: item.eTag, doc: normalize(raw), purge: hasSusData(raw) };
}

async function upload(doc, eTag) {
  const headers = { 'Content-Type': 'application/json' };
  if (eTag) headers['If-Match'] = eTag;
  else headers['If-None-Match'] = '*';
  const r = await graph(filePath() + ':/content', { method: 'PUT', headers, body: JSON.stringify(doc) });
  if (r.status === 412 || r.status === 409) return { conflict: true };
  if (!r.ok) throw new Error(`OneDrive Upload: ${r.status}`);
  const item = await r.json();
  return { eTag: item.eTag };
}

export async function syncNow() {
  if (store.mode === 'demo') return;
  if (running) { again = true; return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  running = true;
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
    meta.save();
    setStatus(meta.dirty ? 'pending' : 'ok');
  } catch (e) {
    console.error(e);
    setStatus(navigator.onLine ? 'error' : 'offline');
  } finally {
    running = false;
    if (again) { again = false; setTimeout(syncNow, 300); }
  }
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
