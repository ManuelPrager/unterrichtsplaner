// Kalenderwochen (ISO 8601) und Datumsformat

const pad = (n) => String(n).padStart(2, '0');

export const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];
export const DAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];

export function weekKey(date) {
  const t = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${pad(w)}`;
}

export function mondayOf(key) {
  const [y, w] = key.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const dow = jan4.getUTCDay() || 7;
  const mon = new Date(jan4);
  mon.setUTCDate(jan4.getUTCDate() - dow + 1 + (w - 1) * 7);
  return new Date(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate());
}

export const weekNo = (key) => Number(key.split('-W')[1]);

export function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const shiftWeek = (key, n) => weekKey(addDays(mondayOf(key), 7 * n));

export const fmtDM = (d) => `${d.getDate()}.${d.getMonth() + 1}.`;

export const todayYmd = () => ymd(new Date());

// 1 = Montag … 5 = Freitag (6/7 = Wochenende)
export const weekday = (d) => d.getDay() || 7;

// Ende des laufenden Schuljahres (Mitte Juli)
export function schoolYearEnd(fromDate) {
  const y = fromDate.getMonth() >= 7 ? fromDate.getFullYear() + 1 : fromDate.getFullYear();
  return new Date(y, 6, 15);
}

export function weekRangeLabel(key) {
  const mon = mondayOf(key);
  const fri = addDays(mon, 4);
  const months = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  if (mon.getMonth() === fri.getMonth()) return `${mon.getDate()}.–${fri.getDate()}. ${months[mon.getMonth()]}`;
  return `${mon.getDate()}. ${months[mon.getMonth()]} – ${fri.getDate()}. ${months[fri.getMonth()]}`;
}
