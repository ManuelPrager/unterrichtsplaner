// Datenmodell, lokale Speicherung und Zusammenführen (Merge) von Ständen.
//
// Jeder Eintrag (Fach, Klasse, Woche, Stunde) trägt `updatedAt`.
// Beim Zusammenführen zweier Stände (z. B. iPhone und PC) gewinnt pro
// Eintrag der neuere. So gehen Änderungen auf verschiedenen Geräten
// nicht verloren, solange nicht dieselbe Stunde auf beiden geändert wurde.

import { now, uid, SUBJECT_COLORS, CLASS_COLORS } from './util.js';
import { mondayOf, addDays, ymd, weekKey, parseYmd, weekday, shiftWeek } from './dates.js';

export const DEFAULT_REFLECTION = [
  { id: 'zeit', label: 'Zeitplanung', type: 'choice', options: ['zu knapp', 'passte', 'zu viel Zeit'] },
  { id: 'stoff', label: 'Stoff geschafft', type: 'choice', options: ['ja', 'teilweise', 'nein'] },
];

// Zeitraster laut Stundenplan (in den Einstellungen änderbar)
export const DEFAULT_TIMESLOTS = [
  { id: 'L1', type: 'lesson', no: 1, start: '07:45', end: '08:35' },
  { id: 'L2', type: 'lesson', no: 2, start: '08:35', end: '09:25' },
  { id: 'P1', type: 'break', label: 'Pause', start: '09:25', end: '09:45' },
  { id: 'L3', type: 'lesson', no: 3, start: '09:45', end: '10:35' },
  { id: 'L4', type: 'lesson', no: 4, start: '10:35', end: '11:25' },
  { id: 'P2', type: 'break', label: 'Pause', start: '11:25', end: '11:35' },
  { id: 'L5', type: 'lesson', no: 5, start: '11:35', end: '12:25' },
  { id: 'L6', type: 'lesson', no: 6, start: '12:25', end: '13:15' },
  { id: 'M1', type: 'break', label: 'Mittag', start: '13:15', end: '13:50' },
  { id: 'L7', type: 'lesson', no: 7, start: '13:50', end: '14:40' },
  { id: 'L8', type: 'lesson', no: 8, start: '14:40', end: '15:30' },
  { id: 'L9', type: 'lesson', no: 9, start: '15:30', end: '16:20' },
  { id: 'L10', type: 'lesson', no: 10, start: '16:20', end: '16:55' },
  { id: 'L11', type: 'lesson', no: 11, start: '16:55', end: '17:40' },
];

// Was in den Kacheln der Wochenansicht sichtbar ist
export const DEFAULT_TILE = { thema: true, notizen: true, zeilen: 3, raum: true, material: false, symbole: true, klassFarbe: true };

const MAPS = ['subjects', 'classes', 'weeks', 'lessons'];
const BLOCKS = ['settings', 'template'];

export function emptyDoc() {
  // updatedAt: 0 → ein leerer Stand verliert immer gegen echte Daten
  return {
    schema: 2,
    settings: { reflection: DEFAULT_REFLECTION, timeslots: DEFAULT_TIMESLOTS, tile: DEFAULT_TILE, updatedAt: 0 },
    subjects: {},
    classes: {},
    template: { A: {}, B: {}, updatedAt: 0 },
    weeks: {},
    lessons: {},
  };
}

const newer = (a, b) => ((b?.updatedAt || 0) > (a?.updatedAt || 0) ? b : a);

export function merge(a, b) {
  if (!b) return a;
  if (!a) return b;
  const out = { schema: 2 };
  for (const k of BLOCKS) out[k] = structuredClone(newer(a[k], b[k]) || emptyDoc()[k]);
  for (const k of MAPS) {
    const am = a[k] || {}, bm = b[k] || {};
    out[k] = {};
    for (const id of new Set([...Object.keys(am), ...Object.keys(bm)])) {
      out[k][id] = structuredClone(newer(am[id], bm[id]));
    }
  }
  return out;
}

export function normalize(doc) {
  const base = emptyDoc();
  const d = { ...base, ...(doc || {}), schema: 2 };
  for (const k of MAPS) d[k] = d[k] || {};
  d.settings = { ...base.settings, ...(d.settings || {}) };
  if (!Array.isArray(d.settings.reflection)) d.settings.reflection = DEFAULT_REFLECTION;
  if (!Array.isArray(d.settings.timeslots) || !d.settings.timeslots.length) d.settings.timeslots = DEFAULT_TIMESLOTS;
  d.settings.tile = { ...DEFAULT_TILE, ...(d.settings.tile || {}) };
  d.template = { A: {}, B: {}, updatedAt: 0, ...(d.template || {}) };
  return d;
}

// ── Store ───────────────────────────────────────────────────

const KEYS = { own: 'planer.data', demo: 'planer.demo2' };

class Store {
  constructor() {
    this.doc = emptyDoc();
    this.mode = null; // 'own' | 'shared' | 'demo'
    this.listeners = new Set();
    this.onLocalChange = null; // wird von sync.js gesetzt
  }

  load(mode) {
    this.mode = mode;
    const key = KEYS[mode];
    if (key) {
      try {
        const raw = localStorage.getItem(key);
        if (raw) this.doc = normalize(JSON.parse(raw));
      } catch (e) { console.warn('Lokale Daten unlesbar', e); }
    }
    if (mode === 'demo') {
      localStorage.removeItem('planer.demo'); // alte Demo (Version 1)
      if (!localStorage.getItem(KEYS.demo)) { this.doc = demoDoc(); this.persist(); }
    }
  }

  persist() {
    const key = KEYS[this.mode];
    if (key) localStorage.setItem(key, JSON.stringify(this.doc));
  }

  clearLocal() {
    for (const k of [...Object.values(KEYS), 'planer.demo', 'planer.meta']) localStorage.removeItem(k);
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(info) { for (const fn of this.listeners) fn(info); }

  // Stand von außen (OneDrive) übernehmen
  replace(doc, info = { remote: true }) {
    this.doc = normalize(doc);
    this.persist();
    this.emit(info);
  }

  changed(opts = {}) {
    this.persist();
    this.onLocalChange?.();
    if (opts.render) this.emit({ local: true });
  }

  // ── Änderungen ──
  setSettings(patch, opts) {
    this.doc.settings = { ...this.doc.settings, ...patch, updatedAt: now() };
    this.changed(opts);
  }

  setTile(patch, opts) {
    this.setSettings({ tile: { ...this.doc.settings.tile, ...patch } }, opts);
  }

  saveSubject(s, opts) {
    const id = s.id || uid();
    this.doc.subjects[id] = { ...this.doc.subjects[id], ...s, id, updatedAt: now() };
    this.changed(opts);
    return id;
  }

  saveClass(c, opts) {
    const id = c.id || uid();
    this.doc.classes[id] = { ...this.doc.classes[id], ...c, id, updatedAt: now() };
    this.changed(opts);
    return id;
  }

  // Zelle der Vorlage: Stunde ("tag-stunde") oder Pausenaufsicht ("tag-PausenId")
  setTemplateCell(ab, cellKey, value, opts) {
    const t = this.doc.template;
    if (value) t[ab][cellKey] = { ...value };
    else delete t[ab][cellKey];
    t.updatedAt = now();
    this.changed(opts);
  }

  copyTemplate(from, to, opts) {
    this.doc.template[to] = structuredClone(this.doc.template[from]);
    this.doc.template.updatedAt = now();
    this.changed(opts);
  }

  setWeek(wk, patch, opts) {
    this.doc.weeks[wk] = { ...this.doc.weeks[wk], ...patch, updatedAt: now() };
    this.changed(opts);
  }

  updateLesson(key, patch, opts) {
    const cur = this.doc.lessons[key] || {};
    this.doc.lessons[key] = { ...cur, ...patch, updatedAt: now() };
    this.changed(opts);
  }

  // Eintrag komplett ersetzen (beim Verschieben)
  setLesson(key, rec, opts) {
    this.doc.lessons[key] = { ...rec, updatedAt: now() };
    this.changed(opts);
  }

  // Beim ersten Bearbeiten Fach/Klasse aus der Vorlage festhalten
  editSlot(slot, patch, opts) {
    const cur = this.doc.lessons[slot.key];
    const base = cur && !cur.deleted ? {} : { subject: slot.subject, klass: slot.klass, deleted: false };
    this.updateLesson(slot.key, { ...base, ...patch }, opts);
  }

  // ── Abfragen ──
  subjectList() { return Object.values(this.doc.subjects).filter((s) => !s.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de')); }
  classList() { return Object.values(this.doc.classes).filter((c) => !c.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })); }
  subject(id) { return this.doc.subjects[id]; }
  klass(id) { return this.doc.classes[id]; }
}

export const store = new Store();

// ── Zeitraster ──────────────────────────────────────────────

export const timeslots = (doc) => doc.settings.timeslots;
export const lessonNos = (doc) => timeslots(doc).filter((t) => t.type === 'lesson').map((t) => t.no);
export const slotTime = (doc, no) => timeslots(doc).find((t) => t.type === 'lesson' && t.no === no);
export const nextNo = (doc, p) => (lessonNos(doc).includes(p + 1) ? p + 1 : null);

// Schulstufe aus dem Klassennamen (Mittelschule: 1a → 5. Stufe)
export function stufeOf(name) {
  const m = /^(\d)/.exec(name || '');
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 4 ? n + 4 : null;
}

// ── Stunden einer Woche aus Vorlage + Einträgen ────────────

export function hasContent(l) {
  if (!l) return false;
  return Boolean(l.thema || l.ziel || l.notizen || l.hue || l.material || (l.links || []).length || (l.files || []).length
    || (l.ablauf || []).some((r) => r.inhalt || r.phase || r.material));
}

export function isReflected(l) {
  if (!l?.refl) return false;
  const r = l.refl;
  return Boolean(r.gut || r.aendern || Object.values(r.values || {}).some((v) => v));
}

export function lessonStatus(l) {
  if (l?.entfaellt) return 'entfaellt';
  if (hasContent(l)) return 'geplant';
  return 'offen';
}

export function templateFor(doc, wk) {
  const meta = doc.weeks[wk] || {};
  return !meta.ferien && meta.ab ? doc.template[meta.ab] || {} : {};
}

export function slotFor(doc, date, period) {
  const d = parseYmd(date);
  const wk = weekKey(d);
  const day = weekday(d);
  const key = `${date}_${period}`;
  const base = templateFor(doc, wk)[`${day}-${period}`] || null;
  const raw = doc.lessons[key];
  const lesson = raw && !raw.deleted ? raw : null;
  if (lesson?.hidden) return null;
  if (!base && !(lesson && (lesson.extra || lesson.moved || hasContent(lesson) || isReflected(lesson)))) return null;
  return {
    key, date, period, day, wk,
    subject: lesson?.subject || base?.subject,
    klass: lesson?.klass || base?.klass,
    raum: lesson?.raum ?? base?.raum ?? '',
    base,
    extra: Boolean(lesson?.extra && !base),
    lesson,
    status: lessonStatus(lesson),
  };
}

const sameGroup = (a, b) => a && b && a.subject === b.subject && a.klass === b.klass;

// Ist die Stunde mit der folgenden zur Doppelstunde verbunden?
export function joinedWithNext(doc, a, b) {
  if (!sameGroup(a, b)) return false;
  const l = a.lesson;
  if (l?.split) return false;
  if (l?.joinNext) return true;
  return Boolean(a.base?.double && sameGroup(a.base, b.base || b));
}

// Kacheln eines Tages in Zeitfolge: Einzel- und Doppelstunden
export function dayTiles(doc, date) {
  const out = [];
  const nos = lessonNos(doc);
  const slots = new Map(nos.map((p) => [p, slotFor(doc, date, p)]));
  for (let i = 0; i < nos.length; i++) {
    const p = nos[i];
    const s = slots.get(p);
    if (!s) continue;
    const n = nextNo(doc, p);
    const s2 = n ? slots.get(n) : null;
    if (s2 && joinedWithNext(doc, s, s2)) {
      out.push({ slot: s, periods: [p, n], second: s2 });
      i++;
    } else {
      // getrennt, obwohl in der Vorlage eine Doppelstunde
      const splitDouble = Boolean(s2 && s.base?.double && s.lesson?.split && sameGroup(s, s2));
      const joinable = Boolean(s2 && sameGroup(s, s2));
      out.push({ slot: s, periods: [p], splitDouble, joinable });
    }
  }
  return out;
}

// Pausenaufsichten eines Tages: { pausenId: { ort, nurDieseWoche } }
export function dayDuties(doc, wk, day) {
  const meta = doc.weeks[wk] || {};
  if (meta.ferien) return {};
  const tpl = templateFor(doc, wk);
  const over = meta.aufsicht || {};
  const out = {};
  for (const t of timeslots(doc)) {
    if (t.type !== 'break') continue;
    const k = `${day}-${t.id}`;
    const o = over[k];
    if (o) { if (o.on) out[t.id] = { ort: o.ort || '', week: true }; continue; }
    if (tpl[k]?.type === 'aufsicht') out[t.id] = { ort: tpl[k].ort || '', week: false };
  }
  return out;
}

// Alle bisher verwendeten Schwerpunkte / Räume (für Vorschläge)
export function knownSchwerpunkte(doc, subjectId) {
  const set = new Set();
  for (const l of Object.values(doc.lessons)) if (l.schwerpunkt && (!subjectId || l.subject === subjectId)) set.add(l.schwerpunkt);
  return [...set].sort((a, b) => a.localeCompare(b, 'de'));
}

export function knownRooms(doc) {
  const set = new Set();
  for (const ab of ['A', 'B']) for (const c of Object.values(doc.template[ab] || {})) if (c?.raum) set.add(c.raum);
  for (const l of Object.values(doc.lessons)) if (l.raum) set.add(l.raum);
  return [...set].sort((a, b) => a.localeCompare(b, 'de'));
}

// Letzte frühere Stunde derselben Klasse im selben Fach mit „Für nächstes Mal“
export function previousHint(doc, slot) {
  let best = null;
  for (const [key, l] of Object.entries(doc.lessons)) {
    if (l.deleted || !l.refl?.aendern || key >= slot.key) continue;
    if (l.subject !== slot.subject || l.klass !== slot.klass) continue;
    if (!best || key > best.key) best = { key, text: l.refl.aendern, thema: l.thema };
  }
  return best;
}

// ── Verschieben (Drag & Drop) ───────────────────────────────

const META_FIELDS = ['updatedAt', 'hidden', 'deleted', 'joinNext', 'split', 'moved', 'extra'];

function snapshot(doc, key) {
  const [date, p] = key.split('_');
  const s = slotFor(doc, date, Number(p));
  if (!s) return null;
  const rec = { ...(s.lesson || {}) };
  for (const f of META_FIELDS) delete rec[f];
  return { ...rec, subject: s.subject, klass: s.klass, raum: s.raum };
}

// Verschiebt die Stunden `from` (Schlüssel "datum_stunde") auf `to` – nur
// in dieser Woche. Belegte Ziele tauschen den Platz.
export function moveLessons(from, to) {
  const doc = store.doc;
  const snaps = new Map([...from, ...to].map((k) => [k, snapshot(doc, k)]));
  const result = new Map();
  from.forEach((k, i) => result.set(to[i], snaps.get(k)));
  const freed = from.filter((k) => !to.includes(k));
  const displaced = to.filter((k) => !from.includes(k)).map((k) => snaps.get(k));
  freed.forEach((k, i) => result.set(k, displaced[i] || null));
  for (const [k, content] of result) {
    if (content) {
      const flag = to.length === 2 && k === to[0] && snaps.get(from[0]) === content ? { joinNext: true } : { split: true };
      store.setLesson(k, { ...content, moved: true, ...flag });
    } else {
      store.setLesson(k, { hidden: true });
    }
  }
  store.emit({ local: true });
}

// Verschieben in der Vorlage (dauerhaft)
export function moveTemplateCells(ab, from, to) {
  const t = store.doc.template[ab];
  const snaps = new Map([...from, ...to].map((k) => [k, t[k] ? { ...t[k] } : null]));
  const result = new Map();
  from.forEach((k, i) => result.set(to[i], snaps.get(k)));
  const freed = from.filter((k) => !to.includes(k));
  const displaced = to.filter((k) => !from.includes(k)).map((k) => snaps.get(k));
  freed.forEach((k, i) => result.set(k, displaced[i] || null));
  for (const [k, c] of result) {
    if (c) t[k] = { ...c, double: from.length === 2 && k === to[0] };
    else delete t[k];
  }
  store.doc.template.updatedAt = now();
  store.changed({ render: true });
}

// ── Demo-Daten ──────────────────────────────────────────────

function demoDoc() {
  const t = now();
  const d = emptyDoc();
  d.settings.updatedAt = t;
  const S = (id, name, short, color) => (d.subjects[id] = { id, name, short, color, updatedAt: t });
  S('dg', 'Digitale Grundbildung', 'DG', SUBJECT_COLORS[0]);
  S('inf', 'Informatik', 'INF', SUBJECT_COLORS[1]);
  S('adm', 'Administration', 'Admin', SUBJECT_COLORS[7]);
  [['1a', '1a'], ['2a', '2a'], ['2b', '2b'], ['3a', '3a'], ['4a', '4a'], ['4b', '4b'], ['4ab', '4a/4b Gr. 2']].forEach(([id, name], i) => {
    d.classes[id] = { id, name, color: CLASS_COLORS[i % CLASS_COLORS.length], updatedAt: t };
  });
  const I1 = 'INF1 (2. Stock)', I2 = 'INF2 (3. Stock)';
  const A = {
    '1-4': { subject: 'adm', klass: '' },
    '1-P2': { type: 'aufsicht', ort: 'Gang' },
    '1-5': { subject: 'dg', klass: '3a', raum: '' },
    '1-6': { subject: 'dg', klass: '1a', raum: I2 },
    '1-7': { subject: 'dg', klass: '4b', raum: I1, double: true }, '1-8': { subject: 'dg', klass: '4b', raum: I1 },
    '2-P1': { type: 'aufsicht', ort: '' },
    '2-3': { subject: 'inf', klass: '1a', raum: 'FutLab1', double: true }, '2-4': { subject: 'inf', klass: '1a', raum: 'FutLab1' },
    '2-5': { subject: 'inf', klass: '2a', raum: 'FutLab1', double: true }, '2-6': { subject: 'inf', klass: '2a', raum: 'FutLab1' },
    '3-1': { subject: 'inf', klass: '2b', raum: 'FutLab2', double: true }, '3-2': { subject: 'inf', klass: '2b', raum: 'FutLab2' },
    '3-P1': { type: 'aufsicht', ort: '' },
    '3-3': { subject: 'inf', klass: '3a', raum: 'FutLab2', double: true }, '3-4': { subject: 'inf', klass: '3a', raum: 'FutLab2' },
    '5-2': { subject: 'adm', klass: '' },
    '5-3': { subject: 'dg', klass: '2a', raum: I1 },
    '5-4': { subject: 'dg', klass: '2b', raum: I1 },
    '5-5': { subject: 'inf', klass: '4ab', raum: I1, double: true }, '5-6': { subject: 'inf', klass: '4ab', raum: I1 },
  };
  d.template.A = A;
  d.template.B = { ...structuredClone(A), '1-7': { subject: 'dg', klass: '4a', raum: I1, double: true }, '1-8': { subject: 'dg', klass: '4a', raum: I1 } };
  d.template.updatedAt = t;
  const wk = weekKey(new Date());
  for (let i = -2; i <= 8; i++) d.weeks[shiftWeek(wk, i)] = { ab: i % 2 === 0 ? 'A' : 'B', updatedAt: t };
  const mon = mondayOf(wk);
  const L = (dayOff, p, data) => {
    const date = ymd(addDays(mon, dayOff));
    d.lessons[`${date}_${p}`] = { ...data, updatedAt: t };
  };
  L(0, 4, { subject: 'adm', klass: '', thema: 'Laptopwagen laden' });
  L(0, 5, { subject: 'dg', klass: '3a', thema: 'Bildbearbeitung', notizen: '• Fotos vom Lehrausgang\n• Vorlage im Teams-Kurs', links: [{ id: 'l1', title: 'Vorlage im Kurs', url: 'https://example.org/vorlage' }] });
  L(0, 6, { subject: 'dg', klass: '1a', thema: 'Sichere Passwörter', notizen: 'Passwort-Würfelspiel', hue: 'Drei Passwörter nach der Satz-Methode bilden', refl: { values: { zeit: 'passte', stoff: 'ja' }, gut: 'Der Knack-Zeit-Einstieg hat alle gepackt.', aendern: '' } });
  L(0, 7, { subject: 'dg', thema: 'Bewerbung: Lebenslauf', notizen: 'Word-Vorlage öffnen, Foto einfügen\nEigene Daten eintragen' });
  L(1, 3, { subject: 'inf', klass: '1a', thema: 'Scratch: Erste Schritte', notizen: '1. Std: Oberfläche erkunden\n2. Std: Katze tanzen lassen', ziel: 'Die SuS bewegen eine Figur mit Ereignis- und Bewegungsblöcken.', ablauf: [{ zeit: '15', phase: 'Einstieg', inhalt: 'Scratch-Oberfläche gemeinsam erkunden', material: 'Beamer' }, { zeit: '60', phase: 'Erarbeitung', inhalt: 'Katze tanzen lassen – Aufgabenkarten 1–4', material: 'Aufgabenkarten' }, { zeit: '25', phase: 'Abschluss', inhalt: 'Galerie-Rundgang', material: '' }], links: [{ id: 'l2', title: 'OneNote: Scratch-Einheit 2025', url: 'https://example.org/onenote/scratch' }] });
  L(1, 5, { subject: 'inf', klass: '2a', thema: 'Python: Variablen', notizen: 'Eingabe/Ausgabe, kleines Quiz' });
  L(2, 1, { subject: 'inf', klass: '2b', thema: 'Tabellen: Formeln', notizen: 'SUMME, MITTELWERT', split: true });
  L(2, 2, { subject: 'inf', klass: '2b', thema: 'Tabellen: Übung', notizen: 'Taschengeld-Tabelle', hue: 'Tabelle fertigstellen' });
  L(2, 3, { subject: 'inf', klass: '3a', entfaellt: true, notizen: 'Wandertag 3. Klassen', split: true });
  L(2, 4, { subject: 'inf', klass: '3a', thema: 'HTML: Erste Webseite', notizen: 'Nur 1 Stunde – Kurzversion' });
  L(4, 3, { subject: 'dg', klass: '2a', thema: 'Fake News erkennen', notizen: 'Echt oder fake? Einstieg\nFaktencheck in Partnerarbeit', hue: 'Eine Meldung mitbringen und prüfen' });
  L(4, 5, { subject: 'inf', klass: '4ab', thema: 'Python: Schleifen', notizen: 'for-Schleife, Sternchen-Muster' });
  // Hinweis aus der Vorwoche
  const prev = addDays(mon, -7 + 4);
  d.lessons[`${ymd(prev)}_4`] = { subject: 'dg', klass: '2b', thema: 'Urheberrecht', refl: { values: { zeit: 'zu knapp' }, gut: '', aendern: 'Mehr Zeit zum Ausprobieren am Laptop einplanen.' }, updatedAt: t };
  return d;
}
