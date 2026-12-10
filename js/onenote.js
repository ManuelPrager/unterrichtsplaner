// Vergangene Stunden aus OneNote übernehmen (reine Logik, ohne Oberfläche).
//
// Eine OneNote-Wochenseite ist meist eine Tabelle:
//   Raster:  | Klasse/Fach | MO | DI | MI | DO | FR | (Reflexion) |
//   Liste:   | Tag | Klasse/Fach | Kontakt | Inhalt |
// Jede Zelle wird zu einem Eintrag { label, day, text, links, refl }.

const DAY_RE = /^(mo|di|mi|do|fr)[a-z]*\.?$/i;
const DAY_NO = { mo: 1, di: 2, mi: 3, do: 4, fr: 5 };
const URL_RE = /(https?:\/\/[^\s<>"]+|onenote:[^\s<>"]+)/gi;

const clean = (s) => String(s || '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const dayOf = (s) => { const m = /^(mo|di|mi|do|fr)/i.exec(String(s || '').trim()); return m && DAY_RE.test(String(s).trim().split(/\s/)[0]) ? DAY_NO[m[1].toLowerCase()] : null; };

// ── HTML (Zwischenablage) → Raster aus Zellen { text, links } ──
const BLOCK = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'TR', 'BLOCKQUOTE', 'PRE']);

function cellText(node, links) {
  let out = '';
  const walk = (n) => {
    if (n.nodeType === 3) { out += n.nodeValue.replace(/\s+/g, ' '); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'TITLE' || tag === 'HEAD') return;
    if (tag === 'BR') { out += '\n'; return; }
    if (tag === 'IMG') return;
    if (tag === 'A' && n.getAttribute('href')) {
      const url = n.getAttribute('href').trim();
      const text = clean(n.textContent);
      if (/^(https?:|onenote:)/i.test(url)) links.push({ url, text: text && text !== url ? text : '' });
    }
    const block = BLOCK.has(tag);
    if (block && out && !out.endsWith('\n')) out += '\n';
    for (const c of n.childNodes) walk(c);
    if (block && !out.endsWith('\n')) out += '\n';
  };
  walk(node);
  return clean(out);
}

// doc: ein mit DOMParser gelesenes Dokument
export function gridsFromDocument(doc) {
  const grids = [];
  for (const table of doc.querySelectorAll('table')) {
    if (table.querySelector('table')) continue; // nur innerste Tabellen
    const rows = [];
    for (const tr of table.querySelectorAll('tr')) {
      const cells = [];
      for (const td of tr.children) {
        if (td.tagName !== 'TD' && td.tagName !== 'TH') continue;
        const links = [];
        const text = cellText(td, links);
        cells.push({ text, links });
        const span = Number(td.getAttribute('colspan') || 1);
        for (let i = 1; i < span && i < 10; i++) cells.push({ text: '', links: [] });
      }
      if (cells.length) rows.push(cells);
    }
    if (rows.length) grids.push(rows);
  }
  const links = [];
  const all = cellText(doc.body || doc.documentElement, links);
  return { grids, text: all };
}

// Reiner Text (z. B. vom iPhone): Zellen mit Tabulator getrennt
export function gridFromText(text) {
  const rows = String(text || '').split(/\r?\n/).filter((l) => l.includes('\t')).map((l) => l.split('\t').map((c) => ({ text: clean(c), links: [] })));
  return rows.length ? [rows] : [];
}

// ── Raster → Einträge ──
export function parseWeekGrid(rows) {
  // Raster-Format: Kopfzeile mit mindestens 3 Wochentagen
  for (let r = 0; r < Math.min(rows.length, 4); r++) {
    const cols = rows[r].map((c) => dayOf(c.text));
    if (cols.filter(Boolean).length < 3 || !rows[r].every((c, i) => cols[i] || c.text.length <= 20)) continue;
    const lastDay = Math.max(...cols.map((d, i) => (d ? i : -1)));
    const labelCol = cols.findIndex((d, i) => !d && i < cols.findIndex(Boolean));
    const lc = labelCol >= 0 ? labelCol : 0;
    const entries = [];
    for (const row of rows.slice(r + 1)) {
      const label = clean(row[lc]?.text || '');
      if (!label) continue;
      row.forEach((c, i) => {
        if (i === lc || !c.text && !c.links.length) return;
        if (cols[i]) entries.push({ label, day: cols[i], text: c.text, links: c.links, refl: false });
        else if (i > lastDay) entries.push({ label, day: null, text: c.text, links: c.links, refl: true });
      });
    }
    return { format: 'raster', entries };
  }
  // Listen-Format: Tag | Klasse/Fach | … | Inhalt
  for (let r = 0; r < Math.min(rows.length, 3); r++) {
    const hd = rows[r].map((c) => c.text.toLowerCase());
    const iTag = hd.findIndex((t) => /^tag\b/.test(t));
    const iKl = hd.findIndex((t) => /klasse|fach/.test(t));
    if (iTag < 0 || iKl < 0) continue;
    let iIn = hd.findIndex((t) => /inhalt|thema|stoff/.test(t));
    if (iIn < 0) iIn = hd.length - 1;
    const iRefl = hd.findIndex((t) => /reflexion|rückblick|wie war/.test(t));
    const entries = [];
    for (const row of rows.slice(r + 1)) {
      const day = dayOf(row[iTag]?.text);
      const klText = row[iKl]?.text || '';
      const cell = row[iIn] || { text: '', links: [] };
      if (!day || !klText || /^alle\b/i.test(klText)) continue;
      const labels = klText.replace(/\([^)]*\)/g, '').split(/[,;\n]|\bund\b/).map(clean).filter(Boolean);
      for (const label of labels) {
        if (cell.text || cell.links.length) entries.push({ label, day, text: cell.text, links: cell.links, refl: false });
        if (iRefl >= 0 && row[iRefl]?.text) entries.push({ label, day: null, text: row[iRefl].text, links: row[iRefl].links, refl: true });
      }
    }
    return { format: 'liste', entries };
  }
  return { format: null, entries: [] };
}

// Mehrere Tabellen auf einer Seite: die erste, die passt (bzw. alle zusammen)
export function parseWeek(grids) {
  const entries = [];
  let format = null;
  for (const g of grids) {
    const res = parseWeekGrid(g);
    if (!res.format) continue;
    format = format || res.format;
    entries.push(...res.entries);
  }
  return { format, entries };
}

// ── Woche aus dem Seitentitel: „Woche 10 (9. - 13.11.)“ ──
export function detectWeek(text, schoolStart) {
  const s = String(text || '');
  const m = /(\d{1,2})\.?\s*(\d{1,2}\.)?\s*[-–]\s*(\d{1,2})\.\s*(\d{1,2})\.?/.exec(s);
  if (!m) return null;
  const day = Number(m[3]), month = Number(m[4]);
  if (!(day >= 1 && day <= 31 && month >= 1 && month <= 12)) return null;
  const y0 = Number((schoolStart || '').slice(0, 4)) || new Date().getFullYear();
  const year = month >= 8 ? y0 : y0 + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// ── „1A DG“ → { klass, subject } ──
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '').replace(/[./_-]/g, '');

export function guessLabel(label, classes, subjects) {
  const raw = String(label || '').replace(/\([^)]*\)/g, ' ').trim();
  const low = raw.toLowerCase();
  let subject = '', rest = raw;
  const cand = [];
  for (const s of subjects) {
    for (const t of [s.short, s.name, s.id].filter(Boolean)) cand.push([s.id, t]);
    if (/informatik/i.test(s.name || '')) cand.push([s.id, 'Informatik'], [s.id, 'Inf']);
    if (/grundbildung/i.test(s.name || '')) cand.push([s.id, 'DGB']);
  }
  cand.sort((a, b) => b[1].length - a[1].length);
  for (const [id, t] of cand) {
    const re = new RegExp(`(^|[^\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}])`, 'iu');
    if (re.test(low)) { subject = id; rest = raw.replace(re, '$1'); break; }
  }
  const key = norm(rest);
  let klass = '';
  if (key) {
    const list = classes.map((c) => ({ id: c.id, n: norm(c.name), i: norm(c.id) }));
    const hit = list.find((c) => c.n === key || c.i === key)
      || list.find((c) => c.n.startsWith(key) || c.i === key.replace(/(\d)([a-z])(\d)([a-z])/, '$1$2$4'))
      || list.find((c) => key.length >= 2 && c.n.replace(/\d/g, '') && c.n.includes(key));
    klass = hit?.id || '';
  }
  return { klass, subject };
}

// ── Zelle → Felder einer Stunde ──
export function cellToLesson(text, links = []) {
  const all = [...links];
  for (const u of String(text || '').match(URL_RE) || []) {
    const url = u.replace(/[),.;]+$/, '');
    if (!all.some((x) => x.url === url)) all.push({ url, text: '' });
  }
  const body = clean(String(text || '').replace(URL_RE, '').split('\n').map((l) => l.trim()).join('\n'));
  const lines = body.split('\n').map((l) => l.replace(/^[•\-–*]\s*/, '').trim()).filter((l) => l && !/^[:.,;]+$/.test(l));
  let thema = lines[0] || '';
  // beim ersten Satzende kürzen – aber nicht bei „z. B.“, „bzw.“ …
  const ABBR = /(^|[\s(])(z|b|d|h|u|a|bzw|ca|usw|evtl|ggf|inkl|bsp|vgl|nr|std|min|max|ev)$/i;
  for (const m of thema.matchAll(/[.!?](?=\s+\S)/g)) {
    const before = thema.slice(0, m.index);
    if (before.length < 6 || ABBR.test(before)) continue;
    thema = before + m[0];
    break;
  }
  thema = thema.replace(/[.:]+$/, '').trim();
  if (thema.length > 70) thema = thema.slice(0, 68).replace(/\s+\S*$/, '') + ' …';
  const notizen = lines.length > 1 || (lines[0] || '').replace(/[.:]+$/, '').trim() !== thema ? body : '';
  const seen = new Set();
  const outLinks = all.filter((x) => (seen.has(x.url) ? false : seen.add(x.url))).map((x) => ({
    url: x.url,
    title: x.text || x.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 60),
  }));
  return { thema, notizen, links: outLinks };
}
