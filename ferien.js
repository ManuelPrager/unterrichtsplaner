// Ferien & schulfreie Tage (Niederösterreich) und Countdown
// Die Termine sind in den Einstellungen änderbar (schulautonome Tage dort ergänzen).

import { store } from './store.js';
import { ymd, parseYmd, addDays } from './dates.js';

// kind: 'ferien' = zählt für den Countdown · 'frei' = einzelner schulfreier Tag
export const DEFAULT_FERIEN = [
  { id: 'f26-sj', kind: 'start', label: 'Schulbeginn', from: '2026-09-07', to: '2026-09-07' },
  { id: 'f26-nf', kind: 'frei', label: 'Nationalfeiertag', from: '2026-10-26', to: '2026-10-26' },
  { id: 'f26-he', kind: 'ferien', label: 'Herbstferien', from: '2026-10-27', to: '2026-11-02' },
  { id: 'f26-me', kind: 'frei', label: 'Maria Empfängnis', from: '2026-12-08', to: '2026-12-08' },
  { id: 'f26-we', kind: 'ferien', label: 'Weihnachtsferien', from: '2026-12-24', to: '2027-01-06' },
  { id: 'f27-se', kind: 'ferien', label: 'Semesterferien', from: '2027-02-01', to: '2027-02-06' },
  { id: 'f27-os', kind: 'ferien', label: 'Osterferien', from: '2027-03-20', to: '2027-03-29' },
  { id: 'f27-ch', kind: 'frei', label: 'Christi Himmelfahrt', from: '2027-05-06', to: '2027-05-06' },
  { id: 'f27-pf', kind: 'ferien', label: 'Pfingstferien', from: '2027-05-15', to: '2027-05-17' },
  { id: 'f27-fr', kind: 'frei', label: 'Fronleichnam', from: '2027-05-27', to: '2027-05-27' },
  { id: 'f27-so', kind: 'ferien', label: 'Sommerferien', summer: true, from: '2027-07-03', to: '2027-09-05' },
];

export const ferienList = (doc = store.doc) => (Array.isArray(doc.settings.ferien) ? doc.settings.ferien : DEFAULT_FERIEN)
  .filter((f) => f.from && f.to).sort((a, b) => a.from.localeCompare(b.from));

// Schulfrei an diesem Tag? → Eintrag oder null
export function freeOn(date, doc = store.doc) {
  return ferienList(doc).find((f) => f.kind !== 'start' && f.from <= date && date <= f.to) || null;
}

export function isSchoolDay(date, doc = store.doc) {
  const wd = parseYmd(date).getDay();
  return wd >= 1 && wd <= 5 && !freeOn(date, doc);
}

// Schultage nach `from` bis vor `to` (heute nicht mitgezählt)
export function schoolDaysBetween(from, to, doc = store.doc) {
  let n = 0;
  for (let d = addDays(parseYmd(from), 1); ymd(d) < to; d = addDays(d, 1)) if (isSchoolDay(ymd(d), doc)) n++;
  return n;
}

const calDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);

// { current?: Ferien, in denen wir gerade sind; next?: nächste Ferien; summer?: Sommerferien }
export function countdown(today, doc = store.doc) {
  const list = ferienList(doc).filter((f) => f.kind === 'ferien');
  const current = list.find((f) => f.from <= today && today <= f.to);
  const info = (f) => f && { ...f, schoolDays: schoolDaysBetween(today, f.from, doc), days: calDays(today, f.from), left: calDays(today, f.to) + 1 };
  const future = list.filter((f) => f.from > today);
  const summer = future.find((f) => f.summer || /sommer/i.test(f.label));
  const next = future[0];
  return { current: info(current), next: info(next), summer: next && summer && next.id !== summer.id ? info(summer) : null, isSummerNext: Boolean(next && summer && next.id === summer.id) };
}
