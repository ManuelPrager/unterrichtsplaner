// SuS-Notizen: kurze Beobachtungen zu Schüler:innen, frei geschrieben (z. B. mit Kürzel: „MaHu: HÜ fehlt“).
// Pro Stunde (Baustein „SuS-Notizen“) und gesammelt pro Klasse (#/sus/klasse).

import { h, toast } from '../util.js';
import { store } from '../store.js';
import { parseYmd, weekday, DAYS, fmtDM, ymd, todayYmd, schoolYearEnd } from '../dates.js';
import { klassLabel } from './common.js';

export function susNotes(filter = {}) {
  return Object.values(store.doc.susNotes || {})
    .filter((n) => n && !n.deleted && typeof n.text === 'string')
    .filter((n) => (filter.klass === undefined || (n.klass || '') === filter.klass) && (!filter.lessonKey || n.lessonKey === filter.lessonKey))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
}

export const noteText = (n) => (n.kid ? `${n.kid}: ` : '') + (n.text || '');
const TONES = [['+', '＋', 'positiv'], ['-', '－', 'negativ']];
const dateText = (date) => { const d = parseYmd(date); return `${DAYS[weekday(d) - 1] || ''} ${fmtDM(d)}`; };

function deleteNote(n, after) {
  if (!confirm('Notiz löschen?')) return;
  store.deleteSusNotes([n.id]);
  after();
}

// Eingabe: optional ＋/－, Text, Enter
function noteForm(klass, { date, lessonKey, after, withDate = false }) {
  let tone = '';
  const toneBtns = TONES.map(([v, sym, label]) => h('button', {
    type: 'button', class: `sus-tone-btn t${v === '+' ? 'p' : 'm'}`, 'aria-label': label, 'aria-pressed': 'false', title: label, 'data-v': v,
    onclick: () => { tone = tone === v ? '' : v; for (const b of toneBtns) { const on = b.dataset.v === tone; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } },
  }, sym));
  const dateIn = withDate ? h('input', { type: 'date', class: 'sus-date', value: date || todayYmd(), 'aria-label': 'Datum' }) : null;
  const text = h('input', { class: 'grow sus-text', placeholder: 'Notiz', 'aria-label': 'Neue SuS-Notiz', enterkeyhint: 'done' });
  const submit = () => {
    const t = text.value.trim();
    if (!t) { text.focus(); return; }
    store.save('susNotes', { klass: klass || '', text: t, tone, date: dateIn?.value || date || todayYmd(), lessonKey: lessonKey || '', createdAt: Date.now(), deleted: false });
    toast('Notiz gespeichert');
    after(true);
  };
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  return h('div', { class: 'sus-form row gap6 center' }, ...toneBtns, text, dateIn, h('button', { type: 'button', class: 'btn small', onclick: submit }, 'Speichern'));
}

function noteRow(n, { showDate = true, after }) {
  const [date, period] = (n.lessonKey || '').split('_');
  return h('div', { class: 'sus-note' + (n.tone === '+' ? ' plus' : n.tone === '-' ? ' minus' : '') },
    showDate ? (n.lessonKey ? h('a', { class: 'sus-when', href: `#/stunde/${date}/${period}` }, dateText(n.date), ` · ${period}.`) : h('span', { class: 'sus-when' }, dateText(n.date))) : null,
    n.tone ? h('span', { class: 'sus-tone ' + (n.tone === '+' ? 'plus' : 'minus') }, n.tone === '+' ? '＋' : '－') : null,
    h('input', {
      class: 'sus-note-text grow', value: noteText(n), 'aria-label': 'SuS-Notiz',
      onchange: (e) => { const t = e.target.value.trim(); if (t) store.save('susNotes', { id: n.id, text: t, kid: '' }); else { store.deleteSusNotes([n.id]); after(); } },
    }),
    h('button', { type: 'button', class: 'x-btn', 'aria-label': 'Notiz löschen', onclick: () => deleteNote(n, after) }, '×'));
}

// ── Baustein in der Stunde ──
export function susBlock(slot) {
  const box = h('div', { class: 'stack gap8 sus-block' });
  const draw = (focus) => {
    const notes = susNotes({ lessonKey: slot.key });
    const form = noteForm(slot.klass, { date: slot.date, lessonKey: slot.key, after: draw });
    box.replaceChildren(
      form,
      notes.length ? h('div', { class: 'stack gap4' }, notes.map((n) => noteRow(n, { showDate: false, after: draw }))) : null,
      slot.klass ? h('a', { class: 'link-btn small', href: `#/sus/${slot.klass}` }, `Alle Notizen ${klassLabel(slot.klass)} ›`) : null);
    if (focus) form.querySelector('.sus-text')?.focus();
  };
  draw();
  return box;
}
export const susFilled = (slot) => susNotes({ lessonKey: slot.key }).length > 0;

// ── Seite „SuS“ ──
const yearStart = () => { const end = schoolYearEnd(new Date()); return ymd(new Date(end.getFullYear() - 1, 7, 1)); };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
let filterText = '';

export function renderSus(root, klassParam) {
  const rerender = () => renderSus(root, klassParam);
  const classes = store.classList();
  const counts = (id) => susNotes({ klass: id }).length;
  const klass = classes.find((c) => c.id === klassParam)?.id || classes.find((c) => counts(c.id))?.id || classes[0]?.id;
  const head = h('div', { class: 'row gap8 center wrap page-head' }, h('div', { class: 'stack gap4' }, h('span', { class: 'label' }, 'Notizen zu Schüler:innen'), h('h1', null, 'SuS-Notizen')));
  if (!klass) { root.replaceChildren(h('section', { class: 'page sus' }, head, h('p', { class: 'muted' }, 'Noch keine Klassen.'))); return; }

  const old = susNotes().filter((n) => (n.date || '') < yearStart());
  const oldBanner = old.length ? h('div', { class: 'panel row gap8 center wrap sus-old' },
    h('span', { class: 'grow' }, `${old.length} ${old.length === 1 ? 'Notiz' : 'Notizen'} aus dem letzten Schuljahr.`),
    h('button', { class: 'btn danger small', onclick: () => { if (confirm(`${old.length} alte SuS-Notizen endgültig löschen?`)) { store.deleteSusNotes(old.map((n) => n.id)); toast('Gelöscht'); rerender(); } } }, 'Löschen')) : null;

  const tabs = h('div', { class: 'seg wrap', role: 'group', 'aria-label': 'Klasse' }, classes.map((c) => {
    const n = counts(c.id);
    return h('a', { class: 'seg-btn' + (c.id === klass ? ' on' : ''), href: `#/sus/${c.id}` }, c.name, n ? h('span', { class: 'sus-n' }, ` ${n}`) : null);
  }));

  const all = susNotes({ klass });
  const list = h('div', { class: 'stack gap4' });
  const drawList = () => {
    const words = norm(filterText).split(/\s+/).filter(Boolean);
    const shown = words.length ? all.filter((n) => words.every((w) => norm(noteText(n)).includes(w))) : all;
    list.replaceChildren(...(shown.length ? shown.map((n) => noteRow(n, { after: rerender })) : [h('p', { class: 'muted small' }, all.length ? 'Nichts gefunden.' : 'Noch keine Notizen.')]));
  };
  drawList();
  const filter = h('input', { type: 'search', class: 'sus-filter', placeholder: 'Filtern', 'aria-label': 'Notizen filtern', value: filterText, oninput: (e) => { filterText = e.target.value; drawList(); } });

  const delClass = all.length ? h('button', { class: 'link-btn danger small', onclick: () => {
    if (confirm(`Alle ${all.length} SuS-Notizen der ${klassLabel(klass)} endgültig löschen?`)) { store.deleteSusNotes(all.map((n) => n.id)); toast('Gelöscht'); rerender(); }
  } }, `Alle Notizen der ${klassLabel(klass)} löschen`) : null;

  root.replaceChildren(h('section', { class: 'page sus stack gap16' },
    head, oldBanner, tabs,
    h('div', { class: 'panel stack gap10' }, h('span', { class: 'label' }, `Neue Notiz · ${klassLabel(klass)}`), noteForm(klass, { after: (f) => { rerender(); if (f) root.querySelector('.panel .sus-text')?.focus(); }, withDate: true })),
    h('div', { class: 'panel stack gap10' },
      h('div', { class: 'row gap12 center wrap' }, h('span', { class: 'label grow' }, `Alle Notizen · ${klassLabel(klass)}`), filter),
      list),
    h('div', { class: 'row end' }, delClass)));
}
