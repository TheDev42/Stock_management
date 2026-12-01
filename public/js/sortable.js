/* Drag tiles into a new order. Mouse: drag from anywhere on a tile. Touch: drag by the grip, so the page still scrolls.
   Keyboard: focus the grip and use the arrow keys. onDrop() is called after the order has changed. */
export function sortable(grid, onDrop) {
  let drag = null;
  let suppressClick = false;

  const ids = () => [...grid.children].map((t) => t.dataset.id).join();

  function start(e) {
    const { tile } = drag;
    const r = tile.getBoundingClientRect();
    drag.active = true;
    drag.dx = drag.sx - r.left;
    drag.dy = drag.sy - r.top;
    drag.next = tile.nextElementSibling;
    drag.before = ids();
    const ghost = tile.cloneNode(true);
    ghost.classList.add('tile-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = `${r.width}px`;
    ghost.style.height = `${r.height}px`;
    document.body.append(ghost);
    drag.ghost = ghost;
    tile.classList.add('tile-dragging');
    // Capture on the grid: the tile itself moves around the page while it is dragged
    grid.setPointerCapture(e.pointerId);
    const tick = () => {
      if (!drag?.active) return;
      const edge = 70;
      if (drag.y < edge) window.scrollBy(0, -10);
      else if (drag.y > window.innerHeight - edge) window.scrollBy(0, 10);
      place();
      drag.raf = requestAnimationFrame(tick);
    };
    drag.raf = requestAnimationFrame(tick);
  }

  function place() {
    const { tile, ghost, x, y } = drag;
    ghost.style.transform = `translate(${x - drag.dx}px, ${y - drag.dy}px)`;
    const over = document.elementFromPoint(x, y)?.closest('.tile');
    if (!over || over === tile || over.parentElement !== grid) return;
    const list = [...grid.children];
    if (list.indexOf(tile) < list.indexOf(over)) over.after(tile);
    else over.before(tile);
  }

  function finish(keep) {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.active) return;
    cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.tile.classList.remove('tile-dragging');
    if (!keep) grid.insertBefore(d.tile, d.next);
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    if (ids() !== d.before) onDrop();
  }

  grid.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    const tile = e.target.closest('.tile');
    if (!tile) return;
    const grip = e.target.closest('.grip');
    if (!grip && (e.pointerType === 'touch' || e.target.closest('button:not(.tile-thumb), input, a'))) return;
    drag = { tile, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, active: false };
  });
  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.active && Math.hypot(drag.x - drag.sx, drag.y - drag.sy) > 6) start(e);
    if (drag.active) e.preventDefault();
  };
  const onUp = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.active) { drag.x = e.clientX; drag.y = e.clientY; place(); }
    finish(true);
  };
  const onCancel = (e) => { if (drag && e.pointerId === drag.id) finish(false); };
  const onKey = (e) => { if (e.key === 'Escape') finish(false); };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey);
  grid.addEventListener('dragstart', (e) => e.preventDefault());
  grid.addEventListener('click', (e) => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); } }, true);

  grid.addEventListener('keydown', (e) => {
    const grip = e.target.closest('.grip');
    if (!grip) return;
    const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    if (!back && e.key !== 'ArrowRight' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const tile = grip.closest('.tile');
    const other = back ? tile.previousElementSibling : tile.nextElementSibling;
    if (!other) return;
    if (back) other.before(tile); else other.after(tile);
    grip.focus();
    onDrop();
  });

  return () => {
    finish(false);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey);
  };
}
