import { h, toast } from '../util.js';
import { store } from '../store.js';
import { DAYS_LONG, weekKey, shiftWeek, weekNo, mondayOf, fmtDM, schoolYearEnd } from '../dates.js';
import { subjectStyle, subjectLabel, klassLabel } from './common.js';

let ab = 'A';
let sel = null; // gewählte Zelle "tag-stunde"

export function renderTemplate(root) {
  const doc = store.doc;
  const periods = doc.settings.periods;
  const tpl = doc.template[ab];
  const subjects = store.subjectList();
  const classes = store.classList();
  const rerender = () => renderTemplate(root);

  const seg = h('div', { class: 'seg big', role: 'group', 'aria-label': 'Vorlage wählen' },
    ['A', 'B'].map((v) => h('button', { class: 'seg-btn' + (ab === v ? ' on' : ''), onclick: () => { ab = v; sel = null; rerender(); } }, `${v}-Woche`)));

  const grid = h('div', { class: 'tpl-grid' }, h('div'));
  for (let d = 1; d <= 5; d++) grid.appendChild(h('div', { class: 'day-head' }, DAYS_LONG[d - 1].toUpperCase()));
  for (let p = 1; p <= periods; p++) {
    grid.appendChild(h('div', { class: 'period-no' }, `${p}.`));
    for (let d = 1; d <= 5; d++) {
      const k = `${d}-${p}`;
      const c = tpl[k];
      grid.appendChild(h('button', {
        class: 'tpl-cell' + (c ? ' filled' : '') + (sel === k ? ' sel' : ''),
        style: c ? subjectStyle(c.subject) : {},
        'aria-label': `${DAYS_LONG[d - 1]}, ${p}. Stunde${c ? ': ' + subjectLabel(c.subject) + ' ' + klassLabel(c.klass) : ': leer'}`,
        onclick: () => { sel = k; rerender(); },
      }, c ? [h('b', null, subjectLabel(c.subject)), h('span', null, klassLabel(c.klass))] : ''));
    }
  }

  // Feld bearbeiten
  let editor;
  if (!subjects.length || !classes.length) {
    editor = h('div', { class: 'panel stack gap10' },
      h('b', null, 'Zuerst Fächer und Klassen anlegen'),
      h('a', { class: 'btn', href: '#/einstellungen' }, 'Zu den Einstellungen'));
  } else if (sel) {
    const [d, p] = sel.split('-').map(Number);
    const c = tpl[sel] || {};
    let subject = c.subject || subjects[0].id;
    let klass = c.klass || classes[0].id;
    editor = h('div', { class: 'panel stack gap10' },
      h('b', null, `${DAYS_LONG[d - 1]}, ${p}. Stunde (${ab}-Woche)`),
      h('label', { class: 'field' }, 'Fach', h('select', { onchange: (e) => (subject = e.target.value) }, subjects.map((s) => h('option', { value: s.id, selected: s.id === subject }, s.name)))),
      h('label', { class: 'field' }, 'Klasse', h('select', { onchange: (e) => (klass = e.target.value) }, classes.map((k) => h('option', { value: k.id, selected: k.id === klass }, k.name)))),
      h('div', { class: 'row gap8 wrap' },
        h('button', { class: 'btn', onclick: () => { store.setTemplateCell(ab, sel, { subject, klass }); rerender(); } }, 'Eintragen'),
        h('button', {
          class: 'btn ghost', onclick: () => {
            store.setTemplateCell('A', sel, { subject, klass });
            store.setTemplateCell('B', sel, { subject, klass });
            toast('In A- und B-Woche eingetragen'); rerender();
          },
        }, 'In A + B eintragen'),
        c.subject ? h('button', { class: 'btn ghost danger', onclick: () => { store.setTemplateCell(ab, sel, null); rerender(); } }, 'Leeren') : null,
      ),
    );
  } else {
    editor = h('div', { class: 'panel stack gap10' },
      h('b', null, 'Feld bearbeiten'),
      h('p', { class: 'muted small' }, 'Tippe auf ein Feld im Raster, um Fach und Klasse einzutragen.'),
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

  root.replaceChildren(h('section', { class: 'page' },
    h('header', { class: 'row gap16 wrap page-head' },
      h('div', { class: 'grow' },
        h('h1', null, 'Stundenplan-Vorlage'),
        h('p', { class: 'muted' }, 'Deine Tabelle mit den „x“: Daraus entstehen jede Woche die Stunden zum Planen.')),
      seg),
    h('div', { class: 'tpl-cols' },
      h('div', { class: 'table-scroll' }, grid),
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
