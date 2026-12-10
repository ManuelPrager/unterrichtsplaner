// Schülerinnen und Schüler: Abfragen, Anzeigenamen, @-Erwähnungen, Semester, Noten

import { store } from './store.js';

const live = (x) => x && !x.deleted;

export function allStudents(doc = store.doc) {
  return Object.values(doc.students || {}).filter(live);
}

// SuS einer Klasse – bei Gruppen (z. B. „4a/4b Gr. 2“) die gewählten Mitglieder
export function studentsOf(classId, doc = store.doc) {
  const c = doc.classes[classId];
  let list;
  if (c?.members?.length) list = c.members.map((id) => doc.students[id]).filter(live);
  else list = allStudents(doc).filter((s) => s.klass === classId);
  return list.sort(byName);
}

export const byName = (a, b) => (a.nachname || '').localeCompare(b.nachname || '', 'de') || (a.vorname || '').localeCompare(b.vorname || '', 'de');

export const fullName = (s) => `${s.vorname} ${s.nachname}`.trim();
export const initials = (s) => `${(s.vorname || '?')[0]}${(s.nachname || '')[0] || ''}`.toUpperCase();

// Kurzname für @-Erwähnungen: „Lena B.“, bei Gleichheit in der Klasse „Lena Berger“
export function shortName(s, doc = store.doc) {
  const short = `${s.vorname} ${(s.nachname || '')[0] || ''}.`.replace(/ \.$/, '');
  const clash = allStudents(doc).some((o) => o.id !== s.id && o.klass === s.klass && o.vorname === s.vorname && (o.nachname || '')[0] === (s.nachname || '')[0]);
  return clash ? fullName(s) : short;
}

// Welche SuS sind im Text mit @ erwähnt? (aus der Liste der Klasse)
export function findMentions(text, candidates, doc = store.doc) {
  const found = [];
  for (const s of candidates) {
    for (const n of new Set([shortName(s, doc), fullName(s)])) {
      if (text.includes('@' + n)) { found.push(s.id); break; }
    }
  }
  return found;
}

// Text in Teile zerlegen, damit @Namen hervorgehoben werden können
export function splitMentions(text, studentIds, doc = store.doc) {
  const names = studentIds.map((id) => doc.students[id]).filter(Boolean)
    .flatMap((s) => [fullName(s), shortName(s, doc)]).filter(Boolean)
    .sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!names.length) return [{ text }];
  const re = new RegExp(`@(${names.join('|')})`, 'g');
  const out = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ mention: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function notesOf(studentId, doc = store.doc) {
  return Object.values(doc.notes || {}).filter((n) => live(n) && (n.students || []).includes(studentId))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function notesOfLesson(lessonKey, doc = store.doc) {
  return Object.values(doc.notes || {}).filter((n) => live(n) && n.lessonKey === lessonKey).sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
}

// Semester: 1. Semester Sept–Jänner, 2. Semester Februar–Juli
export function semesterOf(date) {
  const [y, m] = date.split('-').map(Number);
  if (m >= 9) return { year: y, sem: 1 };
  if (m === 1) return { year: y - 1, sem: 1 };
  return { year: y - 1, sem: 2 };
}
export const sameSemester = (a, b) => { const x = semesterOf(a), y = semesterOf(b); return x.year === y.year && x.sem === y.sem; };
export const semesterLabel = (date) => { const s = semesterOf(date); return `${s.sem}. Semester ${s.year}/${String(s.year + 1).slice(2)}`; };

export function mitarbeitOf(studentId, { date = null, subject = null } = {}, doc = store.doc) {
  let plus = 0, minus = 0;
  for (const m of Object.values(doc.mitarbeit || {})) {
    if (m.deleted || m.student !== studentId) continue;
    if (date && !sameSemester(m.date, date)) continue;
    if (subject && m.subject !== subject) continue;
    plus += m.plus || 0; minus += m.minus || 0;
  }
  return { plus, minus };
}

export function addMitarbeit(lessonKey, studentId, subject, date, delta) {
  const key = `${lessonKey}|${studentId}`;
  const cur = store.doc.mitarbeit[key] || { student: studentId, lessonKey, subject, date, plus: 0, minus: 0 };
  const next = { ...cur, deleted: false };
  if (delta > 0) next.plus = (cur.plus || 0) + 1;
  else if (delta < 0) next.minus = (cur.minus || 0) + 1;
  else if (delta === 'undo+') next.plus = Math.max(0, (cur.plus || 0) - 1);
  else if (delta === 'undo-') next.minus = Math.max(0, (cur.minus || 0) - 1);
  store.doc.mitarbeit[key] = { ...next, updatedAt: Date.now() };
  store.changed();
}

// Noten: Punkte → Note (Standard-Schlüssel, in der Leistung änderbar)
export const DEFAULT_SCALE = [90, 80, 65, 50]; // ab % → 1, 2, 3, 4; darunter 5
export function gradeFromPoints(points, max, scale = DEFAULT_SCALE) {
  if (points === '' || points == null || !max) return null;
  const pct = (Number(points) / Number(max)) * 100;
  for (let i = 0; i < scale.length; i++) if (pct >= scale[i]) return i + 1;
  return 5;
}

export function resultGrade(a, studentId) {
  const v = a.results?.[studentId];
  if (v === undefined || v === '' || v === null) return null;
  if (a.mode === 'punkte') return gradeFromPoints(v, a.max, a.scale || DEFAULT_SCALE);
  const n = parseInt(v, 10);
  return n >= 1 && n <= 5 ? n : null;
}

export function assessmentsOfStudent(studentId, doc = store.doc) {
  const s = doc.students[studentId];
  if (!s) return [];
  return Object.values(doc.assessments || {}).filter((a) => live(a) && a.results && a.results[studentId] !== undefined && a.results[studentId] !== '')
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

// Klasse(n), in denen ein Kind vorkommt (eigene Klasse + Gruppen)
export function classesOfStudent(studentId, doc = store.doc) {
  const s = doc.students[studentId];
  return Object.values(doc.classes).filter((c) => !c.deleted && (c.id === s?.klass || (c.members || []).includes(studentId)));
}

// Schüler:in endgültig entfernen (Notizen, Mitarbeit, Noten)
export function deleteStudent(id) {
  const doc = store.doc;
  for (const n of Object.values(doc.notes)) {
    if (!(n.students || []).includes(id)) continue;
    const rest = n.students.filter((x) => x !== id);
    store.save('notes', rest.length ? { id: n.id, students: rest } : { id: n.id, deleted: true, text: '', students: [] });
  }
  for (const [k, m] of Object.entries(doc.mitarbeit)) if (m.student === id) doc.mitarbeit[k] = { deleted: true, updatedAt: Date.now() };
  for (const a of Object.values(doc.assessments)) {
    if (a.results && id in a.results) { const r = { ...a.results }; delete r[id]; store.save('assessments', { id: a.id, results: r }); }
  }
  for (const t of Object.values(doc.talks || {})) if (t.student === id && !t.deleted) store.save('talks', { id: t.id, deleted: true, student: '', reason: '', topic: '', agreed: '', followText: '' });
  for (const [k, g] of Object.entries(doc.grades || {})) if (k.endsWith('|' + id) && !g.deleted) doc.grades[k] = { deleted: true, updatedAt: Date.now() };
  for (const c of Object.values(doc.classes)) if ((c.members || []).includes(id)) store.saveClass({ id: c.id, members: c.members.filter((x) => x !== id) });
  store.save('students', { id, deleted: true, vorname: '', nachname: '', klass: '' });
}

// ── Zuletzt erfasst (Notiz oder Mitarbeit) ──
// Liefert das letzte Datum (YYYY-MM-DD) oder '' – optional nur für ein Fach.
export function lastActivity(studentId, subject = null, doc = store.doc) {
  let last = '';
  for (const n of Object.values(doc.notes || {})) {
    if (!live(n) || !(n.students || []).includes(studentId) || !n.date) continue;
    if (subject && n.lessonKey && doc.lessons[n.lessonKey]?.subject && doc.lessons[n.lessonKey].subject !== subject) continue;
    if (n.date > last) last = n.date;
  }
  for (const m of Object.values(doc.mitarbeit || {})) {
    if (m.deleted || m.student !== studentId || !(m.plus || m.minus)) continue;
    if (subject && m.subject && m.subject !== subject) continue;
    if (m.date > last) last = m.date;
  }
  return last;
}

const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000);

// „Lange nichts erfasst“: null (alles gut) oder { days, never }
export function staleInfo(studentId, today, subject = null, doc = store.doc) {
  const weeks = Number(doc.settings.sus?.fairWeeks ?? 3);
  if (!weeks) return null;
  const last = lastActivity(studentId, subject, doc);
  if (!last) return { never: true, days: null };
  const days = dayDiff(last, today);
  return days >= weeks * 7 ? { never: false, days } : null;
}

// ── Frühwarnung & Gespräche ──
export function talksOf(studentId, doc = store.doc) {
  return Object.values(doc.talks || {}).filter((t) => live(t) && t.student === studentId)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function fwFrist(date, doc = store.doc) {
  const s = semesterOf(date);
  return (s.sem === 1 ? doc.settings.sus?.fwFrist1 : doc.settings.sus?.fwFrist2) || '';
}

// Was ist bei einem Kind zu erledigen? (fällige Wiedervorlagen, nicht verschickte Frühwarnungen)
export function dueItems(studentId, today, doc = store.doc) {
  const out = [];
  for (const t of talksOf(studentId, doc)) {
    if (t.followUp && !t.followDone && t.followUp <= today) out.push({ type: 'follow', talk: t, text: t.followText || (t.kind === 'fw' ? 'Frühwarnung nachfassen' : 'Vereinbarung prüfen'), date: t.followUp });
    if (t.kind === 'fw' && !t.informed) out.push({ type: 'fw', talk: t, text: `Frühwarnung${t.subject ? ' ' + (doc.subjects[t.subject]?.short || doc.subjects[t.subject]?.name || '') : ''} noch nicht verschickt`, frist: fwFrist(t.date || today, doc) });
  }
  return out;
}

// Für eine Klasse (oder alle): fällige Punkte + lange nichts erfasst
export function classWatch(classId, today, subject = null, doc = store.doc) {
  const list = (classId ? studentsOf(classId, doc) : allStudents(doc)).filter((s) => !s.inactive);
  const due = [];
  const stale = [];
  for (const s of list) {
    for (const d of dueItems(s.id, today, doc)) due.push({ student: s, ...d });
    if (classId) { const st = staleInfo(s.id, today, subject, doc); if (st) stale.push({ student: s, ...st }); }
  }
  return { due, stale };
}

// ── Notenberechnung ──
// Zeitraum: 's1' | 's2' | 'year' – passend zum Datum im Schuljahr
export function inPeriod(date, period, refDate) {
  if (!date) return false;
  const a = semesterOf(date), r = semesterOf(refDate);
  if (a.year !== r.year) return false;
  return period === 'year' || (period === 's1' ? a.sem === 1 : a.sem === 2);
}

export const DEFAULT_AREAS = [
  { id: 'test', label: 'Tests', kinds: ['Test'], pct: 0 },
  { id: 'projekt', label: 'Projekte & Abgaben', kinds: ['Projekt', 'Abgabe'], pct: 0 },
  { id: 'ma', label: 'Mitarbeit', mitarbeit: true, pct: 0 },
  { id: 'muendlich', label: 'Mündlich', kinds: ['Mündlich'], pct: 0 },
  { id: 'sonst', label: 'Sonstiges', kinds: ['Sonstiges'], pct: 0 },
];

// Einstellungen der Notenberechnung: pro Klasse+Fach, sonst Standard des Fachs
export function gradingFor(classId, subject, doc = store.doc) {
  const g = doc.settings.grading || {};
  const cfg = g[`${classId}|${subject}`] || g[subject] || {};
  return { areas: cfg.areas || DEFAULT_AREAS, scale: cfg.scale || null, decimals: Boolean(cfg.decimals), own: Boolean(g[`${classId}|${subject}`]) };
}

export function gradeFromPct(pct, scale) {
  if (pct == null || !scale) return null;
  for (let i = 0; i < scale.length; i++) if (pct >= scale[i]) return i + 1;
  return 5;
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const gradeKey = (classId, subject, period, sid) => `${classId}|${subject}|${period}|${sid}`;

// Berechnet für ein Kind die Bereiche und den Vorschlag
export function computeGrade(sid, { classId, subject, period, refDate }, doc = store.doc) {
  const cfg = gradingFor(classId, subject, doc);
  const ass = Object.values(doc.assessments || {}).filter((a) => live(a) && a.klass === classId && (!subject || a.subject === subject) && inPeriod(a.date, period, refDate));
  const ma = { plus: 0, minus: 0 };
  for (const m of Object.values(doc.mitarbeit || {})) {
    if (m.deleted || m.student !== sid || (subject && m.subject !== subject) || !inPeriod(m.date, period, refDate)) continue;
    ma.plus += m.plus || 0; ma.minus += m.minus || 0;
  }
  const stored = doc.grades?.[gradeKey(classId, subject, period, sid)];
  const maAuto = ma.plus + ma.minus ? gradeFromPct((ma.plus / (ma.plus + ma.minus)) * 100, cfg.scale) : null;
  const maGrade = stored?.ma ? Number(stored.ma) : maAuto;
  const areas = cfg.areas.map((ar) => {
    let value;
    if (ar.mitarbeit) value = maGrade;
    else value = mean(ass.filter((a) => (ar.kinds || []).includes(a.kind)).map((a) => resultGrade(a, sid)).filter((g) => g != null));
    return { ...ar, value };
  });
  const total = cfg.areas.reduce((a, x) => a + (Number(x.pct) || 0), 0);
  let suggestion = null;
  if (total === 100 && cfg.scale) {
    const used = areas.filter((a) => a.value != null && Number(a.pct) > 0);
    const w = used.reduce((a, x) => a + Number(x.pct), 0);
    if (w > 0) suggestion = used.reduce((a, x) => a + x.value * Number(x.pct), 0) / w;
  }
  const all = ass.map((a) => resultGrade(a, sid)).filter((g) => g != null);
  return { ma, maAuto, maGrade, maManual: Boolean(stored?.ma), areas, suggestion, avg: mean(all), note: stored?.note || '', ready: total === 100 && Boolean(cfg.scale), total };
}
