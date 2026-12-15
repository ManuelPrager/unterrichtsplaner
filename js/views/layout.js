// Anpassbare Detailseite (Bausteine: Spalte, Reihenfolge, einklappen, ausblenden)
// und Grundfunktionen (was die App überhaupt anzeigt).

import { h } from '../util.js';
import { store } from '../store.js';

export const BLOCKS = {
  plan: { label: 'Jahresplan', hint: 'Thema laut Plan' },
  kurz: { label: 'Kurznotiz', hint: 'Vorschau auf der Kachel' },
  ziel: { label: 'Ziel', hint: '' },
  notizen: { label: 'Notizen', hint: 'nur hier, nicht auf der Kachel' },
  ablauf: { label: 'Ablauf', hint: 'Zeit · Phase · Inhalt · Material' },
  todos: { label: 'To-dos', hint: 'erscheinen auch in der Wochenübersicht' },
  material: { label: 'Material', hint: '' },
  hue: { label: 'Hausübung', hint: '' },
  after: { label: 'Nach der Stunde', hint: '↩ erscheint bei der nächsten Stunde dieser Klasse' },
  links: { label: 'Links & Anhänge', hint: '' },
  ideen: { label: 'Ideen', hint: 'passend zu Klasse und Fach', feature: 'ideen' },
  sus: { label: 'SuS-Notizen', hint: 'nur mit Kürzel', feature: 'susnotizen' },
};

export const FOLD = [
  ['offen', 'immer offen'],
  ['auto', 'einklappbar · offen, wenn ausgefüllt'],
  ['auf', 'einklappbar · offen'],
  ['zu', 'einklappbar · zu'],
];

export const DEFAULT_LAYOUT = {
  v: 2,
  main: ['kurz', 'ziel', 'notizen', 'ablauf', 'todos', 'material', 'hue'],
  side: ['links', 'ideen', 'after', 'sus', 'plan'],
  hidden: [],
  fold: { ablauf: 'auto', ideen: 'auto', plan: 'zu', sus: 'auto' },
  colors: { after: 'orange', kurz: 'gelb' },
};

// Farben zum Hervorheben einzelner Felder in der Detailansicht
export const HL_COLORS = [
  ['', 'keine'], ['orange', 'Orange'], ['gelb', 'Gelb'], ['gruen', 'Grün'], ['blau', 'Blau'], ['lila', 'Lila'], ['rot', 'Rot'], ['grau', 'Grau'],
];
export const colorOf = (layout, id) => layout.colors?.[id] || '';

// Stand aus den Einstellungen, ergänzt um neue / bereinigt um unbekannte Bausteine
export function getLayout(doc = store.doc) {
  let raw = doc.settings.lessonLayout || DEFAULT_LAYOUT;
  // Version 2: rechts zuerst Links & Anhänge, dann Ideen, „Nach der Stunde“; Jahresplan unten und zugeklappt
  if (raw.v !== 2) {
    const order = ['links', 'ideen', 'after', 'plan'];
    const side = Array.isArray(raw.side) ? raw.side : [];
    const others = side.filter((id) => !order.includes(id));
    const inSide = order.filter((id) => side.includes(id) || !(raw.main || []).includes(id) && !(raw.hidden || []).includes(id));
    raw = { ...raw, v: 2, side: [...inSide, ...others], fold: { ...(raw.fold || {}), plan: 'zu' } };
  }
  const seen = new Set();
  const clean = (list) => (Array.isArray(list) ? list : []).filter((id) => BLOCKS[id] && !seen.has(id) && seen.add(id));
  const out = { v: 2, main: clean(raw.main), side: clean(raw.side), hidden: clean(raw.hidden), fold: { ...DEFAULT_LAYOUT.fold, ...(raw.fold || {}) }, colors: { ...DEFAULT_LAYOUT.colors, ...(raw.colors || {}) } };
  for (const id of Object.keys(BLOCKS)) {
    if (seen.has(id)) continue;
    if (id === 'plan') out.side.unshift(id); // neu: oben rechts
    else if (DEFAULT_LAYOUT.side.includes(id)) { const i = out.side.indexOf('plan'); if (i >= 0) out.side.splice(i, 0, id); else out.side.push(id); }
    else out.main.push(id);
  }
  return out;
}

export const saveLayout = (layout, opts) => store.setSettings({ lessonLayout: { ...layout, v: 2 } }, opts);
export const foldOf = (layout, id) => layout.fold[id] || 'offen';

// Baustein verschieben: in Spalte `col` vor `beforeId` (oder ans Ende)
export function moveBlock(layout, id, col, beforeId = null) {
  const next = { ...layout, main: layout.main.filter((x) => x !== id), side: layout.side.filter((x) => x !== id), hidden: layout.hidden.filter((x) => x !== id) };
  const list = next[col];
  const i = beforeId ? list.indexOf(beforeId) : -1;
  if (i >= 0) list.splice(i, 0, id); else list.push(id);
  return next;
}

export function columnOf(layout, id) {
  return layout.main.includes(id) ? 'main' : layout.side.includes(id) ? 'side' : 'hidden';
}

export function stepBlock(layout, id, dir) {
  const col = columnOf(layout, id);
  const list = [...layout[col]];
  const i = list.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return layout;
  [list[i], list[j]] = [list[j], list[i]];
  return { ...layout, [col]: list };
}

// ── Grundfunktionen ──

export const FEATURES = [
  ['todos', 'To-dos', 'pro Stunde und als Liste neben der Woche'],
  ['ideen', 'Ideen', 'eigener Menüpunkt, kurz neben der Woche und in der Stunde'],
  ['memos', '📌 Notizen', 'bleiben, bis du sie abhakst'],
  ['termine', 'Termine', 'Zeile über den Stunden und unter „Heute“'],
  ['countdown', 'Ferien-Countdown', 'unter „Heute“ und in der Woche'],
  ['reflexion', 'Kurz-Rückblick unter „Heute“', 'nach jeder Stunde: kurz notieren'],
  ['susnotizen', 'SuS-Notizen', 'nur mit Kürzeln – pro Stunde und pro Klasse'],
];

export const feature = (key, doc = store.doc) => (doc.settings.features || {})[key] !== false;
export const setFeature = (key, on) => store.setSettings({ features: { ...(store.doc.settings.features || {}), [key]: on } }, { render: true });

// Ist ein Baustein überhaupt verfügbar (Funktion an)?
export const blockAvailable = (id) => {
  if (id === 'todos') return feature('todos');
  const f = BLOCKS[id]?.feature;
  return !f || feature(f);
};

export function featureEditor() {
  return h('div', { class: 'stack gap8' }, FEATURES.map(([key, label, hint]) => h('label', { class: 'chk feature-row' },
    h('input', { type: 'checkbox', checked: feature(key), onchange: (e) => setFeature(key, e.target.checked) }),
    h('span', { class: 'stack' }, h('span', null, label), h('span', { class: 'muted small' }, hint)))));
}

// Liste zum Anordnen (Einstellungen und Dialog „Ansicht anpassen“)
export function layoutEditor(onChange = () => {}) {
  const box = h('div', { class: 'stack gap10 layout-editor' });
  const draw = () => {
    const lay = getLayout();
    const save = (next) => { saveLayout(next); draw(); onChange(); };
    const row = (id, col) => h('div', { class: 'lay-row' + (blockAvailable(id) ? '' : ' off') },
      h('span', { class: 'lay-name grow' }, BLOCKS[id].label, blockAvailable(id) ? null : h('span', { class: 'muted small' }, ' (Funktion aus)')),
      col !== 'hidden' ? h('select', { class: 'small-select', 'aria-label': `${BLOCKS[id].label}: einklappen`, onchange: (e) => save({ ...lay, fold: { ...lay.fold, [id]: e.target.value } }) },
        FOLD.map(([v, t]) => h('option', { value: v, selected: foldOf(lay, id) === v }, t))) : null,
      col !== 'hidden' ? h('button', { class: 'tile-btn', 'aria-label': `${BLOCKS[id].label} nach oben`, onclick: () => save(stepBlock(lay, id, -1)) }, '↑') : null,
      col !== 'hidden' ? h('button', { class: 'tile-btn', 'aria-label': `${BLOCKS[id].label} nach unten`, onclick: () => save(stepBlock(lay, id, 1)) }, '↓') : null,
      h('select', { class: 'small-select', 'aria-label': `${BLOCKS[id].label}: Spalte`, onchange: (e) => save(moveBlock(lay, id, e.target.value)) },
        [['main', 'links (Planung)'], ['side', 'rechts (Seitenspalte)'], ['hidden', 'ausgeblendet']].map(([v, t]) => h('option', { value: v, selected: col === v }, t))));
    box.replaceChildren(
      h('div', { class: 'lay-col' }, h('b', null, 'Linke Spalte'), ...lay.main.map((id) => row(id, 'main'))),
      h('div', { class: 'lay-col' }, h('b', null, 'Rechte Spalte'), ...lay.side.map((id) => row(id, 'side'))),
      lay.hidden.length ? h('div', { class: 'lay-col' }, h('b', null, 'Ausgeblendet'), ...lay.hidden.map((id) => row(id, 'hidden'))) : null,
      h('button', { class: 'link-btn', onclick: () => { if (confirm('Anordnung auf den Standard zurücksetzen?')) save(structuredClone(DEFAULT_LAYOUT)); } }, 'Standard wiederherstellen'));
  };
  draw();
  return box;
}
