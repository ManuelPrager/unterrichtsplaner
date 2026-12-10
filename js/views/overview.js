// Überblick einer Klasse: Mitarbeit, Leistungen, Notizen, zuletzt erfasst, Frühwarnung –
// dazu optional eine Notenberechnung nach eigenem Schlüssel und Excel-Export.

import { h, toast, setKids } from '../util.js';
import { store } from '../store.js';
import { todayYmd, parseYmd, fmtDM } from '../dates.js';
import { studentsOf, fullName, notesOf, resultGrade, lastActivity, staleInfo, talksOf, computeGrade, gradingFor, gradeKey, inPeriod, semesterOf } from '../students.js';
import { subjectLabel, klassLabel } from './common.js';
import { dialog } from './dialogs.js';
import { downloadXlsx } from '../tabelle.js';
import { feature } from './layout.js';
import { KINDS } from './classes.js';

const live = (x) => x && !x.deleted;
const fmt = (x, d = 1) => (x == null ? '–' : x.toFixed(d).replace('.', ','));
const dShort = (ymd) => (ymd ? fmtDM(parseYmd(ymd)) : '');
const PERIODS = [['s1', '1. Semester'], ['s2', '2. Semester'], ['year', 'ganzes Jahr']];

let subjSel = null;   // Fach-Filter (null = automatisch)
let periodSel = null; // Zeitraum (null = aktuelles Semester)

export function classSubjects(classId) {
  const doc = store.doc;
  const set = new Set();
  for (const ab of ['A', 'B']) for (const c of Object.values(doc.template[ab] || {})) if (c?.klass === classId && c.subject) set.add(c.subject);
  for (const a of Object.values(doc.assessments)) if (live(a) && a.klass === classId && a.subject) set.add(a.subject);
  for (const l of Object.values(doc.lessons)) if (live(l) && l.klass === classId && l.subject) set.add(l.subject);
  return [...set].filter((s) => store.subject(s) && !store.subject(s).deleted).sort((a, b) => subjectLabel(a).localeCompare(subjectLabel(b), 'de'));
}

export function overviewView(classId) {
  const today = todayYmd();
  const subjects = classSubjects(classId);
  const subject = subjSel === '' ? '' : subjects.includes(subjSel) ? subjSel : subjects[0] || '';
  const period = periodSel || (semesterOf(today).sem === 1 ? 's1' : 's2');
  const rerender = () => store.emit({ local: true });
  const list = studentsOf(classId).filter((s) => !s.inactive);
  const ass = Object.values(store.doc.assessments).filter((a) => live(a) && a.klass === classId && (!subject || a.subject === subject) && inPeriod(a.date, period, today))
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const cfg = subject ? gradingFor(classId, subject) : null;
  const withGrades = Boolean(subject);

  const rows = list.map((s) => {
    const g = computeGrade(s.id, { classId, subject, period, refDate: today });
    const notes = notesOf(s.id).filter((n) => inPeriod(n.date, period, today));
    const last = lastActivity(s.id, subject || null);
    const stale = staleInfo(s.id, today, subject || null);
    const talks = talksOf(s.id).filter((t) => inPeriod(t.date, period, today) && (t.kind !== 'fw' || !subject || t.subject === subject));
    return { s, g, notes, last, stale, talks };
  });

  const head = [
    'Name', feature('mitarbeit') ? 'Mitarbeit' : null, ...ass.map((a) => `${a.kind}\n${a.title || ''}\n${dShort(a.date)}`),
    'Ø Leist.', 'Notizen', 'zuletzt erfasst', 'Frühwarnung / Gespräch', withGrades && cfg.areas.some((x) => x.mitarbeit) && feature('mitarbeit') ? 'MA-Note' : null, withGrades ? 'Vorschlag' : null, withGrades ? 'Meine Note' : null,
  ].filter((x) => x !== null);

  const saveGrade = (sid, patch) => {
    const key = gradeKey(classId, subject, period, sid);
    store.doc.grades[key] = { ...(store.doc.grades[key] || {}), ...patch, deleted: false, updatedAt: Date.now() };
    store.changed();
  };

  const table = h('table', { class: 'ov-table' },
    h('thead', null, h('tr', null, head.map((t, i) => h('th', { class: i ? 'c' : '' }, ...String(t).split('\n').flatMap((p, j) => (j ? [h('br'), p] : [p])))))),
    h('tbody', null, rows.map(({ s, g, notes, last, stale, talks }) => {
      const warn = (g.avg != null && g.avg > 3.5) || talks.some((t) => t.kind === 'fw');
      const sug = g.suggestion == null ? '–' : cfg.decimals ? fmt(g.suggestion) : String(Math.round(g.suggestion));
      const maCell = withGrades && cfg.areas.some((x) => x.mitarbeit) && feature('mitarbeit') ? h('td', { class: 'c' },
        h('select', { class: 'ov-sel' + (g.maManual ? ' manual' : ''), 'aria-label': `Mitarbeitsnote ${fullName(s)}`, title: g.maManual ? 'von dir geändert' : 'automatisch aus ＋/－', onchange: (e) => { saveGrade(s.id, { ma: e.target.value }); rerender(); } },
          h('option', { value: '' }, g.maAuto ? `auto ${g.maAuto}` : 'auto –'), [1, 2, 3, 4, 5].map((n) => h('option', { value: String(n), selected: g.maManual && g.maGrade === n }, `✎ ${n}`)))) : null;
      return h('tr', { class: warn ? 'warn' : '' },
        h('td', null, h('a', { href: `#/klassen/${classId}/${s.id}` }, h('b', null, `${s.nachname} ${s.vorname}`))),
        feature('mitarbeit') ? h('td', { class: 'c nowrap' }, h('span', { class: 'plus' }, `＋${g.ma.plus}`), ' ', h('span', { class: 'minus' }, `－${g.ma.minus}`)) : null,
        ...ass.map((a) => {
          const v = a.results?.[s.id];
          const gr = resultGrade(a, s.id);
          return h('td', { class: 'c nowrap' }, a.mode === 'punkte' && v !== undefined && v !== '' ? h('span', { class: 'muted small' }, `${v}/${a.max} `) : null, h('span', { class: 'grade g' + (gr || '') }, gr ?? '–'));
        }),
        h('td', { class: 'c' }, h('b', null, fmt(g.avg))),
        h('td', { class: 'c' }, String(notes.length)),
        h('td', { class: 'nowrap' + (stale ? ' late' : '') }, stale ? (stale.never ? 'noch nie ⏱' : `${dShort(last)} ⏱`) : dShort(last) || '–'),
        h('td', null, talks.slice(0, 3).map((t) => h('span', { class: 'talk-kind ' + (t.kind === 'fw' ? 'fw' : 'talk') + ' sm' }, t.kind === 'fw' ? (t.informed ? `Frühwarnung ${dShort(t.date)}` : 'Frühwarnung offen') : `Gespräch ${dShort(t.date)}`))),
        maCell,
        withGrades ? h('td', { class: 'c muted', title: g.ready ? g.areas.filter((x) => x.value != null).map((x) => `${x.label}: ${fmt(x.value)}`).join(' · ') : 'Gewichtung und Schlüssel festlegen' }, g.ready ? sug : '–') : null,
        withGrades ? h('td', { class: 'c' }, h('select', { class: 'ov-sel', 'aria-label': `Meine Note ${fullName(s)}`, onchange: (e) => { saveGrade(s.id, { note: e.target.value }); rerender(); } },
          h('option', { value: '' }, '–'), [1, 2, 3, 4, 5].map((n) => h('option', { value: String(n), selected: String(g.note) === String(n) }, String(n))))) : null);
    })));

  const exportXlsx = () => {
    const rowsOut = [head.map((t) => String(t).replace(/\n/g, ' ').trim())];
    for (const { s, g, notes, last, talks } of rows) {
      rowsOut.push([
        `${s.nachname} ${s.vorname}`,
        ...(feature('mitarbeit') ? [`+${g.ma.plus} / -${g.ma.minus}`] : []),
        ...ass.map((a) => resultGrade(a, s.id) ?? ''),
        g.avg == null ? '' : Math.round(g.avg * 10) / 10,
        notes.length,
        last ? dShort(last) : '',
        talks.map((t) => (t.kind === 'fw' ? `Frühwarnung ${dShort(t.date)}${t.informed ? '' : ' (offen)'}` : `Gespräch ${dShort(t.date)}`)).join(', '),
        ...(withGrades && cfg.areas.some((x) => x.mitarbeit) && feature('mitarbeit') ? [g.maGrade ?? ''] : []),
        ...(withGrades ? [g.suggestion == null || !g.ready ? '' : cfg.decimals ? Math.round(g.suggestion * 10) / 10 : Math.round(g.suggestion), g.note ? Number(g.note) : ''] : []),
      ]);
    }
    const sheets = [{ name: 'Überblick', rows: rowsOut }];
    if (withGrades && g0ready(cfg)) {
      const areaRows = [['Name', ...cfg.areas.map((a) => `${a.label} (${a.pct} %)`), 'Vorschlag', 'Meine Note']];
      for (const { s, g } of rows) areaRows.push([`${s.nachname} ${s.vorname}`, ...g.areas.map((a) => (a.value == null ? '' : Math.round(a.value * 100) / 100)), g.suggestion == null ? '' : Math.round(g.suggestion * 100) / 100, g.note ? Number(g.note) : '']);
      areaRows.push([]);
      areaRows.push(['Schlüssel (Prozent → Note)', ...cfg.scale.map((p, i) => `${i + 1} ab ${p} %`), '5 darunter']);
      sheets.push({ name: 'Notenberechnung', rows: areaRows });
    }
    const per = PERIODS.find((p) => p[0] === period)[1];
    downloadXlsx(`Überblick ${klassLabel(classId)} ${subject ? subjectLabel(subject) : 'alle Fächer'} ${per}`.replace(/[\\/:*?"<>|]/g, '-'), sheets);
  };

  return h('div', { class: 'overview stack gap10' },
    h('div', { class: 'row gap8 wrap center no-print' },
      subjects.length ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Fach' },
        ...subjects.map((sid) => h('button', { type: 'button', class: 'seg-btn' + (subject === sid ? ' on' : ''), onclick: () => { subjSel = sid; rerender(); } }, subjectLabel(sid))),
        subjects.length > 1 ? h('button', { type: 'button', class: 'seg-btn' + (subject === '' ? ' on' : ''), onclick: () => { subjSel = ''; rerender(); } }, 'alle') : null) : null,
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Zeitraum' },
        PERIODS.map(([v, t]) => h('button', { type: 'button', class: 'seg-btn' + (period === v ? ' on' : ''), onclick: () => { periodSel = v; rerender(); } }, t))),
      h('span', { class: 'grow' }),
      subject ? h('button', { class: 'btn ghost small', onclick: () => openGrading(classId, subject, rerender) }, 'Notenberechnung …') : null,
      h('button', { class: 'btn ghost small', onclick: () => window.print() }, '⎙ Drucken'),
      h('button', { class: 'btn ghost small', onclick: exportXlsx }, '⇩ Excel')),
    list.length ? h('div', { class: 'ov-wrap' }, table) : h('p', { class: 'muted' }, 'Diese Klasse hat noch keine SuS.'),
    h('p', { class: 'muted small' },
      withGrades ? (cfg && g0ready(cfg)
        ? `Vorschlag = ${cfg.areas.filter((a) => Number(a.pct)).map((a) => `${a.label} ${a.pct} %`).join(' + ')} – nur zur Orientierung, die Note setzt du. `
        : 'Für einen Notenvorschlag unter „Notenberechnung …“ Gewichtung und deinen Schlüssel eintragen. ') : 'Für Notenvorschlag und eigene Noten oben ein Fach wählen. ',
      'Rot hinterlegt = Ø schlechter als 3,5 oder Frühwarnung. ⏱ = länger nichts erfasst. Klick auf einen Namen öffnet das Profil.'));
}

const g0ready = (cfg) => cfg.scale && cfg.areas.reduce((a, x) => a + (Number(x.pct) || 0), 0) === 100;

// ── Notenberechnung einstellen ──
export function openGrading(classId, subject, onDone = () => {}) {
  const cur = gradingFor(classId, subject);
  const st = { areas: structuredClone(cur.areas), scale: cur.scale ? [...cur.scale] : ['', '', '', ''], decimals: cur.decimals, forAll: !cur.own };
  const tbody = h('tbody');
  const sumOut = h('b');
  const drawSum = () => {
    const sum = st.areas.reduce((a, x) => a + (Number(x.pct) || 0), 0);
    sumOut.textContent = `${sum} %${sum === 100 ? ' ✓' : ''}`;
    sumOut.className = sum === 100 ? 'plus' : 'minus';
  };
  const drawAreas = () => {
    setKids(tbody, ...st.areas.map((ar, i) => h('tr', null,
      h('td', null, h('input', { class: 'gw-label', value: ar.label, 'aria-label': 'Bereich', oninput: (e) => (ar.label = e.target.value) })),
      h('td', null, ar.mitarbeit ? h('span', { class: 'muted small' }, '＋/－ aus dem Raster und den Stunden – automatisch, pro Kind änderbar')
        : h('div', { class: 'row gap6 wrap' }, KINDS.map((k) => h('label', { class: 'chk small' }, h('input', {
          type: 'checkbox', checked: (ar.kinds || []).includes(k),
          onchange: (e) => { ar.kinds = e.target.checked ? [...new Set([...(ar.kinds || []), k])] : (ar.kinds || []).filter((x) => x !== k); },
        }), k)))),
      h('td', { class: 'nowrap' }, h('input', { class: 'gw-pct', type: 'number', min: '0', max: '100', value: ar.pct || '', 'aria-label': `${ar.label} Prozent`, oninput: (e) => { ar.pct = Number(e.target.value) || 0; drawSum(); } }), ' %'),
      h('td', null, h('button', { type: 'button', class: 'x-btn', 'aria-label': 'Bereich entfernen', onclick: () => { st.areas.splice(i, 1); drawAreas(); drawSum(); } }, '×')))));
  };
  drawAreas(); drawSum();
  const scaleIn = st.scale.map((v, i) => h('label', { class: 'gw-key' }, `${i + 1} ab`, h('input', { type: 'number', min: '0', max: '100', value: v, 'aria-label': `Note ${i + 1} ab Prozent`, oninput: (e) => (st.scale[i] = e.target.value) }), '%'));
  const dlg = dialog(`Notenberechnung · ${klassLabel(classId)} · ${subjectLabel(subject, true)}`,
    h('p', { class: 'muted small' }, 'Es gibt keine fixen Prozentwerte – trag deine eigenen ein (oder die eurer Fachgruppe). Die berechnete Note ist nur ein Vorschlag.'),
    h('div', { class: 'label' }, '1 · Gewichtung'),
    h('table', { class: 'gw-table' }, h('thead', null, h('tr', null, h('th', null, 'Bereich'), h('th', null, 'Was zählt hinein (Art der Leistung)'), h('th', null, 'Anteil'), h('th'))), tbody,
      h('tfoot', null, h('tr', null, h('td', { colspan: '2' }, h('b', null, 'Summe')), h('td', null, sumOut), h('td')))),
    h('button', { type: 'button', class: 'link-btn small', onclick: () => { st.areas.push({ id: 'b' + Date.now().toString(36), label: 'Neuer Bereich', kinds: [], pct: 0 }); drawAreas(); } }, '+ eigenen Bereich anlegen'),
    h('div', { class: 'label' }, '2 · Mitarbeit als Note'),
    h('p', { class: 'muted small' }, 'Automatisch aus dem Anteil ＋ (z. B. 8 ＋ / 2 － = 80 %) nach deinem Schlüssel. Im Überblick kannst du sie pro Kind händisch ändern (✎).'),
    h('div', { class: 'label' }, '3 · Dein Notenschlüssel (Prozent → Note)'),
    h('div', { class: 'row gap8 wrap' }, scaleIn, h('span', { class: 'gw-key' }, '5 darunter')),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.forAll, onchange: (e) => (st.forAll = e.target.checked) }), `als Standard für alle Klassen in ${subjectLabel(subject, true)}`),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.decimals, onchange: (e) => (st.decimals = e.target.checked) }), 'Vorschlag mit Nachkommastelle zeigen (z. B. 2,4)'),
    h('div', { class: 'row gap8 end wrap' },
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: (e) => {
          const nums = st.scale.map((v) => (v === '' ? null : Number(v)));
          const scale = nums.every((v) => v == null) ? null : nums;
          if (scale && (scale.some((v) => v == null || Number.isNaN(v)) || scale.some((v, i) => i && v >= scale[i - 1]))) { e.preventDefault(); toast('Schlüssel: vier Zahlen, absteigend (z. B. 90, 80, 65, 50)'); return; }
          const cfg = { areas: st.areas.map((a) => ({ ...a, pct: Number(a.pct) || 0 })), scale, decimals: st.decimals };
          const g = { ...(store.doc.settings.grading || {}) };
          if (st.forAll) { g[subject] = cfg; delete g[`${classId}|${subject}`]; } else g[`${classId}|${subject}`] = cfg;
          store.setSettings({ grading: g });
          onDone();
        },
      }, 'Übernehmen')));
  dlg.classList.add('wide');
}

