// Countdown bis zu den nächsten Ferien und bis zu den Sommerferien

import { h } from '../util.js';
import { parseYmd, fmtDM } from '../dates.js';
import { countdown, freeOn } from '../ferien.js';

const dm = (s) => fmtDM(parseYmd(s));
const st = (n) => `${n} Schultag${n === 1 ? '' : 'e'}`;

export function countdownCards(today) {
  const c = countdown(today);
  const cards = [];
  if (c.current) {
    cards.push(card('🏖', c.current.label, c.current.left === 1 ? 'letzter Ferientag' : `noch ${c.current.left} Tage`, `bis ${dm(c.current.to)}`, true));
  }
  if (c.next) cards.push(card(c.isSummerNext ? '☀️' : '🎒', c.next.label, c.next.schoolDays ? st(c.next.schoolDays) : 'ab morgen', `ab ${dm(c.next.from)} · in ${c.next.days} Tagen`));
  if (c.summer) cards.push(card('☀️', 'Sommerferien', st(c.summer.schoolDays), `ab ${dm(c.summer.from)} · in ${c.summer.days} Tagen`));
  if (!cards.length) return h('a', { class: 'countdown-missing muted small', href: '#/einstellungen' }, 'Ferientermine für das neue Schuljahr eintragen ›');
  return h('div', { class: 'countdown' }, cards);
}

function card(icon, label, big, small, on = false) {
  return h('div', { class: 'cd-card' + (on ? ' on' : '') },
    h('span', { class: 'cd-icon', 'aria-hidden': 'true' }, icon),
    h('div', { class: 'stack' }, h('span', { class: 'cd-label' }, label), h('b', { class: 'cd-big' }, big), h('span', { class: 'cd-small' }, small)));
}

// Kurztext für die Wochenansicht
export function countdownLine(today) {
  const c = countdown(today);
  const parts = [];
  if (c.current) parts.push(`🏖 ${c.current.label} bis ${dm(c.current.to)}`);
  if (c.next) parts.push(`${c.isSummerNext ? '☀️' : '🎒'} ${c.next.label}: noch ${st(c.next.schoolDays)}`);
  if (c.summer) parts.push(`☀️ Sommer: noch ${st(c.summer.schoolDays)}`);
  return parts.length ? h('span', { class: 'cd-line' }, parts.join('  ·  ')) : null;
}

// Etikett für schulfreie Tage im Wochenraster
export function freeChip(date) {
  const f = freeOn(date);
  return f ? h('span', { class: 'event k-frei' }, f.kind === 'ferien' ? `🏖 ${f.label}` : `${f.label} · schulfrei`) : null;
}
