import { h, debounce, autoGrow, setKids } from '../util.js';
import { focusPlanLine } from './planblock.js';
import { store, dayTiles, dayDuties, timeslots, slotTime, isReflected, previousHint, setTodo } from '../store.js';
import { weekKey, weekday, ymd, addDays, DAYS_LONG, fmtDM, weekNo } from '../dates.js';
import { lessonTile, subjectLabel, klassLabel, periodText, subjectStyle, klassChip } from './common.js';
import { eventList } from './dialogs.js';
import { todoPanel } from './week.js';
import { memoPanel } from './ideas.js';
import { noteComposer } from './susnotes.js';
import { notesOfLesson } from '../students.js';
import { countdownCards, countdownLine } from './countdown.js';
import { watchBox } from './talks.js';
import { feature } from './layout.js';
import { freeOn } from '../ferien.js';

const pad = (n) => String(n).padStart(2, '0');

export function renderToday(root) {
  const doc = store.doc;
  const now = new Date();
  const date = ymd(now);
  const wk = weekKey(now);
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const ab = doc.weeks[wk]?.ab;
  const school = weekday(now) <= 5;
  const tiles = school && !freeOn(date) ? dayTiles(doc, date) : [];
  const span = (e) => ({ start: slotTime(doc, e.periods[0])?.start || '', end: slotTime(doc, e.periods[e.periods.length - 1])?.end || '' });

  const parts = [];
  const head = h('header', { class: 'today-head' },
    h('div', { class: 'grow' },
      h('div', { class: 'muted small' }, `KW ${weekNo(wk)}${ab ? ' · ' + ab + '-Woche' : ''}`),
      h('h1', null, school ? `Heute, ${DAYS_LONG[weekday(now) - 1]} ${fmtDM(now)}` : `Heute, ${fmtDM(now)}`)),
    tiles.length ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Ansicht' },
      [['stunde', 'Stunde für Stunde'], ['tag', 'ganzer Tag']].map(([v, t]) => h('button', { class: 'seg-btn' + (todayMode() === v ? ' on' : ''), onclick: () => { localStorage.setItem('planer.todayMode', v); renderToday(root); } }, t))) : null,
    h('a', { class: 'btn ghost small', href: `#/woche/${wk}` }, 'Woche ›'));
  parts.push(head);
  if (tiles.length && todayMode() === 'stunde') { renderFocus(root, { doc, date, wk, now, hhmm, tiles, span, head }); return; }
  if (feature('countdown')) parts.push(countdownCards(date));
  const free = freeOn(date);
  if (free && school && free.kind !== 'ferien') parts.push(h('p', { class: 'notice small' }, `Heute schulfrei: ${free.label}`));
  const ev = feature('termine') ? eventList(date) : null;
  if (ev) parts.push(ev);
  if (feature('sus') && school) { const w = watchBox({ classId: null }); if (w) parts.push(w); }

  const past = tiles.filter((e) => span(e).end && span(e).end <= hhmm);
  const current = tiles.find((e) => span(e).start <= hhmm && hhmm < span(e).end);
  const upcoming = tiles.filter((e) => span(e).start > hhmm);

  // Kurz reflektieren (vergangene Stunden von heute)
  const toReflect = past.filter((e) => !e.slot.lesson?.entfaellt && !isReflected(e.slot.lesson) && !e.slot.lesson?.refl?.skipped).reverse().slice(0, 3);
  if (feature('reflexion')) for (const e of toReflect) parts.push(quickReflection(root, e));

  if (current) {
    parts.push(h('div', { class: 'label' }, `Jetzt · bis ${span(current).end}`));
    const t = lessonTile(current, { mobile: true });
    t.classList.add('now');
    parts.push(t);
  }

  // Als Nächstes / später: Stunden und Pausenaufsichten in Zeitfolge
  const duties = school && !freeOn(date) ? dayDuties(doc, wk, weekday(now)) : {};
  const later = [];
  for (const e of upcoming) later.push({ start: span(e).start, el: () => lessonTile(e, { mobile: true }) });
  for (const t of timeslots(doc)) {
    if (t.type === 'break' && duties[t.id] && t.start > hhmm) {
      later.push({ start: t.start, el: () => h('div', { class: 'duty mobile static' }, `${t.start}–${t.end} · Pausenaufsicht${duties[t.id].ort ? ' · ' + duties[t.id].ort : ''}`) });
    }
  }
  later.sort((a, b) => a.start.localeCompare(b.start));
  if (later.length) {
    parts.push(h('div', { class: 'label' }, 'Als Nächstes'));
    parts.push(later[0].el());
    if (later.length > 1) {
      parts.push(h('div', { class: 'label' }, 'Später heute'));
      for (const x of later.slice(1)) parts.push(x.el());
    }
  }

  if (!current && !later.length) {
    parts.push(h('div', { class: 'today-empty' }, tiles.length ? 'Heute keine weiteren Stunden.' : freeOn(date) ? `${freeOn(date).label} – genieß die freie Zeit!` : school ? 'Heute hast du keine Stunden.' : 'Wochenende.'));
    // nächster Schultag (auch nach längeren Ferien)
    for (let i = 1; i <= 70; i++) {
      const d = addDays(now, i);
      if (weekday(d) > 5 || freeOn(ymd(d))) continue;
      const next = dayTiles(doc, ymd(d));
      const nev = feature('termine') ? eventList(ymd(d)) : null;
      if (!next.length && !nev) continue;
      parts.push(h('div', { class: 'label' }, `${i === 1 ? 'Morgen' : 'Nächster Schultag'} · ${DAYS_LONG[weekday(d) - 1]} ${fmtDM(d)}`));
      if (nev) parts.push(nev);
      for (const e of next) parts.push(lessonTile(e, { mobile: true }));
      break;
    }
  }

  const todos = todoPanel(wk);
  if (todos) parts.push(todos);
  if (feature('memos')) parts.push(memoPanel());

  root.replaceChildren(h('section', { class: 'page today' }, ...parts));
}

const todayMode = () => localStorage.getItem('planer.todayMode') || 'stunde';
let focusSel = null; // { date, idx, at } – vom Lehrer gewählte Stunde (verfällt nach 20 Min.)

// ── Stunde für Stunde ──
function renderFocus(root, { doc, date, wk, now, hhmm, tiles, span, head }) {
  const items = tiles.map((e) => ({ kind: 'lesson', e, start: span(e).start, end: span(e).end }));
  const duties = dayDuties(doc, wk, weekday(now));
  for (const t of timeslots(doc)) if (t.type === 'break' && duties[t.id]) items.push({ kind: 'duty', t, ort: duties[t.id].ort, start: t.start, end: t.end });
  items.sort((a, b) => a.start.localeCompare(b.start));
  let auto = items.findIndex((x) => x.kind === 'lesson' && x.start <= hhmm && hhmm < x.end);
  if (auto < 0) auto = items.findIndex((x) => x.kind === 'lesson' && x.start > hhmm);
  if (auto < 0) auto = items.length - 1 - [...items].reverse().findIndex((x) => x.kind === 'lesson');
  const fresh = focusSel && focusSel.date === date && Date.now() - focusSel.at < 20 * 60 * 1000 && focusSel.idx < items.length;
  const idx = fresh ? focusSel.idx : auto;
  const pick = (i) => { focusSel = { date, idx: i, at: Date.now() }; renderToday(root); };

  const strip = h('div', { class: 'fx-strip', role: 'tablist', 'aria-label': 'Stunden heute' }, items.map((x, i) => {
    const past = x.end && x.end <= hhmm;
    const nowOn = x.start <= hhmm && hhmm < x.end;
    const top = x.kind === 'lesson' ? `${periodText(x.e.periods).replace(/ ?Stunde/, '')} · ${nowOn ? 'jetzt' : x.start}` : `${x.start} · Pause`;
    const label = x.kind === 'lesson' ? `${subjectLabel(x.e.slot.subject)} ${klassLabel(x.e.slot.klass)}`.trim() : 'Aufsicht';
    return h('button', { type: 'button', role: 'tab', 'aria-selected': i === idx ? 'true' : 'false', class: 'fx-chip' + (i === idx ? ' sel' : '') + (past ? ' done' : '') + (nowOn ? ' now' : '') + (x.e?.slot.lesson?.entfaellt ? ' off' : ''), onclick: () => pick(i) },
      h('span', null, top), h('b', null, label, past && x.kind === 'lesson' ? ' ✓' : ''));
  }));

  const x = items[idx];
  const main = x.kind === 'duty'
    ? h('section', { class: 'fx-card fx-main duty-card' }, h('h2', { class: 'fx-title' }, 'Pausenaufsicht'), h('p', null, `${x.start}–${x.end}${x.ort ? ' · ' + x.ort : ''}`),
      idx < items.length - 1 ? h('div', { class: 'row gap8' }, h('button', { class: 'btn ghost small', onclick: () => pick(idx + 1) }, 'Nächste ›')) : null)
    : focusCard(root, x, { doc, hhmm, prev: idx > 0 ? () => pick(idx - 1) : null, next: idx < items.length - 1 ? () => pick(idx + 1) : null });

  const after = items.slice(idx + 1).find((y) => y.kind === 'lesson');
  const side = h('div', { class: 'fx-side' },
    after ? h('section', { class: 'fx-card' }, h('div', { class: 'label' }, `Danach · ${periodText(after.e.periods)} · ${after.start}`),
      h('button', { type: 'button', class: 'fx-next', onclick: () => pick(items.indexOf(after)) },
        h('b', null, `${subjectLabel(after.e.slot.subject)} ${klassLabel(after.e.slot.klass)}`), after.e.slot.lesson?.thema ? ` · ${after.e.slot.lesson.thema}` : ' · noch kein Thema')) : null,
    sonstHeute(date, wk));
  root.replaceChildren(h('section', { class: 'page today focus' }, head, strip, h('div', { class: 'fx-cols' }, main, side)));
}

function sonstHeute(date, wk) {
  const ev = feature('termine') ? eventList(date) : null;
  const line = feature('countdown') ? countdownLine(date) : null;
  return h('div', { class: 'stack gap12' },
    ev || line ? h('section', { class: 'fx-card' }, h('div', { class: 'label' }, 'Sonst heute'), ev, line) : null,
    todoPanel(wk), feature('memos') ? memoPanel() : null);
}

function focusCard(root, item, { doc, hhmm, prev, next }) {
  const e = item.e;
  const slot = e.slot;
  const l = doc.lessons[slot.key] || {};
  const past = item.end <= hhmm;
  const hint = previousHint(doc, slot);
  const ablauf = (l.ablauf || []).filter((r) => r.inhalt || r.phase);
  const mins = ablauf.reduce((a, r) => a + (Number(r.zeit) || 0), 0);
  const todos = l.todos || [];
  const txt = (label, v) => (v ? h('div', { class: 'fx-block' }, h('div', { class: 'label' }, label), h('div', { class: 'fx-txt' }, v)) : null);
  const reflBox = h('div');
  const showRefl = () => setKids(reflBox, quickReflection(root, e));
  const card = h('section', { class: 'fx-card fx-main', style: subjectStyle(slot.subject) },
    h('div', { class: 'fx-meta' },
      h('span', { class: 'subj-dot', style: subjectStyle(slot.subject) }, subjectLabel(slot.subject)),
      slot.klass ? klassChip(slot.klass) : null,
      h('span', { class: 'muted small grow' }, [periodText(e.periods), `${item.start}–${item.end}`, slot.raum].filter(Boolean).join(' · ')),
      h('a', { class: 'link-btn small', href: `#/stunde/${slot.date}/${slot.period}` }, 'Details ↗')),
    h('h2', { class: 'fx-title' }, l.entfaellt ? 'Stunde entfällt' : l.thema || 'Noch kein Thema'),
    l.entfaellt ? null : focusPlanLine(slot),
    hint && !l.entfaellt ? h('a', { class: 'fx-prev', href: `#/stunde/${hint.key.split('_')[0]}/${hint.key.split('_')[1]}` }, h('b', null, '↩ Letztes Mal: '), hint.text) : null,
    txt('Kurznotiz', l.kurz), txt('Ziel', l.ziel),
    ablauf.length ? h('details', { class: 'fx-fold' }, h('summary', null, h('b', null, 'Ablauf'), ` · ${ablauf.length} Phase${ablauf.length > 1 ? 'n' : ''}${mins ? ` · ${mins} min` : ''}`),
      h('table', { class: 'fx-ablauf' }, ablauf.map((r) => h('tr', null, h('td', { class: 'muted' }, r.zeit ? `${r.zeit}′` : ''), h('td', null, h('b', null, r.phase || '')), h('td', null, r.inhalt || ''), h('td', { class: 'muted' }, r.material || ''))))) : null,
    txt('Material', l.material), txt('Hausübung', l.hue),
    todos.length && feature('todos') ? h('div', { class: 'fx-block' }, h('div', { class: 'label' }, 'To-dos'), todos.map((t) => h('label', { class: 'chk' + (t.done ? ' done' : '') },
      h('input', { type: 'checkbox', checked: t.done, onchange: (ev) => { setTodo(slot.key, t.id, { done: ev.target.checked }); renderToday(root); } }), t.text))) : null,
    slot.klass && feature('sus') ? watchBox({ classId: slot.klass, subject: slot.subject, rasterHref: `#/klassen/${slot.klass}/raster/${slot.key}` }) : null,
    reflBox,
    h('div', { class: 'row gap8 wrap' },
      prev ? h('button', { class: 'btn ghost small', onclick: prev }, '‹ Vorige') : null,
      !l.entfaellt && feature('reflexion') ? h('button', { class: 'btn ghost small', onclick: showRefl }, isReflected(l) ? '✎ Notizen danach ansehen' : '✎ Nach der Stunde notieren') : null,
      next ? h('button', { class: 'btn ghost small', onclick: next }, 'Nächste Stunde ›') : null));
  if (past && !l.entfaellt && !isReflected(l) && !l.refl?.skipped && feature('reflexion')) showRefl();
  return card;
}

function quickReflection(root, e) {
  const doc = store.doc;
  const refl = () => store.doc.lessons[e.slot.key]?.refl || { values: {}, gut: '', aendern: '' };
  const write = (patch) => store.editSlot(e.slot, { refl: { ...refl(), ...patch } });
  const fields = doc.settings.reflection.filter((f) => f.type !== 'text');
  const box = h('section', { class: 'quick-refl stack gap8' },
    h('div', { class: 'quick-refl-title' }, `Vorbei · ${subjectLabel(e.slot.subject)} ${klassLabel(e.slot.klass)}, ${periodText(e.periods)} · kurz reflektieren?`));
  for (const f of fields) {
    const row = h('div', { class: 'row gap6 wrap' + (f.type === 'scale' ? ' scale' : '') });
    const draw = () => {
      const v = refl().values?.[f.id] || '';
      row.replaceChildren(h('span', { class: 'refl-label' }, f.label), ...f.options.map((o) => h('button', {
        class: 'chip-btn' + (v === o ? ' on' : ''), 'aria-pressed': v === o ? 'true' : 'false',
        onclick: () => { write({ values: { ...refl().values, [f.id]: v === o ? '' : o } }); draw(); },
      }, o)));
    };
    draw();
    box.appendChild(row);
  }
  const w = debounce((v) => store.editSlot(e.slot, { nachher: v }), 400);
  box.appendChild(autoGrow(h('textarea', { rows: 2, class: 'change', 'aria-label': 'Notizen nach der Stunde', placeholder: 'Notizen nach der Stunde – wo stehen geblieben, was fehlt …', value: store.doc.lessons[e.slot.key]?.nachher || '', oninput: (x) => w(x.target.value), onchange: (x) => { w.cancel(); store.editSlot(e.slot, { nachher: x.target.value }); } })));
  if (e.slot.klass && feature('sus')) {
    const n = notesOfLesson(e.slot.key).length;
    const sus = h('details', { class: 'quick-sus' }, h('summary', null, `SuS-Notiz${n ? ` (${n} gespeichert)` : ''}`),
      noteComposer({ classId: e.slot.klass, lessonKey: e.slot.key, date: e.slot.date, onSaved: () => { sus.querySelector('summary').textContent = `SuS-Notiz (${notesOfLesson(e.slot.key).length} gespeichert)`; } }));
    box.appendChild(sus);
  }
  box.appendChild(h('div', { class: 'row gap8' },
    h('button', { class: 'btn small', onclick: () => renderToday(root) }, 'Fertig'),
    h('button', { class: 'link-btn', onclick: () => { write({ skipped: true }); renderToday(root); } }, 'Heute nicht'),
    h('a', { class: 'link-btn', href: `#/stunde/${e.slot.date}/${e.slot.period}` }, 'Ganze Stunde öffnen')));
  return box;
}
