import { h, debounce, CLASS_COLORS, toast } from '../util.js';
import { tilePlanHint } from './planblock.js';
import { attachFiles, fileDropZone } from '../files.js';
import { feature } from './layout.js';
import { store, hasContent, slotTime, stufeOf, previousHint } from '../store.js';

export function subjectStyle(subjectId) {
  const s = store.subject(subjectId);
  return { '--c': s?.color || '#5B6472' };
}

export function subjectLabel(subjectId, long = false) {
  const s = store.subject(subjectId);
  if (!s) return 'Fach?';
  return long ? s.name : (s.short || s.name);
}

export const klassLabel = (id) => store.klass(id)?.name || '';

// Knopf zum OneNote-Abschnitt der Klasse (Link aus den Einstellungen)
export function notebookButton(classId, small = true) {
  const url = store.klass(classId)?.onenote;
  if (!url) return null;
  return h('a', { class: 'btn ghost' + (small ? ' small' : '') + ' nb-btn', href: url, target: '_blank', rel: 'noopener', title: 'OneNote der Klasse öffnen' }, `📓 OneNote ${klassLabel(classId)}`);
}

export function klassColor(id) {
  const c = store.klass(id);
  if (!c) return '#5B6472';
  if (c.color) return c.color;
  const i = store.classList().findIndex((x) => x.id === id);
  return CLASS_COLORS[Math.max(0, i) % CLASS_COLORS.length];
}

// Klassen-Etikett (farbig oder neutral)
export function klassChip(id, colored = store.doc.settings.tile.klassFarbe) {
  const name = klassLabel(id);
  if (!name) return null;
  return h('span', { class: 'kchip' + (colored ? ' on' : ''), style: colored ? { '--k': klassColor(id) } : {} }, name);
}

export const stufeText = (id) => {
  const st = stufeOf(klassLabel(id));
  return st ? `${st}. Schulstufe` : '';
};

export function periodText(periods) {
  return periods.length > 1 ? `${periods[0]}.–${periods[periods.length - 1]}. Stunde` : `${periods[0]}. Stunde`;
}

export function timeText(doc, periods) {
  const a = slotTime(doc, periods[0]);
  const b = slotTime(doc, periods[periods.length - 1]);
  return a && b ? `${a.start}–${b.end}` : '';
}

const ICONS = {
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  clip: 'M21 11.5l-8.5 8.5a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L10.2 17.7a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5',
  note: 'M4 3h16v18H4zM9 8v8l6-8v8',
  open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
};

export function svgIcon(name, size = 14) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ico');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name]);
  svg.appendChild(p);
  return svg;
}

export const openTodos = (l) => (l?.todos || []).filter((t) => !t.done).length;

export const isOneNote = (url) => /^onenote:|onenote/i.test(url || '');

// Kachel für eine Stunde (Einzel- oder Doppelstunde) – man kann direkt hineinschreiben
export function lessonTile(entry, { today = false, mobile = false } = {}) {
  const { slot, periods } = entry;
  const doc = store.doc;
  const opt = doc.settings.tile;
  const l = slot.lesson || {};
  const double = periods.length > 1;
  const cls = () => {
    const cur = store.doc.lessons[slot.key];
    const st = cur?.entfaellt ? 'entfaellt' : hasContent(cur) ? 'geplant' : 'offen';
    return `tile st-${st}${double ? ' double' : ''}${today ? ' today' : ''}${mobile ? ' mobile' : ''}`;
  };
  const tile = h('div', { class: '', style: subjectStyle(slot.subject), 'data-key': slot.key });
  const refresh = () => (tile.className = cls());
  refresh();

  const field = (name, el) => {
    let pending = false;
    const write = debounce((v) => { pending = false; store.editSlot(slot, { [name]: v }); refresh(); }, 450);
    el.addEventListener('input', () => { pending = true; write(el.value); });
    el.addEventListener('change', () => { if (pending) { write.cancel(); pending = false; store.editSlot(slot, { [name]: el.value }); refresh(); } });
    return el;
  };

  const extra = [];
  if (double && mobile) extra.push('Doppelstunde');
  if (slot.extra) extra.push('Zusatz');
  if (mobile) extra.unshift(`${periodText(periods)} · ${timeText(doc, periods)}`);

  const head = h('div', { class: 'tile-head' },
    h('b', { class: 'tile-subject' }, subjectLabel(slot.subject)),
    klassChip(slot.klass),
    extra.length ? h('span', { class: 'tile-extra' }, extra.join(' · ')) : null,
    h('span', { class: 'grow' }),
    opt.raum && slot.raum ? h('span', { class: 'tile-room', title: slot.raum }, slot.raum) : null,
    l.entfaellt ? null : h('button', {
      class: 'tick' + (l.fertig ? ' on' : ''), 'aria-pressed': l.fertig ? 'true' : 'false',
      title: l.fertig ? 'Fertig geplant (antippen zum Aufheben)' : 'Als fertig geplant abhaken', 'aria-label': `${subjectLabel(slot.subject)} ${klassLabel(slot.klass)} fertig geplant`,
      onclick: (e) => { const on = !store.doc.lessons[slot.key]?.fertig; store.editSlot(slot, { fertig: on }); e.currentTarget.classList.toggle('on', on); e.currentTarget.setAttribute('aria-pressed', String(on)); },
    }, '✓'),
    h('a', { class: 'tile-open', href: `#/stunde/${slot.date}/${slot.period}`, 'aria-label': `Details: ${subjectLabel(slot.subject)} ${klassLabel(slot.klass)}, ${periodText(periods)}`, title: 'Details öffnen' }, svgIcon('open', 15)),
  );
  tile.appendChild(head);

  if (l.entfaellt) tile.appendChild(h('div', { class: 'tile-cancel' }, 'entfällt'));

  const label = `${subjectLabel(slot.subject)} ${klassLabel(slot.klass)}`;
  if (opt.thema) {
    tile.appendChild(field('thema', h('input', {
      class: 'tile-thema', value: l.thema || '', placeholder: l.entfaellt ? '' : 'Thema …', 'aria-label': `Thema ${label}`, enterkeyhint: 'done',
      onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
    })));
  }
  if (opt.thema) { const ph = tilePlanHint(slot, l); if (ph) tile.appendChild(ph); }
  if (opt.notizen) {
    const rows = Math.max(1, Math.min(8, Number(opt.zeilen) || 3)) + (double ? 1 : 0);
    tile.appendChild(field('kurz', h('textarea', {
      class: 'tile-notes', rows, value: l.kurz || '', placeholder: 'Kurznotiz …', 'aria-label': `Kurznotiz ${label}`,
    })));
  }
  // ↩ Notizen nach der letzten Stunde dieser Klasse
  const lines = Number(opt.letzteZeilen ?? 2);
  if (lines > 0 && !l.entfaellt && slot.klass && !(opt.letzteBis === 'fertig' && l.fertig)) {
    const prev = previousHint(doc, slot);
    if (prev) {
      const [pd, pp] = prev.key.split('_');
      tile.appendChild(h('a', {
        class: 'tile-prev', href: `#/stunde/${pd}/${pp}`, style: { '--lines': String(lines) },
        title: `Letztes Mal (${pd.slice(8, 10)}.${pd.slice(5, 7)}.): ${prev.text}`,
      }, h('b', null, '↩ '), prev.text));
    }
  }
  if (opt.material) {
    tile.appendChild(field('material', h('input', {
      class: 'tile-material', value: l.material || '', placeholder: 'Material …', 'aria-label': `Material ${label}`,
    })));
  }
  if (opt.symbole) {
    const links = l.links || [];
    const on = links.filter((x) => isOneNote(x.url)).length;
    const icons = [
      on ? h('span', { title: 'OneNote-Links' }, svgIcon('note', 13), 'OneNote') : null,
      links.length - on ? h('span', { title: 'Links' }, svgIcon('link', 13), String(links.length - on)) : null,
      (l.files || []).length ? h('span', { title: 'Anhänge' }, svgIcon('clip', 13), String(l.files.length)) : null,
      l.hue ? h('span', { title: 'Hausübung' }, svgIcon('book', 13), 'HÜ') : null,
      feature('todos') && openTodos(l) ? h('span', { class: 'todo-badge', title: 'offene To-dos' }, `☐ ${openTodos(l)}`) : null,
    ].filter(Boolean);
    if (icons.length) tile.appendChild(h('div', { class: 'tile-icons' }, icons));
  }
  // Dateien aus dem Explorer auf die Kachel ziehen = anhängen
  fileDropZone(tile, async (files) => {
    tile.classList.add('uploading');
    const n = await attachFiles(slot, files, (t) => t && toast(t));
    tile.classList.remove('uploading');
    if (n) { toast(n === 1 ? 'Datei angehängt' : `${n} Dateien angehängt`); store.emit({ local: true }); }
  });
  return tile;
}
