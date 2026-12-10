// Import von Jahresplänen, Bildungsplänen und Themenpools aus eingefügtem Text
// (aus Word, Excel, OneNote oder einer Tabelle kopiert). Reine Funktionen – ohne Speicher.

const DATE_RE = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?$/;
const NUM_RE = /^(\d{1,3}|[–—-])$/;
const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/g;
const FERIEN_RE = /kein unterricht|^(herbst|weihnachts|semester|oster|pfingst|sommer)ferien|^feiertag|nationalfeiertag/i;

let seq = 0;
export const pid = (p = 'i') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const clean = (s) => String(s ?? '').replace(/ /g, ' ').replace(/[ \t]+$/g, '').trim();
const isDash = (s) => /^[–—-]?$/.test(clean(s));

// Datum „14.09.2026“ → „2026-09-14“ (ohne Jahr: Schuljahr ab September annehmen)
export function parseDate(s, yearHint) {
  const m = DATE_RE.exec(clean(s));
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  let y = m[3] ? Number(m[3]) : null;
  if (y && y < 100) y += 2000;
  if (!y) y = yearHint ? (mo >= 8 ? yearHint : yearHint + 1) : new Date().getFullYear();
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Links aus Text holen; Text ohne die reinen Link-Zeilen zurück
export function extractLinks(text) {
  const links = [];
  const rest = String(text || '').replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_, t, u) => { links.push(u); return t; })
    .replace(URL_RE, (u) => { links.push(u.replace(/[.,;:]+$/, '')); return ' '; });
  const lines = rest.split('\n').map((l) => l.replace(/[ \t]{2,}/g, ' ').trim()).filter((l) => l && !/^[–—-]$/.test(l));
  return { text: lines.join('\n'), links: [...new Set(links)] };
}

// Kennzeichen aus dem Thema: [Check 3], [flex. Schreibtrainer-Slot], Puffer
export function parseTags(title) {
  const tags = {};
  let t = String(title || '');
  t = t.replace(/\[([^\]]*)\]/g, (all, inner) => {
    let used = false;
    const c = /check\s*(\d+)/i.exec(inner);
    if (c) { tags.check = Number(c[1]); used = true; }
    if (/schreibtrainer/i.test(inner)) { tags.schreib = true; used = true; }
    return used ? '' : all;
  }).replace(/\s{2,}/g, ' ').trim();
  if (/\bpuffer\b/i.test(t)) tags.puffer = true;
  return { title: t, tags };
}

// ── Jahresplan: „St | Datum | Fach | Thema | Hinweis“ ──────────────
// Versteht Tabellen mit Tabulatoren (auch mehrzeilige Zellen) und
// Kopien, bei denen jede Zelle in einer eigenen Zeile steht.
// subjects: [{ id, short, name }] zum Erkennen der Fach-Spalte

function tokenize(text) {
  const out = [];
  String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach((line, li) => {
    const parts = line.split('\t');
    parts.forEach((p, ci) => out.push({ v: clean(p), li, ci, tabs: parts.length - 1 }));
    out.push({ v: '', li, ci: -1, eol: true });
  });
  return out;
}

const looksSubject = (v, subjects) => {
  const s = clean(v);
  if (!s || s.length > 30) return null;
  const low = s.toLowerCase();
  const hit = subjects.find((x) => [x.short, x.name, x.id].filter(Boolean).some((n) => String(n).toLowerCase() === low));
  if (hit) return { raw: s, id: hit.id };
  if (/^[A-ZÄÖÜ]{1,5}\d?$/.test(s)) return { raw: s, id: null }; // Kürzel wie DG, INF, BU
  return null;
};

export function parseFahrplan(text, { subjects = [] } = {}) {
  const toks = tokenize(text);
  const vals = toks.filter((t) => !t.eol);
  // Zeilenanfänge: Nummer (oder –) direkt gefolgt von einem Datum
  const starts = [];
  for (let i = 0; i < vals.length - 1; i++) {
    if (NUM_RE.test(vals[i].v)) {
      let j = i + 1;
      while (j < vals.length && vals[j].v === '' && j - i < 3) j++;
      if (j < vals.length && DATE_RE.test(vals[j].v)) starts.push({ i, j });
    }
  }
  const firstYear = starts.length ? Number((/\d{4}/.exec(vals[starts[0].j].v) || [])[0]) || null : null;
  const rows = [];
  let skipped = [];
  for (let s = 0; s < starts.length; s++) {
    const { i, j } = starts[s];
    const end = s + 1 < starts.length ? starts[s + 1].i : vals.length;
    const date = parseDate(vals[j].v, firstYear);
    let rest = vals.slice(j + 1, end);
    const sameLine = (t) => t.li === vals[j].li;
    const tabular = vals[j].tabs >= 2;
    // Fach
    let k = 0;
    while (k < rest.length && rest[k].v === '' && (!tabular || sameLine(rest[k])) && k < 2) k++;
    let subj = rest[k] ? looksSubject(rest[k].v, subjects) : null;
    if (subj && rest.slice(k + 1).every((t) => t.v === '')) subj = null; // nur ein Wort → Thema
    if (subj) rest = rest.slice(k + 1); else rest = rest.slice(k);
    // Thema = erste nichtleere Zelle
    const ti = rest.findIndex((t) => t.v);
    if (ti < 0) continue;
    const titleTok = rest[ti];
    let hint = '';
    const details = [];
    const after = rest.slice(ti + 1);
    if (tabular) {
      // gleiche Zeile, nächste Zelle = Hinweis; alles darunter = Details
      for (const t of after) {
        if (t.li === titleTok.li) { if (t.v && !hint) hint = t.v; else if (t.v) details.push(t.v); } else if (t.v) details.push(t.v);
      }
    } else {
      // jede Zelle eine Zeile: Details zuerst (Zeilen direkt unterm Thema), letzte kurze Zeile = Hinweis
      const lines = after.map((t) => t.v).filter(Boolean);
      if (lines.length) { hint = lines[lines.length - 1]; details.push(...lines.slice(0, -1)); }
    }
    const rawTitle = titleTok.v;
    const isNum = /^\d+$/.test(vals[i].v);
    if (!isNum || FERIEN_RE.test(rawTitle)) { skipped.push({ date, title: rawTitle }); continue; }
    const { title, tags } = parseTags(rawTitle);
    const h = extractLinks(isDash(hint) ? '' : hint);
    const d = extractLinks(details.join('\n'));
    rows.push({
      n: Number(vals[i].v), date, subjectRaw: subj?.raw || '', subject: subj?.id || null,
      title, tags, hint: h.text, details: d.text, links: [...new Set([...h.links, ...d.links])],
    });
  }
  // Verweise auf andere Stunden („vom 8.3.“) → Verknüpfung statt Datum
  const byDM = new Map();
  for (const r of rows) if (r.date) { const k = `${Number(r.date.slice(8))}.${Number(r.date.slice(5, 7))}`; if (!byDM.has(k)) byDM.set(k, []); byDM.get(k).push(r); }
  for (const r of rows) {
    const refs = new Set();
    for (const m of `${r.hint} ${r.details}`.matchAll(/(\d{1,2})\.(\d{1,2})\.(?:\d{2,4})?/g)) {
      const cand = (byDM.get(`${Number(m[1])}.${Number(m[2])}`) || []).filter((x) => x !== r);
      if (cand.length) refs.add(cand.find((x) => x.subject !== r.subject) || cand[0]);
    }
    r.refRows = [...refs];
  }
  const subjRaw = [...new Set(rows.map((r) => r.subjectRaw).filter(Boolean))];
  return { rows, skipped, subjectsRaw: subjRaw };
}

// ── Bildungsplan: „Thema | Planung | Materialien | Lehrplanbezug“ ──

export const DIMS = ['Orientierung', 'Information', 'Kommunikation', 'Produktion', 'Handeln'];
const normDim = (s) => {
  const l = clean(s).toLowerCase().replace(/^[•o·\-–]\s*/, '');
  if (l.startsWith('orient')) return 'Orientierung';
  if (l.startsWith('inform')) return 'Information';
  if (l.startsWith('kommun')) return 'Kommunikation';
  if (l.startsWith('produk')) return 'Produktion';
  if (l.startsWith('handl') || l.startsWith('handel')) return 'Handeln';
  return null;
};
const BULLET_RE = /^\s*(?:•|·|▪|◦|-\s|O\s|o\s|\d+\.\s)/;

// Abschnitte finden („2. Klasse DG:“ + Tabelle). Gibt [{ name, text }] zurück.
export function bildungSections(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const heads = [];
  lines.forEach((l, i) => { if (/(^|\t|:\s*)thema\s*\t/i.test(l) && /planung/i.test(l)) heads.push(i); });
  if (!heads.length) return [];
  return heads.map((hi, n) => {
    let name = '';
    const inline = /^(.*?):?\s*thema\s*\t/i.exec(lines[hi]);
    if (inline && clean(inline[1])) name = clean(inline[1]).replace(/:$/, '');
    for (let b = hi - 1; !name && b >= Math.max(0, hi - 6); b--) {
      const t = clean(lines[b]);
      if (t && !t.includes('\t') && t.length < 60) name = t.replace(/:$/, '');
    }
    const end = n + 1 < heads.length ? heads[n + 1] - 1 : lines.length;
    // Abschnittsende: Zeile vor der nächsten Überschrift (Name der nächsten)
    let stop = end;
    if (n + 1 < heads.length) for (let b = heads[n + 1] - 1; b > hi; b--) { const t = clean(lines[b]); if (t && !lines[b].includes('\t') && t.length < 60) { stop = b; break; } if (t) break; }
    return { name: name || `Abschnitt ${n + 1}`, text: lines.slice(hi, stop).join('\n') };
  });
}

export function parseBildungsplan(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const topics = [];
  const codeTitles = {};
  let cur = null, lastBullet = null, code = null, inTable = false;
  const addBullet = (t) => {
    const { text: txt, links } = extractLinks(t.replace(BULLET_RE, '').trim());
    if (links.length) cur.links.push(...links);
    if (!txt || !/[\p{L}\d]/u.test(txt)) return;
    lastBullet = { id: pid('b'), text: txt, note: '' };
    cur.bullets.push(lastBullet);
  };
  const addNote = (t) => {
    const { text: txt, links } = extractLinks(t);
    if (links.length) cur.links.push(...links);
    if (!txt) return;
    if (lastBullet) lastBullet.note = [lastBullet.note, txt].filter(Boolean).join('\n');
    else cur.notes.push(txt);
  };
  const planCell = (v) => {
    const t = v.replace(/\s+$/, '');
    if (!clean(t)) return;
    if (BULLET_RE.test(t)) {
      // Unterpunkt (eingerückt, „O“) → Notiz zum letzten Punkt
      if (/^\s{4,}|^\s*[Oo]\s/.test(t) && lastBullet) addNote(clean(t).replace(BULLET_RE, '').trim());
      else addBullet(clean(t));
    } else if (/^\(|^-->|^→/.test(clean(t)) || (cur.bullets.length && cur.style === 'bullets')) addNote(clean(t));
    else if (!cur.bullets.length) {
      // „Weiterführende …: Briefe, Aufzählungen, Tabellen“ → einzelne Punkte
      const m = /^([^:]{3,60}):\s*(.+,.+)$/.exec(clean(t));
      if (m && !/https?:/.test(t)) { m[2].split(/,\s*/).forEach((x) => addBullet(x)); cur.lead = m[1]; } else addBullet(clean(t));
    } else addNote(clean(t));
  };
  const lpCell = (v) => {
    const t = clean(v);
    if (!t || /^DG$/i.test(t)) return;
    const m = /^(\d\.\d)\.?\s*(.*)$/.exec(t);
    if (m) { code = m[1]; m[2].split(/[,;]\s*/).forEach((x) => { const d = normDim(x); if (d) cur.codes.push({ code, dim: d }); }); if (!m[2]) cur.codes.push({ code, dim: null }); return; }
    const d = normDim(t);
    if (d && code) cur.codes.push({ code, dim: d });
  };
  for (const raw of lines) {
    if (/(^|\t|:\s*)thema\s*\t/i.test(raw) && /planung/i.test(raw)) { inTable = true; continue; }
    const cells = raw.split('\t');
    const c0 = clean(cells[0]);
    // Lehrplan-Überschriften („1.1. Strukturen und …“)
    const ct = /^(\d\.\d)\.?\s{1,}(.{8,})$/.exec(clean(raw));
    if (cells.length === 1 && ct && !BULLET_RE.test(raw)) { codeTitles[ct[1]] = ct[2].trim(); continue; }
    if (!inTable) continue;
    if (cells.length === 1) {
      if (!c0) continue;
      if (/:$/.test(c0) && c0.length < 60 && !BULLET_RE.test(raw)) { inTable = false; continue; }
      if (cur && /^[\s]/.test(raw)) { planCell(raw); continue; }
      if (cur) { addNote(c0); continue; }
      continue;
    }
    if (c0 && !/^\(/.test(c0)) {
      cur = { id: pid('t'), title: c0.replace(/\s+/g, ' '), bullets: [], notes: [], material: [], links: [], codes: [], style: '' };
      topics.push(cur); lastBullet = null; code = null;
      cur.style = cells.slice(1).some((x) => BULLET_RE.test(x)) ? 'bullets' : '';
    } else if (c0 && cur) cur.title = `${cur.title} ${c0}`;
    if (!cur) continue;
    if (!cur.style && BULLET_RE.test(cells[1] || '')) cur.style = 'bullets';
    if (cells[1] !== undefined) planCell(cells[1]);
    if (cells[2] !== undefined && clean(cells[2])) { const { text: t, links } = extractLinks(clean(cells[2])); if (t && !/^\d\)$/.test(t)) cur.material.push(t); cur.links.push(...links); }
    if (cells[3] !== undefined) lpCell(cells[3]);
    for (const extra of cells.slice(4)) lpCell(extra);
  }
  for (const t of topics) {
    t.material = [...new Set(t.material)].join(', ');
    t.links = [...new Set(t.links)];
    t.notes = t.notes.join('\n');
    const seen = new Set();
    t.codes = t.codes.filter((c) => { const k = `${c.code}|${c.dim}`; if (seen.has(k)) return false; seen.add(k); return true; });
    if (t.codes.some((c) => c.dim)) t.codes = t.codes.filter((c) => c.dim || !t.codes.some((x) => x.code === c.code && x.dim));
    delete t.style;
  }
  return { topics: topics.filter((t) => t.title), codeTitles };
}

// ── Themenpool: Liste mit • Punkten, Unterpunkte = Details/Rückmeldung ──

const FEEDBACK_RE = /gefallen|fad|langweilig|toll|super|cool|wenig gemacht|gemacht|hat funktioniert|nicht so/i;

export function parsePool(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter((l) => clean(l));
  const ind = (l) => { const m = /^[\t ]*/.exec(l)[0]; return m.replace(/\t/g, '    ').length; };
  const items = [];
  let goal = '', cur = null;
  const prep = (l) => l.replace(/^[^\t•]{1,30}\t(?=\s*•)/, '\t');
  const bl = lines.map(prep).filter((l) => /^\s*•/.test(l));
  let base = bl.length ? Math.min(...bl.map(ind)) : null;
  for (let raw of lines) {
    raw = raw.replace(/^[^\t•]{1,30}\t(?=\s*•)/, '\t'); // „Kreativ<TAB>• …“ aus der Tabelle
    raw = raw.replace(/\t+$/, '');
    const t = clean(raw);
    const isB = BULLET_RE.test(t) || /^\s*•/.test(raw);
    const level = ind(raw);
    const txt = t.replace(BULLET_RE, '').trim();
    if (!txt) continue;
    if (isB && (base === null || level <= base + 2)) {
      if (base === null) base = level;
      const { text: title, links } = extractLinks(txt);
      cur = { id: pid('p'), title: title || txt, details: '', feedback: '', status: 'idee', links };
      const fb = /\s*\(([^)]*)\)?\s*$/.exec(cur.title);
      if (fb && FEEDBACK_RE.test(fb[1])) { cur.feedback = fb[1]; cur.status = 'gemacht'; cur.title = cur.title.slice(0, fb.index).trim(); }
      items.push(cur);
    } else if (cur && (isB || level > (base ?? 0))) {
      let { text: d, links } = extractLinks(txt.replace(/^[(]|[)]$/g, ''));
      cur.links.push(...links);
      d = d.replace(/^\(([^)]*)$/, '$1').replace(/^\((.*)\)$/, '$1');
      if (!d) continue;
      if (FEEDBACK_RE.test(d)) { cur.feedback = [cur.feedback, d].filter(Boolean).join(' · '); cur.status = 'gemacht'; } else cur.details = [cur.details, d].filter(Boolean).join('\n');
    } else if (/!|ziel|tag der offenen/i.test(txt) && items.length) {
      goal = [goal, txt.replace(/!+$/, '')].filter(Boolean).join(' · ');
    } else if (cur) {
      const d = txt.replace(/^[(]|[)]$/g, '');
      if (FEEDBACK_RE.test(d)) { cur.feedback = [cur.feedback, d].filter(Boolean).join(' · '); cur.status = 'gemacht'; } else cur.details = [cur.details, d].filter(Boolean).join('\n');
    } else if (!items.length && txt.length < 60) {
      // Überschrift vor der Liste ignorieren
    }
  }
  for (const it of items) it.links = [...new Set(it.links)];
  return { items, goal };
}

// Tabelle (aus .xlsx/.csv) in Text mit Tabulatoren umwandeln
export const rowsToText = (rows) => rows.map((r) => r.map((c) => String(c ?? '').replace(/\n/g, '\n\t')).join('\t')).join('\n');
