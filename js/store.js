// Datenmodell, lokale Speicherung und Zusammenführen (Merge) von Ständen.
//
// Jeder Eintrag (Fach, Klasse, Woche, Stunde) trägt `updatedAt`.
// Beim Zusammenführen zweier Stände (z. B. iPhone und PC) gewinnt pro
// Eintrag der neuere. So gehen Änderungen auf verschiedenen Geräten
// nicht verloren, solange nicht dieselbe Stunde auf beiden geändert wurde.

import { now, uid, SUBJECT_COLORS } from './util.js';
import { mondayOf, addDays, ymd, weekKey, parseYmd, weekday, shiftWeek } from './dates.js';

export const DEFAULT_REFLECTION = [
  { id: 'zeit', label: 'Zeitplanung', type: 'choice', options: ['zu knapp', 'passte', 'zu viel Zeit'] },
  { id: 'stoff', label: 'Stoff geschafft', type: 'choice', options: ['ja', 'teilweise', 'nein'] },
  { id: 'niveau', label: 'Niveau', type: 'choice', options: ['zu leicht', 'passend', 'zu schwer'] },
  { id: 'mitarbeit', label: 'Mitarbeit', type: 'scale', options: ['1', '2', '3', '4', '5'] },
  { id: 'technik', label: 'Technik', type: 'choice', options: ['lief', 'Probleme'] },
];

const MAPS = ['subjects', 'classes', 'weeks', 'lessons'];
const BLOCKS = ['settings', 'template'];

export function emptyDoc() {
  // updatedAt: 0 → ein leerer Stand verliert immer gegen echte Daten
  return {
    schema: 1,
    settings: { periods: 6, reflection: DEFAULT_REFLECTION, updatedAt: 0 },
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
  const out = { schema: 1 };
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
  const d = { ...base, ...(doc || {}) };
  for (const k of MAPS) d[k] = d[k] || {};
  d.settings = { ...base.settings, ...(d.settings || {}) };
  if (!Array.isArray(d.settings.reflection)) d.settings.reflection = DEFAULT_REFLECTION;
  d.template = { A: {}, B: {}, updatedAt: 0, ...(d.template || {}) };
  return d;
}

// ── Store ───────────────────────────────────────────────────

const KEYS = { own: 'planer.data', demo: 'planer.demo' };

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
    if (mode === 'demo' && !localStorage.getItem(KEYS.demo)) {
      this.doc = demoDoc();
      this.persist();
    }
  }

  persist() {
    const key = KEYS[this.mode];
    if (key) localStorage.setItem(key, JSON.stringify(this.doc));
  }

  clearLocal() {
    for (const k of Object.values(KEYS)) localStorage.removeItem(k);
    localStorage.removeItem('planer.meta');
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

  setTemplateCell(ab, cellKey, value, opts) {
    const t = this.doc.template;
    if (value) t[ab][cellKey] = { subject: value.subject, klass: value.klass };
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

  // ── Abfragen ──
  subjectList() { return Object.values(this.doc.subjects).filter((s) => !s.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de')); }
  classList() { return Object.values(this.doc.classes).filter((c) => !c.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })); }
  subject(id) { return this.doc.subjects[id]; }
  klass(id) { return this.doc.classes[id]; }
}

export const store = new Store();

// ── Stunden einer Woche aus Vorlage + Einträgen ────────────

export function hasContent(l) {
  if (!l) return false;
  return Boolean(l.thema || l.ziel || l.notizen || l.hue || (l.ablauf || []).some((r) => r.inhalt || r.phase || r.material));
}

export function isReflected(l) {
  if (!l?.refl) return false;
  const r = l.refl;
  return Boolean(r.gut || r.aendern || Object.values(r.values || {}).some((v) => v));
}

export function lessonStatus(l) {
  if (l?.entfaellt) return 'entfaellt';
  if (isReflected(l)) return 'reflektiert';
  if (hasContent(l)) return 'geplant';
  return 'offen';
}

export function slotFor(doc, date, period) {
  const d = parseYmd(date);
  const wk = weekKey(d);
  const day = weekday(d);
  const meta = doc.weeks[wk] || {};
  const key = `${date}_${period}`;
  const base = !meta.ferien && meta.ab ? doc.template[meta.ab]?.[`${day}-${period}`] : null;
  const raw = doc.lessons[key];
  const lesson = raw && !raw.deleted ? raw : null;
  if (!base && !(lesson && (lesson.extra || hasContent(lesson) || isReflected(lesson)))) return null;
  return {
    key, date, period, day,
    subject: lesson?.subject || base?.subject,
    klass: lesson?.klass || base?.klass,
    extra: Boolean(lesson?.extra && !base),
    lesson,
    status: lessonStatus(lesson),
  };
}

export function weekSlots(doc, wk) {
  const mon = mondayOf(wk);
  const out = [];
  for (let day = 1; day <= 5; day++) {
    const date = ymd(addDays(mon, day - 1));
    for (let p = 1; p <= doc.settings.periods; p++) out.push({ day, period: p, date, slot: slotFor(doc, date, p) });
  }
  return out;
}

// Alle bisher verwendeten Schwerpunkte (für Vorschläge)
export function knownSchwerpunkte(doc, subjectId) {
  const set = new Set();
  for (const l of Object.values(doc.lessons)) if (l.schwerpunkt && (!subjectId || l.subject === subjectId)) set.add(l.schwerpunkt);
  return [...set].sort((a, b) => a.localeCompare(b, 'de'));
}

// ── Demo-Daten ──────────────────────────────────────────────

function demoDoc() {
  const t = now();
  const d = emptyDoc();
  d.settings.updatedAt = t;
  const S = (id, name, short, color) => (d.subjects[id] = { id, name, short, color, updatedAt: t });
  S('dgb', 'Digitale Grundbildung', 'DGB', SUBJECT_COLORS[0]);
  S('inf', 'Informatik', 'Inf', SUBJECT_COLORS[1]);
  for (const [name, stufe] of [['1a', 5], ['1b', 5], ['2a', 6], ['2c', 6], ['3b', 7], ['4a', 8]]) {
    d.classes[name] = { id: name, name, stufe, updatedAt: t };
  }
  const grid = {
    A: [['dgb:1a', 'dgb:1b', 'dgb:2a', 'dgb:1a', 'inf:3b'], ['dgb:2c', 'inf:4a', 'inf:3b', 'inf:4a', ''], ['', 'dgb:2a', 'dgb:1b', 'inf:3b', 'dgb:2a'], ['inf:3b', '', '', 'dgb:2c', 'dgb:1b'], ['', 'dgb:3b', '', '', '']],
    B: [['dgb:1a', 'dgb:1b', 'dgb:2a', '', 'inf:3b'], ['dgb:2c', 'inf:4a', 'inf:3b', 'inf:4a', 'dgb:1a'], ['', 'dgb:2a', 'dgb:1b', 'inf:3b', ''], ['inf:3b', '', 'dgb:2c', '', 'dgb:1b'], ['', '', '', 'dgb:3b', '']],
  };
  for (const ab of ['A', 'B']) {
    grid[ab].forEach((row, pi) => row.forEach((cell, di) => {
      if (!cell) return;
      const [subject, klass] = cell.split(':');
      d.template[ab][`${di + 1}-${pi + 1}`] = { subject, klass };
    }));
  }
  d.template.updatedAt = t;
  const wk = weekKey(new Date());
  for (let i = -2; i <= 6; i++) d.weeks[shiftWeek(wk, i)] = { ab: i % 2 === 0 ? 'A' : 'B', updatedAt: t };
  const mon = mondayOf(wk);
  const L = (dayOff, p, data) => {
    const date = ymd(addDays(mon, dayOff));
    d.lessons[`${date}_${p}`] = { ...data, updatedAt: t };
  };
  L(0, 1, { subject: 'dgb', klass: '1a', thema: 'Sichere Passwörter', schwerpunkt: 'Passwörter', ziel: 'Die SuS bilden ein sicheres Passwort nach der Satz-Methode.', ablauf: [{ zeit: '10', phase: 'Einstieg', inhalt: 'Wie lange braucht ein Computer, um „hallo123“ zu knacken?', material: 'Beamer' }, { zeit: '25', phase: 'Erarbeitung', inhalt: 'Satz-Methode üben, Passwörter gegenseitig bewerten', material: 'AB Passwörter' }, { zeit: '15', phase: 'Abschluss', inhalt: 'Merksatz ins Heft', material: '' }], refl: { values: { zeit: 'passte', stoff: 'ja', niveau: 'passend', mitarbeit: '4', technik: 'lief' }, gut: 'Der Knack-Zeit-Einstieg hat alle gepackt.', aendern: '' } });
  L(0, 2, { subject: 'dgb', klass: '2c', thema: 'Tabellen: Summe & Mittelwert', schwerpunkt: 'Tabellenkalkulation', refl: { values: { zeit: 'zu knapp', stoff: 'teilweise' }, gut: '', aendern: 'Mehr Zeit zum Ausprobieren am Laptop einplanen.' } });
  L(2, 1, { subject: 'dgb', klass: '2a', thema: 'Fake News erkennen', schwerpunkt: 'Medienkompetenz', ziel: 'Die SuS prüfen eine Meldung mit drei Fragen (Wer? Woher? Beleg?) auf ihre Glaubwürdigkeit.', ablauf: [{ zeit: '5', phase: 'Einstieg', inhalt: 'Zwei Schlagzeilen – echt oder fake?', material: 'Beamer' }, { zeit: '15', phase: 'Erarbeitung', inhalt: 'Partnerarbeit: Faktencheck mit Checkliste', material: 'Checkliste, Laptops' }, { zeit: '20', phase: 'Übung', inhalt: 'Eigene Fake-Schlagzeile bauen & tauschen', material: 'Laptops' }, { zeit: '10', phase: 'Abschluss', inhalt: 'Quiz: 5 Meldungen prüfen', material: 'Quiz-Link' }], notizen: '• Differenzierung: schnelle SuS prüfen Bilder per Rückwärtssuche\n• Links vorher in den Kurs stellen\n☐ Laptopwagen 2 reservieren', hue: 'Eine Meldung aus Social Media mitbringen und mit den 3 Fragen prüfen' });
  L(2, 2, { subject: 'inf', klass: '3b', thema: 'Scratch: Bedingungen', schwerpunkt: 'Scratch', ziel: 'Wenn-dann-Blöcke in einem Ampel-Programm einsetzen.' });
  return d;
}
