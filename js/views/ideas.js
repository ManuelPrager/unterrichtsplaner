// Ideen-Speicher: schnell notieren, auf eine Stunde ziehen (oder am Handy „In Stunde übernehmen…“)

import { h, toast, setKids, autoGrow } from '../util.js';
import { store, slotFor, dayTiles } from '../store.js';
import { mondayOf, addDays, ymd, DAYS, fmtDM, shiftWeek, todayYmd, weekKey } from '../dates.js';
import { makeDraggable } from '../drag.js';
import { subjectLabel, klassLabel, subjectStyle } from './common.js';
import { dialog } from './dialogs.js';

let showUsed = false;

export const ideaList = () => Object.values(store.doc.ideas).filter((i) => !i.deleted && i.text);

export function applyIdea(idea, lessonKey) {
  const [date, p] = lessonKey.split('_');
  const slot = slotFor(store.doc, date, Number(p));
  if (!slot.subject && !slot.lesson) { toast('Hier ist keine Stunde'); return false; }
  const cur = store.doc.lessons[slot.key]?.kurz || '';
  store.editSlot(slot, { kurz: [cur, '💡 ' + idea.text].filter(Boolean).join('\n') });
  store.save('ideas', { id: idea.id, usedIn: slot.key, usedAt: Date.now() }, { render: true });
  toast(`Idee in ${subjectLabel(slot.subject)} ${klassLabel(slot.klass)} übernommen`);
  return true;
}

export function ideasPanel(wk, { mobile = false } = {}) {
  const box = h('aside', { class: 'ideas-panel panel stack gap10' });
  const draw = () => {
    const all = ideaList().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const open = all.filter((i) => !i.usedIn);
    const used = all.filter((i) => i.usedIn);
    const draft = { subject: '', klass: '' };
    const input = h('input', {
      class: 'idea-input', placeholder: 'Idee notieren … (Enter)', 'aria-label': 'Neue Idee',
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } },
    });
    const add = () => {
      const text = input.value.trim();
      if (!text) return;
      store.save('ideas', { text, subject: draft.subject, klass: draft.klass });
      draw();
      box.querySelector('.idea-input')?.focus();
    };
    const sel = (list, key, empty) => h('select', { class: 'small-select', 'aria-label': empty, onchange: (e) => (draft[key] = e.target.value) },
      h('option', { value: '' }, empty), list.map((x) => h('option', { value: x.id }, x.name)));
    setKids(box, 
      h('div', { class: 'row gap8 baseline' }, h('h2', null, '💡 Ideen'), h('span', { class: 'muted small' }, open.length ? `${open.length} offen` : '')),
      input,
      h('div', { class: 'row gap6' }, sel(store.subjectList(), 'subject', 'Fach (optional)'), sel(store.classList(), 'klass', 'Klasse (optional)')),
      open.length ? h('p', { class: 'muted small' }, mobile ? 'Antippen → in eine Stunde übernehmen' : 'Auf eine Stunde ziehen = in die Kurznotiz übernehmen') : h('p', { class: 'muted small' }, 'Noch keine offenen Ideen.'),
      ...open.map((i) => ideaCard(i, wk, draw, mobile)),
      used.length ? h('button', { class: 'link-btn small', onclick: () => { showUsed = !showUsed; draw(); } }, showUsed ? 'Verwendete ausblenden' : `${used.length} verwendete anzeigen`) : null,
      ...(showUsed ? used.map((i) => ideaCard(i, wk, draw, mobile)) : []),
    );
  };
  draw();
  return box;
}

function ideaCard(i, wk, redraw, mobile) {
  const tags = [i.subject ? h('span', { class: 'idea-tag', style: subjectStyle(i.subject) }, subjectLabel(i.subject)) : null, i.klass ? h('span', { class: 'idea-tag k' }, klassLabel(i.klass)) : null];
  const card = h('div', { class: 'idea' + (i.usedIn ? ' used' : '') },
    h('div', { class: 'idea-body' }, h('span', { class: 'idea-text' }, i.text), h('div', { class: 'row gap6 wrap' }, ...tags,
      i.usedIn ? h('a', { class: 'muted small', href: `#/stunde/${i.usedIn.replace('_', '/')}` }, '✓ verwendet ↗') : null)),
    h('div', { class: 'idea-actions' },
      !i.usedIn ? h('button', { class: 'tile-btn', title: 'In Stunde übernehmen …', 'aria-label': `„${i.text}“ in Stunde übernehmen`, onclick: () => pickLesson(i, wk) }, '→') : null,
      h('button', {
        class: 'tile-btn', title: i.usedIn ? 'Wieder als offen markieren' : 'Als verwendet markieren', 'aria-label': i.usedIn ? 'Wieder offen' : 'Als verwendet markieren',
        onclick: () => { store.save('ideas', { id: i.id, usedIn: i.usedIn ? '' : 'x', usedAt: Date.now() }); redraw(); },
      }, i.usedIn ? '↺' : '✓'),
      h('button', { class: 'tile-btn', 'aria-label': 'Idee löschen', title: 'Löschen', onclick: () => { if (confirm('Idee löschen?')) { store.save('ideas', { id: i.id, deleted: true }); redraw(); } } }, '×')));
  if (!mobile && !i.usedIn) {
    card.querySelector('.idea-body').classList.add('idea-grip');
    makeDraggable(card.querySelector('.idea-body'), card, (target) => {
      if (!target.classList.contains('tile')) { toast('Auf eine geplante Stunde ziehen'); return; }
      applyIdea(i, target.dataset.drop);
    });
  }
  return card;
}

// Stunde auswählen (diese und nächste Woche); passende Stunden zuerst
function pickLesson(idea, wk = weekKey(new Date())) {
  const today = todayYmd();
  const options = [];
  for (const w of [wk, shiftWeek(wk, 1)]) {
    for (let d = 1; d <= 5; d++) {
      const date = ymd(addDays(mondayOf(w), d - 1));
      if (date < today) continue;
      for (const e of dayTiles(store.doc, date)) {
        const s = e.slot;
        if (!s.subject || s.subject === 'adm' || s.status === 'entfaellt') continue;
        const fits = (!idea.subject || idea.subject === s.subject) && (!idea.klass || idea.klass === s.klass);
        options.push({ s, d, date, fits });
      }
    }
  }
  options.sort((a, b) => (b.fits - a.fits) || a.s.key.localeCompare(b.s.key));
  const list = h('div', { class: 'pick-list' }, options.length ? options.map(({ s, d, date, fits }) => h('button', {
    class: 'pick-row' + (fits ? ' fits' : ''), value: 'ok',
    onclick: () => applyIdea(idea, s.key),
  }, h('b', null, `${DAYS[d - 1]} ${fmtDM(new Date(date + 'T12:00'))} · ${s.period}.`), ` ${subjectLabel(s.subject)} ${klassLabel(s.klass)}`, s.lesson?.thema ? h('span', { class: 'muted' }, ` · ${s.lesson.thema}`) : null))
    : h('p', { class: 'muted' }, 'Keine kommenden Stunden in dieser und der nächsten Woche.'));
  dialog('In Stunde übernehmen', h('p', { class: 'muted small' }, `„${idea.text}“ wird an die Kurznotiz der Stunde angehängt.`), list,
    h('div', { class: 'row end' }, h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen')));
}

// ── Notizen, die bleiben, bis sie erledigt oder gelöscht sind ──

export function memoPanel() {
  const box = h('aside', { class: 'memo-panel panel stack gap8' });
  const draw = () => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const list = Object.values(store.doc.memos).filter((m) => !m.deleted && m.text && (!m.done || (m.doneAt || 0) >= start.getTime()))
      .sort((a, b) => (a.done - b.done) || (a.createdAt || a.updatedAt || 0) - (b.createdAt || b.updatedAt || 0));
    const input = h('textarea', {
      class: 'memo-input', rows: 1, placeholder: 'Notiz … (Enter)', 'aria-label': 'Neue Notiz',
      onkeydown: (e) => {
        if (e.key !== 'Enter' || e.shiftKey) return;
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        store.save('memos', { text, done: false, createdAt: Date.now() });
        draw();
        box.querySelector('.memo-input')?.focus();
      },
    });
    const open = list.filter((m) => !m.done).length;
    setKids(box,
      h('div', { class: 'row gap8 baseline' }, h('h2', null, '📌 Notizen'), h('span', { class: 'muted small' }, open ? `${open} offen` : '')),
      input,
      ...list.map((m) => h('div', { class: 'memo' + (m.done ? ' done' : '') },
        h('input', { type: 'checkbox', checked: m.done, 'aria-label': 'erledigt', onchange: (e) => { store.save('memos', { id: m.id, done: e.target.checked, doneAt: e.target.checked ? Date.now() : null }); draw(); } }),
        h('textarea', { class: 'memo-text', rows: 1, value: m.text, 'aria-label': 'Notiz', onchange: (e) => { const t = e.target.value.trim(); store.save('memos', t ? { id: m.id, text: t } : { id: m.id, deleted: true }); if (!t) draw(); } }),
        h('button', { class: 'x-btn', 'aria-label': 'Notiz löschen', onclick: () => { if (confirm('Notiz löschen?')) { store.save('memos', { id: m.id, deleted: true }); draw(); } } }, '×'))),
      !list.length ? h('p', { class: 'muted small' }, 'Bleiben stehen, bis du sie abhakst oder löschst.') : null);
    for (const ta of box.querySelectorAll('textarea')) autoGrow(ta);
  };
  draw();
  return box;
}
