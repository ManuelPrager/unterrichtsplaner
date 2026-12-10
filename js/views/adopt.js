// „In eine Stunde übernehmen“ – für Ideen und Themenpools.
// Du wählst die Stunde und WOHIN es kommt. Nichts wird ohne Wahl überschrieben.

import { h, setKids, toast, uid } from '../util.js';
import { store, slotFor, dayTiles } from '../store.js';
import { mondayOf, addDays, ymd, DAYS, fmtDM, weekKey, todayYmd, parseYmd, weekday } from '../dates.js';
import { isSchoolDay } from '../ferien.js';
import { subjectLabel, klassLabel, subjectStyle } from './common.js';
import { dialog } from './dialogs.js';

const lessonOf = (key) => store.doc.lessons[key] || {};
const firstLine = (s) => String(s || '').split('\n')[0];

// Kommende Stunden (heute + 3 Wochen); passende zuerst
export function upcomingSlots({ klass = '', subject = '', classes = null, weeks = 4 } = {}) {
  const today = todayYmd();
  const out = [];
  const mon = mondayOf(weekKey(new Date()));
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(mon, i);
    const date = ymd(d);
    if (date < today || weekday(d) > 5 || !isSchoolDay(date)) continue;
    for (const e of dayTiles(store.doc, date)) {
      const s = e.slot;
      if (!s.subject || s.subject === 'adm' || s.lesson?.entfaellt) continue;
      if (classes && classes.length && !classes.includes(s.klass)) continue;
      const fits = (!klass || klass === s.klass) && (!subject || subject === s.subject);
      out.push({ slot: s, periods: e.periods, date, fits });
    }
  }
  return out.sort((a, b) => (b.fits - a.fits) || a.slot.key.localeCompare(b.slot.key));
}

const slotLabel = (s, periods) => {
  const d = parseYmd(s.date);
  return `${DAYS[weekday(d) - 1]} ${fmtDM(d)} · ${(periods || [s.period]).join('.–')}. Std`;
};

// Anwenden (auch für Tests nutzbar)
export function applyTo(slot, { title, details = '', links = [] }, where, withDetails = true) {
  const cur = lessonOf(slot.key);
  const add = (a, b) => [a, b].filter(Boolean).join('\n');
  const patch = {};
  if (where === 'thema') patch.thema = title;
  if (where === 'kurz') patch.kurz = add(cur.kurz, '💡 ' + title);
  if (where === 'notizen') patch.notizen = add(cur.notizen, ['💡 ' + title, details].filter(Boolean).join('\n'));
  if (where === 'ablauf') patch.ablauf = [...(cur.ablauf || []), { id: uid(), zeit: '', phase: '', inhalt: title, material: '' }];
  if (withDetails && details && where !== 'notizen') patch.notizen = add(patch.notizen ?? cur.notizen, details);
  if (links.length) {
    const ls = [...(cur.links || [])];
    for (const url of links) if (!ls.some((x) => x.url === url)) ls.push({ id: uid(), url, title: url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60) });
    patch.links = ls;
  }
  store.editSlot(slot, patch, { render: true });
}

// item: { title, details, links }, opts: { slot (fest), klass, subject, classes, onAdopted(slot) }
export function openAdopt(item, { slot = null, klass = '', subject = '', classes = null, onAdopted = () => {} } = {}) {
  const st = { slot, where: null, withDetails: true };
  const body = h('div', { class: 'stack gap10' });
  const draw = () => {
    if (!st.slot) {
      const list = upcomingSlots({ klass, subject, classes });
      setKids(body,
        h('p', { class: 'muted small' }, 'In welche Stunde? Passende stehen oben.'),
        list.length ? h('div', { class: 'pick-list' }, list.map(({ slot: s, periods, fits }) => {
          const l = lessonOf(s.key);
          return h('button', { type: 'button', class: 'pick-row' + (fits ? ' fits' : ''), onclick: () => { st.slot = s; draw(); } },
            h('b', null, slotLabel(s, periods)), ' ', h('span', { class: 'chip subject', style: subjectStyle(s.subject) }, subjectLabel(s.subject)), ` ${klassLabel(s.klass)}`,
            h('span', { class: 'muted' }, l.thema ? ` · ${l.thema}` : ' · noch leer'));
        })) : h('p', { class: 'muted' }, 'Keine kommenden Stunden in den nächsten Wochen.'));
      return;
    }
    const s = st.slot;
    const l = lessonOf(s.key);
    if (!st.where) st.where = l.thema ? 'kurz' : 'thema';
    const opt = (v, label, note) => h('label', { class: 'adopt-opt' + (st.where === v ? ' on' : '') },
      h('input', { type: 'radio', name: 'where', value: v, checked: st.where === v, onchange: () => { st.where = v; draw(); } }),
      h('span', { class: 'stack' }, h('span', null, label), note ? h('span', { class: 'muted small' }, note) : null));
    setKids(body,
      h('div', { class: 'adopt-target' },
        h('div', null, h('b', null, slotLabel(s)), ' · ', subjectLabel(s.subject), ' ', klassLabel(s.klass)),
        h('div', { class: 'small' }, l.thema ? ['Thema: ', h('b', null, l.thema)] : h('span', { class: 'muted' }, 'Noch kein Thema')),
        l.kurz ? h('div', { class: 'small muted' }, 'Kurznotiz: ', firstLine(l.kurz)) : null,
        slot ? null : h('button', { type: 'button', class: 'link-btn small', onclick: () => { st.slot = null; st.where = null; draw(); } }, 'andere Stunde wählen')),
      h('div', { class: 'stack gap6' }, h('div', { class: 'label' }, 'Wohin?'),
        opt('thema', l.thema ? 'Als Thema – ersetzt das bisherige Thema' : 'Als Thema der Stunde', l.thema ? `„${l.thema}“ wird überschrieben` : null),
        opt('kurz', 'An die Kurznotiz anhängen', 'steht auf der Kachel in der Woche'),
        opt('notizen', 'An die Notizen anhängen', null),
        opt('ablauf', 'Als neue Zeile im Ablauf', null)),
      item.details && st.where !== 'notizen' ? h('label', { class: 'chk small' }, h('input', { type: 'checkbox', checked: st.withDetails, onchange: (e) => { st.withDetails = e.target.checked; } }), 'Details an die Notizen anhängen') : null);
  };
  draw();
  const dlg = dialog(`„${item.title}“ übernehmen`, body,
    h('div', { class: 'row gap8 end wrap' },
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: (e) => {
          if (!st.slot) { e.preventDefault(); toast('Bitte zuerst eine Stunde wählen'); return; }
          applyTo(st.slot, item, st.where, st.withDetails);
          onAdopted(st.slot);
          toast(`Übernommen in ${subjectLabel(st.slot.subject)} ${klassLabel(st.slot.klass)}`);
        },
      }, 'Übernehmen')));
  dlg.classList.add('wide');
  return dlg;
}

export const slotFromKey = (key) => { const [d, p] = key.split('_'); return slotFor(store.doc, d, Number(p)); };
