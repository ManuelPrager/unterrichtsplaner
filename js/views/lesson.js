import { h, autoGrow, debounce, uid, toast, safeUrl, fmtSize } from '../util.js';
import { store, slotTime, dayTiles, knownSchwerpunkte, knownRooms, previousHint, nextNo, moveLessons, lessonNos, slotFor, hasContent, copyLesson, COPY_FIELDS, fileUsedElsewhere, templateDiff, adoptTemplate } from '../store.js';
import { parseYmd, weekKey, weekday, DAYS, DAYS_LONG, fmtDM, weekNo, mondayOf, addDays, ymd } from '../dates.js';
import { subjectStyle, subjectLabel, klassLabel, klassChip, stufeText, periodText, timeText, svgIcon, isOneNote, notebookButton } from './common.js';
import { dialog } from './dialogs.js';
import { deleteFile, attachFiles, fileDropZone } from '../files.js';
import { makeDraggable } from '../drag.js';
import { lessonIdeasSection, ideaList, fitsSlot, ideaStatus } from './ideas.js';
import { BLOCKS, getLayout, saveLayout, foldOf, moveBlock, blockAvailable, HL_COLORS, colorOf } from './layout.js';
import { lessonPlanSection, planHeadline } from './planblock.js';
import { freeOn } from '../ferien.js';
import { susBlock, susFilled } from './sus.js';

const openMem = new Map();      // auf-/zugeklappte Bausteine (bis zum Neuladen)

export function renderLesson(root, date, period) {
  period = Number(period);
  const doc = store.doc;
  const d = parseYmd(date);
  const wk = weekKey(d);
  const entry = dayTiles(doc, date).find((e) => e.periods.includes(period));

  if (!entry) {
    root.replaceChildren(h('section', { class: 'page' },
      h('p', null, 'Zu dieser Zeit ist keine Stunde eingetragen.'),
      h('a', { class: 'btn', href: `#/woche/${wk}` }, 'Zurück zur Woche')));
    return;
  }
  const { slot, periods } = entry;
  if (slot.period !== period) { location.replace(`#/stunde/${date}/${slot.period}`); return; }
  const key = slot.key;
  const rerender = () => renderLesson(root, date, period);
  const write = (patch, opts) => store.editSlot(slot, patch, opts);
  const lesson = () => store.doc.lessons[key] || {};
  const l = lesson();
  const ab = doc.weeks[wk]?.ab;
  const txt = (field, el, ms = 400) => {
    const w = debounce((v) => write({ [field]: v }), ms);
    el.addEventListener('input', () => w(el.value));
    el.addEventListener('change', () => { w.cancel(); write({ [field]: el.value }); });
    return el;
  };

  // ── Kopf ──
  const spList = 'sp-list';
  const st = stufeText(slot.klass);
  // Läuft die Stunde gerade? → Restzeit im Kopf
  const tStart = slotTime(doc, periods[0])?.start, tEnd = slotTime(doc, periods[periods.length - 1])?.end;
  const mins = (hm) => { const [a, b] = String(hm).split(':').map(Number); return a * 60 + b; };
  const nowD0 = new Date();
  const nowMin = nowD0.getHours() * 60 + nowD0.getMinutes();
  const running = tStart && tEnd && slot.date === ymd(nowD0) && mins(tStart) <= nowMin && nowMin < mins(tEnd) && !l.entfaellt;
  const progress = running ? h('div', { class: 'hero-progress' },
    h('div', { class: 'hero-bar' }, h('div', { style: { width: `${Math.round(((nowMin - mins(tStart)) / (mins(tEnd) - mins(tStart))) * 100)}%` } })),
    h('b', null, `noch ${mins(tEnd) - nowMin} min`)) : null;

  const nav = lessonNav(doc, date, slot.key);
  const head = h('header', { class: 'lesson-hero lesson-head', style: subjectStyle(slot.subject) },
    nav,
    h('div', { class: 'crumbs' },
      h('a', { href: `#/woche/${wk}` }, `KW ${weekNo(wk)}${ab ? ' · ' + ab + '-Woche' : ''}`),
      ' › ', `${DAYS_LONG[weekday(d) - 1]} ${fmtDM(d)} › ${periodText(periods)} · ${timeText(doc, periods)}`,
      running ? h('span', { class: 'now-badge' }, 'JETZT') : null),
    txt('thema', h('input', { class: 'title-input', placeholder: 'Thema', value: l.thema || '', 'aria-label': 'Thema der Stunde' })),
    h('div', { class: 'row gap8 wrap hero-chips' },
      h('span', { class: 'chip subject' }, subjectLabel(slot.subject, true)),
      klassChip(slot.klass, true),
      st ? h('span', { class: 'chip' }, st) : null,
      periods.length > 1 ? h('span', { class: 'chip' }, 'Doppelstunde') : null,
      h('label', { class: 'chip input-chip' }, 'Raum: ',
        txt('raum', h('input', { list: 'rooms', value: slot.raum || '', placeholder: '', size: 12 }))),
      h('datalist', { id: 'rooms' }, knownRooms(doc).map((r) => h('option', { value: r }))),
      h('label', { class: 'chip input-chip' }, 'Schwerpunkt: ',
        txt('schwerpunkt', h('input', { list: spList, value: l.schwerpunkt || '', placeholder: '', size: 14 }))),
      h('datalist', { id: spList }, knownSchwerpunkte(doc, slot.subject).map((s) => h('option', { value: s })))),
    progress,
  );

  // ── Aktionen ──
  const actions = h('div', { class: 'row gap8 wrap lesson-actions' },
    slot.klass ? notebookButton(slot.klass) : null,
    periods.length > 1
      ? h('button', { class: 'btn ghost small', onclick: () => { write({ split: true, joinNext: false }); toast('Getrennt – nur diese Woche'); rerender(); } }, '✂ Doppelstunde trennen (diese Woche)')
      : entry.joinable ? h('button', { class: 'btn ghost small', onclick: () => { write({ joinNext: true, split: false }); rerender(); } }, `⛓ Mit der ${nextNo(doc, period)}. Stunde verbinden`) : null,
    h('button', { class: 'btn ghost small', onclick: () => openGroupDialog(entry) }, '✎ Fach/Klasse ändern …'),
    h('button', { class: 'btn ghost small', onclick: () => openCopyDialog(entry) }, '⧉ In andere Klasse kopieren …'),
    h('button', { class: 'btn ghost small', onclick: () => openMoveDialog(entry, wk) }, 'Verschieben …'),
    h('label', { class: 'chk' },
      h('input', { type: 'checkbox', checked: l.entfaellt, onchange: (e) => write({ entfaellt: e.target.checked }) }),
      'Stunde entfällt'),
    slot.extra ? h('button', {
      class: 'btn ghost small danger', onclick: () => {
        if (confirm('Diese Zusatzstunde löschen?')) { store.updateLesson(key, { deleted: true, extra: false }); location.hash = `#/woche/${wk}`; }
      },
    }, 'Zusatzstunde löschen') : null,
  );

  // ── Weicht vom Stundenplan ab? ──
  const diff = templateDiff(slot);
  const grp = (sub, kl) => `${subjectLabel(sub)}${kl ? ' ' + klassLabel(kl) : ''}`;
  const tplNote = diff ? h('div', { class: 'notice tpl-note' },
    h('span', { class: 'grow' }, l.own ? 'Nur diese Stunde geändert. ' : 'Diese Stunde weicht vom Stundenplan ab. ',
      'Laut Vorlage: ', h('b', null, grp(diff.subject, diff.klass)), '.'),
    h('button', { class: 'btn small', onclick: () => adoptAndGo(entry, false) }, `Auf ${grp(diff.subject, diff.klass)} umstellen`),
    hasContent(l) ? h('button', { class: 'btn ghost small', onclick: () => adoptAndGo(entry, true) }, 'Umstellen und Inhalt löschen') : null) : null;

  // ── Hinweis von letzter Stunde ──
  const prev = previousHint(doc, slot);
  const [pd, pp] = prev ? prev.key.split('_') : [];
  const hint = prev ? h('div', { class: 'prev-hint' },
    h('b', null, 'Für nächstes Mal (', h('a', { href: `#/stunde/${pd}/${pp}` }, `${fmtDM(parseYmd(pd))}${prev.thema ? ': ' + prev.thema : ''}`), '):'),
    h('span', null, prev.text)) : null;

  // ── Planung ──
  const ziel = autoGrow(txt('ziel', h('textarea', { rows: 2, value: l.ziel || '' })));

  const ablaufWrap = h('div');
  const renderAblauf = () => {
    const rows = (lesson().ablauf && lesson().ablauf.length) ? lesson().ablauf.map((r) => ({ ...r })) : [{ id: uid(), zeit: '', phase: '', inhalt: '', material: '' }];
    const save = debounce(() => write({ ablauf: rows.map((r) => ({ ...r })) }), 400);
    const sum = () => rows.reduce((a, r) => a + (parseInt(r.zeit, 10) || 0), 0);
    const sumEl = h('span', { class: 'muted small' });
    const updSum = () => (sumEl.textContent = sum() ? `Summe: ${sum()} von ${periods.length * 50} min` : '');
    updSum();
    // Uhrzeit je Zeile (ab Stundenbeginn aufsummiert); laufende Phase hervorheben
    const clocks = rows.map(() => h('td', { class: 'uhr' }));
    const trs = [];
    const updClock = () => {
      if (!tStart) return;
      let t = mins(tStart);
      rows.forEach((r, i) => {
        const len = parseInt(r.zeit, 10) || 0;
        clocks[i].textContent = `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
        trs[i]?.classList.toggle('now-row', Boolean(running && len && t <= nowMin && nowMin < t + len));
        t += len;
      });
    };
    const cellInput = (r, field, ph, cls) => h('input', {
      class: cls || '', value: r[field] || '', 'aria-label': ph,
      oninput: (e) => { r[field] = e.target.value; if (field === 'zeit') { updSum(); updClock(); } save(); },
    });
    const table = h('table', { class: 't' },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col', class: 'w-uhr' }, 'Uhr'), h('th', { scope: 'col', class: 'w-zeit' }, 'min'), h('th', { scope: 'col', class: 'w-phase' }, 'Phase'),
        h('th', { scope: 'col' }, 'Inhalt'), h('th', { scope: 'col', class: 'w-mat' }, 'Material'), h('th', { scope: 'col', class: 'w-x' }, h('span', { class: 'sr' }, 'Löschen')))),
      h('tbody', null, rows.map((r, i) => (trs[i] = h('tr', null,
        clocks[i],
        h('td', null, cellInput(r, 'zeit', 'min', 'num')),
        h('td', null, cellInput(r, 'phase', 'Phase')),
        h('td', null, cellInput(r, 'inhalt', 'Inhalt')),
        h('td', null, cellInput(r, 'material', 'Material')),
        h('td', null, h('button', { class: 'x-btn', 'aria-label': 'Zeile löschen', onclick: () => { save.cancel(); rows.splice(i, 1); write({ ablauf: rows }); renderAblauf(); } }, '×')),
      )))),
    );
    updClock();
    ablaufWrap.replaceChildren(
      h('div', { class: 'table-scroll' }, table),
      h('div', { class: 'row gap16' },
        h('button', { class: 'link-btn', onclick: () => { save.cancel(); rows.push({ id: uid(), zeit: '', phase: '', inhalt: '', material: '' }); write({ ablauf: rows }); renderAblauf(); } }, '+ Zeile hinzufügen'),
        sumEl),
    );
  };
  renderAblauf();

  // ── To-dos ──
  const todoWrap = h('div', { class: 'stack gap4' });
  const renderTodos = (focusNew = false) => {
    const list = lesson().todos || [];
    const save = (next) => write({ todos: next });
    const add = h('input', {
      class: 'todo-new', placeholder: '+ To-do', 'aria-label': 'Neues To-do', enterkeyhint: 'enter',
      onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const text = e.target.value.trim();
        if (!text) return;
        save([...(lesson().todos || []), { id: uid(), text, done: false }]);
        renderTodos(true);
      },
    });
    todoWrap.replaceChildren(...list.map((t) => h('div', { class: 'todo-row' + (t.done ? ' done' : '') },
      h('input', { type: 'checkbox', checked: t.done, 'aria-label': `${t.text} erledigt`, onchange: (e) => { save((lesson().todos || []).map((x) => (x.id === t.id ? { ...x, done: e.target.checked, doneAt: e.target.checked ? Date.now() : null } : x))); renderTodos(); } }),
      h('input', { class: 'todo-text grow', value: t.text, 'aria-label': 'To-do', onchange: (e) => save((lesson().todos || []).map((x) => (x.id === t.id ? { ...x, text: e.target.value.trim() || x.text } : x))) }),
      h('button', { class: 'x-btn', 'aria-label': `To-do ${t.text} löschen`, onclick: () => { save((lesson().todos || []).filter((x) => x.id !== t.id)); renderTodos(); } }, '×'))), add);
    if (focusNew) add.focus();
  };
  renderTodos();

  const kurz = autoGrow(txt('kurz', h('textarea', { rows: 1, class: 'kurz', value: l.kurz || '' })));
  const notizen = autoGrow(txt('notizen', h('textarea', { rows: 4, class: 'notes', value: l.notizen || '' })));
  const material = txt('material', h('input', { value: l.material || '' }));
  const hue = txt('hue', h('input', { value: l.hue || '' }));

  // Stunde vorbei (oder Notiz schon da)? Dann „Nach der Stunde“ oben, sonst unten
  const endT = slotTime(doc, periods[periods.length - 1])?.end || '23:59';
  const nowD = new Date();
  const nowStr = `${ymd(nowD)} ${String(nowD.getHours()).padStart(2, '0')}:${String(nowD.getMinutes()).padStart(2, '0')}`;
  const past = `${slot.date} ${endT}` <= nowStr || Boolean(l.nachher);
  const after = afterSection(doc, write, lesson, past);
  // ── Bausteine (anpassbar: Spalte, Reihenfolge, einklappen, ausblenden) ──
  const ablaufFilled = (l.ablauf || []).some((r) => r.zeit || r.phase || r.inhalt || r.material);
  const planSec = lessonPlanSection(slot, rerender);
  const blocks = {
    plan: planSec ? { body: () => planSec, filled: false, cls: 'plan-box', extra: planHeadline(slot) } : null,
    kurz: { body: () => kurz, filled: Boolean(l.kurz) },
    ziel: { body: () => ziel, filled: Boolean(l.ziel) },
    notizen: { body: () => notizen, filled: Boolean(l.notizen) },
    ablauf: { body: () => ablaufWrap, filled: ablaufFilled },
    todos: { body: () => todoWrap, filled: (l.todos || []).length > 0 },
    material: { body: () => material, filled: Boolean(l.material) },
    hue: { body: () => hue, filled: Boolean(l.hue) },
    after: { body: () => after, filled: Boolean(l.nachher || Object.values(l.refl?.values || {}).some(Boolean)), cls: 'after-box' },
    links: { body: () => linksCard(slot, write, lesson, rerender), filled: (l.links || []).length + (l.files || []).length > 0 },
    sus: slot.subject !== 'adm' ? { body: () => susBlock(slot), filled: susFilled(slot), cls: 'sus-box' } : null,
    ideen: slot.subject && slot.subject !== 'adm' ? { body: () => lessonIdeasSection(slot), filled: ideaList().some((i) => i.klass === slot.klass && fitsSlot(i, slot) && ideaStatus(i) === 'offen'), cls: 'ideas-box' } : null,
  };
  const lay = getLayout();
  const shell = (id) => {
    const b = blocks[id];
    if (!b || !blockAvailable(id)) return null;
    const info = BLOCKS[id];
    const grip = h('span', { class: 'grip lgrip', title: 'Ziehen zum Verschieben', 'aria-hidden': 'true' }, '⠿');
    grip.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
    const col = colorOf(lay, id);
    const paint = h('button', { type: 'button', class: 'hl-btn' + (col ? ' set hl-' + col : ''), title: `Farbe für „${info.label}“ wählen`, 'aria-label': `Farbe für ${info.label} wählen`,
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); pickColor(id, lay, rerender); } });
    const title = [grip, h('h2', { class: 'label' }, info.label), b.extra ? h('span', { class: 'blk-extra' }, b.extra) : null, h('span', { class: 'grow' }), paint];
    const cls = `lblock b-${id}${b.cls ? ' ' + b.cls : ''}${col ? ' hl hl-' + col : ''}`;
    const mode = foldOf(lay, id);
    let el;
    if (mode === 'offen') el = h('section', { class: cls, 'data-drop': `blk:${id}` }, h('div', { class: 'lblock-head' }, ...title), b.body());
    else {
      const mk = `${key}:${id}`;
      const open = openMem.has(mk) ? openMem.get(mk) : mode === 'auf' || (mode === 'auto' && b.filled);
      el = h('details', { class: cls + ' fold', open, 'data-drop': `blk:${id}` }, h('summary', { class: 'lblock-head' }, ...title), b.body());
      el.addEventListener('toggle', () => openMem.set(mk, el.open));
    }
    // Baustein am ⠿ ziehen: vor einen anderen Baustein oder ans Ende einer Spalte
    makeDraggable(grip, el, (target) => {
      const t = target.dataset.drop || '';
      if (t.startsWith('blk:')) {
        const before = t.slice(4);
        if (before === id) return;
        saveLayout(moveBlock(lay, id, lay.main.includes(before) ? 'main' : 'side', before));
      } else if (t.startsWith('col:')) saveLayout(moveBlock(lay, id, t.slice(4)));
      else return;
      rerender();
    });
    return el;
  };

  const planning = h('section', { class: 'plan stack gap18', 'data-drop': 'col:main' }, hint, ...lay.main.map(shell));
  const sideBlocks = lay.side.map(shell).filter(Boolean);
  const side = h('div', { class: 'lesson-side stack gap16' + (sideBlocks.length ? '' : ' empty'), 'data-drop': 'col:side' },
    ...sideBlocks, sideBlocks.length ? null : h('div', { class: 'side-drop' }, 'hierher ziehen'));

  const page = h('section', { class: 'page lesson' }, head, actions, tplNote, h('div', { class: 'lesson-cols' }, planning, side));
  // Datei irgendwo auf die Seite ziehen = an diese Stunde hängen
  fileDropZone(page, async (files) => { if (await attachFiles(slot, files, (t) => t && toast(t))) { toast('Angehängt'); rerender(); } });
  root.replaceChildren(page);
}

function adoptAndGo(entry, clear) {
  const { slot } = entry;
  if (clear && !confirm('Den Inhalt dieser Stunde löschen und Fach/Klasse laut Stundenplan übernehmen?')) return;
  const own = Boolean(slot.lesson?.own);
  const r = adoptTemplate(slot, { clear });
  // War es eine selbst angelegte Doppelstunde, auch die 2. Stunde zurückstellen
  const s2 = entry.second;
  if (own && s2) {
    const fresh = slotFor(store.doc, s2.date, s2.period);
    if (fresh?.lesson?.own || (fresh?.lesson?.extra && !fresh.base)) {
      if (fresh.base) adoptTemplate(fresh); else store.setLesson(fresh.key, { deleted: true });
    }
  }
  toast(r === 'merged' ? 'Umgestellt – der Inhalt steht jetzt in der Doppelstunde' : 'Umgestellt – wie im Stundenplan');
  store.emit({ local: true });
}

// Fach/Klasse nur für diese Stunde ändern (optional: mit der nächsten Stunde zur Doppelstunde)
function openGroupDialog(entry) {
  const doc = store.doc;
  const { slot, periods } = entry;
  const subjects = store.subjectList();
  const classes = store.classList();
  let subject = slot.subject, klass = slot.klass || '';
  const n = nextNo(doc, periods[periods.length - 1]);
  let dbl = periods.length > 1;
  const nextSlot = n ? slotFor(doc, slot.date, n) : null;
  const nextInfo = nextSlot ? ` (dort steht jetzt ${subjectLabel(nextSlot.subject)} ${klassLabel(nextSlot.klass)})` : '';
  dialog('Fach/Klasse dieser Stunde',
    h('p', { class: 'muted small' }, 'Gilt nur für diese eine Stunde. Für jede Woche: im Stundenplan (Vorlage A/B) ändern.'),
    h('label', { class: 'field' }, 'Fach', h('select', { onchange: (e) => (subject = e.target.value) }, subjects.map((x) => h('option', { value: x.id, selected: x.id === subject }, x.name)))),
    h('label', { class: 'field' }, 'Klasse', h('select', { onchange: (e) => (klass = e.target.value) }, h('option', { value: '', selected: !klass }, '– keine –'), classes.map((c) => h('option', { value: c.id, selected: c.id === klass }, c.name)))),
    periods.length === 1 && n ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: dbl, onchange: (e) => (dbl = e.target.checked) }), `Doppelstunde mit der ${n}. Stunde${nextInfo}`) : null,
    h('div', { class: 'row gap8 end' },
      h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen'),
      h('button', { class: 'btn', value: 'ok', onclick: (e) => {
        const cur = store.doc.lessons[slot.key] || {};
        const onTpl = slot.base && slot.base.subject === subject && (slot.base.klass || '') === klass;
        if (periods.length === 1 && dbl && n) {
          const nl = nextSlot?.lesson || {};
          if (nextSlot && hasContent(nl) && !(nextSlot.subject === subject && (nextSlot.klass || '') === klass)
            && !confirm(`In der ${n}. Stunde steht schon etwas (${subjectLabel(nextSlot.subject)} ${klassLabel(nextSlot.klass)}${nl.thema ? ': ' + nl.thema : ''}). Trotzdem zur Doppelstunde machen? Der Inhalt bleibt gespeichert und taucht wieder auf, wenn du die Doppelstunde trennst.`)) { e.preventDefault(); return; }
          store.setLesson(`${slot.date}_${n}`, { ...(nextSlot?.lesson || {}), deleted: false, hidden: false, subject, klass, own: true, extra: !nextSlot?.base });
        }
        if (periods.length > 1 && entry.second) {
          const s2 = entry.second;
          const on2 = s2.base && s2.base.subject === subject && (s2.base.klass || '') === klass;
          const p2 = { ...(store.doc.lessons[s2.key] || {}), deleted: false, subject, klass, own: !on2 };
          if (on2) delete p2.own;
          store.setLesson(s2.key, p2);
        }
        const patch = { ...cur, deleted: false, subject, klass, own: !onTpl };
        if (periods.length === 1 && dbl && n) { patch.joinNext = true; patch.split = false; }
        if (onTpl) delete patch.own;
        store.setLesson(slot.key, patch);
        toast('Geändert – nur diese Stunde');
        store.emit({ local: true });
      } }, 'Speichern')));
}

// Stunden eines Tages (an schulfreien Tagen nur solche mit Inhalt)
function lessonsOn(doc, date) {
  const free = freeOn(date);
  return dayTiles(doc, date).filter((t) => !free || hasContent(t.slot.lesson));
}
// Nächste Stunde vor/nach diesem Tag (höchstens 3 Wochen weit)
function neighbourDay(doc, date, dir) {
  let d = parseYmd(date);
  for (let i = 0; i < 21; i++) {
    d = addDays(d, dir);
    const list = lessonsOn(doc, ymd(d));
    if (list.length) return list[dir > 0 ? 0 : list.length - 1];
  }
  return null;
}
const lessonHref = (t) => `#/stunde/${t.slot.date}/${t.slot.period}`;

export function lessonNav(doc, date, key) {
  const day = lessonsOn(doc, date);
  const i = day.findIndex((t) => t.slot.key === key);
  const prev = i > 0 ? day[i - 1] : neighbourDay(doc, date, -1);
  const next = i >= 0 && i < day.length - 1 ? day[i + 1] : neighbourDay(doc, date, 1);
  const short = (t) => `${subjectLabel(t.slot.subject)} ${klassLabel(t.slot.klass)}`;
  const otherDay = (t) => t && t.slot.date !== date ? `${DAYS[weekday(parseYmd(t.slot.date)) - 1]} ${fmtDM(parseYmd(t.slot.date))} · ` : '';
  const arrow = (t, dir) => t
    ? h('a', { class: 'btn ghost small ln-arrow', href: lessonHref(t), 'data-dir': dir, title: `${dir < 0 ? 'Vorige' : 'Nächste'} Stunde: ${otherDay(t)}${t.periods[0]}. ${short(t)}` },
      dir < 0 ? '‹ ' : '', h('span', { class: 'ln-arrow-txt' }, otherDay(t), short(t)), dir > 0 ? ' ›' : '')
    : h('span', { class: 'btn ghost small ln-arrow disabled', 'aria-disabled': 'true' }, dir < 0 ? '‹' : '›');
  return h('nav', { class: 'lesson-nav', 'aria-label': 'Zwischen den Stunden blättern' },
    arrow(prev, -1),
    h('div', { class: 'ln-day' }, day.map((t) => {
      const on = t.slot.key === key;
      const l = t.slot.lesson || {};
      return h('a', {
        class: 'ln-chip' + (on ? ' on' : '') + (l.entfaellt ? ' off' : ''), href: lessonHref(t), style: subjectStyle(t.slot.subject),
        'aria-current': on ? 'page' : null, title: `${periodText(t.periods)} · ${short(t)}${l.thema ? ' · ' + l.thema : ''}`,
      }, h('b', null, `${t.periods[0]}.`), ' ', short(t));
    })),
    arrow(next, 1));
}

// Pfeiltasten Alt+← / Alt+→ blättern (wenn nicht gerade in einem Feld geschrieben wird)
addEventListener('keydown', (e) => {
  if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  if (!location.hash.startsWith('#/stunde/')) return;
  const a = document.querySelector(`.lesson-nav .ln-arrow[data-dir="${e.key === 'ArrowLeft' ? -1 : 1}"]`);
  if (a) { e.preventDefault(); location.hash = a.getAttribute('href'); }
});

// Farbe eines Feldes wählen (gilt für alle Stunden)
function pickColor(id, lay, rerender) {
  const cur = colorOf(lay, id);
  const dlg = dialog(`Farbe für „${BLOCKS[id].label}“`,
    h('p', { class: 'muted small' }, 'Hebt dieses Feld in jeder Stunde farbig hervor – so findest du Wichtiges sofort.'),
    h('div', { class: 'hl-pick' }, HL_COLORS.map(([v, t]) => h('button', {
      type: 'button', class: 'hl-swatch' + (v ? ' hl-' + v : ' hl-none') + (v === cur ? ' on' : ''), 'aria-pressed': String(v === cur),
      onclick: () => { saveLayout({ ...lay, colors: { ...lay.colors, [id]: v } }); dlg.close(); rerender(); },
    }, h('span', { class: 'hl-dot' }), t))),
    h('div', { class: 'row end' }, h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen')));
}

// ── Links & Anhänge ─────────────────────────────────────────

function linksCard(slot, write, lesson, rerender) {
  const links = lesson().links || [];
  const files = lesson().files || [];
  const setLinks = (next) => { write({ links: next }); rerender(); };

  const linkRows = links.map((x) => {
    const internal = x.url.startsWith('#/');
    return h('div', { class: 'att-row' },
      svgIcon(internal ? 'open' : isOneNote(x.url) ? 'note' : 'link', 16),
      h('a', internal ? { href: x.url, class: 'grow' } : { href: x.url, target: '_blank', rel: 'noopener noreferrer', class: 'grow' }, x.title || x.url),
      h('button', { class: 'x-btn', 'aria-label': `Link ${x.title || x.url} entfernen`, onclick: () => setLinks(links.filter((y) => y.id !== x.id)) }, '×'));
  });

  let url = '', title = '';
  const addLink = h('form', {
    class: 'stack gap6', onsubmit: (e) => {
      e.preventDefault();
      const u = safeUrl(url);
      if (!u) { alert('Bitte einen Link einfügen, der mit https:// oder onenote: beginnt.'); return; }
      setLinks([...links, { id: uid(), url: u, title: title || (isOneNote(u) ? 'OneNote-Seite' : u.replace(/^https?:\/\//, '').slice(0, 60)) }]);
    },
  },
  h('input', { placeholder: 'Link einfügen', 'aria-label': 'Link-Adresse', oninput: (e) => (url = e.target.value) }),
  h('div', { class: 'row gap6' },
    h('input', { class: 'grow', placeholder: 'Bezeichnung', 'aria-label': 'Bezeichnung', oninput: (e) => (title = e.target.value.trim()) }),
    h('button', { class: 'btn small' }, 'Hinzufügen')));

  const fileRows = files.map((f) => h('div', { class: 'att-row' },
    svgIcon('clip', 16),
    h('a', { href: f.webUrl, target: '_blank', rel: 'noopener noreferrer', class: 'grow' }, f.name),
    h('span', { class: 'muted small' }, fmtSize(f.size || 0)),
    h('button', {
      class: 'x-btn', 'aria-label': `Anhang ${f.name} löschen`, onclick: async () => {
        if (!confirm(`„${f.name}“ löschen? Die Datei wird auch aus deinem OneDrive entfernt.`)) return;
        if (!fileUsedElsewhere(store.doc, slot.key, f.itemId)) {
          try { await deleteFile(f.itemId); } catch (err) { if (!confirm(`${err.message}. Trotzdem aus der Liste entfernen?`)) return; }
        }
        write({ files: (lesson().files || []).filter((y) => y.id !== f.id) }); rerender();
      },
    }, '×')));

  const status = h('span', { class: 'muted small', role: 'status' });
  const upload = async (list) => { if (await attachFiles(slot, list, (t) => (status.textContent = t))) rerender(); };
  const fileInput = h('input', {
    type: 'file', multiple: true, class: 'sr', id: 'att-file', onchange: (e) => { const list = [...e.target.files]; e.target.value = ''; upload(list); },
  });
  const demo = store.mode === 'demo';
  const drop = fileDropZone(h('div', { class: 'file-drop' },
    h('span', null, 'Dateien hierher ziehen'), h('span', { class: 'muted small' }, 'oder'),
    h('label', { class: 'btn ghost small', for: 'att-file' }, 'Datei auswählen'), fileInput, status), upload);

  return h('div', { class: 'stack gap10' },
    linkRows.length ? h('div', { class: 'stack gap4' }, linkRows) : null,
    addLink,
    h('button', { class: 'link-btn', onclick: () => openLessonPicker(slot, (x) => setLinks([...links, x])) }, '+ Andere Stunde verlinken'),
    h('div', { class: 'divider' }),
    fileRows.length ? h('div', { class: 'stack gap4' }, fileRows) : null,
    drop,
  );
}

function openLessonPicker(slot, onPick) {
  const all = Object.entries(store.doc.lessons)
    .filter(([k, l]) => k !== slot.key && !l.deleted && !l.hidden && l.thema)
    .sort((a, b) => b[0].localeCompare(a[0]));
  const list = h('div', { class: 'pick-list' });
  const label = (k, l) => {
    const [date] = k.split('_');
    const dd = parseYmd(date);
    return `${DAYS[weekday(dd) - 1]} ${fmtDM(dd)}${dd.getFullYear() !== new Date().getFullYear() ? dd.getFullYear() : ''} · ${subjectLabel(l.subject)} ${klassLabel(l.klass)} · ${l.thema}`;
  };
  let dlg;
  const show = (q) => {
    const ql = q.toLowerCase();
    const hits = all.filter(([k, l]) => !ql || label(k, l).toLowerCase().includes(ql)).slice(0, 40);
    list.replaceChildren(...(hits.length ? hits.map(([k, l]) => h('button', {
      class: 'pick', type: 'button', onclick: () => {
        const [date, p] = k.split('_');
        onPick({ id: uid(), url: `#/stunde/${date}/${p}`, title: label(k, l) });
        dlg.close();
      },
    }, label(k, l))) : [h('p', { class: 'muted small' }, 'Keine Stunde mit diesem Thema gefunden.')]));
  };
  dlg = dialog('Andere Stunde verlinken',
    h('input', { placeholder: 'Suchen: Thema, Klasse, Fach …', oninput: (e) => show(e.target.value), autofocus: true }),
    list,
    h('div', { class: 'row end' }, h('button', { class: 'btn ghost', value: 'cancel' }, 'Schließen')));
  show('');
}

// ── In andere Klasse kopieren ───────────────────────────────

function openCopyDialog(entry) {
  const doc = store.doc;
  const src = store.doc.lessons[entry.slot.key] || {};
  const subj = entry.slot.subject;
  const start = new Date();
  const cands = [];
  for (let i = 0; i < 35 && cands.length < 8; i++) {
    const dd = addDays(start, i);
    if (weekday(dd) > 5) continue;
    for (const e of dayTiles(doc, ymd(dd))) {
      if (e.slot.subject !== subj || e.slot.key === entry.slot.key || e.slot.lesson?.entfaellt) continue;
      if (cands.length < 8) cands.push(e);
    }
  }
  const chosen = new Set();
  const fields = new Set(COPY_FIELDS.map(([f]) => f));
  const label = (e) => {
    const dd = parseYmd(e.slot.date);
    return `${DAYS[weekday(dd) - 1]} ${fmtDM(dd)} · ${periodText(e.periods)}`;
  };
  const list = h('div', { class: 'stack gap6' });
  const okBtn = h('button', { class: 'btn', value: 'ok' }, 'Kopieren');
  const updOk = () => { okBtn.textContent = chosen.size ? `In ${chosen.size} ${chosen.size === 1 ? 'Stunde' : 'Stunden'} kopieren` : 'Kopieren'; okBtn.disabled = !chosen.size; };
  const row = (e) => {
    const planned = hasContent(e.slot.lesson);
    return h('label', { class: 'copy-target' + (chosen.has(e) ? ' on' : '') },
      h('input', { type: 'checkbox', checked: chosen.has(e), onchange: (x) => { x.target.checked ? chosen.add(e) : chosen.delete(e); x.target.closest('.copy-target').classList.toggle('on', x.target.checked); updOk(); } }),
      h('b', null, subjectLabel(e.slot.subject)), klassChip(e.slot.klass, true), h('span', null, label(e)),
      h('span', { class: 'grow' }),
      h('span', { class: 'small ' + (planned ? 'warn' : 'muted') }, planned ? `geplant: „${e.slot.lesson.thema || '…'}“ · wird überschrieben` : 'noch nicht geplant'));
  };
  const renderList = () => list.replaceChildren(...(cands.length ? cands.map(row) : [h('p', { class: 'muted small' }, `Keine weiteren ${subjectLabel(subj)}-Stunden in den nächsten Wochen.`)]));
  renderList();
  updOk();

  let otherDate = ymd(new Date()), otherP = lessonNos(doc)[0];
  const other = h('details', { class: 'copy-other' },
    h('summary', null, 'Andere Stunde wählen (Datum, Stunde) …'),
    h('div', { class: 'row gap8 wrap' },
      h('input', { type: 'date', value: otherDate, onchange: (x) => (otherDate = x.target.value) }),
      h('select', { onchange: (x) => (otherP = Number(x.target.value)) }, lessonNos(doc).map((n) => h('option', { value: n }, `${n}. Stunde`))),
      h('button', {
        class: 'btn ghost small', type: 'button', onclick: () => {
          const e = dayTiles(doc, otherDate).find((x) => x.periods.includes(otherP));
          if (!e) { toast('Zu dieser Zeit ist keine Stunde eingetragen'); return; }
          if (e.slot.key === entry.slot.key) return;
          if (!cands.some((c) => c.slot.key === e.slot.key)) cands.unshift(e);
          chosen.add(cands.find((c) => c.slot.key === e.slot.key));
          renderList(); updOk();
        },
      }, 'Hinzufügen')));

  const fieldBoxes = h('div', { class: 'row gap6 wrap copy-fields' }, COPY_FIELDS.map(([f, t]) => h('label', { class: 'chk small' },
    h('input', { type: 'checkbox', checked: true, onchange: (x) => (x.target.checked ? fields.add(f) : fields.delete(f)) }), t)));

  okBtn.addEventListener('click', (x) => {
    const targets = [...chosen];
    if (!targets.length) { x.preventDefault(); return; }
    if (targets.some((e) => hasContent(e.slot.lesson)) && !confirm('Mindestens eine Zielstunde ist schon geplant. Die gewählten Teile werden dort überschrieben. Fortfahren?')) { x.preventDefault(); return; }
    for (const e of targets) copyLesson(src, e.slot, [...fields]);
    store.emit({ local: true });
    toast(`In ${targets.length} ${targets.length === 1 ? 'Stunde' : 'Stunden'} kopiert`);
  });

  dialog('Planung kopieren',
    h('p', { class: 'small' }, `„${src.thema || 'Diese Stunde'}“ wird als Kopie eingefügt – danach kannst du jede Stunde unabhängig anpassen.`),
    h('div', { class: 'label' }, `In welche Stunde? · nächste ${subjectLabel(subj)}-Stunden`),
    list, other,
    h('div', { class: 'label' }, 'Was mitnehmen?'), fieldBoxes,
    h('p', { class: 'muted small' }, 'Die Reflexion wird nie mitkopiert.'),
    h('div', { class: 'row gap8 end' }, h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen'), okBtn)).classList.add('wide');
}

// ── Verschieben (z. B. am iPhone) ───────────────────────────

function openMoveDialog(entry, wk) {
  const doc = store.doc;
  const mon = mondayOf(wk);
  let day = weekday(parseYmd(entry.slot.date));
  let p = entry.slot.period;
  const occupied = () => {
    const s = slotFor(doc, ymd(addDays(mon, day - 1)), p);
    return s && s.key !== entry.slot.key ? `${subjectLabel(s.subject)} ${klassLabel(s.klass)}` : '';
  };
  const info = h('p', { class: 'muted small' });
  const upd = () => { const o = occupied(); info.textContent = o ? `Dort ist ${o} – die beiden tauschen den Platz.` : ''; };
  dialog('Verschieben – nur diese Woche',
    h('label', { class: 'field' }, 'Tag', h('select', { onchange: (e) => { day = Number(e.target.value); upd(); } },
      [1, 2, 3, 4, 5].map((x) => h('option', { value: x, selected: x === day }, `${DAYS_LONG[x - 1]} ${fmtDM(addDays(mon, x - 1))}`)))),
    h('label', { class: 'field' }, 'Stunde', h('select', { onchange: (e) => { p = Number(e.target.value); upd(); } },
      lessonNos(doc).map((x) => h('option', { value: x, selected: x === p }, `${x}. Stunde`)))),
    info,
    h('div', { class: 'row gap8 end' },
      h('button', { class: 'btn ghost', value: 'cancel' }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: () => {
          const date = ymd(addDays(mon, day - 1));
          const from = entry.periods.map((x) => `${entry.slot.date}_${x}`);
          let to = [`${date}_${p}`];
          if (entry.periods.length > 1) {
            const n = nextNo(doc, p);
            if (!n) { toast('Hier ist kein Platz für eine Doppelstunde'); return; }
            to.push(`${date}_${n}`);
          }
          if (from.join() === to.join()) return;
          moveLessons(from, to);
          location.hash = `#/stunde/${date}/${p}`;
          toast('Verschoben – nur diese Woche');
        },
      }, 'Verschieben')),
  );
}

// ── Nach der Stunde: Notizen (gehen in die nächste Stunde dieser Klasse) + kurze Auswahl ──

function afterSection(doc, write, lesson, past) {
  const refl = () => lesson().refl || { values: {} };
  const writeRefl = (patch) => write({ refl: { ...refl(), ...patch } });
  const fieldsWrap = h('div', { class: 'refl-grid' });
  const renderFields = () => {
    const values = refl().values || {};
    fieldsWrap.replaceChildren(...doc.settings.reflection.flatMap((f) => {
      const v = values[f.id] || '';
      let control;
      if (f.type === 'text') {
        control = h('input', { value: v, placeholder: '…', oninput: debounce((e) => writeRefl({ values: { ...refl().values, [f.id]: e.target.value } }), 400) });
      } else {
        control = h('div', { class: 'row gap6 wrap' + (f.type === 'scale' ? ' scale' : '') }, f.options.map((o) => h('button', {
          class: 'chip-btn' + (v === o ? ' on' : ''), 'aria-pressed': v === o ? 'true' : 'false',
          onclick: () => { writeRefl({ values: { ...refl().values, [f.id]: v === o ? '' : o } }); renderFields(); },
        }, o)));
      }
      return [h('span', { class: 'refl-label' }, f.label), control];
    }));
  };
  renderFields();
  const w = debounce((v) => write({ nachher: v }), 400);
  const ta = autoGrow(h('textarea', {
    rows: 3, class: 'after-notes', value: lesson().nachher || '', 'aria-label': 'Notizen nach der Stunde',
    oninput: (e) => w(e.target.value), onchange: (e) => { w.cancel(); write({ nachher: e.target.value }); },
  }));
  return h('div', { class: 'stack gap10' + (past ? ' past' : '') },
    ta,
    fieldsWrap);
}
