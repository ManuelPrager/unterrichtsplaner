// SuS-Notizen mit @-Erwähnung und Mitarbeit (＋/－) – für Stunde, Heute und Profil

import { h, toast, setKids } from '../util.js';
import { store } from '../store.js';
import { parseYmd, fmtDM, weekday, DAYS } from '../dates.js';
import { studentsOf, allStudents, shortName, fullName, findMentions, splitMentions, notesOfLesson, addMitarbeit, byName } from '../students.js';
import { subjectLabel, klassLabel } from './common.js';
import { dialog } from './dialogs.js';
import { feature } from './layout.js';

export const cats = () => store.doc.settings.noteCats;
export const catOf = (id) => cats().find((c) => c.id === id);

export function catChip(id) {
  const c = catOf(id);
  return c ? h('span', { class: 'cat', style: { '--cat': c.color } }, c.label) : null;
}

const TONES = [['+', '＋', 'positiv'], ['', '○', 'neutral'], ['-', '－', 'negativ']];
export const toneMark = (t) => (t === '+' ? h('span', { class: 'tone plus', title: 'positiv' }, '＋') : t === '-' ? h('span', { class: 'tone minus', title: 'negativ' }, '－') : null);

// Notiz anzeigen
export function noteItem(n, { where = false, onChange = () => {} } = {}) {
  const parts = splitMentions(n.text || '', n.students || []).map((p) => (p.mention ? h('span', { class: 'mention' }, p.mention) : p.text));
  let place = null;
  if (where) {
    const d = n.date ? parseYmd(n.date) : null;
    const dateText = d ? `${DAYS[weekday(d) - 1] || ''} ${fmtDM(d)}${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() : ''}` : '';
    if (n.lessonKey) {
      const [ld, lp] = n.lessonKey.split('_');
      const l = store.doc.lessons[n.lessonKey];
      place = h('a', { class: 'note-where', href: `#/stunde/${ld}/${lp}` }, `${dateText} · ${l ? `${subjectLabel(l.subject)} ${klassLabel(l.klass)}${l.thema ? ' · ' + l.thema : ''}` : `${lp}. Stunde`} ↗`);
    } else place = h('span', { class: 'note-where' }, dateText);
  }
  return h('div', { class: 'note-item' },
    toneMark(n.tone),
    h('div', { class: 'grow stack' }, h('span', { class: 'note-text' }, parts), place),
    catChip(n.cat),
    h('button', {
      class: 'x-btn', 'aria-label': 'Notiz löschen', onclick: () => {
        if (!confirm('Diese Notiz löschen?')) return;
        store.save('notes', { id: n.id, deleted: true, text: '', students: [] });
        onChange();
      },
    }, '×'));
}

// Eingabefeld mit @-Vorschlägen, Art und Ton
export function noteComposer({ classId = null, lessonKey = '', date, preset = null, onSaved = () => {} }) {
  let cat = '', tone = '';
  const candidates = () => {
    const list = classId ? studentsOf(classId) : [];
    return list.length ? list : allStudents().sort(byName);
  };
  const input = h('textarea', { class: 'note-input', rows: 2, placeholder: preset ? `Notiz zu ${preset.vorname} …` : '@Name tippen, dann die Notiz … (Enter speichert)', 'aria-label': 'SuS-Notiz' });
  const pop = h('div', { class: 'mention-pop', role: 'listbox', hidden: true });
  let matches = [], active = 0, token = null;

  const close = () => { pop.hidden = true; token = null; };
  const choose = (s) => {
    const before = input.value.slice(0, input.selectionStart);
    const after = input.value.slice(input.selectionStart);
    const start = before.length - token.length - 1;
    const ins = '@' + shortName(s) + ' ';
    input.value = before.slice(0, start) + ins + after;
    const pos = start + ins.length;
    input.setSelectionRange(pos, pos);
    close();
    input.focus();
  };
  const update = () => {
    const before = input.value.slice(0, input.selectionStart);
    const m = /@([^\s@]*)$/.exec(before);
    if (!m) { close(); return; }
    token = m[1];
    const q = token.toLowerCase();
    matches = candidates().filter((s) => !q || s.vorname.toLowerCase().startsWith(q) || (s.nachname || '').toLowerCase().startsWith(q) || fullName(s).toLowerCase().startsWith(q)).slice(0, 7);
    active = 0;
    if (!matches.length) { close(); return; }
    setKids(pop, 
      h('div', { class: 'mention-head' }, classId ? `Klasse ${klassLabel(classId)}` : 'Alle SuS'),
      ...matches.map((s, i) => h('button', {
        type: 'button', class: 'mention-opt' + (i === active ? ' on' : ''), role: 'option',
        onmousedown: (e) => { e.preventDefault(); choose(s); },
      }, h('b', null, s.vorname), ` ${s.nachname}`)),
      h('div', { class: 'mention-head' }, '↑↓ wählen · Enter übernehmen'));
    pop.hidden = false;
  };
  const highlight = () => [...pop.querySelectorAll('.mention-opt')].forEach((b, i) => b.classList.toggle('on', i === active));

  const save = () => {
    const text = input.value.trim();
    if (!text) return;
    const ids = new Set(findMentions(text, preset ? [...candidates(), preset] : candidates()));
    if (preset) ids.add(preset.id);
    if (!ids.size) { toast('Bitte mit @ mindestens ein Kind nennen'); return; }
    store.save('notes', { text, students: [...ids], cat, tone, lessonKey, date });
    input.value = '';
    cat = ''; tone = '';
    drawOpts();
    toast(ids.size === 1 ? 'Notiz gespeichert' : `Notiz bei ${ids.size} SuS gespeichert`);
    onSaved();
  };

  input.addEventListener('input', update);
  input.addEventListener('click', update);
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', (e) => {
    if (!pop.hidden) {
      if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % matches.length; highlight(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + matches.length) % matches.length; highlight(); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(matches[active]); return; }
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); }
  });

  const opts = h('div', { class: 'row gap6 wrap note-opts' });
  const drawOpts = () => setKids(opts, 
    h('span', { class: 'muted small' }, 'Art:'),
    ...cats().map((c) => h('button', {
      type: 'button', class: 'cat pick' + (cat === c.id ? ' on' : ''), style: { '--cat': c.color }, 'aria-pressed': cat === c.id ? 'true' : 'false',
      onclick: () => { cat = cat === c.id ? '' : c.id; drawOpts(); },
    }, c.label)),
    h('span', { class: 'muted small tone-label' }, 'Ton:'),
    ...TONES.map(([v, sym, label]) => h('button', {
      type: 'button', class: 'tone-btn' + (tone === v && (v || tone === '') ? ' on' : '') + (v === '+' ? ' plus' : v === '-' ? ' minus' : ''), 'aria-label': label, 'aria-pressed': tone === v ? 'true' : 'false',
      onclick: () => { tone = v; drawOpts(); },
    }, sym)),
    h('span', { class: 'grow' }),
    h('button', { type: 'button', class: 'btn small', onclick: save }, 'Speichern'));
  drawOpts();

  return h('div', { class: 'note-composer stack gap8' }, h('div', { class: 'mention-wrap' }, input, pop), opts);
}

// Bereich in der Stunde: Notizen dieser Stunde + Eingabe + Mitarbeit
export function lessonSusSection(slot) {
  const wrap = h('section', { class: 'sus-box stack gap8' });
  const draw = () => {
    const notes = notesOfLesson(slot.key);
    const ma = Object.values(store.doc.mitarbeit).filter((m) => !m.deleted && m.lessonKey === slot.key);
    const plus = ma.reduce((a, m) => a + (m.plus || 0), 0), minus = ma.reduce((a, m) => a + (m.minus || 0), 0);
    setKids(wrap, 
      h('div', { class: 'row gap8 end wrap' },
        slot.klass ? h('a', { class: 'btn ghost small', href: `#/klassen/${slot.klass}/raster/${slot.key}` }, '▦ Raster öffnen') : null,
        feature('mitarbeit') ? h('button', { class: 'btn ghost small', onclick: () => openMitarbeit(slot, draw) }, `Mitarbeit ＋/－${plus || minus ? ` · ${plus} ＋ ${minus} －` : ''}`) : null),
      ...notes.map((n) => noteItem(n, { onChange: draw })),
      noteComposer({ classId: slot.klass, lessonKey: slot.key, date: slot.date, onSaved: draw }),
      !studentsOf(slot.klass).length && !allStudents().length
        ? h('p', { class: 'muted small' }, 'Noch keine SuS eingetragen – unter „Klassen“ die Klassenliste importieren.') : null,
    );
  };
  draw();
  return wrap;
}

// Mitarbeit: Antippen = ＋, kleiner Knopf = －
export function openMitarbeit(slot, onClose = () => {}) {
  const list = studentsOf(slot.klass);
  if (!list.length) { toast('Für diese Klasse sind noch keine SuS eingetragen'); return; }
  const history = [];
  const counts = (sid) => store.doc.mitarbeit[`${slot.key}|${sid}`] || { plus: 0, minus: 0 };
  const grid = h('div', { class: 'ma-grid' });
  const undoBtn = h('button', { class: 'btn ghost small', type: 'button', disabled: true }, 'Rückgängig');
  const tiles = new Map();
  const drawTile = (s) => {
    const c = counts(s.id);
    const t = tiles.get(s.id);
    setKids(t.querySelector('.ma-count'), 
      c.plus ? h('span', { class: 'plus' }, `＋${c.plus}`) : null, c.minus ? h('span', { class: 'minus' }, ` －${c.minus}`) : null);
    t.classList.remove('pulse'); void t.offsetWidth; t.classList.add('pulse');
  };
  const act = (s, delta) => {
    addMitarbeit(slot.key, s.id, slot.subject, slot.date, delta);
    history.push([s, delta]);
    undoBtn.disabled = false;
    drawTile(s);
  };
  for (const s of list) {
    const tile = h('div', { class: 'ma-tile' },
      h('button', { type: 'button', class: 'ma-plus', 'aria-label': `${fullName(s)}: Mitarbeit plus`, onclick: () => act(s, 1) },
        h('b', null, s.vorname), h('span', null, s.nachname), h('span', { class: 'ma-count' })),
      h('button', { type: 'button', class: 'ma-minus', 'aria-label': `${fullName(s)}: Mitarbeit minus`, onclick: () => act(s, -1) }, '－'));
    tiles.set(s.id, tile);
    grid.appendChild(tile);
    const c = counts(s.id);
    setKids(tile.querySelector('.ma-count'), c.plus ? h('span', { class: 'plus' }, `＋${c.plus}`) : null, c.minus ? h('span', { class: 'minus' }, ` －${c.minus}`) : null);
  }
  undoBtn.addEventListener('click', () => {
    const last = history.pop();
    if (!last) return;
    addMitarbeit(slot.key, last[0].id, slot.subject, slot.date, last[1] > 0 ? 'undo+' : 'undo-');
    drawTile(last[0]);
    undoBtn.disabled = !history.length;
  });
  const dlg = dialog(`Mitarbeit · ${subjectLabel(slot.subject)} ${klassLabel(slot.klass)}`,
    h('p', { class: 'muted small' }, 'Namen antippen = ＋ · kleiner Knopf = －'),
    grid,
    h('div', { class: 'row gap8 end' }, undoBtn, h('button', { class: 'btn', value: 'ok' }, 'Fertig')));
  dlg.classList.add('wide', 'ma-dialog');
  dlg.addEventListener('close', onClose);
}
