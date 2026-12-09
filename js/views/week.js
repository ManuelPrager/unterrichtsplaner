import { h, toast } from '../util.js';
import { store, weekTodos, setTodo, slotFor, dayTiles, dayDuties, timeslots, lessonNos, nextNo, moveLessons, hasContent, templateFor } from '../store.js';
import { DAYS, DAYS_LONG, mondayOf, addDays, fmtDM, shiftWeek, weekNo, weekRangeLabel, weekKey, ymd } from '../dates.js';
import { lessonTile, subjectLabel, klassLabel } from './common.js';
import { makeDraggable } from '../drag.js';
import { dialog, eventList, openEventDialog } from './dialogs.js';
import { ideasPanel } from './ideas.js';

let selectedDay = null; // Handy: gewählter Tag
let showAll = false;    // leere späte Stunden einblenden

export function renderWeek(root, wk) {
  const doc = store.doc;
  const meta = doc.weeks[wk] || {};
  const mon = mondayOf(wk);
  const todayStr = ymd(new Date());
  const days = [1, 2, 3, 4, 5].map((d) => {
    const date = ymd(addDays(mon, d - 1));
    return { d, date, tiles: dayTiles(doc, date), duties: dayDuties(doc, wk, d) };
  });

  if (!selectedDay || selectedDay.wk !== wk) {
    const idx = days.findIndex((x) => x.date === todayStr);
    selectedDay = { wk, day: idx >= 0 ? idx + 1 : 1 };
  }

  let total = 0, planned = 0;
  for (const day of days) for (const t of day.tiles) {
    if (t.slot.lesson?.entfaellt) continue;
    total++;
    if (hasContent(t.slot.lesson)) planned++;
  }

  const abBtn = (v) => h('button', {
    class: 'seg-btn' + (meta.ab === v ? ' on' : ''), 'aria-pressed': meta.ab === v ? 'true' : 'false',
    onclick: () => store.setWeek(wk, { ab: v }, { render: true }),
  }, v);

  const header = h('header', { class: 'week-head' },
    h('a', { class: 'icon-btn', href: `#/woche/${shiftWeek(wk, -1)}`, 'aria-label': 'Vorige Woche' }, '‹'),
    h('div', { class: 'week-title' },
      h('div', { class: 'row gap8 wrap' },
        h('h1', null, `KW ${weekNo(wk)} · ${weekRangeLabel(wk)}`),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'A- oder B-Woche' }, abBtn('A'), abBtn('B')),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: meta.ferien, onchange: (e) => store.setWeek(wk, { ferien: e.target.checked }, { render: true }) }), 'Ferien'),
      ),
      h('div', { class: 'muted small' }, meta.ferien ? 'Ferienwoche' : `${planned} von ${total} Stunden geplant`),
    ),
    h('a', { class: 'icon-btn', href: `#/woche/${shiftWeek(wk, 1)}`, 'aria-label': 'Nächste Woche' }, '›'),
    weekKey(new Date()) !== wk ? h('a', { class: 'btn ghost small', href: `#/woche/${weekKey(new Date())}` }, 'Heute') : null,
    h('div', { class: 'grow' }),
    h('button', { class: 'btn ghost small', onclick: () => openEventDialog(days.find((x) => x.date === todayStr)?.date || days[0].date) }, '+ Termin'),
    h('button', { class: 'btn ghost small hide-mobile', onclick: openTileDialog }, 'Kachel anpassen'),
  );

  let body;
  if (!meta.ab && !meta.ferien) {
    body = h('div', { class: 'notice' },
      h('b', null, 'Ist das eine A- oder B-Woche?'),
      h('p', null, 'Leg es oben fest – dann erscheinen deine Stunden aus der Vorlage. Mehrere Wochen auf einmal: '),
      h('a', { class: 'btn', href: '#/vorlage' }, 'Zur Vorlage A/B'),
    );
  } else if (store.subjectList().length === 0) {
    body = h('div', { class: 'notice' },
      h('b', null, 'Willkommen! Zuerst deine Fächer und Klassen anlegen.'),
      h('p', null, 'Danach trägst du unter „Vorlage A/B“ ein, wann du welches Fach in welcher Klasse hast.'),
      h('a', { class: 'btn', href: '#/einstellungen' }, 'Fächer & Klassen anlegen'),
    );
  } else {
    body = h('div', null, desktopGrid(wk, days, meta, todayStr), mobileList(root, wk, days, todayStr));
  }

  root.replaceChildren(h('section', { class: 'page week' }, header, body));
}

// ── Raster: Tage als Spalten, Stunden und Pausen als Zeilen ──

function visibleSlots(doc, days) {
  const nos = lessonNos(doc);
  let used = 0;
  for (const day of days) for (const t of day.tiles) used = Math.max(used, ...t.periods);
  for (const ab of ['A', 'B']) for (const [k, c] of Object.entries(doc.template[ab] || {})) {
    const p = Number(k.split('-')[1]);
    if (p && c) used = Math.max(used, c.double ? p + 1 : p);
  }
  const maxNo = Math.max(...nos);
  const last = showAll ? maxNo : Math.min(maxNo, Math.max(used, 6));
  const ts = timeslots(doc);
  const lastIdx = ts.findIndex((t) => t.type === 'lesson' && t.no === last);
  const vis = ts.filter((t, i) => i <= lastIdx);
  return { vis, hidden: maxNo > last ? [last + 1, maxNo] : null };
}

function desktopGrid(wk, days, meta, todayStr) {
  const doc = store.doc;
  const { vis, hidden } = visibleSlots(doc, days);
  const rowOf = {};
  const rows = ['30px', 'minmax(26px, auto)'];
  vis.forEach((t, i) => {
    rowOf[t.type === 'lesson' ? t.no : t.id] = i + 3;
    rows.push(t.type === 'lesson' ? 'minmax(var(--rowh), auto)' : 'minmax(30px, auto)');
  });
  const grid = h('div', { class: 'week-grid', style: { 'grid-template-rows': rows.join(' ') } });
  const at = (el, col, r0, r1) => {
    el.style.setProperty('grid-column', String(col));
    el.style.setProperty('grid-row', r1 ? `${r0} / ${r1}` : String(r0));
    return el;
  };

  // Kopfzeile, Termine und Zeitspalte
  grid.appendChild(at(h('div', { class: 'events-label' }, 'Termine'), 1, 2));
  days.forEach(({ d, date }) => {
    grid.appendChild(at(h('div', { class: 'events-cell' }, eventList(date),
      h('button', { class: 'event-add', 'aria-label': `Termin am ${DAYS_LONG[d - 1]} eintragen`, onclick: () => openEventDialog(date) }, '+ Termin')), d + 1, 2));
  });
  days.forEach(({ d, date }) => {
    const today = date === todayStr;
    grid.appendChild(at(h('div', { class: 'day-head' + (today ? ' today' : '') }, `${DAYS[d - 1].toUpperCase()} ${fmtDM(addDays(mondayOf(wk), d - 1))}${today ? ' · heute' : ''}`), d + 1, 1));
  });
  for (const t of vis) {
    if (t.type === 'lesson') {
      grid.appendChild(at(h('div', { class: 'time-cell' }, h('b', null, `${t.no}.`), h('span', null, t.start), h('span', { class: 'end' }, t.end)), 1, rowOf[t.no]));
    } else {
      grid.appendChild(at(h('div', { class: 'break-band' }), '1 / 7', rowOf[t.id]));
      grid.appendChild(at(h('div', { class: 'break-label' }, `${t.label} ${t.start}`), 1, rowOf[t.id]));
    }
  }

  for (const { d, date, tiles, duties } of days) {
    const col = d + 1;
    const taken = new Set();
    for (const entry of tiles) {
      if (!entry.periods.every((p) => rowOf[p])) continue;
      entry.periods.forEach((p) => taken.add(p));
      const tile = lessonTile(entry, { today: date === todayStr });
      tile.dataset.drop = entry.slot.key;
      at(tile, col, rowOf[entry.periods[0]], rowOf[entry.periods[entry.periods.length - 1]] + 1);
      const head = tile.querySelector('.tile-head');
      makeDraggable(head, tile, (target) => dropLesson(entry, target.dataset.drop));
      if (entry.periods.length > 1) {
        head.insertBefore(h('button', {
          class: 'tile-btn', title: 'Doppelstunde diese Woche trennen', 'aria-label': 'Doppelstunde diese Woche trennen',
          onclick: () => { store.editSlot(entry.slot, { split: true, joinNext: false }, { render: true }); toast('Getrennt – nur diese Woche'); },
        }, '✂'), head.querySelector('.tile-open'));
      } else if (entry.joinable) {
        tile.appendChild(h('button', {
          class: 'join-pill' + (entry.splitDouble ? ' split' : ''),
          onclick: () => joinWithNext(entry.slot, date),
        }, entry.splitDouble ? 'diese Woche getrennt · verbinden' : '⛓ zu Doppelstunde verbinden'));
        tile.classList.add('has-pill');
      }
      grid.appendChild(tile);
    }
    for (const t of vis) {
      if (t.type === 'lesson' && !taken.has(t.no)) {
        grid.appendChild(at(h('button', {
          class: 'cell-empty', 'data-drop': `${date}_${t.no}`, 'aria-label': `Zusatzstunde am ${DAYS_LONG[d - 1]}, ${t.no}. Stunde anlegen`,
          onclick: () => openExtraDialog(date, t.no),
        }, '+'), col, rowOf[t.no]));
      }
      if (t.type === 'break') {
        const duty = duties[t.id];
        grid.appendChild(at(h('button', {
          class: duty ? 'duty' : 'duty-add',
          'aria-label': duty ? `Pausenaufsicht ${DAYS_LONG[d - 1]} ${t.start}${duty.ort ? ', ' + duty.ort : ''} bearbeiten` : `Pausenaufsicht ${DAYS_LONG[d - 1]} ${t.start} eintragen`,
          onclick: () => openDutyDialog(wk, d, t, duty),
        }, duty ? `Aufsicht${duty.ort ? ' · ' + duty.ort : ''}` : '+ Aufsicht'), col, rowOf[t.id]));
      }
    }
  }

  const foot = h('div', { class: 'week-foot' },
    h('span', null, 'Kachel oben anfassen und ziehen = nur diese Woche verschieben (belegter Platz wird getauscht)'),
    h('span', null, 'Kachelfarbe = Fach · farbiges Etikett = Klasse'),
    hidden ? h('button', { class: 'link-btn', onclick: () => { showAll = true; store.emit({ local: true }); } }, `${hidden[0]}.–${hidden[1]}. Stunde einblenden (leer)`) : null,
    showAll ? h('button', { class: 'link-btn', onclick: () => { showAll = false; store.emit({ local: true }); } }, 'Leere späte Stunden ausblenden') : null,
  );
  const side = h('div', { class: 'week-side stack gap14' }, todoPanel(wk), ideasPanel(wk));
  return h('div', { class: 'desktop-only' }, h('div', { class: 'week-cols' }, h('div', { class: 'grid-scroll grow' }, grid), side), foot);
}

function dropLesson(entry, targetKey) {
  if (!targetKey) return;
  const [date, ps] = targetKey.split('_');
  const p = Number(ps);
  const from = entry.periods.map((x) => `${entry.slot.date}_${x}`);
  let to = [targetKey];
  if (entry.periods.length > 1) {
    const n = nextNo(store.doc, p);
    if (!n) { toast('Hier ist kein Platz für eine Doppelstunde'); return; }
    to = [targetKey, `${date}_${n}`];
  }
  if (from.join() === to.join()) return;
  moveLessons(from, to);
  toast('Verschoben – nur diese Woche');
}

function joinWithNext(slot, date) {
  const n = nextNo(store.doc, slot.period);
  const second = store.doc.lessons[`${date}_${n}`];
  const patch = { joinNext: true, split: false };
  if (second && !second.deleted && hasContent(second)) {
    if (!confirm('Die zweite Stunde ist schon geplant. Ihr Thema und ihre Notizen werden an die Notizen der ersten Stunde angehängt. Verbinden?')) return;
    const add = [second.thema, second.notizen].filter(Boolean).join('\n');
    const cur = store.doc.lessons[slot.key]?.notizen || '';
    patch.notizen = [cur, add].filter(Boolean).join('\n');
  }
  store.editSlot(slot, patch, { render: true });
}

// ── Handy: ein Tag als Liste ──

function mobileList(root, wk, days, todayStr) {
  const doc = store.doc;
  const tabs = h('div', { class: 'day-tabs' }, days.map(({ d, date }) => h('button', {
    class: 'day-tab' + (selectedDay.day === d ? ' on' : '') + (date === todayStr ? ' today' : ''),
    onclick: () => { selectedDay.day = d; renderWeek(root, wk); },
  }, h('b', null, DAYS[d - 1]), h('span', null, fmtDM(addDays(mondayOf(wk), d - 1))))));

  const day = days[selectedDay.day - 1];
  const items = [];
  let lastNo = 0;
  for (const e of day.tiles) lastNo = Math.max(lastNo, ...e.periods);
  for (const t of timeslots(doc)) {
    if (t.type === 'break') {
      const duty = day.duties[t.id];
      if (duty) items.push(h('button', { class: 'duty mobile', onclick: () => openDutyDialog(wk, day.d, t, duty) }, `${t.start}–${t.end} · Pausenaufsicht${duty.ort ? ' · ' + duty.ort : ''}`));
      continue;
    }
    const e = day.tiles.find((x) => x.periods[0] === t.no);
    if (e) items.push(lessonTile(e, { today: day.date === todayStr, mobile: true }));
  }
  const list = h('div', { class: 'day-list' },
    eventList(day.date),
    items.length ? items : h('p', { class: 'muted' }, 'Keine Stunden an diesem Tag.'),
    h('button', { class: 'link-btn', onclick: () => openExtraDialog(day.date, null) }, '+ Zusatzstunde an diesem Tag'),
    h('button', { class: 'link-btn', onclick: () => openDutyPicker(wk, day.d) }, '+ Pausenaufsicht an diesem Tag'),
  );
  return h('div', { class: 'mobile-only' }, tabs, list, h('div', { class: 'week-side stack gap14' }, todoPanel(wk), ideasPanel(wk, { mobile: true })));
}

// ── Dialoge ──

function openExtraDialog(date, period) {
  const subjects = store.subjectList();
  const classes = store.classList();
  if (!subjects.length) { location.hash = '#/einstellungen'; return; }
  const free = lessonNos(store.doc).filter((n) => !slotFor(store.doc, date, n));
  if (!free.length) { toast('An diesem Tag ist keine Stunde mehr frei'); return; }
  let subject = subjects[0].id, klass = classes[0]?.id || '', p = period || free[0];
  dialog('Zusatzstunde (z. B. Supplierung)',
    period ? null : h('label', { class: 'field' }, 'Stunde', h('select', { onchange: (e) => (p = Number(e.target.value)) }, free.map((n) => h('option', { value: n }, `${n}. Stunde`)))),
    h('label', { class: 'field' }, 'Fach', h('select', { onchange: (e) => (subject = e.target.value) }, subjects.map((s) => h('option', { value: s.id }, s.name)))),
    h('label', { class: 'field' }, 'Klasse', h('select', { onchange: (e) => (klass = e.target.value) }, h('option', { value: '' }, '–'), classes.map((c) => h('option', { value: c.id, selected: c.id === klass }, c.name)))),
    h('div', { class: 'row gap8 end' },
      h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: () => {
          store.setLesson(`${date}_${p}`, { subject, klass, extra: true });
          location.hash = `#/stunde/${date}/${p}`;
        },
      }, 'Anlegen'),
    ),
  );
}

function openDutyPicker(wk, day) {
  const breaks = timeslots(store.doc).filter((t) => t.type === 'break');
  if (!breaks.length) { toast('Keine Pausen im Zeitraster – in den Einstellungen anlegen'); return; }
  let id = breaks[0].id;
  dialog('Welche Pause?',
    h('select', { onchange: (e) => (id = e.target.value) }, breaks.map((b) => h('option', { value: b.id }, `${b.label} ${b.start}–${b.end}`))),
    h('div', { class: 'row gap8 end' },
      h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen'),
      h('button', { class: 'btn', value: 'ok', onclick: () => setTimeout(() => openDutyDialog(wk, day, breaks.find((b) => b.id === id), dayDuties(store.doc, wk, day)[id]), 0) }, 'Weiter')),
  );
}

function openDutyDialog(wk, day, slot, duty) {
  const meta = store.doc.weeks[wk] || {};
  const k = `${day}-${slot.id}`;
  let ort = duty?.ort || '';
  let scope = duty && !duty.week && meta.ab ? 'tpl' : 'week';
  const saveWeek = (on) => {
    const aufsicht = { ...(store.doc.weeks[wk]?.aufsicht || {}), [k]: { on, ort } };
    store.setWeek(wk, { aufsicht }, { render: true });
  };
  const saveTpl = (on) => {
    store.setTemplateCell(meta.ab, k, on ? { type: 'aufsicht', ort } : null);
    const aufsicht = { ...(store.doc.weeks[wk]?.aufsicht || {}) };
    delete aufsicht[k];
    store.setWeek(wk, { aufsicht }, { render: true });
  };
  const save = (on) => (scope === 'tpl' ? saveTpl(on) : saveWeek(on));
  const radio = (v, text) => h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'scope', checked: scope === v, onchange: () => (scope = v) }), text);
  dialog(`Pausenaufsicht · ${DAYS_LONG[day - 1]} ${slot.start}–${slot.end}`,
    h('label', { class: 'field' }, 'Ort (optional)', h('input', { value: ort, placeholder: 'z. B. Gang 2. Stock, Hof', oninput: (e) => (ort = e.target.value.trim()) })),
    meta.ab ? h('div', { class: 'stack gap6' }, radio('week', 'nur diese Woche'), radio('tpl', `jede ${meta.ab}-Woche (Vorlage)`)) : null,
    h('div', { class: 'row gap8 end wrap' },
      duty ? h('button', { class: 'btn ghost danger', value: 'del', onclick: () => save(false) }, 'Entfernen') : null,
      h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen'),
      h('button', { class: 'btn', value: 'ok', onclick: () => save(true) }, 'Speichern')),
  );
}

// Kachel-Inhalt wählen (auch in den Einstellungen)
export function tileOptions(onChange = () => {}) {
  const t = store.doc.settings.tile;
  const chk = (key, text) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: t[key], onchange: (e) => { store.setTile({ [key]: e.target.checked }); onChange(); } }), text);
  return h('div', { class: 'stack gap10' },
    chk('thema', 'Thema'),
    h('div', { class: 'row gap8 wrap' }, chk('notizen', 'Notizen'),
      h('label', { class: 'row gap6 small muted' }, 'Zeilen',
        h('input', { class: 'tiny', type: 'number', min: 1, max: 8, value: t.zeilen, onchange: (e) => { store.setTile({ zeilen: Math.max(1, Math.min(8, Number(e.target.value) || 3)) }); onChange(); } }))),
    chk('raum', 'Raum'),
    chk('material', 'Material'),
    chk('symbole', 'Symbole für Links, Anhänge, Hausübung'),
    chk('klassFarbe', 'Klassen-Etikett farbig'),
    h('p', { class: 'muted small' }, 'Die Kachelfarbe kommt vom Fach. Farben für Fächer und Klassen stellst du in den Einstellungen ein. Doppelstunden verbindest du in der Vorlage oder direkt in der Woche (⛓).'),
  );
}

function openTileDialog() {
  dialog('Kachel anpassen', tileOptions(() => store.emit({ local: true })),
    h('div', { class: 'row end' }, h('button', { class: 'btn', value: 'ok' }, 'Fertig')));
}

export { subjectLabel, klassLabel, templateFor };

// ── To-dos dieser Woche ──

export function todoPanel(wk, { title = 'To-dos dieser Woche' } = {}) {
  const items = weekTodos(store.doc, wk);
  if (!items.length) return null;
  const open = items.filter((x) => !x.todo.done).length;
  return h('aside', { class: 'todo-panel panel stack gap10' },
    h('div', { class: 'row gap8 baseline' }, h('h2', null, title), h('span', { class: 'muted small' }, open ? `${open} offen` : 'alles erledigt')),
    items.map(({ key, lesson, todo }) => {
      const [date, p] = key.split('_');
      const d = new Date(date + 'T12:00');
      const where = `${DAYS[(d.getDay() || 7) - 1]} ${p}. · ${subjectLabel(lesson.subject)} ${klassLabel(lesson.klass)}`.trim();
      return h('div', { class: 'todo-row' + (todo.done ? ' done' : '') },
        h('input', { type: 'checkbox', checked: todo.done, 'aria-label': `${todo.text} erledigt`, onchange: (e) => { setTodo(key, todo.id, { done: e.target.checked }); store.emit({ local: true }); } }),
        h('div', { class: 'stack' }, h('span', { class: 'todo-text' }, todo.text), h('a', { class: 'muted small', href: `#/stunde/${date}/${p}` }, where)));
    }),
  );
}
