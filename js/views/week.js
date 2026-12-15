import { h, toast } from '../util.js';
import { store, openTodoList, setTodo, slotFor, dayTiles, dayDuties, timeslots, lessonNos, nextNo, moveLessons, hasContent, templateFor } from '../store.js';
import { DAYS, DAYS_LONG, mondayOf, addDays, fmtDM, shiftWeek, weekNo, weekRangeLabel, weekKey, ymd } from '../dates.js';
import { lessonTile, subjectLabel, klassLabel } from './common.js';
import { makeDraggable } from '../drag.js';
import { dialog, eventList, openEventDialog } from './dialogs.js';
import { ideasPanel, memoPanel } from './ideas.js';
import { countdownLine, freeChip } from './countdown.js';
import { feature } from './layout.js';
import { freeOn } from '../ferien.js';

let selectedDay = null; // Handy: gewählter Tag
let showAll = false;    // leere späte Stunden einblenden

export function renderWeek(root, wk) {
  const doc = store.doc;
  const meta = doc.weeks[wk] || {};
  const mon = mondayOf(wk);
  const todayStr = ymd(new Date());
  const days = [1, 2, 3, 4, 5].map((d) => {
    const date = ymd(addDays(mon, d - 1));
    const free = freeOn(date);
    // an schulfreien Tagen nur Stunden zeigen, in denen schon etwas steht
    const tiles = dayTiles(doc, date).filter((t) => !free || hasContent(t.slot.lesson));
    return { d, date, tiles, duties: free ? {} : dayDuties(doc, wk, d) };
  });

  if (!selectedDay || selectedDay.wk !== wk) {
    const idx = days.findIndex((x) => x.date === todayStr);
    selectedDay = { wk, day: idx >= 0 ? idx + 1 : 1 };
  }

  let total = 0, planned = 0;
  for (const day of days) for (const t of day.tiles) {
    if (t.slot.lesson?.entfaellt) continue;
    total++;
    if (t.slot.lesson?.fertig) planned++;
  }

  const abBtn = (v) => h('button', {
    class: 'seg-btn' + (meta.ab === v ? ' on' : ''), 'aria-pressed': meta.ab === v ? 'true' : 'false',
    onclick: () => store.setWeek(wk, { ab: v }, { render: true }),
  }, v);

  const isNow = weekKey(new Date()) === wk;
  const header = h('header', { class: 'week-head' },
    h('div', { class: 'week-title stack gap4' },
      h('div', { class: 'row gap8 center wrap' },
        h('span', { class: 'label' }, `KW ${weekNo(wk)}`),
        h('div', { class: 'seg small', role: 'group', 'aria-label': 'A- oder B-Woche' }, abBtn('A'), abBtn('B')),
        h('label', { class: 'chk small' }, h('input', { type: 'checkbox', checked: meta.ferien, onchange: (e) => store.setWeek(wk, { ferien: e.target.checked }, { render: true }) }), 'Ferien')),
      h('h1', null, weekRangeLabel(wk))),
    h('div', { class: 'week-nav row gap6' },
      h('a', { class: 'icon-btn', href: `#/woche/${shiftWeek(wk, -1)}`, 'aria-label': 'Vorige Woche' }, '‹'),
      h('a', { class: 'btn ghost small' + (isNow ? ' is-now' : ''), href: `#/woche/${weekKey(new Date())}` }, 'Heute'),
      h('a', { class: 'icon-btn', href: `#/woche/${shiftWeek(wk, 1)}`, 'aria-label': 'Nächste Woche' }, '›')),
    h('div', { class: 'grow' }),
    meta.ferien || total || feature('countdown') ? h('div', { class: 'week-stats' },
      meta.ferien ? h('span', null, 'Ferienwoche') : total ? h('div', { class: 'stack gap4', title: 'Stunden, die du als fertig geplant abgehakt hast' },
        h('span', null, h('b', null, `${planned} von ${total}`), ' fertig geplant'),
        h('div', { class: 'week-bar' }, h('div', { style: { width: `${Math.round((planned / total) * 100)}%` } }))) : null,
      feature('countdown') ? countdownLine(todayStr) : null) : null,
    feature('termine') ? h('button', { class: 'btn ghost small', onclick: () => openEventDialog(days.find((x) => x.date === todayStr)?.date || days[0].date) }, '+ Termin') : null,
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
  const ev = feature('termine');
  const rows = ev ? ['30px', 'minmax(26px, auto)'] : ['30px'];
  vis.forEach((t, i) => {
    rowOf[t.type === 'lesson' ? t.no : t.id] = i + (ev ? 3 : 2);
    rows.push(t.type === 'lesson' ? 'minmax(var(--rowh), auto)' : 'minmax(30px, auto)');
  });
  const grid = h('div', { class: 'week-grid', style: { 'grid-template-rows': rows.join(' ') } });
  const at = (el, col, r0, r1) => {
    el.style.setProperty('grid-column', String(col));
    el.style.setProperty('grid-row', r1 ? `${r0} / ${r1}` : String(r0));
    return el;
  };

  // Kopfzeile, Termine und Zeitspalte
  if (ev) {
    grid.appendChild(at(h('div', { class: 'events-label' }, 'Termine'), 1, 2));
    days.forEach(({ d, date }) => {
      grid.appendChild(at(h('div', { class: 'events-cell' }, freeChip(date), eventList(date),
        h('button', { class: 'event-add', 'aria-label': `Termin am ${DAYS_LONG[d - 1]} eintragen`, onclick: () => openEventDialog(date) }, '+ Termin')), d + 1, 2));
    });
  }
  days.forEach(({ d, date }) => {
    const today = date === todayStr;
    if (today) grid.prepend(at(h('div', { class: 'today-col', 'aria-hidden': 'true' }), d + 1, 1, -1));
    grid.appendChild(at(h('div', { class: 'day-head' + (today ? ' today' : '') }, h('b', null, DAYS[d - 1]), ' ', h('span', null, fmtDM(addDays(mondayOf(wk), d - 1))), today ? h('span', { class: 'today-chip' }, 'heute') : null), d + 1, 1));
  });
  const nowHm = (() => { const n = new Date(); return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`; })();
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
      if (date === todayStr) {
        const a = vis.find((t) => t.no === entry.periods[0]), b = vis.find((t) => t.no === entry.periods[entry.periods.length - 1]);
        if (a && b && a.start <= nowHm && nowHm < b.end && !entry.slot.lesson?.entfaellt) {
          tile.classList.add('now');
          tile.querySelector('.tile-head')?.insertBefore(h('span', { class: 'now-badge' }, 'JETZT'), tile.querySelector('.tile-head .grow'));
        }
      }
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
  const side = h('div', { class: 'week-side stack gap14' }, todoPanel(wk), feature('ideen') ? ideasPanel(wk) : null, feature('memos') ? memoPanel() : null);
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
    if (!confirm('Die zweite Stunde ist schon geplant. Ihr Thema und ihre Notizen werden an die erste Stunde angehängt. Verbinden?')) return;
    const cur = store.doc.lessons[slot.key] || {};
    patch.kurz = [cur.kurz, second.thema, second.kurz].filter(Boolean).join('\n');
    if (second.notizen) patch.notizen = [cur.notizen, second.notizen].filter(Boolean).join('\n');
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
    freeChip(day.date),
    feature('termine') ? eventList(day.date) : null,
    items.length ? items : h('p', { class: 'muted' }, 'Keine Stunden an diesem Tag.'),
    h('button', { class: 'link-btn', onclick: () => openExtraDialog(day.date, null) }, '+ Zusatzstunde an diesem Tag'),
    h('button', { class: 'link-btn', onclick: () => openDutyPicker(wk, day.d) }, '+ Pausenaufsicht an diesem Tag'),
  );
  return h('div', { class: 'mobile-only' }, tabs, list, h('div', { class: 'week-side stack gap14' }, todoPanel(wk), feature('ideen') ? ideasPanel(wk, { mobile: true }) : null, feature('memos') ? memoPanel() : null));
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
    h('p', { class: 'muted small' }, 'Das Thema steht immer auf der Kachel.'),
    h('div', { class: 'row gap8 wrap' }, chk('notizen', 'Kurznotiz'),
      h('label', { class: 'row gap6 small muted' }, 'Zeilen',
        h('input', { class: 'tiny', type: 'number', min: 1, max: 8, value: t.zeilen, onchange: (e) => { store.setTile({ zeilen: Math.max(1, Math.min(8, Number(e.target.value) || 3)) }); onChange(); } }))),
    h('div', { class: 'stack gap6 tile-opt-prev' },
      h('span', null, '↩ Notizen nach der letzten Stunde dieser Klasse'),
      h('div', { class: 'row gap8 wrap' },
        h('label', { class: 'row gap6 small muted' }, 'Zeilen',
          h('input', { class: 'tiny', type: 'number', min: 0, max: 8, value: t.letzteZeilen ?? 2, 'aria-label': 'Zeilen für Notizen der letzten Stunde (0 = aus)', onchange: (e) => { store.setTile({ letzteZeilen: Math.max(0, Math.min(8, Number(e.target.value) || 0)) }); onChange(); } })),
        h('select', { class: 'small-select', 'aria-label': 'Wie lange anzeigen', onchange: (e) => { store.setTile({ letzteBis: e.target.value }); onChange(); } },
          h('option', { value: 'fertig', selected: t.letzteBis !== 'immer' }, 'bis ✓ fertig geplant'),
          h('option', { value: 'immer', selected: t.letzteBis === 'immer' }, 'immer zeigen'))),
      h('span', { class: 'muted small' }, '0 Zeilen = nicht auf der Kachel zeigen')),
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

// ── Offene To-dos (bleiben, bis sie abgehakt sind) ──

export function todoPanel(wk, { title = 'To-dos' } = {}) {
  if (!feature('todos')) return null;
  const items = openTodoList(store.doc);
  if (!items.length) return null;
  const today = ymd(new Date());
  const open = items.filter((x) => !x.todo.done).length;
  const row = ({ key, lesson, todo }) => {
    const [date, p] = key.split('_');
    const d = new Date(date + 'T12:00');
    const late = !todo.done && date < today;
    const where = `${DAYS[(d.getDay() || 7) - 1] || ''} ${fmtDM(d)} ${p}. · ${subjectLabel(lesson.subject)} ${klassLabel(lesson.klass)}`.trim();
    return h('div', { class: 'todo-row' + (todo.done ? ' done' : '') + (late ? ' late' : '') },
      h('input', { type: 'checkbox', checked: todo.done, 'aria-label': `${todo.text} erledigt`, onchange: (e) => { setTodo(key, todo.id, { done: e.target.checked }); store.emit({ local: true }); } }),
      h('div', { class: 'stack' }, h('span', { class: 'todo-text' }, todo.text), h('a', { class: 'muted small', href: `#/stunde/${date}/${p}` }, late ? `überfällig · ${where}` : where)));
  };
  return h('aside', { class: 'todo-panel panel stack gap10' },
    h('div', { class: 'row gap8 baseline' }, h('h2', null, title), h('span', { class: 'muted small' }, open ? `${open} offen` : 'alles erledigt')),
    items.map(row));
}
