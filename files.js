// Dateianhänge: werden im App-Ordner deines OneDrive abgelegt
// (Apps/Unterrichtsplaner/Anhänge/<Stunde>/...). Die App braucht dafür
// keine zusätzlichen Berechtigungen.

import { getToken } from './auth.js';
import { uid } from './util.js';

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive';
export const MAX_SIZE = 100 * 1024 * 1024;
const SIMPLE_LIMIT = 4 * 1024 * 1024;
const CHUNK = 327680 * 16; // 5 MB, Vielfaches von 320 KB (Vorgabe von OneDrive)

const safeName = (n) => n.replace(/[\\/:*?"<>|#%]/g, '_').replace(/^\.+/, '_').slice(0, 120) || 'Datei';

export async function uploadFile(lessonKey, file, onProgress = () => {}) {
  if (file.size > MAX_SIZE) throw new Error('Datei ist größer als 100 MB');
  const path = ['Anhänge', lessonKey, safeName(file.name)].map(encodeURIComponent).join('/');
  const token = await getToken();
  const auth = { Authorization: `Bearer ${token}` };
  let item;
  if (file.size <= SIMPLE_LIMIT) {
    const r = await fetch(`${GRAPH}/special/approot:/${path}:/content?@microsoft.graph.conflictBehavior=rename`, { method: 'PUT', headers: auth, body: file });
    if (!r.ok) throw new Error(`Hochladen fehlgeschlagen (${r.status})`);
    item = await r.json();
    onProgress(1);
  } else {
    const s = await fetch(`${GRAPH}/special/approot:/${path}:/createUploadSession`, {
      method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'rename' } }),
    });
    if (!s.ok) throw new Error(`Hochladen fehlgeschlagen (${s.status})`);
    const { uploadUrl } = await s.json();
    for (let start = 0; start < file.size; start += CHUNK) {
      const end = Math.min(start + CHUNK, file.size);
      // Die Upload-Adresse enthält ihre eigene Berechtigung – kein Token mitsenden
      const r = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Range': `bytes ${start}-${end - 1}/${file.size}` }, body: file.slice(start, end) });
      if (!r.ok) throw new Error(`Hochladen fehlgeschlagen (${r.status})`);
      onProgress(end / file.size);
      if (r.status === 200 || r.status === 201) item = await r.json();
    }
  }
  return { id: uid(), name: item.name, size: item.size, itemId: item.id, webUrl: item.webUrl };
}

export async function deleteFile(itemId) {
  const token = await getToken();
  const r = await fetch(`${GRAPH}/items/${encodeURIComponent(itemId)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok && r.status !== 404) throw new Error(`Löschen fehlgeschlagen (${r.status})`);
}

// Mehrere Dateien an eine Stunde hängen (Knopf oder Hineinziehen)
// setStatus(text) zeigt den Fortschritt; Rückgabe: Anzahl angehängter Dateien
export async function attachFiles(slot, files, setStatus = () => {}) {
  const { store } = await import('./store.js');
  if (store.mode === 'demo') { alert('Dateien anhängen geht nach der Anmeldung – sie werden in deinem OneDrive gespeichert.'); return 0; }
  let n = 0;
  for (const file of files) {
    if (file.size > MAX_SIZE) { alert(`„${file.name}“ ist größer als 100 MB.`); continue; }
    if (!file.size && !file.type) { alert(`„${file.name}“ ist ein Ordner – bitte einzelne Dateien ziehen.`); continue; }
    try {
      setStatus(`„${file.name}“ wird hochgeladen …`);
      const att = await uploadFile(slot.key, file, (p) => setStatus(`„${file.name}“ wird hochgeladen … ${Math.round(p * 100)} %`));
      store.editSlot(slot, { files: [...(store.doc.lessons[slot.key]?.files || []), att] });
      n++;
    } catch (err) { alert(`„${file.name}“: ${err.message}`); }
  }
  setStatus('');
  return n;
}

// Element als Ablage für Dateien aus dem Explorer/Finder
export function fileDropZone(el, onFiles) {
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  let depth = 0;
  el.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; el.classList.add('file-over'); });
  el.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  el.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) el.classList.remove('file-over'); });
  el.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); e.stopPropagation();
    depth = 0; el.classList.remove('file-over');
    const files = [...e.dataTransfer.files];
    if (files.length) onFiles(files);
  });
  return el;
}
