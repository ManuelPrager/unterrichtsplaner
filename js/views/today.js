import { h, debounce, autoGrow } from '../util.js';
import { store, dayTiles, dayDuties, timeslots, slotTime, isReflected } from '../store.js';
import { weekKey, weekday, ymd, addDays, DAYS_LONG, fmtDM, weekNo } from '../dates.js';
import { lessonTile, subjectLabel, klassLabel, periodText } from './common.js';
import { eventList } from './dialogs.js';
import { todoPanel } from './week.js';
import { noteComposer } from './susnotes.js';
import { notesOfLesson } from '../students.js';

const pad = (n) => String(n).padStart(2, '0');

export function renderToday(root) {
  const doc = store.doc;
  const now = new Date();
  const date = ymd(now);
  const wk = weekKey(now);
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const ab = doc.weeks[wk]?.ab;
  const school = weekday(now) <= 5;
  const tiles = school ? dayTiles(doc, date) : [];
  const span = (e) => ({ start: slotTime(doc, e.periods[0])?.start || '', end: slotTime(doc, e.periods[e.periods.length - 1])?.end || '' });

  const parts = [];
  const head = h('header', { class: 'today-head' },
    h('div', { class: 'grow' },
      h('div', { class: 'muted small' }, `KW ${weekNo(wk)}${ab ? ' · ' + ab + '-Woche' : ''}`),
      h('h1', null, school ? `Heute, ${DAYS_LONG[weekday(now) - 1]} ${fmtDM(now)}` : `Heute, ${fmtDM(now)}`)),
    h('a', { class: 'btn ghost small', href: `#/woche/${wk}` }, 'Woche ›'));
  parts.push(head);
  const ev = eventList(date);
  if (ev) parts.push(ev);

  const past = tiles.filter((e) => span(e).end && span(e).end <= hhmm);
  const current = tiles.find((e) => span(e).start <= hhmm && hhmm < span(e).end);
  const upcoming = tiles.filter((e) => span(e).start > hhmm);

  // Kurz reflektieren (vergangene Stunden von heute)
  const toReflect = past.filter((e) => !e.slot.lesson?.entfaellt && !isReflected(e.slot.lesson) && !e.slot.lesson?.refl?.skipped).reverse().slice(0, 3);
  for (const e of toReflect) parts.push(quickReflection(root, e));

  if (current) {
    parts.push(h('div', { class: 'label' }, `Jetzt · bis ${span(current).end}`));
    const t = lessonTile(current, { mobile: true });
    t.classList.add('now');
    parts.push(t);
  }

  // Als Nächstes / später: Stunden und Pausenaufsichten in Zeitfolge
  const duties = school ? dayDuties(doc, wk, weekday(now)) : {};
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
    parts.push(h('div', { class: 'today-empty' }, tiles.length ? 'Heute keine weiteren Stunden.' : school ? 'Heute hast du keine Stunden.' : 'Wochenende.'));
    // nächster Schultag
    for (let i = 1; i <= 14; i++) {
      const d = addDays(now, i);
      if (weekday(d) > 5) continue;
      const next = dayTiles(doc, ymd(d));
      const nev = eventList(ymd(d));
      if (!next.length && !nev) continue;
      parts.push(h('div', { class: 'label' }, `${i === 1 ? 'Morgen' : 'Nächster Schultag'} · ${DAYS_LONG[weekday(d) - 1]} ${fmtDM(d)}`));
      if (nev) parts.push(nev);
      for (const e of next) parts.push(lessonTile(e, { mobile: true }));
      break;
    }
  }

  const todos = todoPanel(wk, { title: 'To-dos diese Woche' });
  if (todos) parts.push(todos);

  root.replaceChildren(h('section', { class: 'page today' }, ...parts));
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
  const w = debounce((v) => write({ aendern: v }), 400);
  box.appendChild(autoGrow(h('textarea', { rows: 2, class: 'change', placeholder: 'Für nächstes Mal …', value: refl().aendern || '', oninput: (x) => w(x.target.value), onchange: (x) => { w.cancel(); write({ aendern: x.target.value }); } })));
  if (e.slot.klass) {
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
