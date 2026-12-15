// Verschieben per Ziehen – funktioniert mit Maus, Stift und Finger.
// Maus: sofort ziehen. Finger: kurz gedrückt halten, dann ziehen.
//
// handle: Element, an dem man anfasst
// tile:   Element, das sich mitbewegt
// onDrop(ziel): ziel ist das Element mit [data-drop] unter dem Zeiger

let active = null;

export function makeDraggable(handle, tile, onDrop) {
  handle.classList.add('drag-handle');
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || active) return;
    if (e.target.closest('a, button, input, textarea, select')) return;
    const touch = e.pointerType !== 'mouse';
    const start = { x: e.clientX, y: e.clientY };
    let started = false;
    let timer = null;
    let ghost = null;
    let over = null;
    let offset = { x: 0, y: 0 };

    const begin = (x, y) => {
      started = true;
      const r = tile.getBoundingClientRect();
      offset = { x: x - r.left, y: y - r.top };
      ghost = tile.cloneNode(true);
      ghost.classList.add('drag-ghost');
      ghost.style.setProperty('width', r.width + 'px');
      ghost.style.setProperty('height', Math.min(r.height, 160) + 'px');
      document.body.appendChild(ghost);
      tile.classList.add('dragging');
      document.body.classList.add('is-dragging');
      if (touch && navigator.vibrate) navigator.vibrate(15);
      move(x, y);
    };
    const move = (x, y) => {
      ghost.style.setProperty('transform', `translate(${x - offset.x}px, ${y - offset.y}px) rotate(-1.5deg)`);
      const el = document.elementFromPoint(x, y)?.closest('[data-drop]');
      const target = el && !tile.contains(el) ? el : null;
      if (target !== over) {
        over?.classList.remove('drop-over');
        over = target;
        over?.classList.add('drop-over');
      }
    };
    const end = (drop) => {
      clearTimeout(timer);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
      removeEventListener('keydown', onKey);
      handle.removeEventListener('touchmove', blockScroll);
      ghost?.remove();
      tile.classList.remove('dragging');
      document.body.classList.remove('is-dragging');
      over?.classList.remove('drop-over');
      active = null;
      if (started) globalThis.__planerDragEnd = Date.now(); // folgender Klick öffnet nichts
      if (drop && over) onDrop(over);
    };
    const onMove = (ev) => {
      if (!started) {
        const dist = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
        if (touch) { if (dist > 10) end(false); return; } // Finger bewegt → normal scrollen
        if (dist > 5) begin(ev.clientX, ev.clientY);
        return;
      }
      ev.preventDefault();
      move(ev.clientX, ev.clientY);
    };
    const onUp = () => end(started);
    const onCancel = () => end(false);
    const onKey = (ev) => { if (ev.key === 'Escape') end(false); };
    const blockScroll = (ev) => { if (started) ev.preventDefault(); };

    active = true;
    addEventListener('pointermove', onMove, { passive: false });
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    addEventListener('keydown', onKey);
    handle.addEventListener('touchmove', blockScroll, { passive: false });
    if (touch) timer = setTimeout(() => begin(start.x, start.y), 380);
  });
}
