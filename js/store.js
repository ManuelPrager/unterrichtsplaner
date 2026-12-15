// Datenmodell, lokale Speicherung und Zusammenführen (Merge) von Ständen.
//
// Jeder Eintrag (Fach, Klasse, Woche, Stunde) trägt `updatedAt`.
// Beim Zusammenführen zweier Stände (z. B. iPhone und PC) gewinnt pro
// Eintrag der neuere. So gehen Änderungen auf verschiedenen Geräten
// nicht verloren, solange nicht dieselbe Stunde auf beiden geändert wurde.

import { now, uid, SUBJECT_COLORS, CLASS_COLORS } from './util.js';
import { mondayOf, addDays, ymd, weekKey, parseYmd, weekday, shiftWeek } from './dates.js';
import { DEFAULT_FERIEN } from './ferien.js';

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
export const DEFAULT_TILE = { thema: true, notizen: true, zeilen: 3, raum: true, material: false, symbole: true, klassFarbe: true, letzteZeilen: 2, letzteBis: 'fertig' };

// plans:       Jahresplan / Bildungsplan / Themenpool { id, kind: 'fahrplan' | 'bildung' | 'pool', title, classes, subjects, … }
//              fahrplan: items [{ id, n, subject, title, details, hint, links, tags, pin, orig, refs }], original (eingefroren),
//                        unit 'tile' | 'period', sync { klasse: { fach: { item, date } } }, skips { klasse: [itemIds] }
//              bildung:  stufe, topics [{ id, title, bullets [{ id, text, note }], material, links, codes [{ code, dim }] }], codeTitles, checks { klasse: { bulletId: true | false } }
//              pool:     goal, goalDate, items [{ id, title, details, feedback, status: 'idee' | 'geplant' | 'gemacht', usedIn, links }]
// Stunden (lessons) können verweisen: planItem (Punkt im Jahresplan), planOff (außerplanmäßig), poolItem
// susNotes:    Notizen zu Schüler:innen – nur mit Kürzel (klass, kid, date, lessonKey, text, tone '+' | '-' | '')
//              Kürzel stehen bei der Klasse: classes[id].kids = ['MaHu', …]
const MAPS = ['subjects', 'classes', 'weeks', 'lessons', 'events', 'ideas', 'memos', 'plans', 'susNotes'];
// Früher (2.5): Daten zu Schüler:innen – werden beim Laden entfernt und aus OneDrive gelöscht
export const SUS_KEYS = ['students', 'notes', 'mitarbeit', 'assessments', 'talks', 'grades'];
export const hasSusData = (raw) => Boolean(raw && (SUS_KEYS.some((k) => raw[k] && Object.keys(raw[k]).length) || raw.settings?.noteCats || raw.settings?.sus || raw.settings?.grading));
const BLOCKS = ['settings', 'template'];

export function emptyDoc() {
  // updatedAt: 0 → ein leerer Stand verliert immer gegen echte Daten
  return {
    schema: 3,
    settings: { reflection: DEFAULT_REFLECTION, timeslots: DEFAULT_TIMESLOTS, tile: DEFAULT_TILE, updatedAt: 0 },
    subjects: {},
    classes: {},
    template: { A: {}, B: {}, updatedAt: 0 },
    weeks: {},
    lessons: {},
    events: {}, // Termine: { id, date, time, title, ort, kind: 't' | 's' | 'a' }
    ideas: {}, memos: {}, plans: {}, susNotes: {},
  };
}

const newer = (a, b) => ((b?.updatedAt || 0) > (a?.updatedAt || 0) ? b : a);

export function merge(a, b) {
  if (!b) return a;
  if (!a) return b;
  const out = { schema: Math.max(a.schema || 2, b.schema || 2) };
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
  const d = { ...base, ...(doc || {}), schema: 3 };
  for (const k of MAPS) d[k] = d[k] || {};
  // Schema 3: Kachel hat eine eigene Kurznotiz (kurz) – bisherige Kachel-Notizen dorthin verschieben
  if ((doc?.schema || 1) < 3) {
    for (const [k, l] of Object.entries(d.lessons)) {
      if (l && l.kurz === undefined && l.notizen) d.lessons[k] = { ...l, kurz: l.notizen, notizen: '' };
    }
  }
  // Notizen nach der Stunde: früher zwei Felder (gut / für nächstes Mal) → ein Feld
  for (const [k, l] of Object.entries(d.lessons)) {
    if (l && l.nachher === undefined && (l.refl?.gut || l.refl?.aendern)) d.lessons[k] = { ...l, nachher: [l.refl.gut, l.refl.aendern].filter(Boolean).join('\n') };
  }
  d.settings = { ...base.settings, ...(d.settings || {}) };
  if (!Array.isArray(d.settings.reflection)) d.settings.reflection = DEFAULT_REFLECTION;
  if (!Array.isArray(d.settings.timeslots) || !d.settings.timeslots.length) d.settings.timeslots = DEFAULT_TIMESLOTS;
  d.settings.tile = { ...DEFAULT_TILE, ...(d.settings.tile || {}) };
  // keine SuS-Daten mehr
  for (const k of SUS_KEYS) delete d[k];
  for (const k of ['noteCats', 'sus', 'grading']) delete d.settings[k];
  if (d.settings.features) for (const k of ['sus', 'mitarbeit', 'leistungen']) delete d.settings.features[k];
  d.template = { A: {}, B: {}, updatedAt: 0, ...(d.template || {}) };
  return d;
}

// ── Store ───────────────────────────────────────────────────

const KEYS = { own: 'planer.data', demo: 'planer.demo10' };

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
        if (raw) {
          const parsed = JSON.parse(raw);
          this.doc = normalize(parsed);
          if (hasSusData(parsed)) this.persist(); // alte SuS-Daten sofort auch lokal entfernen
        }
      } catch (e) { console.warn('Lokale Daten unlesbar', e); }
    }
    if (mode === 'demo') {
      for (const k of ['planer.demo', 'planer.demo2', 'planer.demo3', 'planer.demo4', 'planer.demo5', 'planer.demo6', 'planer.demo7', 'planer.demo8', 'planer.demo9']) localStorage.removeItem(k); // alte Demos
      if (!localStorage.getItem(KEYS.demo)) { this.doc = demoDoc(); this.persist(); }
    }
  }

  persist() {
    const key = KEYS[this.mode];
    if (key) localStorage.setItem(key, JSON.stringify(this.doc));
  }

  clearLocal() {
    for (const k of [...Object.values(KEYS), 'planer.demo', 'planer.demo2', 'planer.demo3', 'planer.demo4', 'planer.demo5', 'planer.demo6', 'planer.demo7', 'planer.demo8', 'planer.demo9', 'planer.meta']) localStorage.removeItem(k);
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(info) { for (const fn of this.listeners) fn(info); }

  // Stand von außen (OneDrive) übernehmen
  replace(doc, info = { remote: true }) {
    this.doc = normalize(doc);
    this.rev = (this.rev || 0) + 1;
    this.persist();
    this.emit(info);
  }

  changed(opts = {}) {
    this.rev = (this.rev || 0) + 1;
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
    const old = t[ab][cellKey];
    if (old && old.type !== 'aufsicht' && (!value || value.subject !== old.subject || (value.klass || '') !== (old.klass || ''))) retargetLessons(this.doc, ab, cellKey, old, value);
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

  // Allgemein: Eintrag in einer Sammlung speichern (ideas, memos, plans …)
  save(map, rec, opts) {
    const id = rec.id || uid();
    this.doc[map][id] = { ...this.doc[map][id], ...rec, id, updatedAt: now() };
    this.changed(opts);
    return id;
  }

  saveEvent(e, opts) {
    const id = e.id || uid();
    this.doc.events[id] = { ...this.doc.events[id], ...e, id, updatedAt: now() };
    this.changed(opts);
    return id;
  }

  // SuS-Notiz endgültig löschen: vom Eintrag bleibt nur die ID (kein Text, kein Kürzel)
  deleteSusNotes(ids, opts) {
    const t = now();
    for (const id of ids) this.doc.susNotes[id] = { id, deleted: true, updatedAt: t };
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
  return Boolean(l.thema || l.kurz || l.ziel || l.notizen || l.hue || l.material || (l.links || []).length || (l.files || []).length || (l.todos || []).length
    || (l.ablauf || []).some((r) => r.inhalt || r.phase || r.material));
}

export function isReflected(l) {
  if (!l) return false;
  if (l.nachher) return true;
  const r = l.refl || {};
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
  // Fach/Klasse: eigene Angabe der Stunde (bewusst geändert, verschoben, Zusatzstunde oder mit Inhalt)
  // – sonst gilt immer die Vorlage. So bleiben leere Stunden nicht auf einem alten Fach „hängen“.
  const keep = lesson && (!base || lesson.own || lesson.moved || lesson.extra || hasContent(lesson) || isReflected(lesson));
  return {
    key, date, period, day, wk,
    subject: keep ? (lesson.subject || base?.subject) : base?.subject,
    klass: keep ? (lesson.own ? (lesson.klass ?? '') : (lesson.klass || base?.klass)) : base?.klass,
    raum: lesson?.raum ?? base?.raum ?? '',
    base,
    extra: Boolean(lesson?.extra && !base),
    lesson,
    status: lessonStatus(lesson),
  };
}

// Weicht die Stunde vom Stundenplan (Vorlage) ab? → { subject, klass } laut Vorlage, sonst null
export function templateDiff(slot) {
  const b = slot?.base;
  if (!b || b.type === 'aufsicht') return null;
  if (slot.subject === b.subject && (slot.klass || '') === (b.klass || '')) return null;
  return { subject: b.subject, klass: b.klass || '' };
}

// Vorlage geändert: bereits angelegte Stunden ab heute, die noch das alte Fach/die alte Klasse
// tragen (nicht bewusst geändert, nicht verschoben), auf das neue Fach/die neue Klasse umstellen.
export function retargetLessons(doc, ab, cellKey, oldCell, newCell) {
  if (!oldCell?.subject) return 0;
  const [day, period] = cellKey.split('-').map(Number);
  const today = ymd(new Date());
  let n = 0;
  for (const [key, l] of Object.entries(doc.lessons)) {
    if (!l || l.deleted || l.own || l.moved || l.extra) continue;
    const [date, p] = key.split('_');
    if (Number(p) !== period || date < today) continue;
    const d = parseYmd(date);
    if (weekday(d) !== day || doc.weeks[weekKey(d)]?.ab !== ab) continue;
    if (l.subject !== oldCell.subject || (l.klass || '') !== (oldCell.klass || '')) continue;
    if (newCell?.subject) doc.lessons[key] = { ...l, subject: newCell.subject, klass: newCell.klass || '', updatedAt: now() };
    else doc.lessons[key] = { ...l, own: true, updatedAt: now() }; // Vorlage geleert: Stunde mit Inhalt bleibt als eigene stehen
    n++;
  }
  return n;
}

// Stunden ab heute, die vom Stundenplan abweichen, ohne bewusst geändert worden zu sein
export function templateMismatches(doc) {
  const today = ymd(new Date());
  const out = [];
  for (const [key, l] of Object.entries(doc.lessons)) {
    if (!l || l.deleted || l.hidden || l.own || l.moved || l.extra) continue;
    const [date, p] = key.split('_');
    if (date < today) continue;
    const s = slotFor(doc, date, Number(p));
    const diff = s && templateDiff(s);
    if (diff) out.push({ slot: s, diff });
  }
  return out.sort((a, b) => a.slot.key.localeCompare(b.slot.key));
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

// Notizen der unmittelbar vorigen Stunde derselben Klasse im selben Fach (laut Stundenplan)
export function previousHint(doc, slot) {
  if (!slot.klass || !slot.subject) return null;
  const start = parseYmd(slot.date);
  for (let i = 0; i <= 49; i++) {
    const date = ymd(addDays(start, -i));
    const wd = addDays(start, -i).getDay();
    if (wd === 0 || wd === 6) continue;
    const entries = dayTiles(doc, date).filter((e) => e.slot.subject === slot.subject && e.slot.klass === slot.klass
      && !e.slot.lesson?.entfaellt && (i > 0 || Math.max(...e.periods) < slot.period)).reverse();
    if (!entries.length) continue;
    const prev = entries[0].slot;
    const l = doc.lessons[prev.key];
    const text = l?.nachher || l?.refl?.aendern;
    return text ? { key: prev.key, text, thema: l.thema } : null;
  }
  return null;
}

// ── Termine & To-dos ────────────────────────────────────────

export function eventsOn(doc, date) {
  return Object.values(doc.events || {}).filter((e) => !e.deleted && e.date === date)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

// Alle offenen To-dos (bleiben, bis sie abgehakt sind); heute abgehakte noch durchgestrichen sichtbar
export function openTodoList(doc) {
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const out = [];
  for (const [key, l] of Object.entries(doc.lessons)) {
    if (!l || l.deleted || !(l.todos || []).length) continue;
    for (const t of l.todos) {
      if (t.done && !(t.doneAt && t.doneAt >= startOfDay.getTime())) continue;
      out.push({ key, lesson: l, todo: t });
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key, 'de', { numeric: true }));
}

export function setTodo(key, todoId, patch) {
  const l = store.doc.lessons[key];
  if (!l) return;
  const todos = (l.todos || []).map((t) => (t.id === todoId ? { ...t, ...patch, doneAt: patch.done ? now() : null } : t));
  store.updateLesson(key, { todos });
}

// Planung als Kopie in eine andere Stunde übernehmen
export const COPY_FIELDS = [
  ['thema', 'Thema & Schwerpunkt'], ['kurz', 'Kurznotiz'], ['ziel', 'Ziel'], ['ablauf', 'Ablauf'], ['notizen', 'Notizen'],
  ['material', 'Material'], ['hue', 'Hausübung'], ['links', 'Links'], ['todos', 'To-dos (offene)'], ['files', 'Anhänge (als Verweis)'],
];

export function copyLesson(src, target, fields) {
  const patch = {};
  for (const f of fields) {
    if (f === 'thema') { patch.thema = src.thema || ''; patch.schwerpunkt = src.schwerpunkt || ''; }
    else if (f === 'ablauf') patch.ablauf = (src.ablauf || []).map((r) => ({ ...r, id: uid() }));
    else if (f === 'links') patch.links = (src.links || []).map((x) => ({ ...x, id: uid() }));
    else if (f === 'files') patch.files = (src.files || []).map((x) => ({ ...x, id: uid() }));
    else if (f === 'todos') patch.todos = (src.todos || []).filter((t) => !t.done).map((t) => ({ id: uid(), text: t.text, done: false }));
    else patch[f] = src[f] || '';
  }
  store.editSlot(target, patch);
}

// Wird eine Datei noch von einer anderen Stunde verwendet?
export function fileUsedElsewhere(doc, key, itemId) {
  return Object.entries(doc.lessons).some(([k, l]) => k !== key && !l.deleted && (l.files || []).some((f) => f.itemId === itemId));
}

// ── Verschieben (Drag & Drop) ───────────────────────────────

const META_FIELDS = ['updatedAt', 'hidden', 'deleted', 'joinNext', 'split', 'moved', 'extra', 'own'];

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
    d.classes[id] = { id, name, color: CLASS_COLORS[i % CLASS_COLORS.length], ...(id === '1a' ? { onenote: 'https://example.org/onenote/1a' } : {}), updatedAt: t };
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
  L(0, 5, { subject: 'dg', klass: '3a', thema: 'Bildbearbeitung', kurz: '• Fotos vom Lehrausgang\n• Vorlage im Teams-Kurs', links: [{ id: 'l1', title: 'Vorlage im Kurs', url: 'https://example.org/vorlage' }] });
  L(0, 6, { subject: 'dg', klass: '1a', thema: 'Sichere Passwörter', kurz: 'Passwort-Würfelspiel', hue: 'Drei Passwörter nach der Satz-Methode bilden', refl: { values: { zeit: 'passte', stoff: 'ja' } }, nachher: 'Der Knack-Zeit-Einstieg hat alle gepackt. Bei der Satz-Methode stehen geblieben.' });
  L(0, 7, { subject: 'dg', thema: 'Bewerbung: Lebenslauf', kurz: 'Word-Vorlage öffnen, Foto einfügen\nEigene Daten eintragen' });
  L(1, 3, { subject: 'inf', klass: '1a', thema: 'Scratch: Erste Schritte', kurz: '1. Std: Oberfläche erkunden\n2. Std: Katze tanzen lassen', ziel: 'Die SuS bewegen eine Figur mit Ereignis- und Bewegungsblöcken.', ablauf: [{ zeit: '15', phase: 'Einstieg', inhalt: 'Scratch-Oberfläche gemeinsam erkunden', material: 'Beamer' }, { zeit: '60', phase: 'Erarbeitung', inhalt: 'Katze tanzen lassen – Aufgabenkarten 1–4', material: 'Aufgabenkarten' }, { zeit: '25', phase: 'Abschluss', inhalt: 'Galerie-Rundgang', material: '' }], links: [{ id: 'l2', title: 'OneNote: Scratch-Einheit 2025', url: 'https://example.org/onenote/scratch' }] });
  L(1, 5, { subject: 'inf', klass: '2a', thema: 'Python: Variablen', kurz: 'Eingabe/Ausgabe, kleines Quiz' });
  L(2, 1, { subject: 'inf', klass: '2b', thema: 'Tabellen: Formeln', kurz: 'SUMME, MITTELWERT', split: true });
  L(2, 2, { subject: 'inf', klass: '2b', thema: 'Tabellen: Übung', kurz: 'Taschengeld-Tabelle', hue: 'Tabelle fertigstellen' });
  L(2, 3, { subject: 'inf', klass: '3a', entfaellt: true, kurz: 'Wandertag 3. Klassen', split: true });
  L(2, 4, { subject: 'inf', klass: '3a', thema: 'HTML: Erste Webseite', kurz: 'Nur 1 Stunde – Kurzversion' });
  L(4, 3, { subject: 'dg', klass: '2a', thema: 'Fake News erkennen', kurz: 'Echt oder fake? Einstieg\nFaktencheck in Partnerarbeit', hue: 'Eine Meldung mitbringen und prüfen' });
  L(4, 5, { subject: 'inf', klass: '4ab', thema: 'Python: Schleifen', kurz: 'for-Schleife, Sternchen-Muster' });
  const ev = (dayOff, title, kind, time = '', ort = '') => {
    const id = uid();
    d.events[id] = { id, date: ymd(addDays(mon, dayOff)), title, kind, time, ort, updatedAt: t };
  };
  ev(0, 'Konferenz', 't', '14:00', 'Lehrerzimmer');
  ev(2, 'Wandertag 3. Klassen', 'a');
  ev(3, 'Abgabe Projekt 4b', 's');
  ev(3, 'Elternsprechtag', 't', '16:00');
  d.lessons[`${ymd(mon)}_4`].todos = [{ id: 't1', text: 'Kabel prüfen', done: false }];
  d.lessons[`${ymd(addDays(mon, 1))}_3`].todos = [{ id: 't2', text: 'Aufgabenkarten ausdrucken (24×)', done: false }, { id: 't3', text: 'Scratch-Konten prüfen', done: true, doneAt: t }];
  d.lessons[`${ymd(addDays(mon, 4))}_3`].todos = [{ id: 't4', text: 'Laptopwagen 2 reservieren', done: false }, { id: 't5', text: 'Checkliste 26× kopieren', done: false }];
  // Hinweis aus der Vorwoche
  const prev = addDays(mon, -7 + 4);
  d.lessons[`${ymd(prev)}_4`] = { subject: 'dg', klass: '2b', thema: 'Urheberrecht', refl: { values: { zeit: 'zu knapp' } }, nachher: 'Mehr Zeit zum Ausprobieren am Laptop einplanen. Lizenzen (CC) noch nicht besprochen.', updatedAt: t };
  for (const [id, text, subject, klass, details, extra] of [
    ['i1', 'Passwort-Escape-Room', 'dg', '', 'Drei Rätsel in Gruppen:\n1. Passwort-Stärke schätzen\n2. Satz-Methode\n3. Phishing-Mail finden\nMaterial: Umschläge mit Hinweisen', { star: true }],
    ['i2', 'Kahoot zu Fake News', 'dg', '2a', 'Als Abschluss der Einheit, 10 Fragen', {}],
    ['i3', 'Micro:bit Würfel programmieren', 'inf', '2b', 'Schütteln → Zufallszahl 1–6 anzeigen', {}],
    ['i4', 'Blitzlicht mit Daumen', '', '', 'Daumen hoch/mitte/runter zum Stundenende – 2 Minuten', { reuse: true }],
    ['i5', 'Lehrausgang Druckerei?', '', '', '', {}]]) {
    d.ideas[id] = { id, text, subject, klass, details, ...extra, updatedAt: t };
  }
  // Jahresplan (erfunden): 1a DG + INF, ab Schulbeginn
  const DG = ['Kennenlernen, Regeln im EDV-Saal', 'Anmelden: Schulkonto & Passwort', 'Tastatur und Maus [flex. Schreibtrainer-Slot]', 'Ordner & Dateien anlegen', 'Ordner & Dateien: Übung [Check 1]', 'E-Mail schreiben',
    'Grundbegriffe: Hardware & Software', 'Grundbegriffe: Eingabe – Verarbeitung – Ausgabe', 'Grundbegriffe: Speicher & Dateigrößen [Check 2]', 'Ergonomie am Arbeitsplatz', 'Puffer / Wiederholung', 'Sichere Passwörter',
    'Textverarbeitung: Oberfläche', 'Textverarbeitung: Zeichen formatieren', 'Weihnachtskarte gestalten [flex. Schreibtrainer-Slot]', 'Recherche: Suchmaschinen richtig nutzen', 'Recherche: Quellen prüfen [Check 3]', 'Cloud: Dateien teilen',
    'Safer Internet Day: Passwörter & Konten', 'Cybermobbing erkennen', 'Bilder & Urheberrecht', 'Puffer / Vertiefung', 'Textverarbeitung: Tabellen', 'Textverarbeitung: Bilder einfügen [Check 4]',
    'Muttertagsgedicht gestalten', 'Präsentieren: Folien gestalten', 'Präsentieren: kurze Präsentation halten', 'Puffer / Vertiefung', 'Jahresrückblick & Feedback'];
  const INF = ['Kennenlernen, Vorwissen', 'Geräte im Saal: Laptop & Beamer', 'Betriebssystem: Einstellungen', 'Betriebssystem: Apps & Taskleiste', 'Bildgestaltung 1: eigenes Bild', 'Bildgestaltung 2: Collage',
    'Video: kurzer Erklärfilm 1', 'Video: kurzer Erklärfilm 2', 'Online zusammenarbeiten', 'Coding: Blöcke kennenlernen', 'Scratch: Erste Schritte', 'Scratch: Schleifen',
    'Weihnachtsstunde: Coding-Adventkalender', 'Puffer / Vertiefung', 'Präsentationsprogramm 1', 'Präsentationsprogramm 2: Animation', 'KI: Was ist das?', 'KI: ausprobieren & hinterfragen',
    'Smartphone: Fotos übertragen', 'Projekt 1: Idee', 'Projekt 2: Umsetzung', 'Projekt 3: Feinschliff', 'Projekt 4: Präsentation', 'Puffer / Abschluss', 'Letzte Stunde: aufräumen'];
  const items = [];
  // ursprüngliche Daten: wöchentlich, Ferien und Feiertage ausgelassen
  const origDates = (first) => {
    const out = [];
    for (let dd = parseYmd(first); out.length < 40; dd = addDays(dd, 7)) { const x = ymd(dd); if (!DEFAULT_FERIEN.some((f) => f.kind !== 'start' && f.from <= x && x <= f.to)) out.push(x); }
    return out;
  };
  const mk = (list, subject, firstDate) => list.forEach((raw, i) => {
    const check = /\[Check (\d+)\]/.exec(raw);
    const title = raw.replace(/\s*\[[^\]]*\]/g, '');
    items.push({ id: `jp-${subject}-${i}`, subject, title, details: '', hint: '', links: [], orig: origDates(firstDate)[i], pin: '',
      tags: { ...(check ? { check: Number(check[1]) } : {}), ...(/Schreibtrainer/.test(raw) ? { schreib: true } : {}), ...(/Puffer/.test(raw) ? { puffer: true } : {}) }, refs: [] });
  });
  mk(DG, 'dg', '2026-09-07'); mk(INF, 'inf', '2026-09-08');
  items.find((i) => i.title.startsWith('Safer Internet Day')).pin = '2027-02-15';
  items.sort((a, b) => a.orig.localeCompare(b.orig)).forEach((i, k) => (i.n = k + 1));
  items.find((i) => i.title === 'Cybermobbing erkennen').refs = [items.find((i) => i.title === 'Smartphone: Fotos übertragen').id];
  d.plans.jp1 = { id: 'jp1', kind: 'fahrplan', title: '1. Klasse DG + INF', classes: ['1a'], subjects: ['dg', 'inf'], items, original: items.map((i) => ({ id: i.id, n: i.n, subject: i.subject, title: i.title, orig: i.orig })),
    unit: 'tile', start: '2026-09-07', sync: {}, skips: {}, importedAt: '2026-09-01T08:00:00.000Z', updatedAt: t };
  d.plans.bp1 = { id: 'bp1', kind: 'bildung', title: 'Bildungsplan 1. Klasse DG', classes: ['1a'], subjects: ['dg'], stufe: 1, checks: {}, updatedAt: t,
    codeTitles: { '1.1': 'Strukturen und Funktionen digitaler Systeme', '1.2': 'Gesellschaftliche Wechselwirkungen', '1.3': 'Interaktion: Nutzung und Handeln' },
    topics: [
      { id: 'bt1', title: 'Grundbegriffe', bullets: [{ id: 'bb1', text: 'Hardware & Software', note: '' }, { id: 'bb2', text: 'Eingabe – Verarbeitung – Ausgabe', note: '' }, { id: 'bb3', text: 'Speicher & Dateigrößen', note: '' }, { id: 'bb4', text: 'Ergonomie', note: '' }], material: 'Arbeitsblätter', links: [], codes: [{ code: '1.1', dim: 'Orientierung' }, { code: '1.1', dim: 'Information' }, { code: '1.3', dim: 'Handeln' }] },
      { id: 'bt2', title: 'Sicherheit', bullets: [{ id: 'bb5', text: 'Sichere Passwörter', note: '' }, { id: 'bb6', text: 'Cybermobbing', note: '' }, { id: 'bb7', text: 'Bilder & Urheberrecht', note: '' }], material: '', links: [], codes: [{ code: '1.2', dim: 'Orientierung' }, { code: '1.2', dim: 'Kommunikation' }, { code: '1.3', dim: 'Kommunikation' }] },
      { id: 'bt3', title: 'Textverarbeitung', bullets: [{ id: 'bb8', text: 'Oberfläche', note: '' }, { id: 'bb9', text: 'Zeichen formatieren', note: '' }, { id: 'bb10', text: 'Tabellen', note: '' }, { id: 'bb11', text: 'Bilder einfügen', note: '' }], material: '', links: [], codes: [{ code: '1.3', dim: 'Produktion' }] },
      { id: 'bt4', title: 'Daten & Recherche', bullets: [{ id: 'bb12', text: 'Ordner & Dateien', note: '' }, { id: 'bb13', text: 'Suchmaschinen', note: '' }, { id: 'bb14', text: 'Cloud', note: '' }], material: '', links: [], codes: [{ code: '1.1', dim: 'Produktion' }, { code: '1.3', dim: 'Information' }] },
    ] };
  d.plans.pool1 = { id: 'pool1', kind: 'pool', title: 'Kreativgruppe', classes: ['4ab'], subjects: [], goal: 'Station für den Tag der offenen Tür', goalDate: '2027-03-12', updatedAt: t,
    items: [
      { id: 'pi1', title: 'Sticker mit dem Schneideplotter', details: 'eigenes Logo entwerfen', feedback: 'hat allen gefallen', status: 'gemacht', links: [] },
      { id: 'pi2', title: '3D-Druck: Schlüsselanhänger', details: 'TinkerCAD', feedback: '', status: 'geplant', links: [] },
      { id: 'pi3', title: 'Pixelart', details: '', feedback: 'eher fad', status: 'gemacht', links: [] },
      { id: 'pi4', title: 'Comic mit 6 Bildern', details: 'App suchen', feedback: '', status: 'idee', links: [] },
      { id: 'pi5', title: 'Stop-Motion-Film', details: 'in Dreiergruppen', feedback: '', status: 'idee', links: [] },
    ] };
  d.memos.m1 = { id: 'm1', text: 'Schlüssel für EDV-Saal 2 zurückgeben', done: false, createdAt: t, updatedAt: t };
  d.memos.m2 = { id: 'm2', text: 'Fachgruppe: Termin für Lehrplan-Abgleich vorschlagen', done: false, createdAt: t, updatedAt: t };
  return d;
}

// ── Stunde an den Stundenplan (Vorlage) angleichen ─────────────
// Fach/Klasse laut Vorlage übernehmen. Wird die Stunde dadurch zur 2. Hälfte einer
// Doppelstunde, wandert ihr Inhalt in die 1. Stunde (sonst wäre er unsichtbar).
// clear: Inhalt der Stunde stattdessen verwerfen.
export function adoptTemplate(slot, { clear = false } = {}) {
  const doc = store.doc;
  const diff = templateDiff(slot);
  if (!diff && !slot.lesson?.own) return;
  const l = doc.lessons[slot.key] || {};
  if (clear || !hasContent(l) && !isReflected(l)) { store.setLesson(slot.key, { deleted: true }); return; }
  const prevP = lessonNos(doc).filter((n) => n < slot.period).pop();
  const first = prevP ? slotFor(doc, slot.date, prevP) : null;
  const target = { ...slot, subject: slot.base.subject, klass: slot.base.klass || '' };
  if (first && first.lesson?.split !== true && joinedWithNext(doc, first, target)) {
    const fl = doc.lessons[first.key] || {};
    const add = (a, b) => [a, b].filter(Boolean).join('\n');
    const patch = {
      kurz: add(fl.kurz, [l.thema, l.kurz].filter(Boolean).join(': ')),
      notizen: add(fl.notizen, l.notizen),
      ziel: add(fl.ziel, l.ziel), material: add(fl.material, l.material), hue: add(fl.hue, l.hue),
      links: [...(fl.links || []), ...(l.links || [])], files: [...(fl.files || []), ...(l.files || [])], todos: [...(fl.todos || []), ...(l.todos || [])],
      nachher: add(fl.nachher, l.nachher),
    };
    if (!fl.thema && l.thema) patch.thema = l.thema;
    store.editSlot(first, patch);
    store.setLesson(slot.key, { deleted: true });
    return 'merged';
  }
  const rest = { ...l };
  if (rest.own) delete rest.joinNext;
  delete rest.own;
  store.setLesson(slot.key, { ...rest, subject: target.subject, klass: target.klass });
  return 'kept';
}
