import { h } from '../util.js';
import { store, weekSlots } from '../store.js';
import { DAYS, mondayOf, addDays, fmtDM, shiftWeek, weekNo, weekRangeLabel, todayYmd, weekKey } from '../dates.js';
import { lessonCard, subjectStyle } from './common.js';

let selectedDay = null; // Handy: gewählter Tag

export function renderWeek(root, wk) {
  const doc = store.doc;
  const meta = doc.weeks[wk] || {};
  const mon = mondayOf(wk);
  const today = todayYmd();
  const slots = weekSlots(doc, wk);
  const periods = doc.settings.periods;

  if (!selectedDay || selectedDay.wk !== wk) {
    const idx = [0, 1, 2, 3, 4].find((i) => addDays(mon, i).toDateString() === new Date().toDateString());
    selectedDay = { wk, day: idx !== undefined ? idx + 1 : 1 };
  }

  const counts = { total: 0, geplant: 0, reflektiert: 0 };
  for (const s of slots) if (s.slot && s.slot.status !== 'entfaellt') {
    counts.total++;
    if (s.slot.status === 'geplant') counts.geplant++;
    if (s.slot.status === 'reflektiert') { counts.geplant++; counts.reflektiert++; }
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
      h('div', { class: 'muted small' }, meta.ferien ? 'Ferienwoche' : `${counts.geplant} von ${counts.total} Stunden geplant · ${counts.reflektiert} reflektiert`),
    ),
    h('a', { class: 'icon-btn', href: `#/woche/${shiftWeek(wk, 1)}`, 'aria-label': 'Nächste Woche' }, '›'),
    weekKey(new Date()) !== wk ? h('a', { class: 'btn ghost small', href: `#/woche/${weekKey(new Date())}` }, 'Heute') : null,
    h('div', { class: 'grow' }),
    h('div', { class: 'legend hide-mobile' },
      h('span', null, h('i', { class: 'dot dash' }), 'zu planen'),
      h('span', null, h('i', { class: 'dot plan' }), 'geplant'),
      h('span', null, h('i', { class: 'dot ok' }), 'reflektiert'),
    ),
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
      h('b', null, 'Willkommen! Zuerst deine Fächer, Klassen und den Stundenplan anlegen.'),
      h('p', null, 'Danach trägst du unter „Vorlage A/B“ ein, wann du welches Fach in welcher Klasse hast.'),
      h('a', { class: 'btn', href: '#/einstellungen' }, 'Fächer & Klassen anlegen'),
    );
  } else {
    // Desktop: Raster
    const grid = h('div', { class: 'week-grid', style: { '--periods': periods } });
    grid.appendChild(h('div'));
    for (let d = 0; d < 5; d++) {
      const date = addDays(mon, d);
      const isToday = fmtDM(date) === fmtDM(new Date()) && date.getFullYear() === new Date().getFullYear();
      grid.appendChild(h('div', { class: 'day-head' + (isToday ? ' today' : '') }, `${DAYS[d].toUpperCase()} ${fmtDM(date)}${isToday ? ' · heute' : ''}`));
    }
    for (let p = 1; p <= periods; p++) {
      grid.appendChild(h('div', { class: 'period-no' }, `${p}.`));
      for (let d = 1; d <= 5; d++) {
        const s = slots.find((x) => x.day === d && x.period === p);
        grid.appendChild(s.slot ? lessonCard(s.slot, s.date === today) : emptyCell(s.date, p));
      }
    }

    // Handy: Tagesliste
    const tabs = h('div', { class: 'day-tabs' }, [1, 2, 3, 4, 5].map((d) => {
      const date = addDays(mon, d - 1);
      return h('button', {
        class: 'day-tab' + (selectedDay.day === d ? ' on' : ''),
        onclick: () => { selectedDay.day = d; renderWeek(root, wk); },
      }, h('b', null, DAYS[d - 1]), h('span', null, fmtDM(date)));
    }));
    const daySlots = slots.filter((s) => s.day === selectedDay.day && s.slot);
    const list = h('div', { class: 'day-list' },
      daySlots.length ? daySlots.map((s) => lessonCard(s.slot, s.date === today, true)) : h('p', { class: 'muted' }, 'Keine Stunden an diesem Tag.'),
    );
    body = h('div', null, grid, h('div', { class: 'mobile-only' }, tabs, list));
  }

  root.replaceChildren(h('section', { class: 'page week' }, header, body));
}

function emptyCell(date, period) {
  return h('button', {
    class: 'cell-empty', 'aria-label': `Zusatzstunde am ${date}, ${period}. Stunde anlegen`,
    onclick: () => openExtraDialog(date, period),
  }, '+');
}

function openExtraDialog(date, period) {
  const subjects = store.subjectList();
  const classes = store.classList();
  if (!subjects.length || !classes.length) { location.hash = '#/einstellungen'; return; }
  let subject = subjects[0].id, klass = classes[0].id;
  const dlg = h('dialog', { class: 'dialog' },
    h('form', { method: 'dialog', class: 'stack' },
      h('h2', null, 'Zusatzstunde (z. B. Supplierung)'),
      h('label', { class: 'field' }, 'Fach', h('select', { onchange: (e) => (subject = e.target.value) }, subjects.map((s) => h('option', { value: s.id }, s.name)))),
      h('label', { class: 'field' }, 'Klasse', h('select', { onchange: (e) => (klass = e.target.value) }, classes.map((c) => h('option', { value: c.id }, c.name)))),
      h('div', { class: 'row gap8 end' },
        h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen'),
        h('button', {
          class: 'btn', value: 'ok', onclick: () => {
            store.updateLesson(`${date}_${period}`, { subject, klass, extra: true, deleted: false });
            location.hash = `#/stunde/${date}/${period}`;
          },
        }, 'Anlegen'),
      ),
    ),
  );
  dlg.addEventListener('close', () => dlg.remove());
  document.body.appendChild(dlg);
  dlg.showModal();
}

export { subjectStyle };
