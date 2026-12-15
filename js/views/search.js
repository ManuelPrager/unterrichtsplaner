// Suche über alles: Stunden, Ideen, Notizen, Termine, Jahresplan, SuS-Notizen (Strg+K)

import { h } from '../util.js';
import { store } from '../store.js';
import { parseYmd, weekday, DAYS, fmtDM, weekKey } from '../dates.js';
import { subjectLabel, klassLabel } from './common.js';
import { feature } from './layout.js';

const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const str = (x) => (typeof x === 'string' ? x : x == null ? '' : typeof x === 'object' ? (x.title || x.text || x.name || '') : String(x));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const dayText = (date) => { const d = parseYmd(date); return `${DAYS[weekday(d) - 1] || ''} ${fmtDM(d)}${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() : ''}`; };

// Alle durchsuchbaren Einträge: { group, title, sub, text, href, sort }
function entries(doc) {
  const out = [];
  for (const [key, l] of Object.entries(doc.lessons || {})) {
    if (!l || l.deleted || l.hidden) continue;
    const [date, period] = key.split('_');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const parts = [l.thema, l.kurz, l.ziel, l.notizen, l.material, l.hue, l.nachher, l.schwerpunkt,
      ...arr(l.todos).map((t) => t.text), ...arr(l.links).map((x) => `${x.title || ''} ${x.url || ''}`), ...arr(l.files).map((f) => f.name),
      ...arr(l.ablauf).map((r) => [r.phase, r.inhalt, r.material].join(' '))];
    const text = parts.filter(Boolean).join(' \n ');
    if (!text.trim()) continue;
    const who = [(l.subject ? subjectLabel(l.subject) : ''), klassLabel(l.klass)].filter(Boolean).join(' ');
    out.push({ group: 'Stunden', title: l.thema || l.kurz || '(ohne Thema)', sub: `${dayText(date)} · ${period}. Std${who ? ' · ' + who : ''}`, text, href: `#/stunde/${date}/${period}`, sort: date + String(period).padStart(2, '0') });
  }
  for (const i of Object.values(doc.ideas || {})) {
    if (!i || i.deleted) continue;
    out.push({ group: 'Ideen', title: i.text || '', sub: [(i.subject ? subjectLabel(i.subject) : ''), klassLabel(i.klass)].filter(Boolean).join(' '), text: `${i.text || ''} ${i.details || ''}`, href: '#/ideen', sort: String(i.updatedAt || 0) });
  }
  for (const m of Object.values(doc.memos || {})) {
    if (!m || m.deleted) continue;
    out.push({ group: 'Notizen', title: m.text || '', sub: m.done ? 'erledigt' : '', text: m.text || '', href: '#/ideen', sort: String(m.updatedAt || 0) });
  }
  for (const e of Object.values(doc.events || {})) {
    if (!e || e.deleted || !e.date) continue;
    out.push({ group: 'Termine', title: e.title || '', sub: [dayText(e.date), e.time, e.ort].filter(Boolean).join(' · '), text: `${e.title || ''} ${e.ort || ''}`, href: `#/woche/${weekKey(parseYmd(e.date))}`, sort: e.date });
  }
  for (const p of Object.values(doc.plans || {})) {
    if (!p || p.deleted) continue;
    const href = `#/jahresplan/${p.id}`;
    for (const it of arr(p.items)) {
      if (!it || it.deleted) continue;
      out.push({ group: 'Jahresplan', title: it.title || '', sub: [p.title, it.n ? `Nr. ${it.n}` : ''].filter(Boolean).join(' · '), text: [it.title, it.details, it.hint, ...arr(it.tags).map(str)].filter(Boolean).join(' '), href, sort: p.title || '' });
    }
    for (const t of arr(p.topics)) {
      out.push({ group: 'Jahresplan', title: t.title || '', sub: p.title || '', text: [t.title, t.material, ...arr(t.bullets).map((b) => `${b.text || ''} ${b.note || ''}`)].filter(Boolean).join(' '), href, sort: p.title || '' });
    }
  }
  if (feature('susnotizen', doc)) {
    for (const n of Object.values(doc.susNotes || {})) {
      if (!n || n.deleted || typeof n.text !== 'string') continue;
      const t = (n.kid ? n.kid + ': ' : '') + n.text;
      out.push({ group: 'SuS-Notizen', title: `${n.tone === '+' ? '＋ ' : n.tone === '-' ? '－ ' : ''}${t}`, nosnip: true, sub: [klassLabel(n.klass), n.date ? dayText(n.date) : ''].filter(Boolean).join(' · '), text: t, href: n.lessonKey ? `#/stunde/${n.lessonKey.replace('_', '/')}` : `#/sus/${n.klass || ''}`, sort: n.date || '' });
    }
  }
  return out.map((e) => ({ ...e, title: str(e.title), sub: str(e.sub), text: String(e.text || '') }));
}

// Ausschnitt rund um den ersten Treffer
function snippet(text, words) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  const n = norm(flat);
  let pos = -1;
  for (const w of words) { const i = n.indexOf(w); if (i >= 0 && (pos < 0 || i < pos)) pos = i; }
  if (pos < 0) return '';
  const from = Math.max(0, pos - 40);
  return (from ? '…' : '') + flat.slice(from, pos + 90) + (pos + 90 < flat.length ? '…' : '');
}

function mark(text, words) {
  const n = norm(text);
  const hits = [];
  for (const w of words) { let i = n.indexOf(w); while (i >= 0 && w) { hits.push([i, i + w.length]); i = n.indexOf(w, i + w.length); } }
  hits.sort((a, b) => a[0] - b[0]);
  const out = []; let at = 0;
  for (const [a, b] of hits) { if (a < at) continue; out.push(text.slice(at, a), h('mark', null, text.slice(a, b))); at = b; }
  out.push(text.slice(at));
  return out;
}

const ORDER = ['Stunden', 'SuS-Notizen', 'Ideen', 'Notizen', 'Termine', 'Jahresplan'];

export function search(query, doc = store.doc) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = entries(doc).filter((e) => { const t = norm(`${e.title} ${e.sub} ${e.text}`); return words.every((w) => t.includes(w)); });
  hits.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || b.sort.localeCompare(a.sort));
  return hits;
}

export function openSearch() {
  if (document.querySelector('dialog.search-dlg')) return;
  const input = h('input', { type: 'search', class: 'search-input', placeholder: 'Suchen …', 'aria-label': 'Suchen', autocomplete: 'off', enterkeyhint: 'search' });
  const list = h('div', { class: 'search-results', role: 'listbox', 'aria-label': 'Ergebnisse' });
  const dlg = h('dialog', { class: 'dialog search-dlg', 'aria-label': 'Suche' }, h('div', { class: 'stack gap10' },
    h('div', { class: 'row gap8 center' }, input, h('button', { type: 'button', class: 'btn ghost small', onclick: () => dlg.close() }, 'Schließen')), list));
  let links = [], sel = 0;
  const go = (a) => { if (!a) return; dlg.close(); location.hash = a.getAttribute('href'); };
  const select = (i) => { links.forEach((a, j) => a.classList.toggle('sel', j === i)); sel = i; links[i]?.scrollIntoView({ block: 'nearest' }); };
  const draw = () => { try { drawList(); } catch (e) { console.warn(e); list.replaceChildren(h('p', { class: 'muted small search-none' }, 'Suche nicht möglich.')); } };
  const drawList = () => {
    const q = input.value.trim();
    const words = norm(q).split(/\s+/).filter(Boolean);
    const hits = search(q);
    if (!q) { list.replaceChildren(); links = []; return; }
    if (!hits.length) { list.replaceChildren(h('p', { class: 'muted small search-none' }, 'Nichts gefunden.')); links = []; return; }
    const groups = new Map();
    for (const e of hits) { if (!groups.has(e.group)) groups.set(e.group, []); groups.get(e.group).push(e); }
    list.replaceChildren(...[...groups].map(([g, es]) => h('div', { class: 'search-group' },
      h('div', { class: 'search-gh' }, g, h('span', { class: 'muted' }, ` ${es.length}`)),
      es.slice(0, 30).map((e) => {
        const snip = snippet(e.text, words);
        return h('a', { class: 'search-hit', href: e.href, role: 'option', onclick: (ev) => { ev.preventDefault(); go(ev.currentTarget); } },
          h('span', { class: 'search-title' }, mark(e.title.slice(0, 120), words)),
          e.sub ? h('span', { class: 'search-sub' }, e.sub) : null,
          snip && !e.nosnip && !norm(e.title).includes(norm(snip.replace(/…/g, '')).slice(0, 20)) ? h('span', { class: 'search-snip' }, mark(snip, words)) : null);
      }))));
    links = [...list.querySelectorAll('.search-hit')];
    select(0);
  };
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); select(Math.min(links.length - 1, sel + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); select(Math.max(0, sel - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(links[sel]); }
  });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.body.appendChild(dlg);
  dlg.showModal();
  input.focus();
}
