// Jahresplan-Logik: ein Fahrplan, der mitrutscht.
// Die Themen werden der Reihe nach auf die echten Stunden der Klasse gelegt (Vorlage A/B,
// Ferien, entfallene Stunden). Fällt eine Stunde aus, rutscht der Rest nach – zuerst werden
// Puffer aufgebraucht. 📌-Punkte bleiben an ihrem Datum.

import { store, dayTiles, slotTime } from './store.js';
import { isSchoolDay, ferienList } from './ferien.js';
import { ymd, parseYmd, addDays, weekKey, mondayOf, todayYmd, schoolYearEnd } from './dates.js';
import { uid } from './util.js';

export const activePlans = (doc = store.doc, kind) => Object.values(doc.plans || {})
  .filter((p) => p && !p.deleted && !p.archived && (!kind || p.kind === kind))
  .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'de', { numeric: true }));

export const plansForClass = (classId, kind, doc = store.doc) => activePlans(doc, kind).filter((p) => (p.classes || []).includes(classId));

// Schuljahr: Beginn (September) und Schulschluss (Beginn der Sommerferien)
export function schoolYear(today = todayYmd(), doc = store.doc) {
  const list = ferienList(doc);
  const summer = list.find((f) => (f.summer || /sommer/i.test(f.label)) && f.to >= today);
  const end = summer ? ymd(addDays(parseYmd(summer.from), -1)) : ymd(addDays(schoolYearEnd(parseYmd(today)), -14));
  const start = list.find((f) => f.kind === 'start' && f.from <= end)?.from || `${Number(end.slice(0, 4)) - 1}-09-01`;
  return { start, end, label: `${start.slice(0, 4)}-${end.slice(2, 4)}` };
}

// A/B für Wochen ohne Eintrag abwechselnd fortschreiben (nur für die Vorschau)
export function docWithAB(doc, from, to) {
  const known = Object.entries(doc.weeks || {}).filter(([, m]) => m?.ab).map(([k, m]) => [mondayOf(k).getTime(), m.ab]).sort((a, b) => a[0] - b[0]);
  if (!known.length) return { doc, inferred: new Set() };
  const weeks = { ...doc.weeks };
  const inferred = new Set();
  for (let d = mondayOf(weekKey(parseYmd(from))); ymd(d) <= to; d = addDays(d, 7)) {
    const wk = weekKey(d);
    if (weeks[wk]?.ab || weeks[wk]?.ferien) continue;
    // nächste bekannte Woche (davor bevorzugt)
    let ref = null;
    for (const k of known) { if (k[0] <= d.getTime()) ref = k; else { if (!ref) ref = k; break; } }
    const diff = Math.round((d.getTime() - ref[0]) / (7 * 864e5));
    weeks[wk] = { ab: Math.abs(diff) % 2 === 0 ? ref[1] : (ref[1] === 'A' ? 'B' : 'A') };
    inferred.add(wk);
  }
  return { doc: { ...doc, weeks }, inferred };
}

// Alle Stunden einer Klasse in einem Fach zwischen from und to
export function laneSlots(doc, classId, subject, from, to) {
  const { doc: d2, inferred } = docWithAB(doc, from, to);
  const out = [];
  for (let d = parseYmd(from); ymd(d) <= to; d = addDays(d, 1)) {
    const date = ymd(d);
    if (!isSchoolDay(date, doc)) continue;
    const wk = weekKey(d);
    if (d2.weeks[wk]?.ferien) continue;
    for (const t of dayTiles(d2, date)) {
      const s = t.slot;
      if (s.klass !== classId || s.subject !== subject) continue;
      const l = s.lesson;
      out.push({ key: s.key, date, period: s.period, periods: t.periods, lesson: l, entfaellt: Boolean(l?.entfaellt), off: Boolean(l?.planOff), guess: inferred.has(wk) });
    }
  }
  return out;
}

const nowStr = () => { const n = new Date(); return `${ymd(n)} ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`; };
const slotOver = (doc, s, now) => `${s.date} ${slotTime(doc, s.periods[s.periods.length - 1])?.end || '23:59'}` <= now;

// Verknüpfungen Stunde → Punkt (Stunde „Thema übernehmen“)
function linksOf(doc, classId, subject, ids) {
  const map = new Map();
  for (const [key, l] of Object.entries(doc.lessons)) {
    if (!l || l.deleted || !l.planItem || !ids.has(l.planItem)) continue;
    if ((l.klass && l.klass !== classId) || (l.subject && l.subject !== subject)) continue;
    // Klasse/Fach evtl. nur in der Vorlage → am Schlüssel prüfen genügt hier
    const date = key.split('_')[0];
    const prev = map.get(l.planItem);
    if (!prev || date > prev.date) map.set(l.planItem, { key, date, lesson: l });
  }
  return map;
}

// ── Kern: eine Spur (Klasse × Fach) berechnen ────────────────────────
// rows: je Punkt { item, status, date, key, linked, assumed, late }
// status: 'gehalten' | 'heute' | 'geplant' | 'vorher' | 'ausgelassen' | 'puffer-weg' | 'zuviel'
export function computeLane(plan, classId, subject, { doc = store.doc, today = todayYmd(), now = nowStr() } = {}) {
  const items = (plan.items || []).filter((i) => i.subject === subject && !i.deleted);
  const year = schoolYear(today, doc);
  const sync = plan.sync?.[classId]?.[subject] || null;
  const skips = new Set(plan.skips?.[classId] || []);
  const firstOrig = items.map((i) => i.orig).filter(Boolean).sort()[0];
  const start = sync?.date || plan.start || firstOrig || year.start;
  const end = year.end;
  const all = laneSlots(doc, classId, subject, start < year.start ? start : start, end);
  const ids = new Set(items.map((i) => i.id));
  const links = linksOf(doc, classId, subject, ids);
  // in Spur liegende Verknüpfungen nur gelten lassen, wenn die Stunde existiert
  const linkedSlotKeys = new Set([...links.values()].map((x) => x.key));
  const syncIdx = sync ? items.findIndex((i) => i.id === sync.item) : -1;
  const rows = new Map();
  items.forEach((item, idx) => {
    if (skips.has(item.id)) rows.set(item.id, { item, status: 'ausgelassen' });
    else if (links.has(item.id)) {
      const lk = links.get(item.id);
      const done = lk.date < today || (lk.date === today && slotOver(doc, { date: lk.date, periods: [Number(lk.key.split('_')[1])] }, now));
      rows.set(item.id, { item, status: done ? 'gehalten' : lk.date === today ? 'heute' : 'geplant', date: lk.date, key: lk.key, linked: true });
    } else if (syncIdx >= 0 && idx < syncIdx) rows.set(item.id, { item, status: 'vorher' });
  });
  const queue = items.filter((i) => !rows.has(i.id));
  const unitsPer = plan.unit === 'period' ? (s) => s.periods.length : () => 1;
  const units = [];
  for (const s of all) {
    if (s.entfaellt || s.off || linkedSlotKeys.has(s.key)) continue;
    const n = unitsPer(s);
    for (let u = 0; u < n; u++) units.push(s);
  }
  const isPast = (s) => s && (s.date < today || (s.date === today && slotOver(doc, s, now)));
  const conflicts = [];
  let pos = 0;
  const place = (item, s) => rows.set(item.id, {
    item, status: isPast(s) ? 'gehalten' : s.date === today ? 'heute' : 'geplant', date: s.date, key: s.key, assumed: isPast(s), guess: s.guess,
  });
  // Puffer aus einem Abschnitt streichen, bis need <= avail (früheste kommende zuerst)
  const squeeze = (seg, avail) => {
    const kept = [...seg];
    let i = 0;
    while (kept.length > avail && i < kept.length) {
      const s = units[pos + i];
      if (kept[i].tags?.puffer && !kept[i].pin && !(s && isPast(s))) { rows.set(kept[i].id, { item: kept[i], status: 'puffer-weg' }); kept.splice(i, 1); } else i++;
    }
    return kept;
  };
  let seg = [];
  const free = [];
  for (const item of queue) {
    if (!item.pin) { seg.push(item); continue; }
    // Abschnitt bis zum 📌-Punkt
    let limit = units.findIndex((s, k) => k >= pos && s.date >= item.pin);
    if (limit < 0) limit = units.length;
    const kept = squeeze(seg, limit - pos);
    if (kept.length > limit - pos) {
      conflicts.push({ item, missing: kept.length - (limit - pos), subject });
      for (const it of kept) { if (pos < units.length) place(it, units[pos++]); else rows.set(it.id, { item: it, status: 'zuviel' }); }
      if (pos < units.length) { place(item, units[pos++]); rows.get(item.id).late = true; } else rows.set(item.id, { item, status: 'zuviel' });
    } else {
      for (const it of kept) place(it, units[pos++]);
      while (pos < limit) free.push({ before: item, slot: units[pos++] });
      if (pos < units.length) place(item, units[pos++]); else rows.set(item.id, { item, status: 'zuviel' });
    }
    seg = [];
  }
  const kept = squeeze(seg, units.length - pos);
  for (const it of kept) { if (pos < units.length) place(it, units[pos++]); else rows.set(it.id, { item: it, status: 'zuviel' }); }
  const freeEnd = units.length - pos;
  const list = items.map((i) => rows.get(i.id) || { item: i, status: 'zuviel' });
  const next = list.find((r) => r.status === 'heute' || r.status === 'geplant');
  if (next) next.next = true;
  const done = list.filter((r) => r.status === 'gehalten' || r.status === 'vorher').length;
  const pufferLeft = list.filter((r) => r.item.tags?.puffer && (r.status === 'geplant' || r.status === 'heute')).length;
  const over = list.filter((r) => r.status === 'zuviel').length;
  // Abweichung: nächster Punkt – geplant vs. ursprünglich (in Kalendertagen)
  const delta = next?.date && next.item.orig ? Math.round((parseYmd(next.date) - parseYmd(next.item.orig)) / 864e5) : null;
  // Macht A/B für diese Klasse überhaupt einen Unterschied?
  const cells = (ab) => JSON.stringify(Object.entries(doc.template?.[ab] || {}).filter(([, c]) => c?.klass === classId && c?.subject === subject).map(([k]) => k).sort());
  const abMatters = cells('A') !== cells('B');
  return {
    subject, abMatters, rows: list, next, done, total: items.length, pufferLeft, over, freeEnd, free, conflicts, delta, start, end,
    held: all.filter((s) => isPast(s)), slots: all,
  };
}

// Klartext für die Abweichung („1 Woche hinter Plan“)
export function deltaText(days) {
  if (days == null) return '';
  const w = Math.round(days / 7);
  if (Math.abs(days) < 4) return 'im Plan';
  if (days > 0) return w <= 1 ? 'ca. 1 Woche hinter Plan' : `ca. ${w} Wochen hinter Plan`;
  return -w <= 1 ? 'ca. 1 Woche voraus' : `ca. ${-w} Wochen voraus`;
}

// ── Zuordnung Stunde → Plan (für Kacheln und Detailseite), zwischengespeichert ──
let cache = { rev: -1, day: '', map: null };
export function planSlotMap(doc = store.doc) {
  const day = todayYmd();
  if (cache.map && cache.rev === store.rev && cache.day === day && cache.doc === doc) return cache.map;
  const map = new Map();
  for (const plan of activePlans(doc, 'fahrplan')) {
    for (const classId of plan.classes || []) {
      for (const subject of plan.subjects || []) {
        let lane;
        try { lane = computeLane(plan, classId, subject, { doc, today: day }); } catch (e) { console.warn(e); continue; }
        for (const r of lane.rows) if (r.key && !map.has(r.key)) map.set(r.key, { plan, classId, subject, row: r, lane });
        for (const s of lane.slots) if (!map.has(s.key)) map.set(s.key, { plan, classId, subject, row: null, lane, slot: s });
      }
    }
  }
  cache = { rev: store.rev, day, map, doc };
  return map;
}

export const planFor = (key, doc = store.doc) => planSlotMap(doc).get(key) || null;

// Punkt in eine Stunde übernehmen: Thema, Details (falls leer), Links
export function adoptItem(slot, item, plan) {
  const cur = store.doc.lessons[slot.key] || {};
  const links = [...(cur.links || [])];
  for (const url of item.links || []) if (!links.some((x) => x.url === url)) links.push({ id: uid(), url, title: url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60) });
  const patch = { planItem: item.id, planOff: false, thema: item.title, links };
  if (!cur.notizen && (item.details || item.hint)) patch.notizen = [item.details, item.hint ? `Hinweis: ${item.hint}` : ''].filter(Boolean).join('\n');
  store.editSlot(slot, patch, { render: true });
}

export const planLabel = (item) => `${item.n ? item.n + ' · ' : ''}${item.title}`;

// Punkte, die zu einem Stichwort passen (Bildungsplan ↔ Jahresplan)
const STOP = new Set(['und', 'oder', 'der', 'die', 'das', 'mit', 'für', 'von', 'eine', 'einen', 'ein', 'den', 'dem', 'des', 'auf', 'aus', 'bei', 'nach', 'zum', 'zur', 'teil', 'grundlagen', 'einstieg', 'vertiefen', 'wiederholung', 'übung', 'puffer', 'projekt', 'stunde']);
export const words = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').split(' ').filter((w) => w.length >= 4 && !STOP.has(w));
export function matchScore(a, b) {
  const wa = new Set(words(a)), wb = words(b);
  if (!wa.size || !wb.length) return 0;
  let hit = 0;
  for (const w of wb) if (wa.has(w) || [...wa].some((x) => (x.length >= 6 && w.length >= 6 && (x.startsWith(w.slice(0, 6)) || w.startsWith(x.slice(0, 6)))))) hit++;
  return hit / Math.min(wa.size, wb.length);
}

// Themenpool: geplant + Stunde vorbei = gemacht
export function poolStatus(it) {
  if (it.status === 'geplant' && it.usedIn && it.usedIn.split('_')[0] < todayYmd()) return 'gemacht';
  return it.status || 'idee';
}
