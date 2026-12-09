import { h, toast } from '../util.js';
import { store, eventsOn } from '../store.js';
import { parseYmd, weekday, DAYS, fmtDM } from '../dates.js';

export function dialog(title, ...content) {
  const dlg = h('dialog', { class: 'dialog' }, h('form', { method: 'dialog', class: 'stack gap12' }, h('h2', null, title), ...content));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.appendChild(dlg);
  dlg.showModal();
  return dlg;
}

export const EVENT_KINDS = [['t', 'Termin'], ['s', 'Abgabe/Prüfung'], ['a', 'Ausflug/schulfrei']];

// Termin-Etikett (antippen = bearbeiten)
export function eventChip(e) {
  return h('button', {
    class: `event k-${e.kind || 't'}`, title: [e.time, e.title, e.ort].filter(Boolean).join(' · '),
    onclick: () => openEventDialog(e.date, e),
  }, [e.time, e.title].filter(Boolean).join(' '), e.ort ? h('span', { class: 'event-ort' }, ` · ${e.ort}`) : null);
}

export function eventList(date) {
  const evs = eventsOn(store.doc, date);
  return evs.length ? h('div', { class: 'events' }, evs.map(eventChip)) : null;
}

export function openEventDialog(date, ev = null) {
  const e = { title: '', time: '', ort: '', kind: 't', date, ...(ev || {}) };
  const kinds = h('div', { class: 'row gap6 wrap' }, EVENT_KINDS.map(([k, label]) => h('label', { class: `kind-opt k-${k}` },
    h('input', { type: 'radio', name: 'kind', value: k, checked: e.kind === k, onchange: () => (e.kind = k) }), label)));
  const d = parseYmd(e.date);
  dialog(ev ? 'Termin bearbeiten' : `Termin · ${DAYS[weekday(d) - 1] || ''} ${fmtDM(d)}`,
    h('label', { class: 'field' }, 'Was', h('input', { value: e.title, placeholder: 'z. B. Konferenz, Schularbeit 3a', required: true, oninput: (x) => (e.title = x.target.value.trim()) })),
    h('div', { class: 'row gap8' },
      h('label', { class: 'field grow' }, 'Tag', h('input', { type: 'date', value: e.date, required: true, onchange: (x) => (e.date = x.target.value || e.date) })),
      h('label', { class: 'field grow' }, 'Uhrzeit (optional)', h('input', { type: 'time', value: e.time, onchange: (x) => (e.time = x.target.value) }))),
    h('label', { class: 'field' }, 'Ort (optional)', h('input', { value: e.ort, placeholder: 'z. B. Lehrerzimmer', oninput: (x) => (e.ort = x.target.value.trim()) })),
    h('div', { class: 'field' }, 'Art', kinds),
    h('div', { class: 'row gap8 end wrap' },
      ev ? h('button', { class: 'btn ghost danger', value: 'del', formnovalidate: true, onclick: () => { store.saveEvent({ id: ev.id, deleted: true }, { render: true }); toast('Termin gelöscht'); } }, 'Löschen') : null,
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: (x) => {
          if (!e.title) { x.preventDefault(); return; }
          store.saveEvent({ id: ev?.id, date: e.date, time: e.time, title: e.title, ort: e.ort, kind: e.kind, deleted: false }, { render: true });
        },
      }, 'Speichern')),
  );
}
