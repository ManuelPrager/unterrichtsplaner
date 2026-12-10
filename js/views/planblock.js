// Jahresplan in der Woche: Vorschlag auf der Kachel, Baustein auf der Detailseite, Zeile unter „Heute“

import { h, toast } from '../util.js';
import { store } from '../store.js';
import { parseYmd, fmtDM } from '../dates.js';
import { openAdopt } from './adopt.js';
import { planFor, adoptItem, planLabel, plansForClass, deltaText, poolStatus } from '../jahresplan.js';

const dShort = (d) => (d ? fmtDM(parseYmd(d)) : '');

// Vorschlag für eine Stunde: { plan, item, row } oder null
export function suggestionFor(slot) {
  if (!slot?.klass || !slot.subject) return null;
  const hit = planFor(slot.key);
  if (!hit?.row) return null;
  return { plan: hit.plan, item: hit.row.item, row: hit.row, lane: hit.lane };
}

// Kachel: leeres Thema → „📋 Plan: …“ zum Übernehmen
export function tilePlanHint(slot, lesson) {
  if (lesson?.thema || lesson?.entfaellt || lesson?.planOff) return null;
  const s = suggestionFor(slot);
  if (!s) return null;
  return h('button', {
    type: 'button', class: 'tile-plan', title: `Laut Jahresplan: ${planLabel(s.item)} – antippen zum Übernehmen`,
    onclick: (e) => { e.stopPropagation(); adoptItem(slot, s.item, s.plan); toast('Thema aus dem Jahresplan übernommen'); },
  }, h('span', { class: 'tile-plan-ico' }, '📋'), h('span', { class: 'tile-plan-t' }, s.item.title));
}

// Detailseite: Baustein „Jahresplan“ (null, wenn kein Plan für diese Klasse/dieses Fach)
export function lessonPlanSection(slot, rerender) {
  if (!slot?.klass || !slot.subject) return null;
  const hit = planFor(slot.key);
  const pools = plansForClass(slot.klass, 'pool');
  if (!hit && !pools.length) return null;
  const l = store.doc.lessons[slot.key] || {};
  const box = h('div', { class: 'stack gap8 plan-block' });
  const add = (...xs) => box.append(...xs.filter(Boolean));
  if (hit) {
    const { plan, row, lane } = hit;
    const open = (plan.items || []).filter((i) => i.subject === slot.subject);
    const pick = h('select', {
      class: 'small-select', 'aria-label': 'Anderen Punkt aus dem Plan wählen',
      onchange: (e) => { const it = open.find((x) => x.id === e.target.value); if (it) { adoptItem(slot, it, plan); rerender(); } },
    }, h('option', { value: '' }, 'anderen Punkt wählen …'), open.map((i) => h('option', { value: i.id }, planLabel(i).slice(0, 70))));
    if (l.planOff) {
      add(h('p', { class: 'small' }, 'Außerplanmäßig – zählt nicht für den Jahresplan, der Plan rutscht eine Stunde weiter.'),
        h('div', { class: 'row gap8 wrap' }, h('button', { class: 'btn ghost small', onclick: () => { store.editSlot(slot, { planOff: false }, { render: true }); rerender(); } }, 'Doch nach Plan'), pick));
    } else if (row) {
      const it = row.item;
      const linked = l.planItem === it.id;
      add(
        h('div', { class: 'plan-title' }, h('span', { class: 'muted small' }, `Nr. ${it.n ?? '–'} · ${plan.title}`), h('b', null, it.title)),
        h('div', { class: 'row gap6 wrap' },
          it.pin ? h('span', { class: 'jp-tag pin' }, `📌 ${dShort(it.pin)}`) : null,
          it.tags?.check ? h('span', { class: 'jp-tag check' }, `Check ${it.tags.check}`) : null,
          it.tags?.schreib ? h('span', { class: 'jp-tag schreib' }, 'Schreibtrainer') : null,
          it.tags?.puffer ? h('span', { class: 'jp-tag puffer' }, 'Puffer') : null,
          it.orig && it.orig !== slot.date ? h('span', { class: 'muted small' }, `ursprünglich ${dShort(it.orig)}`) : null,
          lane?.delta != null ? h('span', { class: 'muted small' }, `· ${deltaText(lane.delta)}`) : null),
        it.hint ? h('div', { class: 'small plan-hint' }, it.hint) : null,
        it.details ? h('details', { class: 'small' }, h('summary', null, 'Details aus dem Plan'), h('div', { class: 'pre' }, it.details)) : null,
        h('div', { class: 'row gap8 wrap' },
          linked ? h('span', { class: 'small plus' }, '✓ übernommen')
            : h('button', { class: 'btn small', onclick: () => { adoptItem(slot, it, plan); toast('Übernommen'); rerender(); } }, l.thema ? 'Plan-Thema übernehmen' : 'Übernehmen'),
          h('button', { class: 'btn ghost small', title: 'Diese Stunde zählt nicht – der Plan rutscht weiter', onclick: () => { store.editSlot(slot, { planOff: true, planItem: '' }, { render: true }); rerender(); } }, 'Anderes Thema – Plan rutscht'),
          pick),
        h('a', { class: 'small', href: `#/jahresplan/${plan.id}/${slot.klass}` }, 'Ganzen Plan ansehen ›'));
    } else add(h('p', { class: 'muted small' }, 'Laut Plan ist hier nichts mehr vorgesehen (Plan fertig oder Stunde frei).'), pick);
  }
  // Themenpool (z. B. Kreativgruppe)
  for (const pool of pools) {
    const items = (pool.items || []).filter((i) => poolStatus(i) !== 'gemacht');
    const usedHere = (pool.items || []).find((i) => i.usedIn === slot.key);
    add(h('div', { class: 'stack gap6 plan-pool' },
      h('div', { class: 'small' }, h('b', null, `💡 ${pool.title}`), pool.goal ? h('span', { class: 'muted' }, ` · 🎯 ${pool.goal}`) : null),
      usedHere ? h('div', { class: 'small plus' }, `✓ ${usedHere.title}`) : null,
      items.length ? h('select', {
        class: 'small-select', 'aria-label': 'Thema aus dem Pool übernehmen',
        onchange: (e) => {
          const it = items.find((x) => x.id === e.target.value);
          e.target.value = '';
          if (!it) return;
          openAdopt({ title: it.title, details: it.details || '', links: it.links || [] }, {
            slot, onAdopted: (s2) => store.save('plans', { id: pool.id, items: (store.doc.plans[pool.id].items || []).map((x) => (x.id === it.id ? { ...x, status: 'geplant', usedIn: s2.key } : x)) }, { render: true }),
          });
        },
      }, h('option', { value: '' }, 'Thema aus dem Pool …'), items.map((i) => h('option', { value: i.id }, `${poolStatus(i) === 'geplant' ? '◐ ' : ''}${i.title}`))) : null));
  }
  return box;
}

// Heute: kurze Zeile in der Fokuskarte
export function focusPlanLine(slot) {
  const l = store.doc.lessons[slot.key] || {};
  const s = suggestionFor(slot);
  if (!s || l.planOff) return null;
  if (l.planItem === s.item.id) return null;
  return h('div', { class: 'fx-plan small' }, h('span', { class: 'muted' }, '📋 Laut Jahresplan: '), h('b', null, s.item.title),
    l.thema ? null : h('button', { class: 'link-btn small', onclick: () => { adoptItem(slot, s.item, s.plan); toast('Übernommen'); } }, 'übernehmen'));
}
