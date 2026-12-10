// Dialog „Vergangene Stunden aus OneNote“: Wochenseite kopieren, hier einfügen,
// jede Zelle landet in der passenden Stunde (laut Stundenplan A/B), die Spalte
// rechts neben Freitag wird zu „Nach der Stunde“.

import { h, setKids, toast, uid } from '../util.js';
import { store, dayTiles } from '../store.js';
import { ymd, parseYmd, addDays, weekKey, mondayOf, weekNo, weekRangeLabel, DAYS, fmtDM, todayYmd } from '../dates.js';
import { isSchoolDay } from '../ferien.js';
import { dialog } from './dialogs.js';
import { klassLabel, subjectLabel, subjectStyle } from './common.js';
import { schoolYear, docWithAB } from '../jahresplan.js';
import { gridsFromDocument, gridFromText, parseWeek, detectWeek, guessLabel, cellToLesson } from '../onenote.js';

const mem = { week: null };

function schoolWeeks() {
  const sy = schoolYear();
  const out = [];
  const end = todayYmd();
  for (let d = mondayOf(weekKey(parseYmd(sy.start))); ymd(d) <= end; d = addDays(d, 7)) {
    const days = [0, 1, 2, 3, 4].map((i) => ymd(addDays(d, i)));
    out.push({ wk: weekKey(d), mon: ymd(d), free: !days.some((x) => isSchoolDay(x)) });
  }
  return out;
}

// Ziel-Stunden für alle Einträge einer Woche bestimmen
export function resolveWeek(entries, wk, map, doc = store.doc) {
  const mon = mondayOf(wk);
  const from = ymd(mon), to = ymd(addDays(mon, 4));
  const { doc: d2, inferred } = docWithAB(doc, from, to);
  const tilesOf = (klass, subject) => {
    const out = [];
    for (let i = 0; i < 5; i++) {
      const date = ymd(addDays(mon, i));
      for (const t of dayTiles(d2, date)) if (t.slot.klass === klass && t.slot.subject === subject) out.push({ ...t, date, day: i + 1 });
    }
    return out;
  };
  const claimed = new Set();
  const rows = entries.map((e) => ({ ...e, target: null, moved: false, why: '' }));
  // 1. gleicher Tag  2. anderer freier Tag derselben Woche
  for (const pass of [1, 2]) {
    for (const r of rows) {
      if (r.refl || r.target) continue;
      const m = map[r.label] || {};
      if (!m.klass || !m.subject) { r.why = 'Klasse/Fach wählen'; continue; }
      const tiles = tilesOf(m.klass, m.subject).filter((t) => !claimed.has(t.slot.key));
      const t = pass === 1 ? tiles.find((x) => x.day === r.day) : tiles[0];
      if (t) { r.target = t; r.moved = pass === 2; claimed.add(t.slot.key); r.why = ''; }
      else if (pass === 2) r.why = tilesOf(m.klass, m.subject).length ? 'keine freie Stunde mehr in dieser Woche' : 'keine Stunde laut Stundenplan in dieser Woche';
    }
  }
  // Reflexion → letzte Stunde dieser Klasse in der Woche
  for (const r of rows) {
    if (!r.refl) continue;
    const m = map[r.label] || {};
    if (!m.klass || !m.subject) { r.why = 'Klasse/Fach wählen'; continue; }
    const mine = rows.filter((x) => !x.refl && x.label === r.label && x.target).map((x) => x.target);
    const tiles = mine.length ? mine : tilesOf(m.klass, m.subject);
    r.target = tiles.sort((a, b) => a.slot.key.localeCompare(b.slot.key)).at(-1) || null;
    if (!r.target) r.why = 'keine Stunde laut Stundenplan in dieser Woche';
  }
  return { rows, inferredAB: inferred.has(wk) ? d2.weeks[wk]?.ab : null };
}

// Übernehmen: leere Felder füllen, Notizen nur ergänzen, nichts überschreiben
export function applyWeek(rows, wk, inferredAB, { fillUsed = true } = {}) {
  let n = 0;
  const usedBefore = new Set(rows.filter((r) => r.target).map((r) => r.target.slot.key).filter((k) => { const l = store.doc.lessons[k]; return Boolean(l && !l.deleted && (l.thema || l.notizen || l.nachher)); }));
  const skippedKeys = new Set();
  for (const r of rows) {
    if (!r.target) continue;
    const slot = r.target.slot;
    const cur = store.doc.lessons[slot.key] || {};
    if (usedBefore.has(slot.key) && !fillUsed) { skippedKeys.add(slot.key); continue; }
    const c = cellToLesson(r.text, r.links);
    const patch = {};
    if (r.refl) {
      const txt = [r.text.trim(), ...c.links.filter((x) => !r.text.includes(x.url)).map((x) => x.url)].filter(Boolean).join('\n');
      if (!cur.nachher) patch.nachher = txt;
      else if (!cur.nachher.includes(r.text.trim())) patch.nachher = `${cur.nachher}\n\n${txt}`;
    } else {
      if (!cur.thema && c.thema) patch.thema = c.thema;
      if (c.notizen) {
        if (!cur.notizen) patch.notizen = c.notizen;
        else if (!cur.notizen.includes(c.notizen)) patch.notizen = `${cur.notizen}\n\n${c.notizen}`;
      }
      const links = [...(cur.links || [])];
      for (const x of c.links) if (!links.some((y) => y.url === x.url)) links.push({ id: uid(), url: x.url, title: x.title });
      if (links.length !== (cur.links || []).length) patch.links = links;
    }
    if (!Object.keys(patch).length) continue;
    patch.onenote = true;
    store.editSlot(slot, patch);
    n++;
  }
  if (n && inferredAB && !store.doc.weeks[wk]?.ab) store.setWeek(wk, { ab: inferredAB });
  store.emit({ local: true });
  return { n, skipped: skippedKeys.size };
}

export function openOneNoteImport() {
  const weeks = schoolWeeks();
  const st = {
    wk: mem.week && weeks.some((w) => w.wk === mem.week) ? mem.week : (weeks.find((w) => !w.free) || weeks[0])?.wk,
    parsed: null, pageText: '', fillUsed: false,
  };
  const map = { ...(store.doc.settings.onenoteMap || {}) };
  const classes = store.classList();
  const subjects = store.subjectList();

  const weekSel = h('select', { 'aria-label': 'Woche', onchange: (e) => { st.wk = e.target.value; draw(); } },
    weeks.map((w, i) => h('option', { value: w.wk, selected: w.wk === st.wk }, `Woche ${i + 1} · KW ${weekNo(w.wk)} · ${weekRangeLabel(w.wk)}${w.free ? ' (frei)' : ''}`)));

  const paste = h('textarea', {
    rows: 5, class: 'imp-text',
    placeholder: 'Hier klicken und einfügen (Strg+V)',
    onpaste: (e) => {
      const html = e.clipboardData?.getData('text/html');
      const text = e.clipboardData?.getData('text/plain') || '';
      if (html) {
        e.preventDefault();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const { grids, text: all } = gridsFromDocument(doc);
        take(grids, all || text);
        paste.value = st.parsed.entries.length ? `✓ Seite eingefügt: ${(all || text).split('\n')[0].slice(0, 60)} …` : (all || text).slice(0, 2000);
      } else setTimeout(() => take(gridFromText(paste.value), paste.value), 0);
    },
    oninput: (e) => { if (!e.inputType || e.inputType === 'insertFromPaste') return; take(gridFromText(e.target.value), e.target.value); },
  });

  function take(grids, text) {
    st.parsed = parseWeek(grids);
    st.pageText = text;
    const end = detectWeek(text, schoolYear().start);
    if (end) {
      const wk = weekKey(parseYmd(end));
      if (weeks.some((w) => w.wk === wk)) { st.wk = wk; weekSel.value = wk; }
    }
    for (const e of st.parsed.entries) if (!map[e.label]) map[e.label] = guessLabel(e.label, classes, subjects);
    draw();
  }

  const preview = h('div', { class: 'stack gap8' });
  const fill = h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.fillUsed, onchange: (e) => { st.fillUsed = e.target.checked; draw(); } }),
    'Auch Stunden ergänzen, die schon Inhalt haben (Notizen werden angehängt, nichts überschrieben)');

  let current = null;
  function draw() {
    current = null;
    if (!st.parsed) { setKids(preview, h('p', { class: 'muted small' }, 'Noch nichts eingefügt.')); return; }
    if (!st.parsed.entries.length) {
      setKids(preview, h('p', { class: 'warn small' }, 'Keine Tabelle erkannt. Erwartet wird eine Tabelle mit MO · DI · MI · DO · FR in der ersten Zeile und „1A DG“, „2B INF“ … in der ersten Spalte – oder Tag · Klasse/Fach · Inhalt.'));
      return;
    }
    const res = resolveWeek(st.parsed.entries, st.wk, map);
    current = res;
    const labels = [...new Set(st.parsed.entries.map((e) => e.label))];
    const sel = (label, field, list, lab) => h('select', {
      'aria-label': `${label}: ${field === 'klass' ? 'Klasse' : 'Fach'}`,
      onchange: (e) => { map[label] = { ...map[label], [field]: e.target.value }; draw(); },
    }, h('option', { value: '' }, field === 'klass' ? 'Klasse?' : 'Fach?'), list.map((x) => h('option', { value: x.id, selected: map[label]?.[field] === x.id }, lab(x))));
    const ok = res.rows.filter((r) => r.target).length;
    setKids(preview,
      h('div', { class: 'imp-stats' }, h('span', { class: 'chip' }, `${ok} von ${res.rows.length} Einträgen zugeordnet`),
        res.inferredAB ? h('span', { class: 'muted small' }, `Woche als ${res.inferredAB}-Woche angenommen`) : null),
      h('div', { class: 'on-map' }, labels.map((label) => h('div', { class: 'row gap6 center wrap' },
        h('b', { class: 'on-label' }, label), '→',
        sel(label, 'klass', classes, (c) => c.name), sel(label, 'subject', subjects, (s) => s.short || s.name)))),
      h('div', { class: 'on-list' }, res.rows.map((r) => {
        const t = r.target;
        const c = cellToLesson(r.text, r.links);
        const where = t ? `${DAYS[t.day - 1]} ${fmtDM(parseYmd(t.date))} · ${t.periods.join('.–')}. Std` : '';
        const cur = t ? store.doc.lessons[t.slot.key] : null;
        const has = Boolean(cur?.thema || cur?.notizen || cur?.nachher);
        return h('div', { class: 'on-row' + (t ? '' : ' bad') },
          h('div', { class: 'on-what' }, h('span', { class: 'muted small' }, `${r.label} · ${r.refl ? 'Reflexion' : DAYS[r.day - 1] || ''}`),
            h('div', null, r.refl ? r.text.split('\n')[0].slice(0, 90) : c.thema || '(nur Links)'),
            c.links.length ? h('span', { class: 'muted small' }, ` 🔗 ${c.links.length}`) : null),
          h('div', { class: 'on-where small' }, t ? [
            h('span', { class: 'chip subject', style: subjectStyle(t.slot.subject) }, subjectLabel(t.slot.subject)), ' ', klassLabel(t.slot.klass), ' · ', where,
            r.moved ? h('span', { class: 'warn' }, ' (anderer Tag)') : null,
            has ? h('span', { class: 'muted' }, st.fillUsed ? ' · wird ergänzt' : ' · hat schon Inhalt → bleibt') : null,
          ] : h('span', { class: 'warn' }, '⚠ ', r.why)));
      })));
  }

  function commit() {
    if (!current) { toast('Bitte zuerst eine OneNote-Seite einfügen'); return false; }
    store.setSettings({ onenoteMap: map });
    const { n, skipped } = applyWeek(current.rows, st.wk, current.inferredAB, { fillUsed: st.fillUsed });
    toast(`${n} Stunden übernommen${skipped ? ` · ${skipped} mit Inhalt übersprungen` : ''}`);
    mem.week = st.wk;
    return true;
  }

  const dlg = dialog('Vergangene Stunden aus OneNote',
    h('details', { class: 'jp-info' }, h('summary', null, 'So geht’s'),
      h('ol', { class: 'small' },
        h('li', null, 'In OneNote die Seite einer Woche öffnen, in die Tabelle klicken, Strg+A (zwei- bis dreimal, bis alles markiert ist), dann Strg+C.'),
        h('li', null, 'Hier unten ins Feld klicken und Strg+V drücken.'),
        h('li', null, 'Woche prüfen (wird aus „Woche 10 (9. - 13.11.)“ erkannt, wenn der Titel mitkopiert wurde) und Klasse/Fach der Zeilen prüfen – das merkt sich die App.'),
        h('li', null, '„Übernehmen & nächste Woche“ – und weiter mit der nächsten Seite.')),
      h('p', { class: 'muted small' }, 'Erste Zeile einer Zelle → Thema, der ganze Text → Notizen, Links → Links & Anhänge. Die Spalte rechts neben Freitag → „Nach der Stunde“ der letzten Stunde dieser Klasse in der Woche. Bestehende Einträge werden nie überschrieben.')),
    h('label', { class: 'field' }, 'Woche', weekSel),
    h('label', { class: 'field' }, 'OneNote-Seite', paste),
    preview, fill,
    h('div', { class: 'row gap8 end wrap' },
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Schließen'),
      h('button', {
        class: 'btn ghost', type: 'button', onclick: () => {
          if (!commit()) return;
          const i = weeks.findIndex((w) => w.wk === st.wk);
          const next = weeks.slice(i + 1).find((w) => !w.free);
          if (next) { st.wk = next.wk; weekSel.value = next.wk; }
          st.parsed = null; paste.value = ''; paste.focus(); draw();
        },
      }, 'Übernehmen & nächste Woche'),
      h('button', { class: 'btn', value: 'ok', onclick: (e) => { if (!commit()) e.preventDefault(); } }, 'Übernehmen')));
  dlg.classList.add('wide');
  draw();
}
