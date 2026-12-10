// Menüpunkt „Jahresplan“: Fahrplan (rutscht mit), Bildungsplan (Checkliste + Lehrplan-Matrix), Themenpool

import { h, setKids, toast, uid, safeUrl } from '../util.js';
import { store } from '../store.js';
import { parseYmd, fmtDM, DAYS, weekday, todayYmd } from '../dates.js';
import { freeOn } from '../ferien.js';
import { subjectLabel, subjectStyle, klassLabel, klassChip } from './common.js';
import { dialog } from './dialogs.js';
import { readTable, downloadXlsx } from '../tabelle.js';
import { parseFahrplan, parseBildungsplan, bildungSections, parsePool, rowsToText, pid, DIMS } from '../planimport.js';
import { openOneNoteImport } from './onenote.js';
import { openAdopt } from './adopt.js';
import { activePlans, computeLane, deltaText, schoolYear, matchScore, planLabel, poolStatus } from '../jahresplan.js';

const KIND_LABEL = { fahrplan: 'Jahresplan', bildung: 'Bildungsplan', pool: 'Themenpool' };
const dDay = (ymd) => { if (!ymd) return ''; const d = parseYmd(ymd); return `${DAYS[weekday(d) - 1] || ''} ${fmtDM(d)}`.trim(); };
const dShort = (ymd) => (ymd ? fmtDM(parseYmd(ymd)) : '');
const savePlan = (p, opts = { render: true }) => store.save('plans', p, opts);
const planOf = (id) => store.doc.plans[id];
const mem = { layer: 'aktuell', bview: 'liste', showPast: {} };

export function renderJahresplan(root, planId, classId, layer) {
  const plans = activePlans();
  const sel = plans.find((p) => p.id === planId) || plans.find((p) => p.kind === 'fahrplan') || plans[0];
  const head = h('div', { class: 'row gap8 center wrap page-head' },
    h('h1', { class: 'grow' }, 'Jahresplan'),
    h('button', { class: 'btn ghost small', onclick: () => openOneNoteImport() }, '⤓ Vergangene Stunden aus OneNote'),
    h('button', { class: 'btn ghost small', onclick: () => exportAll() }, '⇩ Jahresrückblick (Excel)'),
    h('button', { class: 'btn small', onclick: () => openImport() }, '＋ Plan importieren'));
  if (!plans.length) {
    root.replaceChildren(h('section', { class: 'page jp' }, head, h('div', { class: 'panel stack gap10 jp-empty' },
      h('h2', null, 'Noch kein Plan'),
      h('p', null, 'Füge deinen Jahresplan ein – am besten jede Schulstufe einzeln (DG und INF gemeinsam oder pro Fach). Der Plan legt sich dann auf deine echten Stunden laut Vorlage A/B und rutscht automatisch mit, wenn Stunden ausfallen.'),
      h('ul', { class: 'muted small' },
        h('li', null, 'Jahresplan: Tabelle mit Stunde · Datum · (Fach) · Thema · Hinweis – einfach aus Word/OneNote kopieren und einfügen'),
        h('li', null, 'Bildungsplan: Thema · Planung · Materialien · Lehrplanbezug → Checkliste und Lehrplan-Matrix'),
        h('li', null, 'Themenpool: eine Liste mit • Punkten (z. B. für die Kreativgruppe)')),
      h('div', null, h('button', { class: 'btn', onclick: () => openImport() }, '＋ Plan importieren')))));
    return;
  }
  const groups = ['fahrplan', 'bildung', 'pool'].map((k) => [k, plans.filter((p) => p.kind === k)]).filter(([, l]) => l.length);
  const tabs = h('div', { class: 'jp-tabs' }, groups.map(([k, list]) => h('div', { class: 'jp-tabgroup' },
    h('span', { class: 'jp-tablabel' }, list.length > 1 ? { fahrplan: 'Jahrespläne', bildung: 'Bildungspläne', pool: 'Themenpools' }[k] : KIND_LABEL[k]),
    list.map((p) => h('a', { class: 'jp-tab' + (p.id === sel.id ? ' on' : ''), href: `#/jahresplan/${p.id}` }, p.title || 'ohne Titel',
      (p.classes || []).length ? h('span', { class: 'muted' }, ' ' + p.classes.map(klassLabel).join(', ')) : null)))));
  const cls = (sel.classes || []).includes(classId) ? classId : (sel.classes || [])[0] || '';
  const body = sel.kind === 'fahrplan' ? fahrplanView(sel, cls, layer || 'aktuell')
    : sel.kind === 'bildung' ? bildungView(sel, cls) : poolView(sel);
  root.replaceChildren(h('section', { class: 'page jp' }, head, tabs, body));
}

const rerender = () => store.emit({ local: true });

// ── Kopf eines Plans: Klasse, Titel, Aktionen ──
function planHead(plan, classId, extra) {
  const classes = plan.classes || [];
  return h('div', { class: 'row gap8 center wrap jp-head' },
    classes.length > 1 ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Klasse' },
      classes.map((c) => h('a', { class: 'seg-btn' + (c === classId ? ' on' : ''), href: `#/jahresplan/${plan.id}/${c}` }, klassLabel(c) || '?'))) : classes.length ? klassChip(classes[0], true) : h('span', { class: 'muted small' }, 'keiner Klasse zugeordnet'),
    (plan.subjects || []).map((s) => h('span', { class: 'chip subject', style: subjectStyle(s) }, subjectLabel(s, true))),
    extra,
    h('span', { class: 'grow' }),
    h('button', { class: 'btn ghost small', onclick: () => exportPlan(plan) }, '⇩ Excel'),
    h('button', { class: 'btn ghost small', onclick: () => openPlanSettings(plan) }, 'Einstellungen …'));
}

// ════════════════════ Fahrplan ════════════════════

function fahrplanView(plan, classId, layer) {

  const layers = [['aktuell', 'Aktueller Plan'], ['original', 'Ursprünglich'], ['gehalten', 'Tatsächlich gehalten']];
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Ansicht' }, layers.map(([v, t]) =>
    h('a', { class: 'seg-btn' + (layer === v ? ' on' : ''), href: `#/jahresplan/${plan.id}/${classId}/${v}` }, t)));
  if (!classId) return h('div', { class: 'stack gap12' }, planHead(plan, classId, seg), h('p', { class: 'notice' }, 'Ordne den Plan unter „Einstellungen …“ einer Klasse zu – dann legt er sich auf deine Stunden.'));
  const lanes = (plan.subjects || []).map((s) => computeLane(plan, classId, s));
  const content = layer === 'original' ? originalLayer(plan, lanes) : layer === 'gehalten' ? heldLayer(plan, classId, lanes) : currentLayer(plan, classId, lanes);
  return h('div', { class: 'stack gap12' }, planHead(plan, classId, seg), content);
}

function laneSummary(plan, classId, lane) {
  const pct = lane.total ? Math.round((lane.done / lane.total) * 100) : 0;
  const parts = [
    lane.next ? `als Nächstes Nr. ${lane.next.item.n || '–'} am ${dDay(lane.next.date)}` : lane.done >= lane.total ? 'alles erledigt' : '',
    deltaText(lane.delta),
    lane.pufferLeft ? `${lane.pufferLeft} Puffer übrig` : 'keine Puffer mehr',
    lane.over ? `⚠ ${lane.over} passen nicht mehr bis Schulschluss` : lane.freeEnd ? `${lane.freeEnd === 1 ? '1 Stunde' : lane.freeEnd + ' Stunden'} frei bis Schulschluss` : 'geht sich genau aus',
    lane.abMatters && lane.rows.some((r) => r.guess) ? '? = A/B-Woche noch nicht festgelegt (unter „Vorlage A/B“)' : '',
  ].filter(Boolean);
  return h('div', { class: 'jp-sum' + (lane.over ? ' warn' : '') },
    h('div', { class: 'row gap8 center wrap' },
      h('b', { class: 'subj-dot', style: subjectStyle(lane.subject) }, subjectLabel(lane.subject)),
      h('span', null, `${lane.done} von ${lane.total} gehalten`),
      h('span', { class: 'grow' }),
      h('button', { class: 'link-btn small', onclick: () => openSync(plan, classId, lane) }, 'Stand ändern …')),
    h('div', { class: 'jp-bar' }, h('span', { style: { width: pct + '%' } })),
    h('div', { class: 'muted small' }, parts.join(' · ')));
}

function conflictBanners(plan, classId, lanes) {
  const out = [];
  for (const lane of lanes) for (const c of lane.conflicts) {
    out.push(h('div', { class: 'notice warn small' },
      h('b', null, `📌 ${planLabel(c.item)} (${dDay(c.item.pin)}): `),
      `Bis dahin fehlen ${c.missing === 1 ? '1 Stunde' : c.missing + ' Stunden'} – die Puffer davor sind schon aufgebraucht.`,
      h('div', { class: 'row gap8 wrap mt6' },
        h('button', { class: 'btn ghost small', onclick: () => { savePlan({ id: plan.id, items: plan.items.map((i) => (i.id === c.item.id ? { ...i, pin: '' } : i)) }); toast('📌 gelöst – rutscht jetzt mit'); } }, '📌 lösen (rutscht mit)'),
        h('button', { class: 'btn ghost small', onclick: () => openSkipPicker(plan, classId, lane, c.item) }, 'Etwas davor auslassen …'))));
  }
  // Stunden des Originals, die auf schulfreie Tage fallen
  const freeHits = (plan.original || []).filter((o) => o.orig && freeOn(o.orig) && !(plan.ack || []).includes(o.id));
  if (freeHits.length) out.push(h('details', { class: 'jp-info small' },
    h('summary', null, `ℹ️ ${freeHits.length === 1 ? '1 Stunde' : freeHits.length + ' Stunden'} aus dem Originalplan ${freeHits.length === 1 ? 'lag' : 'lagen'} auf einem schulfreien Tag – rutscht automatisch auf die nächste Stunde.`),
    h('ul', null, freeHits.map((o) => h('li', null, `Nr. ${o.n} „${o.title}“ – ${dDay(o.orig)} (${freeOn(o.orig).label})`))),
    h('button', { class: 'link-btn small', onclick: () => savePlan({ id: plan.id, ack: [...(plan.ack || []), ...freeHits.map((o) => o.id)] }) }, 'ok, ausblenden')));
  return out;
}

const STATUS = {
  gehalten: ['✓', 'gehalten'], vorher: ['✓', 'vor dem Stand'], heute: ['●', 'heute'], geplant: ['○', ''],
  ausgelassen: ['–', 'ausgelassen'], 'puffer-weg': ['⤳', 'Puffer wird zum Aufholen gebraucht'], zuviel: ['!', 'passt nicht mehr ins Schuljahr'],
};

function itemRow(plan, classId, lane, r) {
  const it = r.item;
  const [icon, label] = STATUS[r.status] || ['', ''];
  const moved = r.date && it.orig && r.date !== it.orig && !['gehalten', 'vorher'].includes(r.status);
  const refs = (it.refs || []).map((id) => plan.items.find((x) => x.id === id)).filter(Boolean);
  const tags = [
    it.pin ? h('span', { class: 'jp-tag pin', title: 'fixes Datum' }, `📌 ${dShort(it.pin)}`) : null,
    it.tags?.check ? h('span', { class: 'jp-tag check' }, `Check ${it.tags.check}`) : null,
    it.tags?.schreib ? h('span', { class: 'jp-tag schreib' }, 'Schreibtrainer') : null,
    it.tags?.puffer ? h('span', { class: 'jp-tag puffer' }, 'Puffer') : null,
    (it.links || []).length ? h('span', { class: 'jp-tag', title: it.links.join('\n') }, `🔗 ${it.links.length}`) : null,
  ];
  const dateCell = r.date ? h('div', { class: 'jp-date' },
    r.key ? h('a', { href: `#/stunde/${r.key.split('_')[0]}/${r.key.split('_')[1]}` }, dDay(r.date)) : dDay(r.date),
    r.guess && lane?.abMatters ? h('span', { class: 'muted small', title: 'A/B-Woche noch nicht festgelegt – angenommen' }, ' ?') : null,
    moved ? h('div', { class: 'muted small' }, `urspr. ${dShort(it.orig)}`) : null)
    : h('div', { class: 'jp-date muted small' }, label);
  return h('div', { class: `jp-row s-${r.status}${r.next ? ' next' : ''}${r.late ? ' late' : ''}` },
    h('span', { class: 'jp-ico', title: label || 'geplant' }, icon),
    h('span', { class: 'jp-n' }, it.n ?? ''),
    h('button', { class: 'jp-title', onclick: () => openItem(plan, it, classId) },
      h('span', null, it.title || '(ohne Thema)'), ...tags.filter(Boolean),
      it.hint ? h('span', { class: 'jp-hint' }, it.hint) : null,
      refs.length ? h('span', { class: 'jp-refs' }, refs.map((x) => h('span', { class: 'jp-ref', title: 'verknüpfte Stunde' }, `↔ ${subjectLabel(x.subject)} ${x.n ?? ''} ${x.title.slice(0, 40)}`))) : null,
      r.linked ? h('span', { class: 'jp-linked', title: 'in der Stunde übernommen' }, '✓ verknüpft') : null,
      r.late ? h('span', { class: 'jp-late' }, 'kommt später als 📌') : null),
    dateCell);
}

function currentLayer(plan, classId, lanes) {
  const cols = lanes.map((lane) => {
    const past = lane.rows.filter((r) => ['gehalten', 'vorher', 'ausgelassen'].includes(r.status) && !r.next);
    const rest = lane.rows.filter((r) => !past.includes(r));
    const k = `${plan.id}|${classId}|${lane.subject}`;
    const pastBox = past.length ? h('details', { class: 'jp-past', open: Boolean(mem.showPast[k]) },
      h('summary', null, `✓ ${past.length} schon erledigt / ausgelassen – anzeigen`),
      past.map((r) => itemRow(plan, classId, lane, r))) : null;
    pastBox?.addEventListener('toggle', () => (mem.showPast[k] = pastBox.open));
    const freeNote = lane.free.length ? h('div', { class: 'muted small jp-free' }, `${lane.free.length} freie Stunde(n) vor 📌-Terminen – Platz für Wiederholung oder Puffer.`) : null;
    return h('div', { class: 'jp-lane' },
      laneSummary(plan, classId, lane),
      pastBox,
      rest.map((r) => itemRow(plan, classId, lane, r)),
      freeNote,
      lane.freeEnd > 0 ? h('div', { class: 'jp-row s-frei' }, h('span', { class: 'jp-ico' }, '＋'), h('span', { class: 'jp-n' }), h('span', { class: 'muted' }, `${lane.freeEnd === 1 ? '1 Stunde' : lane.freeEnd + ' Stunden'} bis Schulschluss noch frei`), h('span')) : null,
      h('button', { class: 'link-btn small', onclick: () => openItem(plan, null, classId, lane.subject) }, '＋ Stunde ans Ende anfügen'));
  });
  return h('div', { class: 'stack gap10' },
    ...conflictBanners(plan, classId, lanes),
    h('div', { class: 'jp-lanes' + (lanes.length > 1 ? ' two' : '') }, cols),
    h('p', { class: 'muted small' }, 'So funktioniert’s: Die Themen liegen der Reihe nach auf deinen Stunden laut Vorlage A/B. Fällt eine Stunde aus (Ferien, „Stunde entfällt“), rutscht der Rest nach – zuerst werden Puffer aufgebraucht. 📌 = fixes Datum. In der Woche siehst du auf jeder leeren Kachel das Thema laut Plan und kannst es mit einem Tipp übernehmen.'));
}

function originalLayer(plan, lanes) {
  const rowsById = new Map(lanes.flatMap((l) => l.rows.map((r) => [r.item.id, r])));
  const list = plan.original || [];
  if (!list.length) return h('p', { class: 'muted' }, 'Kein ursprünglicher Plan gespeichert.');
  return h('div', { class: 'stack gap8' },
    h('p', { class: 'muted small' }, `So war der Plan beim Import (${dShort(plan.importedAt?.slice(0, 10))}). Er ändert sich nicht mehr – daneben siehst du, was daraus geworden ist.`),
    h('div', { class: 'table-scroll' }, h('table', { class: 'jp-table' },
      h('thead', null, h('tr', null, ['Nr.', 'Datum', 'Fach', 'Thema (ursprünglich)', 'jetzt'].map((t) => h('th', null, t)))),
      h('tbody', null, list.map((o) => {
        const r = rowsById.get(o.id);
        const now = !r ? 'gelöscht' : r.status === 'gehalten' ? `✓ gehalten ${dShort(r.date)}` : r.status === 'vorher' ? '✓ erledigt' : r.status === 'ausgelassen' ? 'ausgelassen' : r.status === 'puffer-weg' ? 'Puffer aufgebraucht' : r.status === 'zuviel' ? '⚠ passt nicht mehr' : `geplant ${dShort(r.date)}`;
        const changed = r && r.item.title !== o.title;
        return h('tr', { class: r ? 's-' + r.status : 's-weg' },
          h('td', null, o.n ?? ''), h('td', { class: 'nowrap' }, dDay(o.orig)), h('td', null, subjectLabel(o.subject)),
          h('td', null, o.title, changed ? h('div', { class: 'muted small' }, `jetzt: ${r.item.title}`) : null),
          h('td', { class: 'nowrap' }, now));
      })))));
}

function heldLayer(plan, classId, lanes) {
  const entries = [];
  for (const lane of lanes) {
    const byKey = new Map(lane.rows.filter((r) => r.key).map((r) => [r.key, r]));
    for (const s of lane.held) {
      const r = byKey.get(s.key);
      const l = s.lesson || {};
      entries.push({ s, subject: lane.subject, what: s.entfaellt ? 'entfallen' : s.off ? 'außerplanmäßig' : r ? (r.linked ? 'nach Plan ✓' : 'nach Plan (angenommen)') : 'frei', thema: l.thema || r?.item.title || '', item: r?.item, refl: l.nachher || l.refl?.aendern || '' });
    }
  }
  entries.sort((a, b) => a.s.key.localeCompare(b.s.key, 'de', { numeric: true }));
  if (!entries.length) return h('p', { class: 'muted' }, 'Noch keine Stunden vorbei (seit Planbeginn bzw. seit dem gesetzten Stand).');
  return h('div', { class: 'stack gap8' },
    h('p', { class: 'muted small' }, 'Füllt sich von selbst aus deiner Woche. „angenommen“ = du hast das Thema nicht eigens übernommen, die Stunde hat aber stattgefunden. Am Schulschluss wird das als Jahresrückblick exportiert.'),
    h('div', { class: 'table-scroll' }, h('table', { class: 'jp-table' },
      h('thead', null, h('tr', null, ['Datum', 'Fach', 'Thema', 'laut Plan', 'Notiz danach'].map((t) => h('th', null, t)))),
      h('tbody', null, entries.map((e) => h('tr', { class: 'h-' + e.what.split(' ')[0] },
        h('td', { class: 'nowrap' }, h('a', { href: `#/stunde/${e.s.date}/${e.s.period}` }, dDay(e.s.date))),
        h('td', null, subjectLabel(e.subject)),
        h('td', null, e.thema || '–', e.item && e.thema && e.thema !== e.item.title ? h('div', { class: 'muted small' }, `Plan: ${e.item.title}`) : null),
        h('td', { class: 'nowrap small' }, e.what),
        h('td', { class: 'small' }, e.refl)))))));
}

// ── Punkt bearbeiten ──
function openItem(plan, item, classId, subject) {
  const isNew = !item;
  const it = item ? structuredClone(item) : { id: pid('i'), subject: subject || plan.subjects?.[0], title: '', details: '', hint: '', links: [], tags: {}, pin: '' };
  const skipped = (plan.skips?.[classId] || []).includes(it.id);
  const field = (label, el) => h('label', { class: 'field' }, label, el);
  const dlg = dialog(isNew ? 'Stunde anfügen' : `Nr. ${it.n ?? ''} bearbeiten`,
    field('Thema', h('input', { value: it.title, required: true, oninput: (e) => (it.title = e.target.value) })),
    (plan.subjects || []).length > 1 ? field('Fach', h('select', { onchange: (e) => (it.subject = e.target.value) }, plan.subjects.map((s) => h('option', { value: s, selected: s === it.subject }, subjectLabel(s, true))))) : null,
    field('Ablauf / Details (wird beim Übernehmen in die Notizen der Stunde kopiert)', h('textarea', { rows: 4, value: it.details || '', oninput: (e) => (it.details = e.target.value) })),
    field('Hinweis / Verknüpfung', h('input', { value: it.hint || '', oninput: (e) => (it.hint = e.target.value) })),
    field('Links (einer pro Zeile)', h('textarea', { rows: 2, value: (it.links || []).join('\n'), oninput: (e) => (it.links = e.target.value.split(/\s+/).map((x) => safeUrl(x)).filter(Boolean)) })),
    h('div', { class: 'row gap12 wrap' },
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: Boolean(it.tags?.puffer), onchange: (e) => (it.tags = { ...it.tags, puffer: e.target.checked }) }), 'Puffer'),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: Boolean(it.tags?.schreib), onchange: (e) => (it.tags = { ...it.tags, schreib: e.target.checked }) }), 'Schreibtrainer'),
      h('label', { class: 'row gap6 center small' }, 'Check Nr.', h('input', { type: 'number', min: '0', class: 'num-sm', value: it.tags?.check || '', oninput: (e) => (it.tags = { ...it.tags, check: Number(e.target.value) || 0 }) }))),
    field('📌 fixes Datum (optional – z. B. Safer Internet Day, Muttertag)', h('input', { type: 'date', value: it.pin || '', onchange: (e) => (it.pin = e.target.value) })),
    !isNew && classId ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: skipped, onchange: (e) => (it._skip = e.target.checked) }), `in ${klassLabel(classId)} auslassen (rutscht nicht mit)`) : null,
    h('div', { class: 'row gap8 wrap end' },
      !isNew ? h('button', { class: 'btn ghost danger', value: 'del', formnovalidate: true, onclick: () => { if (confirm('Diese Stunde aus dem Plan löschen?')) savePlan({ id: plan.id, items: plan.items.filter((x) => x.id !== it.id) }); } }, 'Löschen') : null,
      !isNew ? h('button', { class: 'btn ghost', value: 'up', formnovalidate: true, onclick: () => moveItem(plan, it.id, -1) }, '↑') : null,
      !isNew ? h('button', { class: 'btn ghost', value: 'down', formnovalidate: true, onclick: () => moveItem(plan, it.id, 1) }, '↓') : null,
      !isNew ? h('button', { class: 'btn ghost', value: 'ins', formnovalidate: true, onclick: () => { mem.insertAfter = it.id; setTimeout(() => openItem(planOf(plan.id), null, classId, it.subject), 0); } }, '＋ danach einfügen') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: (e) => {
          if (!it.title.trim()) { e.preventDefault(); return; }
          const { _skip, ...clean } = it;
          clean.title = clean.title.trim();
          let items = [...(plan.items || [])];
          if (isNew) {
            const after = mem.insertAfter ? items.findIndex((x) => x.id === mem.insertAfter) : -1;
            mem.insertAfter = null;
            if (after >= 0) items.splice(after + 1, 0, clean); else items.push(clean);
          } else items = items.map((x) => (x.id === it.id ? clean : x));
          const patch = { id: plan.id, items: renumber(items) };
          if (_skip !== undefined && classId) {
            const cur = new Set(plan.skips?.[classId] || []);
            if (_skip) cur.add(it.id); else cur.delete(it.id);
            patch.skips = { ...(plan.skips || {}), [classId]: [...cur] };
          }
          savePlan(patch);
        },
      }, 'Speichern')));
  dlg.classList.add('wide');
}

// Nummern pro Plan durchgehend (wie im Original: 1, 2, 3 … über beide Fächer)
const renumber = (items) => { let n = 0; return items.map((i) => ({ ...i, n: ++n })); };

function moveItem(plan, id, dir) {
  const items = [...plan.items];
  const i = items.findIndex((x) => x.id === id);
  // innerhalb desselben Fachs tauschen
  let j = i + dir;
  while (j >= 0 && j < items.length && items[j].subject !== items[i].subject) j += dir;
  if (j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  savePlan({ id: plan.id, items: renumber(items) });
}

// ── Stand setzen: „Ich bin gerade bei Nr. …“ ──
function openSync(plan, classId, lane) {
  const items = plan.items.filter((i) => i.subject === lane.subject);
  const cur = plan.sync?.[classId]?.[lane.subject];
  let pick = cur?.item || lane.next?.item.id || items[0]?.id;
  dialog(`Stand ${klassLabel(classId)} · ${subjectLabel(lane.subject, true)}`,
    h('p', { class: 'muted small' }, 'Welches Thema kommt als Nächstes dran? Alles davor gilt als erledigt, der Rest legt sich ab heute auf deine Stunden.'),
    h('label', { class: 'field' }, 'Als Nächstes dran', h('select', { onchange: (e) => (pick = e.target.value) },
      items.map((i) => h('option', { value: i.id, selected: i.id === pick }, planLabel(i).slice(0, 90))))),
    h('div', { class: 'row gap8 end wrap' },
      cur ? h('button', { class: 'btn ghost', value: 'reset', formnovalidate: true, onclick: () => { const s = structuredClone(plan.sync || {}); delete s[classId]?.[lane.subject]; savePlan({ id: plan.id, sync: s }); } }, 'Stand löschen (ab Planbeginn rechnen)') : null,
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', { class: 'btn', value: 'ok', onclick: () => savePlan({ id: plan.id, sync: { ...(plan.sync || {}), [classId]: { ...(plan.sync?.[classId] || {}), [lane.subject]: { item: pick, date: todayYmd() } } } }) }, 'Übernehmen')));
}

function openSkipPicker(plan, classId, lane, pinItem) {
  const idx = lane.rows.findIndex((r) => r.item.id === pinItem.id);
  const cands = lane.rows.slice(0, idx).filter((r) => ['geplant', 'heute'].includes(r.status)).map((r) => r.item);
  const chosen = new Set();
  dialog(`Vor „${pinItem.title}“ auslassen`,
    h('p', { class: 'muted small' }, 'Was davor kann in dieser Klasse wegfallen?'),
    h('div', { class: 'stack gap4 jp-pick' }, cands.map((i) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? chosen.add(i.id) : chosen.delete(i.id)) }), planLabel(i)))),
    h('div', { class: 'row gap8 end' },
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', { class: 'btn', value: 'ok', onclick: () => savePlan({ id: plan.id, skips: { ...(plan.skips || {}), [classId]: [...new Set([...(plan.skips?.[classId] || []), ...chosen])] } }) }, 'Auslassen')));
}

// ── Plan-Einstellungen: Titel, Klassen, Fächer, Einheit, archivieren ──
function openPlanSettings(plan) {
  const st = { title: plan.title || '', classes: new Set(plan.classes || []), unit: plan.unit || 'tile', start: plan.start || '', stufe: plan.stufe || '', goalDate: plan.goalDate || '' };
  const dlg = dialog(`${KIND_LABEL[plan.kind]}: Einstellungen`,
    h('label', { class: 'field' }, 'Titel', h('input', { value: st.title, oninput: (e) => (st.title = e.target.value) })),
    h('div', { class: 'field' }, 'Gilt für Klasse(n)', classPicker(st.classes)),
    plan.kind === 'fahrplan' ? h('div', { class: 'field' }, 'Doppelstunde zählt als',
      h('div', { class: 'row gap12' }, [['tile', '1 Thema'], ['period', '2 Themen']].map(([v, t]) => h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'unit', checked: st.unit === v, onchange: () => (st.unit = v) }), t)))) : null,
    plan.kind === 'fahrplan' ? h('label', { class: 'field' }, 'Planbeginn (ab hier werden Stunden gezählt)', h('input', { type: 'date', value: st.start, onchange: (e) => (st.start = e.target.value) })) : null,
    h('div', { class: 'row gap8 wrap end' },
      h('button', { class: 'btn ghost danger', value: 'del', formnovalidate: true, onclick: () => { if (confirm(`„${plan.title}“ löschen? (Stunden in der Woche bleiben, wie sie sind.)`)) { savePlan({ id: plan.id, deleted: true }); location.hash = '#/jahresplan'; } } }, 'Plan löschen'),
      h('button', { class: 'btn ghost', value: 'arch', formnovalidate: true, onclick: () => { savePlan({ id: plan.id, archived: true }); toast('Archiviert – bleibt im Export erhalten'); location.hash = '#/jahresplan'; } }, 'Archivieren'),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', { class: 'btn', value: 'ok', onclick: () => savePlan({ id: plan.id, title: st.title.trim() || plan.title, classes: [...st.classes], unit: st.unit, start: st.start }) }, 'Speichern')));
  dlg.classList.add('wide');
}

function classPicker(set) {
  return h('div', { class: 'row gap6 wrap' }, store.classList().map((c) => h('label', { class: 'chk chip-chk' },
    h('input', { type: 'checkbox', checked: set.has(c.id), onchange: (e) => (e.target.checked ? set.add(c.id) : set.delete(c.id)) }), c.name)));
}

// ════════════════════ Bildungsplan ════════════════════

// Ist ein Punkt in der Klasse erledigt? Manuell gesetzt oder vermutlich im Jahresplan gehalten
function bulletState(plan, classId, b, heldItems) {
  const manual = plan.checks?.[classId]?.[b.id];
  if (manual === true || manual === false) return { done: manual, manual: true };
  let best = null;
  for (const it of heldItems) { const sc = matchScore(b.text, it.title); if (sc >= 0.5 && (!best || sc > best.sc)) best = { sc, it }; }
  return best ? { done: true, auto: best.it } : { done: false };
}

function heldItemsFor(plan, classId) {
  const out = [];
  const subj = plan.subjects?.[0];
  for (const fp of activePlans(store.doc, 'fahrplan').filter((p) => (p.classes || []).includes(classId))) {
    for (const s of fp.subjects || []) {
      if (subj && s !== subj) continue;
      const lane = computeLane(fp, classId, s);
      for (const r of lane.rows) if (r.status === 'gehalten' || r.status === 'vorher') out.push({ ...r.item, heldAt: r.date });
    }
  }
  return out;
}

function bildungView(plan, classId) {
  const held = classId ? heldItemsFor(plan, classId) : [];
  const view = mem.bview;
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Ansicht' },
    [['liste', 'Checkliste'], ['matrix', 'Lehrplan-Matrix']].map(([v, t]) => h('button', { class: 'seg-btn' + (view === v ? ' on' : ''), onclick: () => { mem.bview = v; rerender(); } }, t)));
  const topics = plan.topics || [];
  const prog = (t) => { const st = t.bullets.map((b) => bulletState(plan, classId, b, held)); return { done: st.filter((x) => x.done).length, total: st.length, st }; };
  let body;
  if (view === 'matrix') body = matrix(plan, topics, prog);
  else body = h('div', { class: 'bp-grid' }, topics.map((t) => {
    const p = prog(t);
    return h('section', { class: 'bp-topic' + (p.total && p.done === p.total ? ' complete' : '') },
      h('div', { class: 'row gap8 center' }, h('h3', { class: 'grow' }, t.title), h('span', { class: 'muted small' }, p.total ? `${p.done}/${p.total}` : '')),
      p.total ? h('div', { class: 'jp-bar sm' }, h('span', { style: { width: Math.round((p.done / p.total) * 100) + '%' } })) : null,
      t.bullets.map((b, i) => {
        const s = p.st[i];
        return h('div', { class: 'bp-bullet' + (s.auto ? ' auto' : '') },
          h('label', { class: 'chk' }, h('input', {
            type: 'checkbox', checked: s.done, disabled: !classId,
            onchange: (e) => savePlan({ id: plan.id, checks: { ...(plan.checks || {}), [classId]: { ...(plan.checks?.[classId] || {}), [b.id]: e.target.checked } } }),
          }), h('span', null, b.text)),
          s.auto ? h('span', { class: 'bp-auto', title: 'aus dem Jahresplan erkannt – Haken entfernen, falls es nicht stimmt' }, `≈ ${s.auto.n ?? ''} ${s.auto.title.slice(0, 40)}${s.auto.heldAt ? ' · ' + dShort(s.auto.heldAt) : ''}`) : null,
          b.note ? h('div', { class: 'muted small bp-note' }, b.note) : null);
      }),
      t.material ? h('div', { class: 'small' }, h('b', null, 'Material: '), t.material) : null,
      t.links.length ? h('div', { class: 'bp-links small' }, t.links.map((u) => { const s = safeUrl(u); return s ? h('a', { href: s, target: '_blank', rel: 'noopener' }, u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)) : null; })) : null,
      t.codes.length ? h('div', { class: 'bp-codes' }, t.codes.map((c) => h('span', { class: 'jp-tag' }, `${c.code}${c.dim ? ' ' + c.dim : ''}`))) : null);
  }));
  return h('div', { class: 'stack gap12' }, planHead(plan, classId, seg),
    !classId ? h('p', { class: 'notice small' }, 'Ordne den Bildungsplan unter „Einstellungen …“ einer Klasse zu, dann kannst du abhaken.') : h('p', { class: 'muted small' }, '≈ = vermutlich schon im Jahresplan gehalten (automatisch erkannt). Haken entfernen, wenn es nicht stimmt.'),
    body);
}

function matrix(plan, topics, prog) {
  const codes = [...new Set(topics.flatMap((t) => t.codes.map((c) => c.code)))].sort();
  if (!codes.length) return h('p', { class: 'muted' }, 'Dieser Bildungsplan enthält keine Lehrplan-Codes (z. B. 1.1 Orientierung). Du kannst sie beim Import in der Spalte „Lehrplanbezug“ mitliefern.');
  const pct = new Map(topics.map((t) => { const p = prog(t); return [t.id, p.total ? p.done / p.total : 0]; }));
  return h('div', { class: 'table-scroll' }, h('table', { class: 'bp-matrix' },
    h('thead', null, h('tr', null, h('th', null, 'Lehrplan'), DIMS.map((d) => h('th', null, d)))),
    h('tbody', null, codes.map((code) => h('tr', null,
      h('th', { scope: 'row' }, h('b', null, code), plan.codeTitles?.[code] ? h('div', { class: 'muted small' }, plan.codeTitles[code]) : null),
      DIMS.map((dim) => {
        const ts = topics.filter((t) => t.codes.some((c) => c.code === code && (c.dim === dim || (!c.dim && false))));
        return h('td', { class: ts.length ? '' : 'empty' }, ts.map((t) => h('span', { class: 'bp-chip', style: { '--p': String(pct.get(t.id)) }, title: `${Math.round(pct.get(t.id) * 100)} % erledigt` }, t.title)));
      }))))),
  h('p', { class: 'muted small' }, 'Je kräftiger die Farbe, desto mehr ist in dieser Klasse schon erledigt. Leere Felder = dazu ist im Bildungsplan noch nichts vorgesehen.'));
}

// ════════════════════ Themenpool ════════════════════

const POOL_COLS = [['idee', 'Ideen'], ['geplant', 'Geplant'], ['gemacht', 'Gemacht']];


function poolView(plan) {
  const items = plan.items || [];
  const set = (id, patch) => savePlan({ id: plan.id, items: items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const goal = h('div', { class: 'pool-goal' },
    h('span', { class: 'pool-goal-ico' }, '🎯'),
    h('div', { class: 'grow stack gap4' },
      h('input', { class: 'pool-goal-in', value: plan.goal || '', placeholder: 'Ziel, z. B. Station für den Tag der offenen Tür', 'aria-label': 'Ziel', onchange: (e) => savePlan({ id: plan.id, goal: e.target.value }) }),
      h('label', { class: 'row gap6 center small muted' }, 'bis', h('input', { type: 'date', value: plan.goalDate || '', onchange: (e) => savePlan({ id: plan.id, goalDate: e.target.value }) }),
        plan.goalDate ? h('span', null, ` · noch ${Math.max(0, Math.round((parseYmd(plan.goalDate) - parseYmd(todayYmd())) / (7 * 864e5)))} Wochen`) : null)));
  const card = (it) => {
    const st = poolStatus(it);
    const used = it.usedIn ? it.usedIn.split('_')[0] : '';
    return h('div', { class: 'pool-card' },
      h('button', { class: 'pool-title', onclick: () => openPoolItem(plan, it) }, it.title),
      it.details ? h('div', { class: 'small muted pool-det' }, it.details) : null,
      it.feedback ? h('div', { class: 'small pool-fb' }, '💬 ', it.feedback) : null,
      used ? h('a', { class: 'small', href: `#/stunde/${used}/${it.usedIn.split('_')[1]}` }, `📅 ${dDay(used)}`) : null,
      h('div', { class: 'row gap4 wrap pool-acts' },
        st !== 'gemacht' ? h('button', { class: 'link-btn small', onclick: () => openAdopt({ title: it.title, details: it.details || '', links: it.links || [] }, {
          classes: plan.classes, onAdopted: (s2) => set(it.id, { status: 'geplant', usedIn: s2.key }),
        }) }, '📅 Einplanen …') : null,
        POOL_COLS.filter(([v]) => v !== st).map(([v, t]) => h('button', { class: 'link-btn small', onclick: () => set(it.id, { status: v, ...(v === 'idee' ? { usedIn: '' } : {}) }) }, `→ ${t}`)),
        st === 'gemacht' && !it.feedback ? h('button', { class: 'link-btn small', onclick: () => openPoolItem(plan, it, true) }, '💬 Rückmeldung') : null));
  };
  return h('div', { class: 'stack gap12' }, planHead(plan, (plan.classes || [])[0], null), goal,
    h('div', { class: 'pool-cols' }, POOL_COLS.map(([v, t]) => {
      const list = items.filter((x) => poolStatus(x) === v);
      return h('section', { class: 'pool-col c-' + v },
        h('div', { class: 'row gap8 center' }, h('h3', { class: 'grow' }, t), h('span', { class: 'muted small' }, String(list.length))),
        list.map(card),
        v === 'idee' ? h('button', { class: 'link-btn small', onclick: () => openPoolItem(plan, null) }, '＋ Idee') : null);
    })),
    h('p', { class: 'muted small' }, '„📅 Einplanen …“ (oder in der Stunde „Thema aus dem Pool …“) fragt dich, in welche Stunde und wohin: als Thema, an die Kurznotiz, an die Notizen oder als Ablauf-Zeile. Ein bestehendes Thema wird nur ersetzt, wenn du das ausdrücklich wählst. Danach wandert die Idee auf „Geplant“ und nach der Stunde auf „Gemacht“.'));
}

function openPoolItem(plan, item, focusFb = false) {
  const it = item ? { ...item } : { id: pid('p'), title: '', details: '', feedback: '', status: 'idee', links: [] };
  const fb = h('textarea', { rows: 2, value: it.feedback || '', placeholder: 'Was hat gefallen, was nicht?', oninput: (e) => (it.feedback = e.target.value) });
  dialog(item ? 'Thema bearbeiten' : 'Neue Idee',
    h('label', { class: 'field' }, 'Thema', h('input', { value: it.title, required: true, oninput: (e) => (it.title = e.target.value) })),
    h('label', { class: 'field' }, 'Details', h('textarea', { rows: 3, value: it.details || '', oninput: (e) => (it.details = e.target.value) })),
    h('label', { class: 'field' }, 'Rückmeldung', fb),
    h('div', { class: 'row gap8 end wrap' },
      item ? h('button', { class: 'btn ghost danger', value: 'del', formnovalidate: true, onclick: () => savePlan({ id: plan.id, items: plan.items.filter((x) => x.id !== it.id) }) }, 'Löschen') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', { class: 'btn', value: 'ok', onclick: (e) => { if (!it.title.trim()) { e.preventDefault(); return; } savePlan({ id: plan.id, items: item ? plan.items.map((x) => (x.id === it.id ? it : x)) : [...(plan.items || []), it] }); } }, 'Speichern')));
  if (focusFb) setTimeout(() => fb.focus(), 50);
}

// ════════════════════ Import ════════════════════

export function openImport(preset = {}) {
  const st = { kind: preset.kind || 'fahrplan', text: '', title: '', classes: new Set(preset.classes || []), subjectSel: {}, onlySubj: new Set(), unit: 'tile', section: 0, defSubject: '', replace: true };
  const subjects = store.subjectList();
  const preview = h('div', { class: 'stack gap8 imp-preview' });
  const ta = h('textarea', { rows: 9, class: 'imp-text', placeholder: 'Hier die Tabelle einfügen (aus Word, OneNote, Excel …) – mit allen Zeilen, auch Ferien. Die werden automatisch übersprungen.', oninput: (e) => { st.text = e.target.value; draw(); } });
  const file = h('input', {
    type: 'file', accept: '.txt,.csv,.tsv,.xlsx', class: 'sr', id: 'imp-file', onchange: async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        st.text = /\.(txt|tsv)$/i.test(f.name) ? await f.text() : rowsToText(await readTable(f));
        ta.value = st.text;
        if (!st.title) { st.title = f.name.replace(/\.[^.]+$/, '').replace(/^\d+\s*-\s*/, ''); titleIn.value = st.title; }
        draw();
      } catch (err) { toast('Datei konnte nicht gelesen werden'); }
    },
  });
  const titleIn = h('input', { placeholder: 'z. B. 1. Klassen DG + INF', oninput: (e) => (st.title = e.target.value) });
  const kindSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Art' }, Object.entries(KIND_LABEL).map(([k, t]) => h('button', {
    type: 'button', class: 'seg-btn' + (st.kind === k ? ' on' : ''), onclick: (e) => { st.kind = k; [...kindSeg.children].forEach((x) => x.classList.toggle('on', x === e.currentTarget)); draw(); },
  }, t)));
  let parsed = null;
  const draw = () => {
    parsed = null;
    if (!st.text.trim()) { setKids(preview, h('p', { class: 'muted small' }, hintFor(st.kind))); return; }
    if (st.kind === 'fahrplan') drawFahrplan();
    else if (st.kind === 'bildung') drawBildung();
    else drawPool();
  };
  const drawFahrplan = () => {
    const r = parseFahrplan(st.text, { subjects });
    const raws = r.subjectsRaw;
    for (const raw of raws) if (!(raw in st.subjectSel)) st.subjectSel[raw] = subjects.find((s) => [s.short, s.name, s.id].some((n) => String(n || '').toLowerCase() === raw.toLowerCase()))?.id || '';
    if (!st.onlySubj.size) raws.forEach((x) => st.onlySubj.add(x));
    const subjOf = (row) => (row.subjectRaw ? st.subjectSel[row.subjectRaw] : st.defSubject);
    const rows = r.rows.filter((x) => !x.subjectRaw || st.onlySubj.has(x.subjectRaw));
    const free = rows.filter((x) => x.date && freeOn(x.date));
    const byS = {};
    rows.forEach((x) => (byS[subjOf(x) || '?'] = (byS[subjOf(x) || '?'] || 0) + 1));
    parsed = { kind: 'fahrplan', rows, subjOf };
    const existing = clashes([...new Set(rows.map(subjOf).filter(Boolean))]);
    setKids(preview,
      h('div', { class: 'imp-stats' },
        h('b', null, `${rows.length} Stunden erkannt`),
        Object.entries(byS).map(([s, n]) => h('span', { class: 'chip' }, `${s === '?' ? 'ohne Fach' : subjectLabel(s)} ${n}`)),
        r.skipped.length ? h('span', { class: 'muted small' }, `· ${r.skipped.length} Ferien-/Feiertagszeilen übersprungen`) : null,
        rows.some((x) => x.tags.puffer) ? h('span', { class: 'muted small' }, `· ${rows.filter((x) => x.tags.puffer).length} Puffer`) : null,
        rows.some((x) => x.tags.check) ? h('span', { class: 'muted small' }, `· ${rows.filter((x) => x.tags.check).length} Checks`) : null,
        rows.some((x) => x.tags.schreib) ? h('span', { class: 'muted small' }, `· ${rows.filter((x) => x.tags.schreib).length}× Schreibtrainer`) : null,
        rows.some((x) => x.links.length) ? h('span', { class: 'muted small' }, `· ${rows.reduce((a, x) => a + x.links.length, 0)} Links → Links & Anhänge`) : null),
      raws.length ? h('div', { class: 'stack gap6' }, h('span', { class: 'label' }, 'Fächer im Plan'),
        raws.map((raw) => h('div', { class: 'row gap8 center wrap' },
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.onlySubj.has(raw), onchange: (e) => { if (e.target.checked) st.onlySubj.add(raw); else st.onlySubj.delete(raw); if (!st.onlySubj.size) st.onlySubj.add(raw); draw(); } }), `„${raw}“ importieren als`),
          subjSelect(st.subjectSel[raw], (v) => { st.subjectSel[raw] = v; draw(); }))),
        raws.length > 1 ? h('p', { class: 'muted small' }, 'Tipp: Häkchen weg = nur ein Fach importieren (z. B. INF jetzt, DG später als eigenen Plan).') : null)
        : h('div', { class: 'row gap8 center wrap' }, h('span', { class: 'label' }, 'Fach (keine Fach-Spalte gefunden)'), subjSelect(st.defSubject, (v) => { st.defSubject = v; draw(); })),
      free.length ? h('div', { class: 'notice small' }, `⚠ ${free.length === 1 ? '1 Stunde liegt' : free.length + ' Stunden liegen'} auf einem schulfreien Tag: `,
        free.map((x) => `${dShort(x.date)} ${x.title.slice(0, 40)} (${freeOn(x.date).label})`).join(' · '), ' – kein Problem, sie rutschen automatisch auf die nächste Stunde.') : null,
      existing.length ? h('label', { class: 'notice small chk' }, h('input', { type: 'checkbox', checked: st.replace, onchange: (e) => (st.replace = e.target.checked) }),
        `Für ${existing.map((x) => x.text).join(', ')} gibt es schon einen Plan – den alten archivieren (bleibt im Export).`) : null,
      h('div', { class: 'table-scroll' }, h('table', { class: 'jp-table imp-table' },
        h('thead', null, h('tr', null, ['Nr.', 'Datum', 'Fach', 'Thema', 'Hinweis'].map((t) => h('th', null, t)))),
        h('tbody', null, rows.slice(0, 8).map((x) => h('tr', null, h('td', null, x.n), h('td', { class: 'nowrap' }, dShort(x.date)), h('td', null, subjectLabel(subjOf(x)) || '?'),
          h('td', null, x.title, x.tags.check ? h('span', { class: 'jp-tag check' }, `Check ${x.tags.check}`) : null, x.tags.puffer ? h('span', { class: 'jp-tag puffer' }, 'Puffer') : null, x.tags.schreib ? h('span', { class: 'jp-tag schreib' }, 'Schreibtrainer') : null),
          h('td', { class: 'small muted' }, x.hint.slice(0, 60))))),
        rows.length > 8 ? h('tfoot', null, h('tr', null, h('td', { colspan: '5', class: 'muted small' }, `… und ${rows.length - 8} weitere`))) : null)),
      h('div', { class: 'row gap12 wrap' }, h('span', { class: 'label' }, 'Doppelstunde zählt als'),
        [['tile', '1 Thema'], ['period', '2 Themen']].map(([v, t]) => h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'imp-unit', checked: st.unit === v, onchange: () => (st.unit = v) }), t))));
  };
  const drawBildung = () => {
    const secs = bildungSections(st.text);
    const text = secs.length > 1 ? secs[Math.min(st.section, secs.length - 1)].text : st.text;
    const r = parseBildungsplan(text);
    parsed = { kind: 'bildung', ...r, name: secs[st.section]?.name || '' };
    if (!st.defSubject) st.defSubject = guessSubject(parsed.name) || '';
    if (!titleIn.value && parsed.name) { st.title = `Bildungsplan ${parsed.name}`.replace(/Bildungsplan Bildungsplan/, 'Bildungsplan'); titleIn.value = st.title; }
    setKids(preview,
      secs.length > 1 ? h('label', { class: 'field' }, `${secs.length} Abschnitte gefunden – welcher?`, h('select', { onchange: (e) => { st.section = Number(e.target.value); titleIn.value = ''; st.title = ''; st.defSubject = ''; draw(); } },
        secs.map((s, i) => h('option', { value: i, selected: i === st.section }, s.name)))) : null,
      h('div', { class: 'row gap8 center wrap' }, h('span', { class: 'label' }, 'Fach'), subjSelect(st.defSubject, (v) => (st.defSubject = v))),
      h('div', { class: 'imp-stats' }, h('b', null, `${r.topics.length} Themen · ${r.topics.reduce((a, t) => a + t.bullets.length, 0)} Punkte zum Abhaken`),
        h('span', { class: 'muted small' }, `· Lehrplanbezug bei ${r.topics.filter((t) => t.codes.length).length} Themen`)),
      h('div', { class: 'imp-topics' }, r.topics.map((t) => h('div', { class: 'small' }, h('b', null, t.title), ': ', t.bullets.map((b) => b.text).join(' · ').slice(0, 140)))));
  };
  const drawPool = () => {
    const r = parsePool(st.text);
    parsed = { kind: 'pool', ...r };
    setKids(preview,
      h('div', { class: 'imp-stats' }, h('b', null, `${r.items.length} Themen`), r.items.filter((x) => x.status === 'gemacht').length ? h('span', { class: 'muted small' }, `· ${r.items.filter((x) => x.status === 'gemacht').length} mit Rückmeldung (→ Gemacht)`) : null),
      r.goal ? h('div', { class: 'small' }, '🎯 Ziel erkannt: ', h('b', null, r.goal)) : null,
      h('div', { class: 'imp-topics' }, r.items.map((x) => h('div', { class: 'small' }, h('b', null, x.title), x.feedback ? ` – 💬 ${x.feedback}` : '', x.details ? h('span', { class: 'muted' }, ` · ${x.details.replace(/\n/g, ' · ')}`) : null))));
  };
  const subjSelect = (val, on) => h('select', { class: 'small-select', onchange: (e) => on(e.target.value) },
    h('option', { value: '' }, '– Fach wählen –'), subjects.map((s) => h('option', { value: s.id, selected: s.id === val }, s.name)));
  const clashes = (subs) => {
    const out = [];
    for (const p of activePlans(store.doc, 'fahrplan')) for (const c of p.classes || []) if (st.classes.has(c)) for (const s of p.subjects || []) if (subs.includes(s)) out.push({ plan: p, text: `${klassLabel(c)} ${subjectLabel(s)}` });
    return out;
  };
  const guessSubject = (name) => {
    const n = (name || '').toLowerCase();
    return subjects.find((s) => [s.short, s.name].filter(Boolean).some((x) => new RegExp(`\\b${String(x).toLowerCase()}\\b`).test(n)))?.id || '';
  };
  const dlg = dialog('Plan importieren',
    kindSeg,
    h('label', { class: 'field' }, 'Titel', titleIn),
    h('div', { class: 'field' }, 'Für welche Klasse(n)?', classPicker(st.classes)),
    h('div', { class: 'field' }, h('div', { class: 'row gap8 center' }, h('span', { class: 'grow' }, 'Inhalt'), h('label', { class: 'btn ghost small', for: 'imp-file' }, 'Datei wählen …'), file), ta),
    preview,
    h('div', { class: 'row gap8 end wrap' },
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: (e) => {
          if (!parsed) { e.preventDefault(); toast('Bitte zuerst den Plan einfügen'); return; }
          const id = doImport(parsed, st, subjects);
          if (!id) { e.preventDefault(); return; }
          setTimeout(() => { location.hash = `#/jahresplan/${id}`; }, 0);
        },
      }, 'Importieren')));
  dlg.classList.add('wide');
  draw();
}

const hintFor = (kind) => ({
  fahrplan: 'Spalten: Stunde · Datum · Fach (optional) · Thema · Hinweis. [Check 3], [Schreibtrainer] und „Puffer“ werden erkannt, Links wandern zu „Links & Anhänge“, Verweise wie „vom 8.3.“ werden zu Verknüpfungen.',
  bildung: 'Spalten: Thema · Planung (• Punkte) · Materialien · Lehrplanbezug (z. B. 1.2. • Orientierung). Mehrere Abschnitte (z. B. 1. DG und 1. INF) → du wählst einen aus.',
  pool: 'Eine Liste mit • Punkten. Eingerückte Punkte werden zu Details bzw. Rückmeldungen („hat gefallen“, „fad“ …). Eine Zeile mit „!“ am Ende wird zum 🎯 Ziel.',
}[kind]);

function doImport(parsed, st, subjects) {
  const classes = [...st.classes];
  const subjAuto = parsed.kind === 'fahrplan' ? [...new Set(parsed.rows.map(parsed.subjOf).filter(Boolean))] : st.defSubject ? [st.defSubject] : [];
  const title = (st.title || '').trim() || [KIND_LABEL[parsed.kind], classes.map(klassLabel).join('/'), subjAuto.map((x) => subjectLabel(x)).join(' + ')].filter(Boolean).join(' ');
  const base = { id: uid(), kind: parsed.kind, title, classes, importedAt: new Date().toISOString(), deleted: false };
  if (parsed.kind === 'fahrplan') {
    const rows = parsed.rows.filter((r) => parsed.subjOf(r));
    if (!rows.length) { toast('Bitte zuerst das Fach wählen'); return null; }
    const idOf = new Map(rows.map((r) => [r, pid('i')]));
    let n = 0;
    const items = rows.map((r) => ({
      id: idOf.get(r), n: ++n, subject: parsed.subjOf(r), title: r.title, details: r.details, hint: r.hint, links: r.links, tags: r.tags,
      orig: r.date || '', pin: '', refs: (r.refRows || []).map((x) => idOf.get(x)).filter(Boolean),
    }));
    const subs = [...new Set(items.map((i) => i.subject))];
    // Stand: wer mitten im Jahr importiert, steht beim ersten Thema ab heute (laut ursprünglichem Datum)
    const today = todayYmd();
    const sync = {};
    for (const c of classes) for (const s of subs) {
      const list = items.filter((i) => i.subject === s);
      const nx = list.find((i) => i.orig && i.orig >= today);
      if (list[0]?.orig && list[0].orig < today && nx) sync[c] = { ...(sync[c] || {}), [s]: { item: nx.id, date: today } };
    }
    if (st.replace) for (const p of activePlans(store.doc, 'fahrplan')) {
      if ((p.classes || []).some((c) => st.classes.has(c)) && (p.subjects || []).some((s) => subs.includes(s))) store.save('plans', { id: p.id, archived: true });
    }
    store.save('plans', { ...base, subjects: subs, items, original: items.map((i) => ({ id: i.id, n: i.n, subject: i.subject, title: i.title, orig: i.orig })), unit: st.unit, start: items.map((i) => i.orig).filter(Boolean).sort()[0] || '', sync, skips: {} }, { render: true });
    toast(Object.keys(sync).length ? `${items.length} Stunden importiert – Stand auf heute gesetzt (bitte kurz prüfen)` : `${items.length} Stunden importiert`);
    return base.id;
  }
  if (parsed.kind === 'bildung') {
    if (!parsed.topics.length) { toast('Keine Themen erkannt'); return null; }
    const stufe = /(\d)\./.exec(parsed.name || title)?.[1];
    store.save('plans', { ...base, subjects: st.defSubject ? [st.defSubject] : [], stufe: stufe ? Number(stufe) : null, topics: parsed.topics, codeTitles: parsed.codeTitles, checks: {} }, { render: true });
    toast(`${parsed.topics.length} Themen importiert`);
    return base.id;
  }
  if (!parsed.items.length) { toast('Keine Themen erkannt'); return null; }
  store.save('plans', { ...base, subjects: [], goal: parsed.goal || '', items: parsed.items }, { render: true });
  toast(`${parsed.items.length} Themen importiert`);
  return base.id;
}

// ════════════════════ Export ════════════════════

function fahrplanSheets(plan) {
  const sheets = [];
  for (const c of plan.classes?.length ? plan.classes : ['']) {
    const rows = [['Nr.', 'Fach', 'Thema', 'Ursprünglich', 'Gehalten / geplant am', 'Status', 'Hinweis', 'Thema in der Stunde']];
    for (const s of plan.subjects || []) {
      if (!c) continue;
      const lane = computeLane(plan, c, s);
      for (const r of lane.rows) {
        const l = r.key ? store.doc.lessons[r.key] : null;
        rows.push([r.item.n ?? '', subjectLabel(s), r.item.title, dShort(r.item.orig), dShort(r.date), (STATUS[r.status] || [])[1] || 'geplant', r.item.hint || '', l?.thema && l.thema !== r.item.title ? l.thema : '']);
      }
    }
    sheets.push({ name: `${plan.title} ${klassLabel(c)}`.trim(), rows });
  }
  if ((plan.original || []).length) sheets.push({ name: `${plan.title} Original`, rows: [['Nr.', 'Datum', 'Fach', 'Thema'], ...plan.original.map((o) => [o.n ?? '', dShort(o.orig), subjectLabel(o.subject), o.title])] });
  return sheets;
}

function bildungSheets(plan) {
  const classes = plan.classes || [];
  const rows = [['Thema', 'Punkt', ...classes.map(klassLabel), 'Lehrplanbezug']];
  const held = new Map(classes.map((c) => [c, heldItemsFor(plan, c)]));
  for (const t of plan.topics || []) for (const b of t.bullets) rows.push([t.title, b.text, ...classes.map((c) => (bulletState(plan, c, b, held.get(c)).done ? '✓' : '')), t.codes.map((x) => `${x.code} ${x.dim || ''}`.trim()).join(', ')]);
  return [{ name: plan.title, rows }];
}

const poolSheets = (plan) => [{ name: plan.title, rows: [['Thema', 'Status', 'Details', 'Rückmeldung', 'Stunde'], ...(plan.items || []).map((i) => [i.title, poolStatus(i), i.details || '', i.feedback || '', i.usedIn ? dShort(i.usedIn.split('_')[0]) : ''])] }];

const sheetsOf = (plan) => (plan.kind === 'fahrplan' ? fahrplanSheets(plan) : plan.kind === 'bildung' ? bildungSheets(plan) : poolSheets(plan));

// Blattnamen: max. 31 Zeichen, keine Sonderzeichen, eindeutig
function tidy(sheets) {
  const seen = new Set();
  return sheets.map((s) => {
    let name = s.name.replace(/[\\/?*[\]:]/g, '-').slice(0, 31) || 'Blatt';
    for (let i = 2; seen.has(name.toLowerCase()); i++) name = `${name.slice(0, 27)} (${i})`;
    seen.add(name.toLowerCase());
    return { ...s, name };
  });
}

function exportPlan(plan) {
  downloadXlsx(`${KIND_LABEL[plan.kind]} ${plan.title}`.replace(/[\\/:*?"<>|]/g, '-'), tidy(sheetsOf(plan)));
}

export function exportAll(auto = false) {
  const plans = Object.values(store.doc.plans || {}).filter((p) => p && !p.deleted);
  if (!plans.length) { if (!auto) toast('Noch kein Plan vorhanden'); return; }
  const y = schoolYear();
  downloadXlsx(`Jahresrückblick ${y.label}`, tidy(plans.flatMap(sheetsOf)));
  store.setSettings({ yearExport: { ...(store.doc.settings.yearExport || {}), [y.label]: todayYmd() } });
}

// Nach Schulschluss: einmal automatisch exportieren
export function maybeYearEnd() {
  const today = todayYmd();
  const plans = activePlans(store.doc, 'fahrplan');
  if (!plans.length) return;
  // Schuljahr der Pläne: aus dem ersten ursprünglichen Datum
  const first = plans.map((p) => p.start).filter(Boolean).sort()[0];
  if (!first) return;
  const y = schoolYear(first);
  if (today <= y.end || store.doc.settings.yearExport?.[y.label]) return;
  const all = Object.values(store.doc.plans || {}).filter((p) => p && !p.deleted);
  downloadXlsx(`Jahresrückblick ${y.label}`, tidy(all.flatMap(sheetsOf)));
  store.setSettings({ yearExport: { ...(store.doc.settings.yearExport || {}), [y.label]: today } });
  toast(`Schuljahr ${y.label} vorbei – Jahresrückblick als Excel gespeichert`);
}
