// Frühwarnung & Gespräche (im Profil) und „im Blick“-Listen für Heute

import { h, toast, setKids } from '../util.js';
import { store } from '../store.js';
import { parseYmd, fmtDM, todayYmd, DAYS, weekday } from '../dates.js';
import { talksOf, fwFrist, classWatch, shortName, fullName, initials } from '../students.js';
import { subjectLabel, klassColor, klassLabel } from './common.js';
import { dialog } from './dialogs.js';

const dText = (ymd) => { if (!ymd) return ''; const d = parseYmd(ymd); return `${DAYS[weekday(d) - 1] || ''} ${fmtDM(d)}`.trim(); };
const dShort = (ymd) => (ymd ? fmtDM(parseYmd(ymd)) : '');

// ── Profil-Abschnitt ──
export function talksSection(s, onChange = () => {}) {
  const list = talksOf(s.id);
  return h('section', { class: 'stack gap8 talks' },
    h('div', { class: 'row gap8 center wrap' },
      h('h3', { class: 'label grow' }, 'Frühwarnung & Gespräche'),
      h('button', { class: 'btn ghost small no-print', onclick: () => openTalk(s, 'fw', null, onChange) }, '+ Frühwarnung'),
      h('button', { class: 'btn ghost small no-print', onclick: () => openTalk(s, 'talk', null, onChange) }, '+ Gespräch')),
    list.length ? list.map((t) => talkCard(s, t, onChange)) : h('p', { class: 'muted small' }, 'Noch nichts eingetragen.'));
}

function kv(label, value) {
  return value ? [h('span', { class: 'kv-k' }, label), h('span', { class: 'kv-v' }, value)] : [];
}

function talkCard(s, t, onChange) {
  const today = todayYmd();
  const isFw = t.kind === 'fw';
  const frist = isFw && !t.informed ? fwFrist(t.date || today) : '';
  const follow = t.followUp ? h('div', { class: 'talk-follow' + (t.followDone ? ' done' : t.followUp <= today ? ' due' : '') },
    h('label', { class: 'chk' }, h('input', {
      type: 'checkbox', checked: Boolean(t.followDone), 'aria-label': 'Wiedervorlage erledigt',
      onchange: (e) => { store.save('talks', { id: t.id, followDone: e.target.checked }); onChange(); },
    }), h('span', null, '🔔 Wiedervorlage ', h('b', null, dShort(t.followUp)), t.followText ? `: ${t.followText}` : ''))) : null;
  return h('div', { class: 'talk-card' },
    h('div', { class: 'row gap8 center wrap' },
      h('span', { class: 'talk-kind ' + (isFw ? 'fw' : 'talk') }, isFw ? 'Frühwarnung' : 'Gespräch'),
      h('b', null, dText(t.date)),
      h('span', { class: 'muted small grow' }, [isFw ? subjectLabel(t.subject) : t.with, t.how].filter(Boolean).join(' · ')),
      isFw ? (t.informed ? h('span', { class: 'small plus' }, '✓ Eltern informiert') : h('span', { class: 'small minus' }, `noch nicht verschickt${frist ? ` · Frist ${dShort(frist)}` : ''}`)) : null,
      h('button', { class: 'link-btn small no-print', onclick: () => openTalk(s, t.kind, t, onChange) }, 'Bearbeiten')),
    h('div', { class: 'talk-kv' },
      ...(isFw ? [...kv('Grund', t.reason), ...kv('Gesprächsangebot', t.offer)]
        : [...kv('Anlass', t.reason), ...kv('Besprochen', t.topic), ...kv('Vereinbart', t.agreed)])),
    follow);
}

export function openTalk(s, kind, t = null, onChange = () => {}) {
  const isFw = kind === 'fw';
  const lastSubject = Object.values(store.doc.lessons).find((l) => l.klass === s.klass && l.subject)?.subject || store.subjectList()[0]?.id || '';
  const st = {
    date: todayYmd(), subject: lastSubject, reason: '', informed: false, offer: '', with: '', how: '', topic: '', agreed: '', followUp: '', followText: '',
    ...(t || {}),
  };
  const ta = (key, ph) => h('textarea', { rows: 2, value: st[key], placeholder: ph, oninput: (e) => (st[key] = e.target.value) });
  const field = (label, el) => h('label', { class: 'field' }, label, el);
  const dlg = dialog(`${isFw ? 'Frühwarnung' : 'Gespräch'} · ${fullName(s)}`,
    h('div', { class: 'row gap8 wrap' },
      h('label', { class: 'field' }, 'Datum', h('input', { type: 'date', value: st.date, onchange: (e) => (st.date = e.target.value) })),
      isFw ? h('label', { class: 'field' }, 'Fach', h('select', { onchange: (e) => (st.subject = e.target.value) }, store.subjectList().map((x) => h('option', { value: x.id, selected: x.id === st.subject }, x.name))))
        : h('label', { class: 'field grow' }, 'Mit wem', h('input', { value: st.with, placeholder: 'z. B. Mutter, KV', oninput: (e) => (st.with = e.target.value) })),
      isFw ? null : h('label', { class: 'field' }, 'Wie', h('input', { value: st.how, placeholder: 'persönlich / Telefon', list: 'talk-how', oninput: (e) => (st.how = e.target.value) }),
        h('datalist', { id: 'talk-how' }, ['persönlich', 'Telefon', 'Teams', 'Sprechstunde'].map((v) => h('option', { value: v }))))),
    isFw ? [
      field('Grund', ta('reason', 'z. B. Test 4, zwei Abgaben fehlen')),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.informed, onchange: (e) => (st.informed = e.target.checked) }), 'Eltern informiert (verschickt)'),
      field('Gesprächsangebot', h('input', { value: st.offer, placeholder: 'z. B. angenommen → Gespräch am …', oninput: (e) => (st.offer = e.target.value) })),
    ] : [
      field('Anlass', h('input', { value: st.reason, placeholder: 'z. B. Frühwarnung Informatik', oninput: (e) => (st.reason = e.target.value) })),
      field('Besprochen', ta('topic', 'Was wurde besprochen?')),
      field('Vereinbart', ta('agreed', 'Was wurde vereinbart?')),
    ],
    h('fieldset', { class: 'stack gap6 follow-set' }, h('legend', null, '🔔 Wiedervorlage (optional)'),
      h('div', { class: 'row gap8 wrap' },
        h('label', { class: 'field' }, 'am', h('input', { type: 'date', value: st.followUp, onchange: (e) => (st.followUp = e.target.value) })),
        h('label', { class: 'field grow' }, 'was', h('input', { value: st.followText, placeholder: 'z. B. Abgaben nachgereicht?', oninput: (e) => (st.followText = e.target.value) }))),
      h('p', { class: 'muted small' }, 'Erscheint an diesem Tag unter „Heute“ bei der Klasse.')),
    h('p', { class: 'muted small' }, 'Sachlich formulieren – das ist eine Gedächtnisstütze, kein offizielles Protokoll.'),
    h('div', { class: 'row gap8 end wrap' },
      t ? h('button', { class: 'btn ghost danger', value: 'del', formnovalidate: true, onclick: () => { if (confirm('Eintrag löschen?')) { store.save('talks', { id: t.id, deleted: true, reason: '', topic: '', agreed: '', followText: '' }); onChange(); } } }, 'Löschen') : null,
      h('button', { class: 'btn ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'),
      h('button', {
        class: 'btn', value: 'ok', onclick: () => {
          const rec = { id: t?.id, student: s.id, kind, ...pick(st, isFw ? ['date', 'subject', 'reason', 'informed', 'offer', 'followUp', 'followText'] : ['date', 'with', 'how', 'reason', 'topic', 'agreed', 'followUp', 'followText']), deleted: false };
          if (t && t.followUp !== st.followUp) rec.followDone = false;
          store.save('talks', rec);
          toast('Gespeichert');
          onChange();
        },
      }, 'Speichern')));
  dlg.classList.add('wide');
  return dlg;
}

const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

// ── „im Blick“: fällige Punkte und lange nichts erfasst ──
// classId = null → alle Klassen (Tagesüberblick); stale wird dann weggelassen
export function watchBox({ classId = null, subject = null, title = null, rasterHref = null, compact = false }) {
  const today = todayYmd();
  const { due, stale } = classWatch(classId, today, subject);
  if (!due.length && !stale.length && !rasterHref) return null;
  const av = (s) => h('span', { class: 'avatar sm', style: { '--k': klassColor(s.klass) } }, initials(s));
  const link = (s) => `#/klassen/${classId || s.klass}/${s.id}`;
  const rows = [];
  for (const d of due) {
    rows.push(h('a', { class: 'watch-row', href: link(d.student) }, av(d.student),
      h('span', { class: 'grow' }, h('b', null, shortName(d.student)), classId ? '' : h('span', { class: 'muted' }, ` (${klassLabel(d.student.klass)})`), ' · ', d.type === 'follow' ? '🔔 ' : '', d.text),
      d.frist ? h('span', { class: 'small' + (d.frist <= today ? ' minus' : '') }, `Frist ${dShort(d.frist)}`) : d.type === 'follow' && d.date < today ? h('span', { class: 'small muted' }, `seit ${dShort(d.date)}`) : null));
  }
  if (stale.length) {
    rows.push(h('div', { class: 'watch-row' }, h('span', { class: 'avatar sm stale' }, '⏱'),
      h('span', { class: 'grow' }, `länger nichts erfasst: `, ...stale.flatMap((x, i) => [i ? ', ' : '', h('a', { href: link(x.student) }, shortName(x.student))]))));
  }
  return h('section', { class: 'watch' + (compact ? ' compact' : '') },
    h('div', { class: 'row gap8 center' },
      h('b', { class: 'grow' }, title || (classId ? `👥 ${klassLabel(classId)} im Blick` : '👥 SuS – zu erledigen')),
      rasterHref ? h('a', { class: 'btn small', href: rasterHref }, 'Raster öffnen') : null),
    rows.length ? rows : h('p', { class: 'muted small' }, 'Nichts offen.'));
}

