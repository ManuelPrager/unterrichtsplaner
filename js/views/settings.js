import { h, uid, toast, SUBJECT_COLORS } from '../util.js';
import { store, normalize, merge, DEFAULT_REFLECTION } from '../store.js';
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
    h('input', { class: 'grow', value: c.name, 'aria-label': 'Klasse', onchange: (e) => store.saveClass({ id: c.id, name: e.target.value.trim() || c.name }) }),
    h('label', { class: 'row gap6 small' }, 'Stufe',
      h('input', { class: 'short', type: 'number', min: 1, max: 13, value: c.stufe || '', onchange: (e) => store.saveClass({ id: c.id, stufe: Number(e.target.value) || null }) })),
    h('button', { class: 'x-btn', 'aria-label': `${c.name} löschen`, onclick: () => { if (confirm(`Klasse ${c.name} löschen?`)) { store.saveClass({ id: c.id, deleted: true }); rerender(); } } }, '×'),
  )));
  const newClass = h('form', {
    class: 'row gap8', onsubmit: (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const name = String(f.get('name')).trim();
      if (!name) return;
      store.saveClass({ name, stufe: Number(f.get('stufe')) || null });
      rerender();
    },
  }, h('input', { name: 'name', class: 'grow', placeholder: 'Neue Klasse, z. B. 2a', 'aria-label': 'Neue Klasse' }),
  h('input', { name: 'stufe', class: 'short', type: 'number', min: 1, max: 13, placeholder: 'Stufe', 'aria-label': 'Schulstufe' }),
  h('button', { class: 'btn' }, 'Hinzufügen'));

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
    card('Fächer', subjects, newSubject),
    card('Klassen', classes, newClass),
    card('Stundenplan',
      h('label', { class: 'row gap8' }, 'Stunden pro Tag',
        h('input', { class: 'short', type: 'number', min: 1, max: 12, value: doc.settings.periods, onchange: (e) => store.setSettings({ periods: Math.min(12, Math.max(1, Number(e.target.value) || 6)) }) }))),
    card('Reflexionsfelder', h('p', { class: 'muted small', id: 'reflexion' }, 'Auswahlfelder erscheinen als Knöpfe, Felder ohne Auswahl als Freitext.'), reflList, newField,
      h('button', { class: 'link-btn', onclick: () => { if (confirm('Standardfelder wiederherstellen?')) saveFields(DEFAULT_REFLECTION); } }, 'Standardfelder wiederherstellen')),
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
  if (location.hash.endsWith('#reflexion')) document.getElementById('reflexion')?.scrollIntoView();
}

function card(title, ...children) {
  return h('div', { class: 'panel stack gap12' }, h('h2', null, title), ...children);
}
