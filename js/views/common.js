import { h } from '../util.js';
import { store } from '../store.js';

export function subjectStyle(subjectId) {
  const s = store.subject(subjectId);
  return { '--c': s?.color || '#5B6472' };
}

export function subjectLabel(subjectId, long = false) {
  const s = store.subject(subjectId);
  if (!s) return 'Fach?';
  return long ? s.name : (s.short || s.name);
}

export const klassLabel = (id) => store.klass(id)?.name || '?';

const STATUS = {
  offen: 'noch nicht geplant',
  geplant: '● geplant',
  reflektiert: '✓ reflektiert',
  entfaellt: 'entfällt',
};

export function lessonCard(slot, isToday, big = false) {
  const l = slot.lesson;
  let st = STATUS[slot.status];
  if (slot.status === 'geplant' && isToday) st = '● geplant · jetzt reflektieren';
  return h('a', {
    class: `card status-${slot.status}${isToday ? ' today' : ''}${big ? ' big' : ''}`,
    href: `#/stunde/${slot.date}/${slot.period}`,
    style: subjectStyle(slot.subject),
  },
    h('b', null, big ? `${slot.period}. Stunde · ` : '', `${subjectLabel(slot.subject)} · ${klassLabel(slot.klass)}`, slot.extra ? ' ＋' : ''),
    l?.thema ? h('span', { class: 'card-topic' }, l.thema) : null,
    h('span', { class: 'card-status' }, st),
  );
}
