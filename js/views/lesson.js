import { h, autoGrow, debounce, uid } from '../util.js';
import { store, slotFor, knownSchwerpunkte } from '../store.js';
import { parseYmd, weekKey, weekday, DAYS_LONG, fmtDM, weekNo } from '../dates.js';
import { subjectStyle, subjectLabel, klassLabel } from './common.js';

export function renderLesson(root, date, period) {
  period = Number(period);
  const doc = store.doc;
  const slot = slotFor(doc, date, period);
  const d = parseYmd(date);
  const wk = weekKey(d);
  const key = `${date}_${period}`;

  if (!slot) {
    root.replaceChildren(h('section', { class: 'page' },
      h('p', null, 'Zu dieser Zeit ist keine Stunde eingetragen.'),
      h('a', { class: 'btn', href: `#/woche/${wk}` }, 'Zurück zur Woche')));
    return;
  }

  // Beim ersten Bearbeiten Fach/Klasse aus der Vorlage festhalten
  const write = (patch) => {
    const cur = store.doc.lessons[key];
    const base = cur ? {} : { subject: slot.subject, klass: slot.klass };
    store.updateLesson(key, { ...base, ...patch });
  };
  const lesson = () => store.doc.lessons[key] || {};
  const l = lesson();
  const klass = store.klass(slot.klass);
  const ab = doc.weeks[wk]?.ab;

  // ── Kopf ──
  const titleInput = h('input', {
    class: 'title-input', placeholder: 'Thema der Stunde', value: l.thema || '', 'aria-label': 'Thema der Stunde',
    oninput: debounce((e) => write({ thema: e.target.value }), 400),
  });
  const spList = 'sp-list';
  const head = h('header', { class: 'lesson-head', style: subjectStyle(slot.subject) },
    h('div', { class: 'crumbs' },
      h('a', { href: `#/woche/${wk}` }, `KW ${weekNo(wk)}${ab ? ' · ' + ab + '-Woche' : ''}`),
      ' › ', `${DAYS_LONG[weekday(d) - 1]} ${fmtDM(d)} › ${period}. Stunde`),
    h('div', { class: 'row gap16 start' },
      h('div', { class: 'color-bar' }),
      h('div', { class: 'grow stack gap8' },
        titleInput,
        h('div', { class: 'row gap8 wrap' },
          h('span', { class: 'chip subject' }, subjectLabel(slot.subject, true)),
          h('span', { class: 'chip' }, `Klasse ${klassLabel(slot.klass)}${klass?.stufe ? ` · ${klass.stufe}. Stufe` : ''}`),
          h('label', { class: 'chip input-chip' }, 'Schwerpunkt: ',
            h('input', {
              list: spList, value: l.schwerpunkt || '', placeholder: 'frei eingeben', size: 16,
              oninput: debounce((e) => write({ schwerpunkt: e.target.value.trim() }), 400),
            })),
          h('datalist', { id: spList }, knownSchwerpunkte(doc, slot.subject).map((s) => h('option', { value: s }))),
        ),
      ),
    ),
  );

  // ── Planung ──
  const ziel = autoGrow(h('textarea', { rows: 2, placeholder: 'Was sollen die SuS am Ende können?', value: l.ziel || '', oninput: debounce((e) => write({ ziel: e.target.value }), 400) }));

  const ablaufWrap = h('div');
  const renderAblauf = () => {
    const rows = (lesson().ablauf && lesson().ablauf.length) ? lesson().ablauf : [{ id: uid(), zeit: '', phase: '', inhalt: '', material: '' }];
    const save = debounce(() => write({ ablauf: rows.map((r) => ({ ...r })) }), 400);
    const sum = () => rows.reduce((a, r) => a + (parseInt(r.zeit, 10) || 0), 0);
    const sumEl = h('span', { class: 'muted small' });
    const updSum = () => (sumEl.textContent = sum() ? `Summe: ${sum()} min` : '');
    updSum();
    const cellInput = (r, field, ph, cls) => h('input', {
      class: cls || '', value: r[field] || '', placeholder: ph, 'aria-label': ph,
      oninput: (e) => { r[field] = e.target.value; if (field === 'zeit') updSum(); save(); },
    });
    const table = h('table', { class: 't' },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col', class: 'w-zeit' }, 'Zeit'), h('th', { scope: 'col', class: 'w-phase' }, 'Phase'),
        h('th', { scope: 'col' }, 'Inhalt'), h('th', { scope: 'col', class: 'w-mat' }, 'Material'), h('th', { scope: 'col', class: 'w-x' }, h('span', { class: 'sr' }, 'Löschen')))),
      h('tbody', null, rows.map((r, i) => h('tr', null,
        h('td', null, cellInput(r, 'zeit', "min", 'num')),
        h('td', null, cellInput(r, 'phase', 'Phase')),
        h('td', null, cellInput(r, 'inhalt', 'Inhalt')),
        h('td', null, cellInput(r, 'material', 'Material')),
        h('td', null, h('button', { class: 'x-btn', 'aria-label': 'Zeile löschen', onclick: () => { rows.splice(i, 1); write({ ablauf: rows }); renderAblauf(); } }, '×')),
      ))),
    );
    ablaufWrap.replaceChildren(
      h('div', { class: 'table-scroll' }, table),
      h('div', { class: 'row gap16' },
        h('button', { class: 'link-btn', onclick: () => { rows.push({ id: uid(), zeit: '', phase: '', inhalt: '', material: '' }); write({ ablauf: rows }); renderAblauf(); } }, '+ Zeile hinzufügen'),
        sumEl),
    );
  };
  renderAblauf();

  const notizen = autoGrow(h('textarea', { rows: 4, class: 'notes', placeholder: 'Freie Notizen: Ideen, Differenzierung, To-dos …', value: l.notizen || '', oninput: debounce((e) => write({ notizen: e.target.value }), 400) }));
  const hue = h('input', { placeholder: 'Hausübung', value: l.hue || '', oninput: debounce((e) => write({ hue: e.target.value }), 400) });

  const planning = h('section', { class: 'plan stack gap18' },
    h('div', { class: 'stack gap6' }, h('h2', { class: 'label' }, 'Ziel'), ziel),
    h('div', { class: 'stack gap8' }, h('h2', { class: 'label' }, 'Ablauf'), ablaufWrap),
    h('div', { class: 'stack gap8' }, h('h2', { class: 'label' }, 'Freie Notizen'), notizen),
    h('div', { class: 'stack gap6' }, h('h2', { class: 'label' }, 'Hausübung'), hue),
    h('div', { class: 'row gap8 wrap' },
      h('label', { class: 'chk' },
        h('input', { type: 'checkbox', checked: l.entfaellt, onchange: (e) => write({ entfaellt: e.target.checked }) }),
        'Stunde entfällt'),
      slot.extra ? h('button', {
        class: 'btn ghost small danger', onclick: () => {
          if (confirm('Diese Zusatzstunde löschen?')) { store.updateLesson(key, { deleted: true, extra: false }); location.hash = `#/woche/${wk}`; }
        },
      }, 'Zusatzstunde löschen') : null,
    ),
  );

  // ── Reflexion ──
  const refl = () => lesson().refl || { values: {}, gut: '', aendern: '' };
  const writeRefl = (patch) => write({ refl: { ...refl(), ...patch } });
  const fieldsWrap = h('div', { class: 'refl-grid' });
  const renderFields = () => {
    const values = refl().values || {};
    fieldsWrap.replaceChildren(...doc.settings.reflection.flatMap((f) => {
      const v = values[f.id] || '';
      let control;
      if (f.type === 'text') {
        control = h('input', { value: v, placeholder: '…', oninput: debounce((e) => writeRefl({ values: { ...refl().values, [f.id]: e.target.value } }), 400) });
      } else {
        control = h('div', { class: 'row gap6 wrap' + (f.type === 'scale' ? ' scale' : '') }, f.options.map((o) => h('button', {
          class: 'chip-btn' + (v === o ? ' on' : ''), 'aria-pressed': v === o ? 'true' : 'false',
          onclick: () => { writeRefl({ values: { ...refl().values, [f.id]: v === o ? '' : o } }); renderFields(); },
        }, o)));
      }
      return [h('span', { class: 'refl-label' }, f.label), control];
    }));
  };
  renderFields();

  const gut = autoGrow(h('textarea', { rows: 2, class: 'good', placeholder: 'Was hat gut funktioniert?', value: refl().gut || '', oninput: debounce((e) => writeRefl({ gut: e.target.value }), 400) }));
  const aendern = autoGrow(h('textarea', { rows: 2, class: 'change', placeholder: 'Was würdest du nächstes Mal anders machen?', value: refl().aendern || '', oninput: debounce((e) => writeRefl({ aendern: e.target.value }), 400) }));

  const reflection = h('section', { class: 'refl-card stack gap14' },
    h('div', { class: 'row gap8 baseline' }, h('h2', null, 'Reflexion'), h('span', { class: 'muted small' }, 'nach der Stunde')),
    fieldsWrap,
    h('a', { class: 'link-btn', href: '#/einstellungen#reflexion' }, '+ eigenes Feld hinzufügen'),
    h('div', { class: 'stack gap6' }, h('label', { class: 'refl-h good' }, 'Was war gut'), gut),
    h('div', { class: 'stack gap6' }, h('label', { class: 'refl-h change' }, 'Was ich ändern würde'), aendern),
    h('p', { class: 'muted small' }, 'SuS-Notizen mit @Namen kommen in Version 2.'),
  );

  root.replaceChildren(h('section', { class: 'page lesson' }, head, h('div', { class: 'lesson-cols' }, planning, reflection)));
}
