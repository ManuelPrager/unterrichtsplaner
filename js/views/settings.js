import { h, uid, toast, SUBJECT_COLORS, CLASS_COLORS, getStart, setStart } from '../util.js';
import { store, normalize, merge, DEFAULT_REFLECTION, DEFAULT_TIMESLOTS, DEFAULT_NOTE_CATS, stufeOf } from '../store.js';
import { klassColor } from './common.js';
import { tileOptions } from './week.js';
import { ferienList, DEFAULT_FERIEN } from '../ferien.js';
import { currentAccount, logout } from '../auth.js';
import { getTheme, setTheme } from '../theme.js';
import { syncNow, isDirty } from '../sync.js';

export function renderSettings(root) {
  const doc = store.doc;
  const rerender = () => renderSettings(root);

  // ── Fächer ──
  const subjects = h('div', { class: 'stack gap8' }, store.subjectList().map((s) => h('div', { class: 'list-row' },
    h('div', { class: 'swatches', role: 'group', 'aria-label': `Farbe für ${s.name}` }, SUBJECT_COLORS.map((c) => h('button', {
      class: 'swatch' + (s.color === c ? ' on' : ''), style: { '--c': c }, 'aria-label': `Farbe ${c}`,
      onclick: () => { store.saveSubject({ id: s.id, color: c }); rerender(); },
    }))),
    h('input', { class: 'grow', value: s.name, 'aria-label': 'Fachname', onchange: (e) => store.saveSubject({ id: s.id, name: e.target.value.trim() || s.name }) }),
    h('input', { class: 'short', value: s.short || '', placeholder: 'Kürzel', 'aria-label': 'Kürzel', onchange: (e) => store.saveSubject({ id: s.id, short: e.target.value.trim() }) }),
    h('button', { class: 'x-btn', 'aria-label': `${s.name} löschen`, onclick: () => { if (confirm(`Fach „${s.name}“ löschen?`)) { store.saveSubject({ id: s.id, deleted: true }); rerender(); } } }, '×'),
  )));
  const newSubject = h('form', {
    class: 'row gap8', onsubmit: (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const name = String(f.get('name')).trim();
      if (!name) return;
      const used = store.subjectList().map((s) => s.color);
      store.saveSubject({ name, short: String(f.get('short')).trim(), color: SUBJECT_COLORS.find((c) => !used.includes(c)) || SUBJECT_COLORS[0] });
      rerender();
    },
  }, h('input', { name: 'name', class: 'grow', placeholder: 'Neues Fach, z. B. Digitale Grundbildung', 'aria-label': 'Neues Fach' }),
  h('input', { name: 'short', class: 'short', placeholder: 'DGB', 'aria-label': 'Kürzel' }),
  h('button', { class: 'btn' }, 'Hinzufügen'));

  // ── Klassen ──
  const classes = h('div', { class: 'stack gap8' }, store.classList().map((c) => h('div', { class: 'list-row' },
    h('div', { class: 'swatches', role: 'group', 'aria-label': `Etikettfarbe für ${c.name}` }, CLASS_COLORS.map((col) => h('button', {
      class: 'swatch' + (klassColor(c.id) === col ? ' on' : ''), style: { '--c': col }, 'aria-label': `Farbe ${col}`,
      onclick: () => { store.saveClass({ id: c.id, color: col }); rerender(); },
    }))),
    h('input', { class: 'grow', value: c.name, 'aria-label': 'Klasse', onchange: (e) => { store.saveClass({ id: c.id, name: e.target.value.trim() || c.name }); rerender(); } }),
    h('span', { class: 'muted small nowrap' }, stufeOf(c.name) ? `${stufeOf(c.name)}. Stufe` : ''),
    h('button', { class: 'x-btn', 'aria-label': `${c.name} löschen`, onclick: () => { if (confirm(`Klasse ${c.name} löschen?`)) { store.saveClass({ id: c.id, deleted: true }); rerender(); } } }, '×'),
  )));
  const newClass = h('form', {
    class: 'row gap8', onsubmit: (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const name = String(f.get('name')).trim();
      if (!name) return;
      const used = store.classList().map((c) => klassColor(c.id));
      store.saveClass({ name, color: CLASS_COLORS.find((c) => !used.includes(c)) || CLASS_COLORS[0] });
      rerender();
    },
  }, h('input', { name: 'name', class: 'grow', placeholder: 'Neue Klasse, z. B. 2a', 'aria-label': 'Neue Klasse' }),
  h('button', { class: 'btn' }, 'Hinzufügen'));

  // ── Zeitraster ──
  const slots = doc.settings.timeslots;
  const saveSlots = (next) => {
    const sorted = [...next].sort((x, y) => x.start.localeCompare(y.start));
    store.setSettings({ timeslots: sorted }); rerender();
  };
  const timeInput = (t, field) => h('input', {
    type: 'time', class: 'time', value: t[field], 'aria-label': field === 'start' ? 'Beginn' : 'Ende',
    onchange: (e) => { if (e.target.value) saveSlots(slots.map((x) => (x.id === t.id ? { ...x, [field]: e.target.value } : x))); },
  });
  const lessonsOnly = slots.filter((t) => t.type === 'lesson');
  const lastLesson = lessonsOnly[lessonsOnly.length - 1];
  const raster = h('div', { class: 'stack gap6' }, slots.map((t) => h('div', { class: 'list-row ts-row' + (t.type === 'break' ? ' is-break' : '') },
    t.type === 'lesson'
      ? h('b', { class: 'ts-no' }, `${t.no}.`)
      : h('input', { class: 'ts-label', value: t.label, 'aria-label': 'Name der Pause', onchange: (e) => saveSlots(slots.map((x) => (x.id === t.id ? { ...x, label: e.target.value.trim() || 'Pause' } : x))) }),
    timeInput(t, 'start'), h('span', { class: 'muted' }, '–'), timeInput(t, 'end'),
    t.type === 'break' || t === lastLesson
      ? h('button', { class: 'x-btn', 'aria-label': t.type === 'break' ? `${t.label} entfernen` : `${t.no}. Stunde entfernen`, onclick: () => saveSlots(slots.filter((x) => x.id !== t.id)) }, '×')
      : h('span', { class: 'x-space' }),
  )));
  const addLesson = () => {
    const no = (lastLesson?.no || 0) + 1;
    const start = lastLesson?.end || '08:00';
    const [hh, mm] = start.split(':').map(Number);
    const endMin = hh * 60 + mm + 50;
    const end = `${String(Math.floor(endMin / 60) % 24).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
    saveSlots([...slots, { id: 'L' + uid(), type: 'lesson', no, start, end }]);
  };
  const addBreak = () => {
    const start = prompt('Pause beginnt um (z. B. 09:25):', '09:25');
    if (!start || !/^\d{1,2}:\d{2}$/.test(start)) return;
    const end = prompt('Pause endet um:', start);
    if (!end || !/^\d{1,2}:\d{2}$/.test(end)) return;
    const pad = (x) => x.padStart(5, '0');
    saveSlots([...slots, { id: 'P' + uid(), type: 'break', label: 'Pause', start: pad(start), end: pad(end) }]);
  };

  // ── Reflexionsfelder ──
  const fields = doc.settings.reflection;
  const saveFields = (next) => { store.setSettings({ reflection: next }); rerender(); };
  const reflList = h('div', { class: 'stack gap8' }, fields.map((f, i) => h('div', { class: 'list-row' },
    h('input', { class: 'grow', value: f.label, 'aria-label': 'Feldname', onchange: (e) => saveFields(fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x))) }),
    f.type === 'text' ? h('span', { class: 'muted small grow' }, 'Freitext') :
      h('input', { class: 'grow', value: f.options.join(', '), 'aria-label': 'Auswahl (mit Komma getrennt)', onchange: (e) => saveFields(fields.map((x, j) => (j === i ? { ...x, options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } : x))) }),
    h('button', { class: 'x-btn', 'aria-label': 'Feld entfernen', onclick: () => saveFields(fields.filter((_, j) => j !== i)) }, '×'),
  )));
  const newField = h('form', {
    class: 'row gap8 wrap', onsubmit: (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const label = String(f.get('label')).trim();
      if (!label) return;
      const opts = String(f.get('options')).split(',').map((s) => s.trim()).filter(Boolean);
      saveFields([...fields, { id: uid(), label, type: opts.length ? 'choice' : 'text', options: opts }]);
    },
  }, h('input', { name: 'label', class: 'grow', placeholder: 'Neues Feld, z. B. Lautstärke', 'aria-label': 'Neues Reflexionsfeld' }),
  h('input', { name: 'options', class: 'grow', placeholder: 'Auswahl: ruhig, ok, laut (leer = Freitext)', 'aria-label': 'Auswahlmöglichkeiten' }),
  h('button', { class: 'btn' }, 'Hinzufügen'));

  // ── Notiz-Arten (SuS-Notizen) ──
  const ncats = doc.settings.noteCats;
  const saveCats = (next) => { store.setSettings({ noteCats: next }); rerender(); };
  const catList = h('div', { class: 'stack gap8' }, ncats.map((c, i) => h('div', { class: 'list-row' },
    h('input', { type: 'color', value: c.color, 'aria-label': `Farbe ${c.label}`, onchange: (e) => saveCats(ncats.map((x, j) => (j === i ? { ...x, color: e.target.value } : x))) }),
    h('input', { class: 'grow', value: c.label, 'aria-label': 'Name der Notiz-Art', onchange: (e) => saveCats(ncats.map((x, j) => (j === i ? { ...x, label: e.target.value.trim() || x.label } : x))) }),
    h('button', { class: 'x-btn', 'aria-label': `${c.label} entfernen`, onclick: () => { if (ncats.length > 1 && confirm(`„${c.label}“ entfernen? Bestehende Notizen behalten ihren Text.`)) saveCats(ncats.filter((_, j) => j !== i)); } }, '×'))));
  const newCat = h('form', {
    class: 'row gap8 wrap', onsubmit: (e) => {
      e.preventDefault();
      const label = String(new FormData(e.target).get('label')).trim();
      if (!label) return;
      saveCats([...ncats, { id: uid(), label, color: CLASS_COLORS[ncats.length % CLASS_COLORS.length] }]);
    },
  }, h('input', { name: 'label', class: 'grow', placeholder: 'Neue Art, z. B. Hausübung, Förderung', 'aria-label': 'Neue Notiz-Art' }), h('button', { class: 'btn' }, 'Hinzufügen'));

  // ── Ferien & schulfreie Tage ──
  const fl = ferienList(doc);
  const saveFerien = (next) => { store.setSettings({ ferien: next }); rerender(); };
  const KIND = { ferien: 'Ferien', frei: 'schulfrei', start: 'Schulbeginn' };
  const ferienRows = h('div', { class: 'stack gap6' }, fl.map((f) => h('div', { class: 'list-row ferien-row' },
    h('input', { class: 'grow', value: f.label, 'aria-label': 'Bezeichnung', onchange: (e) => saveFerien(fl.map((x) => (x.id === f.id ? { ...x, label: e.target.value.trim() || x.label } : x))) }),
    h('input', { type: 'date', class: 'date', value: f.from, 'aria-label': `${f.label} von`, onchange: (e) => saveFerien(fl.map((x) => (x.id === f.id ? { ...x, from: e.target.value, to: x.to < e.target.value ? e.target.value : x.to } : x))) }),
    f.kind === 'start' ? h('span', { class: 'date muted small' }) : h('input', { type: 'date', class: 'date', value: f.to, 'aria-label': `${f.label} bis`, onchange: (e) => saveFerien(fl.map((x) => (x.id === f.id ? { ...x, to: e.target.value } : x))) }),
    h('span', { class: 'muted small kind' }, KIND[f.kind] || ''),
    h('button', { class: 'x-btn', 'aria-label': `${f.label} entfernen`, onclick: () => { if (confirm(`„${f.label}“ entfernen?`)) saveFerien(fl.filter((x) => x.id !== f.id)); } }, '×'))));
  const newFree = h('form', {
    class: 'row gap8 wrap', onsubmit: (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const label = String(fd.get('label')).trim(), from = String(fd.get('from')), to = String(fd.get('to') || from);
      if (!label || !from) { toast('Bezeichnung und Datum angeben'); return; }
      saveFerien([...fl, { id: uid(), kind: fd.get('kind') === 'ferien' ? 'ferien' : 'frei', label, from, to: to < from ? from : to }]);
    },
  }, h('input', { name: 'label', class: 'grow', placeholder: 'z. B. Schulautonom frei', 'aria-label': 'Bezeichnung' }),
  h('input', { name: 'from', type: 'date', class: 'date', 'aria-label': 'von' }),
  h('input', { name: 'to', type: 'date', class: 'date', 'aria-label': 'bis (optional)' }),
  h('select', { name: 'kind', class: 'small-select', 'aria-label': 'Art' }, h('option', { value: 'frei' }, 'schulfrei'), h('option', { value: 'ferien' }, 'Ferien')),
  h('button', { class: 'btn' }, 'Hinzufügen'));

  // ── Sicherung ──
  const download = () => {
    const blob = new Blob([JSON.stringify(store.doc, null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `planer-sicherung-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.appendChild(a); a.click(); a.remove();
  };
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'sr', id: 'restore', onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const data = normalize(JSON.parse(await file.text()));
        if (!confirm('Sicherung mit den aktuellen Daten zusammenführen? (Neuere Einträge gewinnen.)')) return;
        store.replace(merge(store.doc, data), { local: true });
        store.changed();
        toast('Sicherung übernommen');
      } catch { alert('Die Datei konnte nicht gelesen werden.'); }
    },
  });

  const theme = getTheme();
  const acc = currentAccount();
  const modeText = { own: 'Eigenes Gerät – Daten auch offline gespeichert', shared: 'Schul-PC – nichts wird auf dem Gerät gespeichert', demo: 'Demo – Daten nur in diesem Browser' }[store.mode];

  root.replaceChildren(h('section', { class: 'page settings stack gap18' },
    h('h1', null, 'Einstellungen'),
    card('Fächer', h('p', { class: 'muted small' }, 'Die Farbe bestimmt die Farbe der Kacheln.'), subjects, newSubject),
    card('Klassen', h('p', { class: 'muted small' }, 'Die Farbe ist das Etikett der Klasse in den Kacheln. Die Schulstufe ergibt sich aus dem Namen (1a → 5. Stufe).'), classes, newClass),
    card('Zeitraster', h('p', { class: 'muted small' }, 'Uhrzeiten der Stunden und Pausen. Pausen brauchst du für Pausenaufsichten.'), raster,
      h('div', { class: 'row gap8 wrap' },
        h('button', { class: 'btn ghost small', onclick: addLesson }, '+ Stunde am Ende'),
        h('button', { class: 'btn ghost small', onclick: addBreak }, '+ Pause'),
        h('button', { class: 'link-btn', onclick: () => { if (confirm('Zeitraster auf den Standard zurücksetzen?')) saveSlots(DEFAULT_TIMESLOTS); } }, 'Standard wiederherstellen'))),
    card('Kacheln in der Wochenansicht', tileOptions()),
    card('Auswahl nach der Stunde', h('p', { class: 'muted small', id: 'reflexion' }, 'z. B. Zeitplanung, Stoff geschafft. Auswahlfelder erscheinen als Knöpfe, Felder ohne Auswahl als Freitext.'), reflList, newField,
      h('button', { class: 'link-btn', onclick: () => { if (confirm('Standardfelder wiederherstellen?')) saveFields(DEFAULT_REFLECTION); } }, 'Standardfelder wiederherstellen')),
    card('SuS: Fairness & Frühwarnungen',
      h('label', { class: 'row gap8 center' }, h('span', { class: 'grow' }, '⏱ „Lange nichts erfasst“ ab'),
        h('select', { class: 'small-select', onchange: (e) => store.setSettings({ sus: { ...store.doc.settings.sus, fairWeeks: Number(e.target.value) } }) },
          [0, 2, 3, 4, 6, 8].map((w) => h('option', { value: String(w), selected: Number(store.doc.settings.sus.fairWeeks) === w }, w ? `${w} Wochen` : 'aus')))),
      h('p', { class: 'muted small' }, 'Zählt Notizen und Mitarbeit. Erscheint im Raster, im Überblick und unter „Heute“.'),
      h('div', { class: 'row gap8 wrap' },
        h('label', { class: 'field' }, 'Frist Frühwarnungen 1. Semester', h('input', { type: 'date', value: store.doc.settings.sus.fwFrist1, onchange: (e) => store.setSettings({ sus: { ...store.doc.settings.sus, fwFrist1: e.target.value } }) })),
        h('label', { class: 'field' }, 'Frist Frühwarnungen 2. Semester', h('input', { type: 'date', value: store.doc.settings.sus.fwFrist2, onchange: (e) => store.setSettings({ sus: { ...store.doc.settings.sus, fwFrist2: e.target.value } }) }))),
      h('p', { class: 'muted small' }, 'So, wie eure Schule sie vorgibt. Noch nicht verschickte Frühwarnungen zeigen die Frist unter „Heute“.')),
    card('Arten von SuS-Notizen', h('p', { class: 'muted small' }, 'Zum Einordnen und Filtern im Profil eines Kindes.'), catList, newCat,
      h('button', { class: 'link-btn', onclick: () => { if (confirm('Standard-Arten wiederherstellen?')) saveCats(DEFAULT_NOTE_CATS); } }, 'Standard wiederherstellen')),
    card('Ferien & schulfreie Tage', h('p', { class: 'muted small' }, 'Vorausgefüllt für Niederösterreich 2026/27 – bitte mit dem Schulkalender abgleichen und schulautonome Tage ergänzen. Daraus rechnen der Countdown und später der Jahresplan.'), ferienRows, newFree,
      h('button', { class: 'link-btn', onclick: () => { if (confirm('Ferientermine auf NÖ 2026/27 zurücksetzen?')) saveFerien(DEFAULT_FERIEN); } }, 'NÖ-Standard wiederherstellen')),
    card('Startseite auf diesem Gerät',
      h('p', { class: 'muted small' }, 'Gilt nur für dieses Gerät – z. B. am iPhone „Heute“, am PC „Woche“.'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Startseite' }, [['woche', 'Woche'], ['heute', 'Heute']].map(([v, t]) =>
        h('button', { class: 'seg-btn' + (getStart() === v ? ' on' : ''), onclick: () => { setStart(v, store.mode === 'shared'); rerender(); } }, t)))),
    card('Darstellung',
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Farbschema' }, [['light', 'Hell'], ['dark', 'Dunkel'], ['system', 'wie Gerät']].map(([v, t]) =>
        h('button', { class: 'seg-btn' + (theme === v ? ' on' : ''), onclick: () => { setTheme(v); rerender(); } }, t)))),
    card('Datensicherung',
      h('p', { class: 'muted small' }, 'Deine Daten liegen in OneDrive (mit Versionsverlauf). Zusätzlich kannst du jederzeit eine Sicherungsdatei herunterladen.'),
      h('div', { class: 'row gap8 wrap' },
        h('button', { class: 'btn ghost', onclick: download }, 'Sicherung herunterladen'),
        h('label', { class: 'btn ghost', for: 'restore' }, 'Sicherung einspielen'), fileInput)),
    card('Konto & Gerät',
      h('p', null, acc ? `Angemeldet als ${acc.username}` : 'Nicht angemeldet'),
      h('p', { class: 'muted small' }, modeText),
      h('button', {
        class: 'btn danger', onclick: async () => {
          const msg = store.mode === 'demo' ? 'Demo beenden und Demo-Daten löschen?' : 'Abmelden? Die auf diesem Gerät gespeicherte Kopie wird gelöscht (in OneDrive bleibt alles).';
          if (!confirm(msg)) return;
          if (store.mode !== 'demo' && isDirty()) {
            await syncNow();
            if (isDirty() && !confirm('Noch nicht alles ist in OneDrive gespeichert (offline?). Trotzdem abmelden? Ungespeicherte Änderungen gehen dann verloren.')) return;
          }
          store.clearLocal();
          await logout();
        },
      }, store.mode === 'demo' ? 'Demo beenden' : 'Abmelden')),
  ));
  if (location.hash.endsWith('#reflexion')) { const r = document.getElementById('reflexion'); if (r) { r.scrollIntoView(); } }
}

function card(title, ...children) {
  return h('div', { class: 'panel stack gap12' }, h('h2', null, title), ...children);
}
