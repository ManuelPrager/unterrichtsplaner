// Ideen: eigene Seite (Ideenpool), kurze Liste neben der Woche, Baustein in der Stunde.
// Eine Idee hat eine Überschrift (text) und aufklappbare Details; Fach/Klasse optional.
// Übernehmen läuft immer über den Dialog „Wohin?“ – nichts wird überschrieben.

import { h, toast, setKids, autoGrow } from '../util.js';
import { store } from '../store.js';
import { parseYmd, fmtDM, todayYmd, DAYS, weekday } from '../dates.js';
import { makeDraggable } from '../drag.js';
import { subjectLabel, klassLabel, subjectStyle } from './common.js';
import { dialog } from './dialogs.js';
import { openAdopt, slotFromKey } from './adopt.js';

export const ideaList = () => Object.values(store.doc.ideas).filter((i) => i && !i.deleted && i.text);
const dDay = (key) => { const d = parseYmd(key.split('_')[0]); return `${DAYS[weekday(d) - 1] || ''} ${fmtDM(d)}`; };

// offen | eingeplant (Stunde kommt noch) | umgesetzt (Stunde vorbei oder abgehakt)
export function ideaStatus(i) {
  if (i.done) return 'umgesetzt';
  if (i.usedIn && /^\d{4}-/.test(i.usedIn)) return i.usedIn.split('_')[0] >= todayYmd() ? 'eingeplant' : 'umgesetzt';
  if (i.usedIn) return 'umgesetzt';
  return 'offen';
}
const STATUS = { offen: 'offen', eingeplant: 'eingeplant', umgesetzt: 'umgesetzt' };

export function fitsSlot(i, slot) {
  if (i.klass && i.klass !== slot.klass) return false;
  if (i.subject && i.subject !== slot.subject) return false;
  return true;
}

const urls = (t) => String(t || '').match(/https?:\/\/[^\s<>"]+/g) || [];

function markUsed(i, slot) {
  const uses = [...(i.uses || []), slot.key];
  store.save('ideas', i.reuse ? { id: i.id, uses } : { id: i.id, uses, usedIn: slot.key, done: false, usedAt: Date.now() }, { render: true });
}

export function adoptIdea(i, slot = null) {
  openAdopt({ title: i.text, details: i.details || '', links: urls(i.details) }, {
    slot, klass: i.klass, subject: i.subject, onAdopted: (s) => markUsed(i, s),
  });
}

// ── Idee bearbeiten / neu ──
export function openIdeaEditor(idea = null, preset = {}) {
  const i = idea ? { ...idea } : { text: '', details: '', subject: preset.subject || '', klass: preset.klass || '', star: false, reuse: false };
  const sel = (list, key, empty) => h('select', { onchange: (e) => (i[key] = e.target.value) },
    h('option', { value: '' }, empty), list.map((x) => h('option', { value: x.id, selected: i[key] === x.id }, x.name)));
  const det = autoGrow(h('textarea', { rows: 4, value: i.details || '', placeholder: 'Ablauf, Material, Links, woher die Idee stammt …', oninput: (e) => (i.details = e.target.value) }));
  dialog(idea ? 'Idee bearbeiten' : 'Neue Idee',
    h('label', { class: 'field' }, 'Überschrift', h('input', { value: i.text, required: true, placeholder: 'z. B. Passwort-Escape-Room', oninput: (e) => (i.text = e.target.value) })),
    h('label', { class: 'field' }, 'Details', det),
    h('div', { class: 'row gap8 wrap' },
      h('label', { class: 'field grow' }, 'Fach', sel(store.subjectList(), 'subject', 'alle Fächer')),
      h('label', { class: 'field grow' }, 'Klasse', sel(store.classList(), 'klass', 'alle Klassen'))),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: i.star, onchange: (e) => (i.star = e.target.checked) }), '⭐ Favorit – steht immer oben und neben der Woche'),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: i.reuse, onchange: (e) => (i.reuse = e.target.checked) }),
      h('span', { class: 'stack' }, h('span', null, '♻ Immer wieder verwendbar'), h('span', { class: 'muted small' }, 'z. B. ein Spiel oder eine Methode – bleibt nach dem Übernehmen offen'))),
    h('div', { class: 'row gap8 end wrap' },
      idea ? h('button', { class: 'btn ghost danger', value: 'del', formnovalidate: true, onclick: () => { if (confirm('Idee löschen?')) store.save('ideas', { id: idea.id, deleted: true }, { render: true }); } }, 'Löschen') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: (e) => {
          i.text = i.text.trim();
          if (!i.text) { e.preventDefault(); return; }
          store.save('ideas', { id: idea?.id, text: i.text, details: (i.details || '').trim(), subject: i.subject, klass: i.klass, star: i.star, reuse: i.reuse, deleted: false }, { render: true });
        },
      }, 'Speichern')));
}

// ── Karte: Überschrift, aufklappbar ──
export function ideaCard(i, { slot = null, draggable = false, open = false } = {}) {
  const st = ideaStatus(i);
  const tags = h('span', { class: 'idea-tags' },
    i.subject ? h('span', { class: 'idea-tag', style: subjectStyle(i.subject) }, subjectLabel(i.subject)) : null,
    i.klass ? h('span', { class: 'idea-tag k' }, klassLabel(i.klass)) : null,
    i.reuse ? h('span', { class: 'idea-tag k', title: 'immer wieder verwendbar' }, `♻${(i.uses || []).length ? ' ' + i.uses.length + '×' : ''}`) : null,
    st !== 'offen' && !i.reuse ? h('span', { class: 'idea-st s-' + st }, STATUS[st]) : null);
  const used = i.usedIn && /^\d{4}-/.test(i.usedIn) ? i.usedIn : (i.uses || []).at(-1);
  const card = h('details', { class: 'idea-card s-' + st, open },
    h('summary', null,
      h('button', { type: 'button', class: 'star' + (i.star ? ' on' : ''), 'aria-label': i.star ? 'Favorit entfernen' : 'Als Favorit markieren', title: 'Favorit', onclick: (e) => { e.preventDefault(); store.save('ideas', { id: i.id, star: !i.star }, { render: true }); } }, i.star ? '★' : '☆'),
      h('span', { class: 'idea-head' }, h('span', { class: 'idea-title' }, i.text), tags)),
    h('div', { class: 'idea-more stack gap8' },
      i.details ? h('div', { class: 'pre small' }, i.details) : h('div', { class: 'muted small' }, 'Keine Details.'),
      used ? h('a', { class: 'small', href: `#/stunde/${used.replace('_', '/')}` }, `📅 ${dDay(used)} ↗`) : null,
      h('div', { class: 'row gap6 wrap' },
        st !== 'umgesetzt' || i.reuse ? h('button', { type: 'button', class: 'btn small', onclick: () => adoptIdea(i, slot) }, slot ? '→ In diese Stunde …' : '→ In eine Stunde …') : null,
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => openIdeaEditor(i) }, '✎ Bearbeiten'),
        !i.reuse ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => store.save('ideas', st === 'offen' ? { id: i.id, done: true } : { id: i.id, done: false, usedIn: '' }, { render: true }) }, st === 'offen' ? '✓ Umgesetzt' : '↺ Wieder offen') : null)));
  if (draggable && st !== 'umgesetzt') {
    const sum = card.querySelector('summary');
    sum.classList.add('idea-grip');
    makeDraggable(sum, card, (target) => {
      if (!target.classList.contains('tile')) { toast('Auf eine Stunde ziehen'); return; }
      const s = slotFromKey(target.dataset.drop);
      if (!s?.subject) { toast('Hier ist keine Stunde'); return; }
      adoptIdea(i, s);
    });
  }
  return card;
}

const sortIdeas = (list) => list.sort((a, b) => (Boolean(b.star) - Boolean(a.star)) || (b.updatedAt || 0) - (a.updatedAt || 0));

function quickAdd(preset, placeholder) {
  const input = h('input', {
    class: 'idea-input', placeholder, 'aria-label': 'Neue Idee',
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const text = input.value.trim();
      if (!text) { openIdeaEditor(null, preset); return; }
      store.save('ideas', { text, details: '', subject: preset.subject || '', klass: preset.klass || '' }, { render: true });
      toast('Idee gespeichert – aufklappen für Details');
    },
  });
  return input;
}

// ── neben der Woche: kurz ──
export function ideasPanel(wk, { mobile = false } = {}) {
  const all = sortIdeas(ideaList().filter((i) => ideaStatus(i) === 'offen'));
  const shown = [...all.filter((i) => i.star), ...all.filter((i) => !i.star).slice(0, 3)].slice(0, 6);
  return h('aside', { class: 'ideas-panel panel stack gap8' },
    h('div', { class: 'row gap8 baseline' }, h('h2', { class: 'grow' }, '💡 Ideen'), h('a', { class: 'small', href: '#/ideen' }, `alle${all.length ? ' ' + all.length : ''} ›`)),
    quickAdd({}, 'Idee notieren … (Enter)'),
    shown.length ? h('p', { class: 'muted small' }, mobile ? 'Antippen → Details und „In eine Stunde …“' : '⭐ und neueste. Auf eine Stunde ziehen oder aufklappen → „In eine Stunde …“') : h('p', { class: 'muted small' }, 'Noch keine offenen Ideen.'),
    shown.map((i) => ideaCard(i, { draggable: !mobile })));
}

// ── Baustein in der Stunde ──
export function lessonIdeasSection(slot) {
  if (!slot?.subject) return null;
  const list = sortIdeas(ideaList().filter((i) => fitsSlot(i, slot) && (ideaStatus(i) === 'offen' || i.reuse)));
  const mine = list.filter((i) => i.klass === slot.klass);
  const rest = list.filter((i) => i.klass !== slot.klass);
  const box = h('div', { class: 'stack gap8' });
  box.append(quickAdd({ klass: slot.klass, subject: slot.subject }, `Idee für ${klassLabel(slot.klass) || 'diese Klasse'} notieren … (Enter)`));
  if (mine.length) box.append(h('div', { class: 'label' }, `Für ${klassLabel(slot.klass)}`), ...mine.map((i) => ideaCard(i, { slot })));
  if (rest.length) box.append(h('details', { class: 'small' }, h('summary', null, `Weitere passende Ideen (${rest.length})`), h('div', { class: 'stack gap6' }, rest.map((i) => ideaCard(i, { slot })))));
  if (!list.length) box.append(h('p', { class: 'muted small' }, 'Keine offenen Ideen für diese Klasse.'));
  box.append(h('a', { class: 'small', href: '#/ideen' }, 'Ideenpool öffnen ›'));
  return box;
}

// ── eigene Seite: Ideenpool ──
const filt = { q: '', subject: '', klass: '', status: 'offen' };
export function renderIdeas(root) {
  const all = ideaList();
  const pick = () => {
    const q = filt.q.trim().toLowerCase();
    return sortIdeas(all.filter((i) => (filt.status === 'alle' || ideaStatus(i) === filt.status || (filt.status === 'offen' && i.reuse))
      && (!filt.subject || !i.subject || i.subject === filt.subject) && (!filt.klass || !i.klass || i.klass === filt.klass)
      && (!q || `${i.text} ${i.details || ''}`.toLowerCase().includes(q))));
  };
  const count = (s) => all.filter((i) => ideaStatus(i) === s).length;
  const listEl = h('div', { class: 'idea-list stack gap6' });
  const fill = (items) => setKids(listEl, items.length ? items.map((i) => ideaCard(i)) : h('p', { class: 'muted' }, all.length ? 'Nichts gefunden.' : 'Noch keine Ideen – oben „＋ Neue Idee“.'));
  fill(pick());
  const sel = (items, key, empty) => h('select', { class: 'small-select', 'aria-label': empty, onchange: (e) => { filt[key] = e.target.value; renderIdeas(root); } },
    h('option', { value: '' }, empty), items.map((x) => h('option', { value: x.id, selected: filt[key] === x.id }, x.name)));
  const search = h('input', { type: 'search', class: 'grow', placeholder: 'Suchen …', value: filt.q, 'aria-label': 'Ideen durchsuchen',
    oninput: (e) => { filt.q = e.target.value; fill(pick()); } });
  root.replaceChildren(h('section', { class: 'page ideas-page stack gap12' },
    h('div', { class: 'row gap8 center wrap page-head' }, h('h1', { class: 'grow' }, '💡 Ideen'),
      h('button', { class: 'btn', onclick: () => openIdeaEditor() }, '＋ Neue Idee')),
    h('div', { class: 'row gap8 wrap center' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Status' }, [['offen', 'Offen'], ['eingeplant', 'Eingeplant'], ['umgesetzt', 'Umgesetzt'], ['alle', 'Alle']].map(([v, t]) =>
        h('button', { class: 'seg-btn' + (filt.status === v ? ' on' : ''), onclick: () => { filt.status = v; renderIdeas(root); } }, t, v !== 'alle' ? h('span', { class: 'muted' }, ` ${count(v)}`) : null))),
      sel(store.subjectList(), 'subject', 'alle Fächer'), sel(store.classList(), 'klass', 'alle Klassen'), search),
    listEl,
    h('p', { class: 'muted small' }, 'Aufklappen zeigt die Details. „In eine Stunde …“ fragt, wohin die Idee kommt (Thema, Kurznotiz, Notizen oder Ablauf) – nichts wird ungefragt überschrieben. Themenpools wie die Kreativgruppe findest du unter Jahresplan.')));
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
