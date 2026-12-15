import { h, toast } from '../util.js';
import { store, timeslots, lessonNos, nextNo, knownRooms, moveTemplateCells, templateMismatches, adoptTemplate } from '../store.js';
import { DAYS, DAYS_LONG, parseYmd, weekKey, shiftWeek, weekNo, mondayOf, fmtDM, schoolYearEnd } from '../dates.js';
import { subjectStyle, subjectLabel, klassLabel, klassChip } from './common.js';
import { makeDraggable } from '../drag.js';

let ab = 'A';
let sel = null; // { kind: 'lesson', d, p } | { kind: 'break', d, id }

const same = (a, b) => a && b && a.subject === b.subject && a.klass === b.klass;

// Vorlage eines Tages: Einzel- und Doppelstunden
function tplTiles(tpl, d) {
  const out = [];
  const nos = lessonNos(store.doc);
  for (let i = 0; i < nos.length; i++) {
    const p = nos[i];
    const c = tpl[`${d}-${p}`];
    if (!c) continue;
    const n = nextNo(store.doc, p);
    if (c.double && n && same(c, tpl[`${d}-${n}`])) { out.push({ c, periods: [p, n] }); i++; }
    else out.push({ c, periods: [p] });
  }
  return out;
}

export function renderTemplate(root) {
  const doc = store.doc;
  const tpl = doc.template[ab];
  const subjects = store.subjectList();
  const classes = store.classList();
  const rerender = () => renderTemplate(root);
  const select = (s) => { sel = s; rerender(); };

  const seg = h('div', { class: 'seg big', role: 'group', 'aria-label': 'Vorlage wählen' },
    ['A', 'B'].map((v) => h('button', { class: 'seg-btn' + (ab === v ? ' on' : ''), onclick: () => { ab = v; sel = null; rerender(); } }, `${v}-Woche`)));

  // Raster
  const ts = timeslots(doc);
  const rowOf = {};
  const rows = ['30px'];
  ts.forEach((t, i) => { rowOf[t.type === 'lesson' ? t.no : t.id] = i + 2; rows.push(t.type === 'lesson' ? 'minmax(58px, auto)' : 'minmax(30px, auto)'); });
  const grid = h('div', { class: 'week-grid tpl', style: { 'grid-template-rows': rows.join(' ') } });
  const at = (el, col, r0, r1) => {
    el.style.setProperty('grid-column', String(col));
    el.style.setProperty('grid-row', r1 ? `${r0} / ${r1}` : String(r0));
    return el;
  };
  for (let d = 1; d <= 5; d++) grid.appendChild(at(h('div', { class: 'day-head' }, DAYS_LONG[d - 1].toUpperCase()), d + 1, 1));
  for (const t of ts) {
    if (t.type === 'lesson') grid.appendChild(at(h('div', { class: 'time-cell' }, h('b', null, `${t.no}.`), h('span', null, t.start), h('span', { class: 'end' }, t.end)), 1, rowOf[t.no]));
    else {
      grid.appendChild(at(h('div', { class: 'break-band' }), '1 / 7', rowOf[t.id]));
      grid.appendChild(at(h('div', { class: 'break-label' }, `${t.label} ${t.start}`), 1, rowOf[t.id]));
    }
  }
  const clickable = (el, fn) => {
    el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0');
    el.addEventListener('click', fn);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
    return el;
  };
  for (let d = 1; d <= 5; d++) {
    const taken = new Set();
    for (const { c, periods } of tplTiles(tpl, d)) {
      periods.forEach((p) => taken.add(p));
      const isSel = sel?.kind === 'lesson' && sel.d === d && periods.includes(sel.p);
      const cell = clickable(h('div', {
        class: 'tpl-cell filled' + (isSel ? ' sel' : '') + (periods.length > 1 ? ' double' : ''), style: subjectStyle(c.subject),
        'data-drop': `${d}-${periods[0]}`,
        'aria-label': `${DAYS_LONG[d - 1]}, ${periods.join('.–')}. Stunde: ${subjectLabel(c.subject)} ${klassLabel(c.klass)}`,
      },
      h('div', { class: 'row gap6' }, h('b', null, subjectLabel(c.subject)), klassChip(c.klass)),
      periods.length > 1 ? h('span', null, 'Doppelstunde') : null,
      c.raum ? h('span', null, c.raum) : null), () => select({ kind: 'lesson', d, p: periods[0] }));
      makeDraggable(cell, cell, (target) => {
        const [td, tp] = target.dataset.drop.split('-').map(Number);
        const from = periods.map((p) => `${d}-${p}`);
        let to = [`${td}-${tp}`];
        if (periods.length > 1) {
          const n = nextNo(doc, tp);
          if (!n) { toast('Hier ist kein Platz für eine Doppelstunde'); return; }
          to = [`${td}-${tp}`, `${td}-${n}`];
        }
        if (from.join() === to.join()) return;
        sel = null;
        moveTemplateCells(ab, from, to);
        toast(`Verschoben – gilt für jede ${ab}-Woche`);
      });
      grid.appendChild(at(cell, d + 1, rowOf[periods[0]], rowOf[periods[periods.length - 1]] + 1));
    }
    for (const t of ts) {
      if (t.type === 'lesson' && !taken.has(t.no)) {
        const isSel = sel?.kind === 'lesson' && sel.d === d && sel.p === t.no;
        grid.appendChild(at(h('button', {
          class: 'tpl-cell' + (isSel ? ' sel' : ''), 'data-drop': `${d}-${t.no}`,
          'aria-label': `${DAYS_LONG[d - 1]}, ${t.no}. Stunde: leer`, onclick: () => select({ kind: 'lesson', d, p: t.no }),
        }, isSel ? '＋' : ''), d + 1, rowOf[t.no]));
      }
      if (t.type === 'break') {
        const c = tpl[`${d}-${t.id}`];
        const isSel = sel?.kind === 'break' && sel.d === d && sel.id === t.id;
        grid.appendChild(at(h('button', {
          class: (c ? 'duty' : 'duty-add') + (isSel ? ' sel' : ''),
          onclick: () => select({ kind: 'break', d, id: t.id }),
        }, c ? `Aufsicht${c.ort ? ' · ' + c.ort : ''}` : '+ Aufsicht'), d + 1, rowOf[t.id]));
      }
    }
  }

  // Feld bearbeiten
  let editor;
  if (!subjects.length) {
    editor = h('div', { class: 'panel stack gap10' },
      h('b', null, 'Zuerst Fächer und Klassen anlegen'),
      h('a', { class: 'btn', href: '#/einstellungen' }, 'Zu den Einstellungen'));
  } else if (sel?.kind === 'lesson') {
    const { d, p } = sel;
    const key = `${d}-${p}`;
    const c = tpl[key] || {};
    const n = nextNo(doc, p);
    let subject = c.subject || subjects[0].id;
    let klass = c.klass ?? classes[0]?.id ?? '';
    let raum = c.raum || '';
    let double = Boolean(c.double);
    const write = (which) => {
      const cell = { subject, klass, raum, double: double && Boolean(n) };
      store.setTemplateCell(which, key, cell);
      const nk = `${d}-${n}`;
      const t2 = store.doc.template[which];
      if (n && double) store.setTemplateCell(which, nk, { subject, klass, raum });
      else if (n && c.double && same(c, t2[nk])) store.setTemplateCell(which, nk, null);
    };
    editor = h('div', { class: 'panel stack gap10' },
      h('b', null, `${DAYS_LONG[d - 1]}, ${p}. Stunde (${ab}-Woche)`),
      h('label', { class: 'field' }, 'Fach', h('select', { onchange: (e) => (subject = e.target.value) }, subjects.map((s) => h('option', { value: s.id, selected: s.id === subject }, s.name)))),
      h('label', { class: 'field' }, 'Klasse', h('select', { onchange: (e) => (klass = e.target.value) }, h('option', { value: '', selected: !klass }, '– keine –'), classes.map((k) => h('option', { value: k.id, selected: k.id === klass }, k.name)))),
      h('label', { class: 'field' }, 'Raum (optional)', h('input', { list: 'rooms', value: raum, placeholder: 'z. B. FutLab1', oninput: (e) => (raum = e.target.value.trim()) })),
      h('datalist', { id: 'rooms' }, knownRooms(doc).map((r) => h('option', { value: r }))),
      n ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: double, onchange: (e) => (double = e.target.checked) }), `Doppelstunde (mit der ${n}. Stunde)`) : null,
      h('div', { class: 'row gap8 wrap' },
        h('button', { class: 'btn', onclick: () => { write(ab); rerender(); } }, 'Eintragen'),
        h('button', { class: 'btn ghost', onclick: () => { write('A'); write('B'); toast('In A- und B-Woche eingetragen'); rerender(); } }, 'In A + B eintragen'),
        c.subject ? h('button', {
          class: 'btn ghost danger', onclick: () => {
            if (c.double && n && same(c, tpl[`${d}-${n}`])) store.setTemplateCell(ab, `${d}-${n}`, null);
            store.setTemplateCell(ab, key, null); rerender();
          },
        }, 'Leeren') : null,
      ),
      (() => {
        const other = ab === 'A' ? 'B' : 'A';
        const oc = doc.template[other][key];
        const txt = oc?.subject ? `${subjectLabel(oc.subject)}${oc.klass ? ' ' + klassLabel(oc.klass) : ''}${oc.double ? ' (Doppelstunde)' : ''}` : 'nichts';
        const eq = (!oc?.subject && !c.subject) || same(oc, c);
        return h('p', { class: 'small' + (eq ? ' muted' : ' warn') }, `In der ${other}-Woche steht hier: ${txt}.`, eq ? '' : ' „Eintragen“ ändert nur die ' + ab + '-Woche – für beide: „In A + B eintragen“.');
      })(),
      h('p', { class: 'muted small' }, 'Tipp: Kacheln kannst du im Raster auch an einen anderen Platz ziehen.'),
    );
  } else if (sel?.kind === 'break') {
    const { d, id } = sel;
    const key = `${d}-${id}`;
    const t = ts.find((x) => x.id === id);
    const c = tpl[key];
    let ort = c?.ort || '';
    const write = (which) => store.setTemplateCell(which, key, { type: 'aufsicht', ort });
    editor = h('div', { class: 'panel stack gap10' },
      h('b', null, `Pausenaufsicht · ${DAYS_LONG[d - 1]} ${t?.start}–${t?.end} (${ab}-Woche)`),
      h('label', { class: 'field' }, 'Ort (optional)', h('input', { value: ort, placeholder: 'z. B. Gang 2. Stock', oninput: (e) => (ort = e.target.value.trim()) })),
      h('div', { class: 'row gap8 wrap' },
        h('button', { class: 'btn', onclick: () => { write(ab); rerender(); } }, 'Eintragen'),
        h('button', { class: 'btn ghost', onclick: () => { write('A'); write('B'); toast('In A- und B-Woche eingetragen'); rerender(); } }, 'In A + B eintragen'),
        c ? h('button', { class: 'btn ghost danger', onclick: () => { store.setTemplateCell(ab, key, null); rerender(); } }, 'Entfernen') : null,
      ),
    );
  } else {
    editor = h('div', { class: 'panel stack gap10' },
      h('b', null, 'Feld bearbeiten'),
      h('p', { class: 'muted small' }, 'Tippe auf ein Feld im Raster, um Fach, Klasse und Raum einzutragen – oder auf eine Pause für die Pausenaufsicht. Kacheln lassen sich an einen anderen Platz ziehen.'),
      h('button', { class: 'btn ghost', onclick: () => { if (confirm(`Vorlage ${ab} in die ${ab === 'A' ? 'B' : 'A'}-Woche kopieren? Die andere wird überschrieben.`)) { store.copyTemplate(ab, ab === 'A' ? 'B' : 'A'); toast('Kopiert'); } } }, `${ab}-Woche nach ${ab === 'A' ? 'B' : 'A'} kopieren`),
    );
  }

  // A/B pro Woche
  const startWk = weekKey(new Date());
  const weeks = h('div', { class: 'stack gap6' });
  for (let i = 0; i < 8; i++) {
    const wk = shiftWeek(startWk, i);
    const m = doc.weeks[wk] || {};
    const b = (v) => h('button', {
      class: 'ab-btn' + (m.ab === v ? ' on' : ''), 'aria-pressed': m.ab === v ? 'true' : 'false',
      onclick: () => { store.setWeek(wk, { ab: v }); rerender(); },
    }, v);
    weeks.appendChild(h('div', { class: 'week-row' },
      h('a', { href: `#/woche/${wk}`, class: 'wk' }, `KW ${weekNo(wk)}`),
      h('span', { class: 'grow muted small' }, fmtDM(mondayOf(wk)), m.ferien ? h('span', { class: 'ferien' }, ' Ferien') : null),
      b('A'), b('B'),
    ));
  }
  const prefill = () => {
    const first = doc.weeks[startWk]?.ab;
    if (!first) { alert('Leg zuerst fest, ob diese Woche (KW ' + weekNo(startWk) + ') A oder B ist.'); return; }
    if (!confirm('Alle Wochen bis Schulschluss abwechselnd A/B ausfüllen? Ferienwochen zählen mit. Bereits gesetzte Wochen werden überschrieben.')) return;
    const end = schoolYearEnd(new Date());
    let wk = startWk, cur = first, n = 0;
    while (mondayOf(wk) <= end && n < 60) {
      store.setWeek(wk, { ab: cur });
      cur = cur === 'A' ? 'B' : 'A';
      wk = shiftWeek(wk, 1); n++;
    }
    toast(`${n} Wochen ausgefüllt`); rerender();
  };

  // Stunden ab heute mit Inhalt, die noch ein anderes Fach/eine andere Klasse tragen als die Vorlage
  const mis = templateMismatches(doc);
  const grp = (sub, kl) => `${subjectLabel(sub)}${kl ? ' ' + klassLabel(kl) : ''}`;
  const misBox = mis.length ? h('div', { class: 'notice tpl-mis' },
    h('b', null, `${mis.length} geplante ${mis.length === 1 ? 'Stunde passt' : 'Stunden passen'} nicht mehr zum Stundenplan`),
    h('ul', null, mis.slice(0, 8).map(({ slot, diff }) => h('li', null,
      h('a', { href: `#/stunde/${slot.date}/${slot.period}` }, `${DAYS[slot.day - 1]} ${fmtDM(parseYmd(slot.date))}, ${slot.period}. Std.`),
      `: ${grp(slot.subject, slot.klass)}${slot.lesson?.thema ? ' („' + slot.lesson.thema + '“)' : ''} → laut Vorlage ${grp(diff.subject, diff.klass)}`)),
      mis.length > 8 ? h('li', { class: 'muted' }, `… und ${mis.length - 8} weitere`) : null),
    h('div', { class: 'row gap8 wrap' },
      h('button', { class: 'btn small', onclick: () => {
        if (!confirm(`${mis.length} Stunden auf Fach/Klasse laut Vorlage umstellen? Der Inhalt bleibt erhalten (bei Doppelstunden wandert er in die 1. Stunde).`)) return;
        for (const m of mis) adoptTemplate(m.slot);
        store.emit({ local: true }); toast('Umgestellt'); rerender();
      } }, 'Alle laut Vorlage umstellen'),
      h('span', { class: 'muted small' }, 'Oder einzeln in der Stunde: „Fach/Klasse ändern …“'))) : null;

  root.replaceChildren(h('section', { class: 'page' },
    misBox,
    h('header', { class: 'row gap16 wrap page-head' },
      h('div', { class: 'grow' },
        h('h1', null, 'Stundenplan-Vorlage'),
        h('p', { class: 'muted' }, 'Deine Tabelle mit den „x“: Daraus entstehen jede Woche die Stunden zum Planen.')),
      seg),
    h('div', { class: 'tpl-cols' },
      h('div', { class: 'grid-scroll' }, grid),
      h('aside', { class: 'stack gap14 tpl-side' },
        editor,
        h('div', { class: 'panel stack gap10' },
          h('b', null, 'A oder B – du legst es fest'),
          weeks,
          h('button', { class: 'btn ghost', onclick: prefill }, 'Restliches Jahr abwechselnd vorausfüllen'),
          h('p', { class: 'muted small' }, 'Ferienwochen zählen beim Vorausfüllen mit. Jede Woche kannst du jederzeit umstellen – auch in der Wochenansicht.')),
        h('p', { class: 'hint' }, 'Einmalige Änderung (Ausflug, Supplierung)? Das machst du direkt in der Wochenansicht – die Vorlage bleibt gleich.'),
      ),
    ),
  ));
}
