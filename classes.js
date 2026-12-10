// Klassen: SuS-Liste, Profil (Zeitleiste, Mitarbeit, Leistungen), Import, Leistungsfeststellungen

import { h, toast, setKids } from '../util.js';
import { store } from '../store.js';
import { todayYmd, parseYmd, fmtDM } from '../dates.js';
import { studentsOf, allStudents, byName, fullName, initials, notesOf, mitarbeitOf, semesterLabel, resultGrade, assessmentsOfStudent, deleteStudent, classesOfStudent } from '../students.js';
import { readTable, detectColumns, normClass } from '../tabelle.js';
import { subjectLabel, klassLabel, klassColor, subjectStyle } from './common.js';
import { dialog } from './dialogs.js';
import { noteItem, noteComposer, cats } from './susnotes.js';
import { feature } from './layout.js';
import { rasterView } from './raster.js';
import { overviewView } from './overview.js';
import { talksSection } from './talks.js';

const live = (x) => x && !x.deleted;
let search = '';
let catFilter = '';
let subjFilter = '';

const dateText = (ymd) => { if (!ymd) return ''; const d = parseYmd(ymd); return `${fmtDM(d)}${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() : ''}`; };
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const fmtAvg = (x) => (x == null ? '–' : x.toFixed(1).replace('.', ','));

// Alle Schüler:innen einer Klasse inkl. inaktiver (für die Liste)
function membersAll(classId) {
  const c = store.klass(classId);
  if (c?.members?.length) return c.members.map((id) => store.doc.students[id]).filter(live).sort(byName);
  return allStudents().filter((s) => s.klass === classId).sort(byName);
}

export function renderClasses(root, classId, sub, extra) {
  const classes = store.classList();
  if (!classes.length) {
    root.replaceChildren(h('section', { class: 'page' }, h('div', { class: 'notice' }, h('b', null, 'Noch keine Klassen angelegt.'), h('a', { class: 'btn', href: '#/einstellungen' }, 'Klassen anlegen'))));
    return;
  }
  const id = classes.some((c) => c.id === classId) ? classId : classes[0].id;
  const SUBS = ['leistungen', 'raster', 'ueberblick'];
  const mode = SUBS.includes(sub) ? sub : '';
  const isAss = mode === 'leistungen';
  const studentId = !mode && sub && store.doc.students[sub] ? sub : null;

  const tabs = h('div', { class: 'class-tabs', role: 'tablist' }, classes.map((c) => h('a', {
    class: 'class-tab' + (c.id === id ? ' on' : ''), href: `#/klassen/${c.id}${mode ? '/' + mode : ''}`, style: { '--k': klassColor(c.id) },
  }, c.name, h('span', { class: 'count' }, String(studentsOf(c.id).length)))));

  const header = h('header', { class: 'page-head row gap8 wrap' },
    h('h1', null, 'Klassen'), h('div', { class: 'grow' }),
    h('button', { class: 'btn ghost small', onclick: openImport }, '⇪ Klassenliste importieren'));

  const subTabs = h('div', { class: 'seg', role: 'group' },
    h('a', { class: 'seg-btn' + (!mode ? ' on' : ''), href: `#/klassen/${id}` }, 'Schüler:innen'),
    h('a', { class: 'seg-btn' + (mode === 'raster' ? ' on' : ''), href: `#/klassen/${id}/raster` }, 'Raster'),
    h('a', { class: 'seg-btn' + (mode === 'ueberblick' ? ' on' : ''), href: `#/klassen/${id}/ueberblick` }, 'Überblick'),
    feature('leistungen') ? h('a', { class: 'seg-btn' + (isAss ? ' on' : ''), href: `#/klassen/${id}/leistungen` }, 'Leistungen') : null);

  const body = mode === 'raster' ? rasterView(id, extra || null) : mode === 'ueberblick' ? overviewView(id) : isAss ? assessmentList(id) : h('div', { class: 'cls-cols' + (studentId ? ' has-profile' : '') }, studentList(root, id, studentId), studentId ? profile(id, studentId) : h('div', { class: 'cls-profile empty hide-mobile' }, h('p', { class: 'muted' }, 'Links ein Kind auswählen – oder in einer Stunde mit @Name eine Notiz schreiben.')));

  root.replaceChildren(h('section', { class: 'page classes' + (studentId ? ' with-profile' : '') }, header, tabs, h('div', { class: 'row gap8 wrap no-print' }, subTabs), body));
}

// ── Liste ──

function studentList(root, classId, selected) {
  const c = store.klass(classId);
  const group = Boolean(c.members?.length) || !allStudents().some((s) => s.klass === classId) && /\/|gr/i.test(c.name);
  const today = todayYmd();
  const box = h('div', { class: 'cls-list panel stack gap8' });
  const listEl = h('div', { class: 'stack' });
  const draw = () => {
    const q = search.trim().toLowerCase();
    const list = membersAll(classId).filter((s) => !q || fullName(s).toLowerCase().includes(q));
    setKids(listEl, ...(list.length ? list.map((s) => {
      const notes = notesOf(s.id);
      const ma = mitarbeitOf(s.id, { date: today });
      return h('a', { class: 'stu-row' + (s.id === selected ? ' on' : '') + (s.inactive ? ' inactive' : ''), href: `#/klassen/${classId}/${s.id}` },
        h('span', { class: 'avatar', style: { '--k': klassColor(s.klass) } }, initials(s)),
        h('span', { class: 'stack grow' }, h('span', { class: 'stu-name' }, `${s.nachname} ${s.vorname}`),
          h('span', { class: 'muted small' }, s.inactive ? 'nicht mehr in der Klassenliste' : notes.length ? `${notes.length} Notiz${notes.length > 1 ? 'en' : ''} · zuletzt ${dateText(notes[0].date)}` : 'noch keine Notizen')),
        feature('mitarbeit') && (ma.plus || ma.minus) ? h('span', { class: 'ma-sum' }, ma.plus ? h('span', { class: 'plus' }, `＋${ma.plus}`) : null, ma.minus ? h('span', { class: 'minus' }, ` －${ma.minus}`) : null) : null);
    }) : [h('p', { class: 'muted small' }, q ? 'Niemand gefunden.' : group ? 'Diese Gruppe hat noch keine Mitglieder.' : 'Noch keine SuS – Klassenliste importieren oder einzeln hinzufügen.')]));
  };
  const input = h('input', { type: 'search', placeholder: 'Suchen …', value: search, 'aria-label': 'SuS suchen', oninput: (e) => { search = e.target.value; draw(); } });
  draw();
  box.append(
    input,
    h('div', { class: 'muted small' }, `Mitarbeit: ${semesterLabel(today)}`),
    listEl,
    h('div', { class: 'row gap8 wrap' },
      group ? h('button', { class: 'btn ghost small', onclick: () => openMembers(classId) }, 'Mitglieder wählen …') : null,
      h('button', { class: 'btn ghost small', onclick: () => openStudentDialog(null, classId) }, '+ Schüler:in')));
  return box;
}

// ── Profil ──

function profile(classId, sid) {
  const s = store.doc.students[sid];
  const today = todayYmd();
  const notes = notesOf(sid);
  const shown = catFilter ? notes.filter((n) => n.cat === catFilter) : notes;
  const subjects = [...new Set(Object.values(store.doc.mitarbeit).filter((m) => !m.deleted && m.student === sid).map((m) => m.subject))];
  const ass = assessmentsOfStudent(sid);
  const grades = ass.map((a) => resultGrade(a, sid)).filter((g) => g != null);
  const box = h('div', { class: 'cls-profile panel stack gap14' });
  const redraw = () => store.emit({ local: true });

  const counts = Object.fromEntries(cats().map((c) => [c.id, notes.filter((n) => n.cat === c.id).length]));
  box.append(
    h('a', { class: 'link-btn mobile-only no-print', href: `#/klassen/${classId}` }, '‹ Zur Klassenliste'),
    h('div', { class: 'row gap12 center wrap' },
      h('span', { class: 'avatar big', style: { '--k': klassColor(s.klass) } }, initials(s)),
      h('div', { class: 'stack grow' }, h('h2', { class: 'prof-name' }, fullName(s)),
        h('span', { class: 'muted small' }, [klassLabel(s.klass), ...classesOfStudent(sid).filter((c) => c.id !== s.klass).map((c) => c.name)].filter(Boolean).join(' · '), s.inactive ? ' · nicht mehr in der Klassenliste' : '')),
      h('div', { class: 'row gap6 no-print' },
        h('button', { class: 'btn ghost small', onclick: () => printProfile() }, '⎙ Drucken'),
        h('button', { class: 'btn ghost small', onclick: () => openStudentDialog(s, classId) }, 'Bearbeiten'))),
    h('div', { class: 'stats' },
      stat(String(notes.length), 'Notizen'),
      ...(!feature('mitarbeit') ? [] : subjects.length ? subjects : [null]).map((sub) => {
        const m = mitarbeitOf(sid, { date: today, subject: sub });
        return stat(h('span', null, h('span', { class: 'plus' }, `＋${m.plus}`), ' ', h('span', { class: 'minus' }, `－${m.minus}`)), `Mitarbeit${sub ? ' ' + subjectLabel(sub) : ''} · ${semesterLabel(today).replace(' Semester', '. Sem.').replace('..', '.')}`);
      }),
      feature('leistungen') ? stat(fmtAvg(avg(grades)), `Ø Leistungen (${grades.length})`) : null),
    talksSection(s, redraw),
    h('section', { class: 'stack gap8' },
      h('div', { class: 'row gap6 wrap no-print cat-filter' }, h('span', { class: 'muted small' }, 'Zeigen:'),
        h('button', { class: 'cat pick' + (!catFilter ? ' on' : ''), onclick: () => { catFilter = ''; redraw(); } }, `Alle ${notes.length}`),
        ...cats().map((c) => h('button', { class: 'cat pick' + (catFilter === c.id ? ' on' : ''), style: { '--cat': c.color }, onclick: () => { catFilter = catFilter === c.id ? '' : c.id; redraw(); } }, `${c.label} ${counts[c.id]}`))),
      h('div', { class: 'no-print' }, noteComposer({ classId: s.klass, date: today, preset: s, onSaved: redraw })),
      h('div', { class: 'timeline stack' }, shown.length ? shown.map((n) => noteItem(n, { where: true, onChange: redraw })) : h('p', { class: 'muted small' }, 'Keine Notizen.'))),
    feature('leistungen') && ass.length ? h('section', { class: 'stack gap6' },
      h('h3', { class: 'label' }, 'Leistungen'),
      ...ass.map((a) => {
        const g = resultGrade(a, sid);
        const v = a.results[sid];
        return h('a', { class: 'ass-row', href: `#/leistung/${a.id}` },
          h('span', { class: 'muted small date' }, dateText(a.date)),
          h('span', { class: 'subj-dot', style: subjectStyle(a.subject) }, subjectLabel(a.subject)),
          h('span', { class: 'grow' }, a.title || a.kind),
          a.mode === 'punkte' ? h('span', { class: 'muted small' }, `${v}/${a.max} P.`) : null,
          h('b', { class: 'grade g' + (g || '') }, g ?? '–'));
      }),
      h('p', { class: 'muted small' }, 'Ø nur zur Orientierung – keine Notenberechnung.')) : null,
    h('div', { class: 'row gap8 wrap no-print danger-zone' },
      h('span', { class: 'muted small grow' }, 'Datenschutz: Notizen nur sachlich formulieren. Verlässt ein Kind die Schule, hier löschen.'),
      h('button', {
        class: 'btn ghost danger small', onclick: () => {
          if (!confirm(`${fullName(s)} mit allen Notizen, Mitarbeit und Leistungen löschen?\n\nHinweis: Ältere Stände bleiben noch bis zu 30 Tage im OneDrive-Versionsverlauf.`)) return;
          deleteStudent(sid);
          location.hash = `#/klassen/${classId}`;
          toast('Gelöscht');
        },
      }, 'Schüler:in löschen')),
    h('p', { class: 'print-only muted small' }, `Ausdruck vom ${fmtDM(new Date())}${new Date().getFullYear()} – vertraulich`),
  );
  return box;
}

const stat = (value, label) => h('div', { class: 'stat' }, h('b', null, value), h('span', null, label));

function printProfile() {
  document.body.classList.add('print-profile');
  const done = () => { document.body.classList.remove('print-profile'); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  window.print();
}

// ── Schüler:in anlegen / bearbeiten ──

function openStudentDialog(s, classId) {
  const c = store.klass(classId);
  const isGroup = Boolean(c?.members?.length);
  const st = { vorname: s?.vorname || '', nachname: s?.nachname || '', klass: s?.klass || (isGroup ? '' : classId), inactive: Boolean(s?.inactive) };
  const own = store.classList().filter((x) => !x.members?.length);
  dialog(s ? 'Schüler:in bearbeiten' : 'Schüler:in hinzufügen',
    h('div', { class: 'row gap8' },
      h('label', { class: 'field grow' }, 'Vorname', h('input', { value: st.vorname, required: true, oninput: (e) => (st.vorname = e.target.value.trim()) })),
      h('label', { class: 'field grow' }, 'Nachname', h('input', { value: st.nachname, oninput: (e) => (st.nachname = e.target.value.trim()) }))),
    h('label', { class: 'field' }, 'Stammklasse', h('select', { onchange: (e) => (st.klass = e.target.value) },
      h('option', { value: '' }, '– wählen –'), own.map((x) => h('option', { value: x.id, selected: x.id === st.klass }, x.name)))),
    s ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.inactive, onchange: (e) => (st.inactive = e.target.checked) }), 'Nicht mehr in der Klasse (ausblenden)') : null,
    h('div', { class: 'row gap8 end' },
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: (e) => {
          if (!st.vorname || !st.klass) { e.preventDefault(); toast('Vorname und Klasse angeben'); return; }
          const id = store.save('students', { id: s?.id, ...st, deleted: false }, { render: true });
          if (isGroup && !s) store.saveClass({ id: classId, members: [...c.members, id] }, { render: true });
        },
      }, 'Speichern')));
}

// Gruppen (z. B. „4a/4b Gr. 2“): Mitglieder aus anderen Klassen wählen
function openMembers(classId) {
  const c = store.klass(classId);
  const chosen = new Set(c.members || []);
  const byClass = store.classList().filter((x) => x.id !== classId && !x.members?.length)
    .map((k) => [k, allStudents().filter((s) => s.klass === k.id && !s.inactive).sort(byName)]).filter(([, l]) => l.length);
  dialog(`Mitglieder · ${c.name}`,
    h('p', { class: 'muted small' }, 'Wer ist in dieser Gruppe? Die Kinder bleiben in ihrer Stammklasse.'),
    byClass.length ? h('div', { class: 'member-cols' }, byClass.map(([k, list]) => h('fieldset', { class: 'stack gap4' }, h('legend', null, k.name),
      list.map((s) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: chosen.has(s.id), onchange: (e) => (e.target.checked ? chosen.add(s.id) : chosen.delete(s.id)) }), fullName(s))))))
      : h('p', { class: 'muted' }, 'Zuerst die Stammklassen importieren.'),
    h('div', { class: 'row gap8 end' },
      h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen'),
      h('button', { class: 'btn', value: 'ok', onclick: () => store.saveClass({ id: classId, members: [...chosen] }, { render: true }) }, 'Übernehmen')),
  ).classList.add('wide');
}

// ── Import aus Excel / CSV ──

const nameKey = (v, n) => `${String(v).trim().toLowerCase()}|${String(n).trim().toLowerCase()}`;

export function openImport() {
  const body = h('div', { class: 'stack gap12' });
  const file = h('input', { type: 'file', accept: '.xlsx,.csv,.txt', 'aria-label': 'Datei wählen' });
  body.append(
    h('p', { class: 'muted small' }, 'Excel (.xlsx) oder CSV mit den Spalten Vorname, Nachname, Klasse. Übernommen werden nur deine Klassen – alle anderen werden übersprungen. Kinder, die in einer neuen Liste fehlen, werden nur markiert, nicht gelöscht.'),
    file);
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const rows = await readTable(f);
      if (!rows.length) throw new Error('Die Datei ist leer.');
      showMapping(body, rows);
    } catch (e) {
      console.error(e);
      toast('Datei konnte nicht gelesen werden: ' + (e.message || e));
    }
  });
  const dlg = dialog('Klassenliste importieren', body, h('div', { class: 'row end' }, h('button', { class: 'btn ghost', value: 'cancel' }, 'Schließen')));
  dlg.classList.add('wide');
}

function showMapping(body, rows) {
  const det = detectColumns(rows);
  const map = { vorname: det.vorname, nachname: det.nachname, klasse: det.klasse };
  let fixedClass = '';
  const head = det.header >= 0 ? rows[det.header] : null;
  const width = Math.max(...rows.slice(0, 30).map((r) => r.length));
  const colName = (i) => (head?.[i] ? `${head[i]}` : `Spalte ${String.fromCharCode(65 + i)}`);
  const colSel = (key, allowNone) => h('select', { onchange: (e) => { map[key] = Number(e.target.value); fixedLabel.hidden = map.klasse >= 0; preview(); } },
    allowNone ? h('option', { value: '-1', selected: map[key] < 0 }, '– keine (Klasse unten wählen) –') : null,
    Array.from({ length: width }, (_, i) => h('option', { value: String(i), selected: map[key] === i }, colName(i))));
  const own = store.classList().filter((c) => !c.members?.length);
  const out = h('div', { class: 'stack gap8' });
  const fixedLabel = h('label', { class: 'field', hidden: map.klasse >= 0 }, 'Alle in diese Klasse',
    h('select', { onchange: (e) => { fixedClass = e.target.value; preview(); } }, h('option', { value: '' }, '– wählen –'), own.map((c) => h('option', { value: c.id }, c.name))));

  const plan = () => {
    const data = rows.slice(det.header + 1).filter((r) => String(r[map.vorname] || '').trim() || String(r[map.nachname] || '').trim());
    const ownByNorm = new Map(own.map((c) => [normClass(c.name), c]));
    const perClass = new Map();
    const skipped = new Map();
    for (const r of data) {
      const raw = map.klasse >= 0 ? r[map.klasse] : null;
      const c = map.klasse >= 0 ? ownByNorm.get(normClass(raw)) : store.klass(fixedClass);
      if (!c) { const k = String(raw || '?').trim(); skipped.set(k, (skipped.get(k) || 0) + 1); continue; }
      if (!perClass.has(c.id)) perClass.set(c.id, []);
      perClass.get(c.id).push({ vorname: String(r[map.vorname] || '').trim(), nachname: String(r[map.nachname] || '').trim() });
    }
    const result = [];
    for (const [cid, list] of perClass) {
      const existing = allStudents().filter((s) => s.klass === cid);
      const ex = new Map(existing.map((s) => [nameKey(s.vorname, s.nachname), s]));
      const seen = new Set();
      const add = [], back = [];
      for (const p of list) {
        const k = nameKey(p.vorname, p.nachname);
        if (seen.has(k)) continue;
        seen.add(k);
        const s = ex.get(k);
        if (!s) add.push(p); else if (s.inactive) back.push(s);
      }
      const missing = existing.filter((s) => !s.inactive && !seen.has(nameKey(s.vorname, s.nachname)));
      result.push({ cid, total: seen.size, add, back, missing });
    }
    return { result, skipped };
  };

  const preview = () => {
    if (map.klasse < 0 && !fixedClass) { setKids(out, h('p', { class: 'muted small' }, 'Keine Klassen-Spalte: bitte die Klasse wählen.')); return; }
    const { result, skipped } = plan();
    const n = result.reduce((a, r) => a + r.add.length + r.back.length, 0);
    const changes = n + result.reduce((a, r) => a + r.missing.length, 0);
    setKids(out, 
      result.length ? h('table', { class: 'imp-table' },
        h('tr', null, h('th', null, 'Klasse'), h('th', null, 'in der Liste'), h('th', null, 'neu'), h('th', null, 'fehlen (werden markiert)')),
        result.map((r) => h('tr', null, h('td', null, h('b', null, klassLabel(r.cid))), h('td', null, String(r.total)),
          h('td', null, r.add.length + r.back.length ? `＋${r.add.length + r.back.length}` : '–'),
          h('td', null, r.missing.length ? r.missing.map(fullName).join(', ') : '–'))))
        : h('p', { class: 'notice small' }, 'In der Datei wurde keine deiner Klassen gefunden. Stimmt die Klassen-Spalte? Heißen die Klassen gleich wie in den Einstellungen?'),
      skipped.size ? h('p', { class: 'muted small' }, `Übersprungen (nicht deine Klassen): ${[...skipped.keys()].sort((a, b) => a.localeCompare(b, 'de', { numeric: true })).join(', ')}`) : null,
      h('div', { class: 'row end' }, h('button', {
        class: 'btn', type: 'button', disabled: !changes, onclick: () => {
          for (const r of result) {
            for (const p of r.add) store.save('students', { vorname: p.vorname, nachname: p.nachname, klass: r.cid });
            for (const s of r.back) store.save('students', { id: s.id, inactive: false });
            for (const s of r.missing) store.save('students', { id: s.id, inactive: true });
          }
          store.changed({ render: true });
          toast(`${n} SuS übernommen`);
          body.closest('dialog')?.close();
        },
      }, n ? `${n} SuS übernehmen` : changes ? 'Änderungen übernehmen' : 'Nichts Neues')),
    );
  };

  setKids(body, 
    h('div', { class: 'row gap8 wrap' },
      h('label', { class: 'field grow' }, 'Vorname', colSel('vorname')),
      h('label', { class: 'field grow' }, 'Nachname', colSel('nachname')),
      h('label', { class: 'field grow' }, 'Klasse', colSel('klasse', true))),
    fixedLabel,
    out);
  preview();
}

// ── Leistungsfeststellungen ──

function assessmentList(classId) {
  const all = Object.values(store.doc.assessments).filter((a) => live(a) && a.klass === classId);
  const subjects = [...new Set(all.map((a) => a.subject))];
  const list = all.filter((a) => !subjFilter || a.subject === subjFilter).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const n = studentsOf(classId).length;
  return h('div', { class: 'panel stack gap10 ass-list' },
    h('div', { class: 'row gap6 wrap' },
      subjects.length > 1 ? [h('button', { class: 'cat pick' + (!subjFilter ? ' on' : ''), onclick: () => { subjFilter = ''; store.emit({ local: true }); } }, 'Alle'),
        ...subjects.map((s) => h('button', { class: 'cat pick' + (subjFilter === s ? ' on' : ''), style: { '--cat': store.subject(s)?.color || '#5B6472' }, onclick: () => { subjFilter = s; store.emit({ local: true }); } }, subjectLabel(s)))] : null,
      h('div', { class: 'grow' }),
      h('button', { class: 'btn small', onclick: () => newAssessment(classId) }, '+ Leistungsfeststellung')),
    list.length ? list.map((a) => {
      const gs = Object.keys(a.results || {}).map((sid) => resultGrade(a, sid)).filter((g) => g != null);
      return h('a', { class: 'ass-row', href: `#/leistung/${a.id}` },
        h('span', { class: 'muted small date' }, dateText(a.date)),
        h('span', { class: 'subj-dot', style: subjectStyle(a.subject) }, subjectLabel(a.subject)),
        h('span', { class: 'grow' }, h('b', null, a.title || '(ohne Titel)'), h('span', { class: 'muted small' }, ` · ${a.kind}`)),
        h('span', { class: 'muted small' }, `${gs.length}/${n} eingetragen · Ø ${fmtAvg(avg(gs))}`));
    }) : h('p', { class: 'muted' }, 'Noch keine Tests, Projekte oder Abgaben eingetragen.'));
}

function newAssessment(classId) {
  const subj = subjFilter || Object.values(store.doc.lessons).find((l) => l.klass === classId && l.subject)?.subject || store.subjectList()[0]?.id || '';
  const id = store.save('assessments', { klass: classId, subject: subj, title: '', date: todayYmd(), kind: 'Test', mode: 'note', max: 20, results: {} });
  location.hash = `#/leistung/${id}`;
}

export const KINDS = ['Test', 'Projekt', 'Abgabe', 'Mündlich', 'Sonstiges'];

export function renderAssessment(root, id) {
  const a = store.doc.assessments[id];
  if (!live(a)) { root.replaceChildren(h('section', { class: 'page' }, h('p', null, 'Nicht gefunden. '), h('a', { href: '#/klassen' }, 'Zu den Klassen'))); return; }
  const save = (patch, render = false) => store.save('assessments', { id, ...patch }, { render });
  const list = studentsOf(a.klass).filter((s) => !s.inactive || a.results?.[s.id] !== undefined);
  const summary = h('div', { class: 'ass-summary' });
  const drawSummary = () => {
    const cur = store.doc.assessments[id];
    const gs = list.map((s) => resultGrade(cur, s.id)).filter((g) => g != null);
    const dist = [1, 2, 3, 4, 5].map((g) => gs.filter((x) => x === g).length);
    setKids(summary, 
      h('span', null, `${gs.length} von ${list.length} eingetragen`),
      h('span', null, 'Ø ', h('b', null, fmtAvg(avg(gs)))),
      h('span', { class: 'dist' }, dist.map((n, i) => h('span', { class: `g${i + 1}` }, `${i + 1}: ${n}`))));
  };
  const rows = list.map((s) => {
    const gradeOut = h('b', { class: 'grade' });
    const showGrade = () => { const g = resultGrade(store.doc.assessments[id], s.id); gradeOut.textContent = g ?? '–'; gradeOut.className = 'grade g' + (g || ''); };
    const v = a.results?.[s.id] ?? '';
    const input = a.mode === 'punkte'
      ? h('input', { type: 'number', min: '0', max: String(a.max || ''), step: '0.5', value: v, class: 'pts', 'aria-label': `Punkte ${fullName(s)}` })
      : h('input', { inputmode: 'numeric', maxlength: '1', value: v, class: 'pts', 'aria-label': `Note ${fullName(s)}`, placeholder: '1–5' });
    input.addEventListener('input', () => {
      let val = input.value.trim();
      if (a.mode !== 'punkte' && val && !/^[1-5]$/.test(val)) { input.value = ''; val = ''; }
      const r = { ...(store.doc.assessments[id].results || {}) };
      if (val === '') delete r[s.id]; else r[s.id] = a.mode === 'punkte' ? Number(val) : val;
      save({ results: r });
      showGrade(); drawSummary();
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const all = [...root.querySelectorAll('input.pts')]; all[all.indexOf(input) + 1]?.focus(); } });
    showGrade();
    return h('div', { class: 'ass-grid-row' + (s.inactive ? ' inactive' : '') }, h('span', { class: 'grow' }, `${s.nachname} ${s.vorname}`), input,
      a.mode === 'punkte' ? h('span', { class: 'muted small' }, `/ ${a.max}`) : null, a.mode === 'punkte' ? gradeOut : null);
  });
  drawSummary();
  const scale = a.scale || [90, 80, 65, 50];
  root.replaceChildren(h('section', { class: 'page assessment stack gap14' },
    h('a', { class: 'link-btn', href: `#/klassen/${a.klass}/leistungen` }, `‹ ${klassLabel(a.klass)} · Leistungen`),
    h('input', { class: 'title-input', value: a.title, placeholder: 'Titel, z. B. Test: Ordner & Dateien', 'aria-label': 'Titel', oninput: (e) => save({ title: e.target.value }) }),
    h('div', { class: 'row gap8 wrap' },
      h('label', { class: 'field' }, 'Datum', h('input', { type: 'date', value: a.date, onchange: (e) => save({ date: e.target.value }) })),
      h('label', { class: 'field' }, 'Art', h('select', { onchange: (e) => save({ kind: e.target.value }) }, KINDS.map((k) => h('option', { selected: a.kind === k }, k)))),
      h('label', { class: 'field' }, 'Fach', h('select', { onchange: (e) => save({ subject: e.target.value }) }, store.subjectList().map((s) => h('option', { value: s.id, selected: a.subject === s.id }, s.name)))),
      h('div', { class: 'field' }, 'Bewertung', h('div', { class: 'seg' },
        h('button', { class: 'seg-btn' + (a.mode !== 'punkte' ? ' on' : ''), onclick: () => a.mode === 'punkte' && switchMode('note') }, 'Note 1–5'),
        h('button', { class: 'seg-btn' + (a.mode === 'punkte' ? ' on' : ''), onclick: () => a.mode !== 'punkte' && switchMode('punkte') }, 'Punkte'))),
      a.mode === 'punkte' ? h('label', { class: 'field' }, 'max. Punkte', h('input', { type: 'number', min: '1', value: a.max, class: 'pts', onchange: (e) => save({ max: Number(e.target.value) || 1 }, true) })) : null),
    a.mode === 'punkte' ? h('p', { class: 'muted small' }, `Schlüssel: ab ${scale[0]} % → 1 · ab ${scale[1]} % → 2 · ab ${scale[2]} % → 3 · ab ${scale[3]} % → 4 · darunter 5  `,
      h('button', { class: 'link-btn small', onclick: () => {
        const v = prompt('Prozentgrenzen für 1, 2, 3, 4 (mit Beistrich getrennt):', scale.join(', '));
        if (!v) return;
        const nums = v.split(/[,;\s]+/).map(Number).filter((x) => !Number.isNaN(x));
        if (nums.length !== 4) { toast('Bitte genau 4 Zahlen'); return; }
        save({ scale: nums }, true);
      } }, 'ändern')) : null,
    summary,
    list.length ? h('div', { class: 'ass-grid panel' }, rows) : h('p', { class: 'muted' }, 'Diese Klasse hat noch keine SuS.'),
    h('div', { class: 'row gap8' }, h('div', { class: 'grow' }), h('button', {
      class: 'btn ghost danger small', onclick: () => { if (confirm('Diese Leistungsfeststellung löschen?')) { save({ deleted: true }); location.hash = `#/klassen/${a.klass}/leistungen`; } },
    }, 'Löschen'))));

  function switchMode(mode) {
    if (Object.keys(a.results || {}).length && !confirm('Bewertungsart wechseln? Die eingetragenen Werte werden geleert.')) return;
    save({ mode, results: {} }, true);
  }
}
