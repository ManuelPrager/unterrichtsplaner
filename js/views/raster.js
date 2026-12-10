// Klassen-Raster: alle Kinder als Kacheln – ＋ / － / ✎ mit einem Tipp, ⏱ = lange nichts erfasst

import { h, setKids, toast } from '../util.js';
import { store, dayTiles } from '../store.js';
import { todayYmd, parseYmd, addDays, ymd, weekday, DAYS, fmtDM } from '../dates.js';
import { studentsOf, shortName, initials, mitarbeitOf, addMitarbeit, staleInfo, byName } from '../students.js';
import { subjectLabel, klassColor, periodText } from './common.js';
import { noteComposer } from './susnotes.js';
import { feature } from './layout.js';
import { isSchoolDay } from '../ferien.js';

let sortMode = 'az';
let chosen = null; // gewählter Kontext (Schlüssel) bis zum Neuladen

// Stunden dieser Klasse: heute zuerst, dann die letzten Tage
function contexts(classId, focusKey) {
  const doc = store.doc;
  const today = todayYmd();
  const out = [];
  for (let i = 0; i <= 10 && out.length < 8; i++) {
    const d = addDays(parseYmd(today), -i);
    if (!isSchoolDay(ymd(d))) continue;
    for (const e of dayTiles(doc, ymd(d)).filter((x) => x.slot.klass === classId && !x.slot.lesson?.entfaellt)) {
      out.push({ key: e.slot.key, date: e.slot.date, subject: e.slot.subject, label: `${i === 0 ? 'heute' : `${DAYS[weekday(d) - 1]} ${fmtDM(d)}`} · ${periodText(e.periods)} · ${subjectLabel(e.slot.subject, true)}` });
    }
  }
  if (focusKey && !out.some((c) => c.key === focusKey)) {
    const l = doc.lessons[focusKey];
    const [date, p] = focusKey.split('_');
    if (l || date) out.unshift({ key: focusKey, date, subject: l?.subject || '', label: `${fmtDM(parseYmd(date))} · ${p}. Std. · ${subjectLabel(l?.subject, true)}` });
  }
  // ohne Stunde: heute, pro Fach der Klasse
  const subjects = new Set(out.map((c) => c.subject).filter(Boolean));
  for (const l of Object.values(doc.lessons)) if (l.klass === classId && l.subject) subjects.add(l.subject);
  for (const ab of ['A', 'B']) for (const c of Object.values(doc.template[ab] || {})) if (c?.klass === classId && c.subject) subjects.add(c.subject);
  for (const s of subjects) out.push({ key: `${today}_raster-${s}`, date: today, subject: s, label: `heute ohne Stunde · ${subjectLabel(s, true)}` });
  return out;
}

export function rasterView(classId, focusKey = null) {
  const box = h('div', { class: 'raster stack gap8' });
  const list = studentsOf(classId).filter((s) => !s.inactive);
  if (!list.length) return h('p', { class: 'muted' }, 'Diese Klasse hat noch keine SuS – Klassenliste importieren.');
  const ctxs = contexts(classId, focusKey);
  if (focusKey) chosen = focusKey;
  let ctx = ctxs.find((c) => c.key === chosen) || ctxs[0];
  const grid = h('div', { class: 'raster-grid' });
  let openNote = null;

  const counts = (sid) => store.doc.mitarbeit[`${ctx.key}|${sid}`] || { plus: 0, minus: 0 };
  const drawTile = (s, tile) => {
    const c = counts(s.id);
    const sem = mitarbeitOf(s.id, { date: ctx.date, subject: ctx.subject });
    const stale = staleInfo(s.id, todayYmd(), ctx.subject);
    tile.classList.toggle('done', Boolean(c.plus || c.minus || store.doc.notes && Object.values(store.doc.notes).some((n) => !n.deleted && n.lessonKey === ctx.key && (n.students || []).includes(s.id))));
    setKids(tile,
      h('div', { class: 'r-top' },
        h('span', { class: 'avatar', style: { '--k': klassColor(s.klass) } }, initials(s)),
        h('div', { class: 'r-name' }, h('b', null, shortName(s)),
          stale ? h('span', { class: 'r-stale', title: 'lange nichts erfasst' }, stale.never ? '⏱ noch nie erfasst' : `⏱ seit ${stale.days} T. nichts`)
            : feature('mitarbeit') ? h('span', { class: 'r-sub' }, `Semester ＋${sem.plus} －${sem.minus}`) : null)),
      h('div', { class: 'r-btns' },
        feature('mitarbeit') ? pmBtn(s, tile, '+', c.plus) : null,
        feature('mitarbeit') ? pmBtn(s, tile, '-', c.minus) : null,
        h('button', { type: 'button', class: 'r-b', 'aria-label': `Notiz zu ${shortName(s)}`, onclick: () => toggleNote(s, tile) }, '✎')));
  };
  const pmBtn = (s, tile, sign, n) => {
    const b = h('button', { type: 'button', class: `r-b ${sign === '+' ? 'p' : 'm'}${n ? ' on' : ''}`, 'aria-label': `${shortName(s)}: Mitarbeit ${sign === '+' ? 'plus' : 'minus'}${n ? ` (${n})` : ''}` },
      sign === '+' ? '＋' : '－', n ? h('small', null, String(n)) : null);
    let timer = null, long = false;
    const undo = () => { if (!counts(s.id)[sign === '+' ? 'plus' : 'minus']) return; addMitarbeit(ctx.key, s.id, ctx.subject, ctx.date, sign === '+' ? 'undo+' : 'undo-'); toast('Zurückgenommen'); drawTile(s, tile); };
    b.addEventListener('pointerdown', () => { long = false; timer = setTimeout(() => { long = true; undo(); }, 550); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearTimeout(timer));
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!long) undo(); long = true; });
    b.addEventListener('click', () => { if (long) { long = false; return; } addMitarbeit(ctx.key, s.id, ctx.subject, ctx.date, sign === '+' ? 1 : -1); drawTile(s, tile); });
    return b;
  };
  const toggleNote = (s, tile) => {
    if (openNote) { const was = openNote.dataset.sid; openNote.remove(); openNote = null; if (was === s.id) return; }
    const close = () => { openNote?.remove(); openNote = null; drawTile(s, tile); };
    openNote = h('div', { class: 'r-note', 'data-sid': s.id },
      h('div', { class: 'row gap8 center' }, h('span', { class: 'avatar', style: { '--k': klassColor(s.klass) } }, initials(s)),
        h('b', null, `Notiz zu ${shortName(s)}`), h('span', { class: 'muted small grow' }, `· ${ctx.label}`),
        h('button', { type: 'button', class: 'x-btn', 'aria-label': 'Schließen', onclick: () => { openNote.remove(); openNote = null; } }, '×')),
      noteComposer({ classId, lessonKey: ctx.key.includes('_raster-') ? '' : ctx.key, date: ctx.date, preset: s, onSaved: close }));
    tile.after(openNote);
    openNote.querySelector('textarea')?.focus();
  };

  const draw = () => {
    openNote = null;
    const today = todayYmd();
    const sorted = [...list].sort(byName);
    if (sortMode === 'stale') sorted.sort((a, b) => (staleInfo(b.id, today, ctx.subject) ? 1 : 0) - (staleInfo(a.id, today, ctx.subject) ? 1 : 0));
    setKids(grid, ...sorted.map((s) => { const t = h('div', { class: 'r-tile' }); drawTile(s, t); return t; }));
  };

  const weeks = store.doc.settings.sus.fairWeeks;
  box.append(
    h('div', { class: 'row gap8 center wrap raster-bar' },
      h('label', { class: 'row gap6 center' }, h('span', { class: 'muted small' }, 'Gilt für:'),
        h('select', { class: 'small-select', 'aria-label': 'Stunde', onchange: (e) => { chosen = e.target.value; ctx = ctxs.find((c) => c.key === chosen); draw(); } },
          ctxs.map((c) => h('option', { value: c.key, selected: c.key === ctx.key }, c.label)))),
      h('span', { class: 'grow' }),
      h('label', { class: 'row gap6 center muted small' }, '⏱ = seit über',
        h('select', { class: 'small-select', 'aria-label': 'Wochen ohne Eintrag', onchange: (e) => { store.setSettings({ sus: { ...store.doc.settings.sus, fairWeeks: Number(e.target.value) } }); draw(); } },
          [0, 2, 3, 4, 6, 8].map((w) => h('option', { value: String(w), selected: Number(weeks) === w }, w ? `${w} Wochen` : 'aus'))),
        'nichts erfasst'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Sortierung' },
        ...[['az', 'A–Z'], ['stale', '⏱ zuerst']].map(([v, t]) => h('button', { type: 'button', class: 'seg-btn' + (sortMode === v ? ' on' : ''), onclick: (e) => { sortMode = v; [...e.target.parentNode.children].forEach((x) => x.classList.toggle('on', x === e.target)); draw(); } }, t)))),
    grid,
    h('p', { class: 'muted small' }, feature('mitarbeit') ? '＋ / － zählt sofort (nochmal tippen = noch eins, lange drücken oder Rechtsklick = zurück). ✎ öffnet eine Notiz direkt hier. Grün umrandet = in dieser Stunde schon erfasst.' : '✎ öffnet eine Notiz direkt hier. Grün umrandet = in dieser Stunde schon erfasst.'));
  draw();
  return box;
}
