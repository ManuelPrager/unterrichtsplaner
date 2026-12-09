// Tabellen einlesen: Excel (.xlsx) und CSV – ganz im Browser, nichts wird hochgeladen.

export async function readTable(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (isZip) return readXlsx(buf);
  if (/\.xls$/i.test(file.name)) throw new Error('Alte .xls-Dateien gehen nicht – bitte in Excel als .xlsx oder CSV speichern.');
  return readCsv(buf);
}

// ── CSV ──
function readCsv(buf) {
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

// ── XLSX (ZIP mit XML-Dateien) ──
async function unzip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Datei ist kein gültiges Excel-Format');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < count; n++) {
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    files[name] = { method, csize, local };
    p += 46 + nlen + xlen + clen;
  }
  return async (name) => {
    const f = files[name];
    if (!f) return null;
    const lnl = dv.getUint16(f.local + 26, true), lxl = dv.getUint16(f.local + 28, true);
    const data = buf.subarray(f.local + 30 + lnl + lxl, f.local + 30 + lnl + lxl + f.csize);
    if (f.method === 0) return new TextDecoder().decode(data);
    const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(ds).text();
  };
}

async function readXlsx(buf) {
  const get = await unzip(buf);
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const shared = [];
  const ss = await get('xl/sharedStrings.xml');
  if (ss) for (const si of xml(ss).getElementsByTagName('si')) shared.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
  // erstes Tabellenblatt laut Arbeitsmappe
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = await get('xl/workbook.xml');
  const rels = await get('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const first = xml(wb).getElementsByTagName('sheet')[0];
    const rid = first?.getAttribute('r:id') || first?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = [...xml(rels).getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid);
    if (rel) sheetPath = 'xl/' + rel.getAttribute('Target').replace(/^\/?xl\//, '').replace(/^\//, '');
  }
  const sheet = await get(sheetPath);
  if (!sheet) throw new Error('Kein Tabellenblatt gefunden');
  const rows = [];
  for (const r of xml(sheet).getElementsByTagName('row')) {
    const row = [];
    for (const c of r.getElementsByTagName('c')) {
      const ref = c.getAttribute('r') || '';
      const col = colIndex(ref.replace(/\d+/g, ''));
      const t = c.getAttribute('t');
      let v = '';
      if (t === 's') v = shared[Number(c.getElementsByTagName('v')[0]?.textContent)] ?? '';
      else if (t === 'inlineStr') v = [...c.getElementsByTagName('t')].map((x) => x.textContent).join('');
      else v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      row[col >= 0 ? col : row.length] = String(v).trim();
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows.filter((r) => r.some(Boolean));
}

function colIndex(letters) {
  if (!letters) return -1;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Kopfzeile finden und Spalten Vorname / Nachname / Klasse erkennen
export function detectColumns(rows) {
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-zäöüß]/g, '');
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = rows[i].map(norm);
    const vor = r.findIndex((x) => x === 'vorname' || x === 'vornamen' || x === 'firstname');
    const nach = r.findIndex((x) => ['nachname', 'familienname', 'zuname', 'lastname', 'name'].includes(x));
    const kl = r.findIndex((x) => x === 'klasse' || x === 'klassen' || x === 'class' || x === 'stammklasse');
    if (vor >= 0 && nach >= 0) return { header: i, vorname: vor, nachname: nach, klasse: kl };
  }
  return { header: -1, vorname: 0, nachname: 1, klasse: 2 };
}

export const normClass = (x) => String(x || '').toLowerCase().replace(/[\s.]/g, '');
