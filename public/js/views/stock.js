import { $, api, html, mount, toast, icon, plural } from '../util.js';
import { tile, picture } from '../tile.js';
import { sortable } from '../sortable.js';

const THUMB = 400;

// Phone photos are several MB; crop to a square and shrink before sending
async function shrink(file) {
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error('That picture could not be read. Try a JPEG or PNG.');
  }
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = THUMB;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, THUMB, THUMB);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, THUMB, THUMB);
  bmp.close();
  const blob = await new Promise((done) => c.toBlob(done, 'image/jpeg', 0.85));
  if (!blob) throw new Error('That picture could not be read');
  return blob;
}

const stockTile = (it) => tile(it, {
  thumb: html`<button class="tile-thumb" type="button" data-photo aria-label="${it.photo === null ? 'Add' : 'Change'} photo of ${it.name}" title="${it.photo === null ? 'Add a photo' : 'Change photo'}">${picture(it)}</button>`,
  tools: html`<div class="tile-tools">
    <button class="tile-tool grip" type="button" aria-label="Move ${it.name}" title="Drag to move (or use the arrow keys)">${icon('grip')}</button>
    <button class="tile-tool" type="button" data-edit aria-label="Edit ${it.name}" title="Edit">${icon('edit')}</button>
  </div>`,
});

export default async function stockView({ el, isActive }) {
  let items = await api.get('/api/items');
  if (!isActive()) return null;
  let stopSorting = null;
  let photoFor = null;

  const reload = async () => {
    items = await api.get('/api/items');
    if (isActive()) draw();
  };

  function draw() {
    stopSorting?.();
    stopSorting = null;
    mount(el, html`
      <div class="page-head">
        <div><h1>Stock</h1><div class="sub">${items.length ? `${plural(items.length, 'item')}. Drag to rearrange, click a picture to change it.` : ''}</div></div>
        <div class="actions">
          <a class="btn secondary" href="#/add">+ Add stock</a>
          <a class="btn" href="#/make">${icon('make')} Make</a>
        </div>
      </div>
      ${items.length
        ? html`<div class="tiles" id="tiles">${items.map(stockTile)}</div>`
        : html`<div class="card empty"><p>Nothing in stock yet.</p><a class="btn" href="#/add">+ Add your first item</a></div>`}
      <input type="file" id="photo-file" accept="image/*" hidden>
      <dialog class="card dialog" id="edit-dialog"></dialog>`);

    const grid = $('#tiles', el);
    if (grid) {
      stopSorting = sortable(grid, saveOrder);
      grid.addEventListener('click', (e) => {
        const it = items.find((i) => i.id === Number(e.target.closest('.tile')?.dataset.id));
        if (!it) return;
        if (e.target.closest('[data-photo]')) { photoFor = it; $('#photo-file', el).click(); }
        else if (e.target.closest('[data-edit]')) edit(it);
      });
    }
    $('#photo-file', el).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (file && photoFor) await upload(photoFor, file);
      e.target.value = '';
    });
  }

  // Saves run one after another, so two quick drags can't be stored the wrong way round
  let saving = Promise.resolve();
  function saveOrder() {
    const ids = [...$('#tiles', el).children].map((t) => Number(t.dataset.id));
    items = ids.map((id) => items.find((i) => i.id === id));
    saving = saving.then(() => api.put('/api/items/order', { ids })).catch(async (err) => {
      toast(`Order not saved: ${err.message}`, 'error');
      await reload().catch(() => {});
    });
  }

  async function upload(it, file) {
    try {
      const body = await shrink(file);
      const res = await fetch(`/api/items/${it.id}/photo`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body })
        .catch(() => { throw new Error('Cannot reach the server'); });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'The photo could not be saved');
      toast('Photo saved', 'ok');
      await reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function edit(it) {
    const dlg = $('#edit-dialog', el);
    mount(dlg, html`<form id="edit-form">
      <h2>Edit item</h2>
      <div class="field"><label for="e-name">Name</label><input id="e-name" type="text" maxlength="120" required autocomplete="off" value="${it.name}"></div>
      <div class="form-actions">
        <button class="btn" type="submit">Save</button>
        <button class="btn secondary" type="button" data-close>Cancel</button>
        ${it.photo === null ? '' : html`<button class="btn secondary" type="button" data-del-photo>Remove photo</button>`}
        <button class="btn danger" type="button" data-del>Delete item</button>
      </div></form>`);
    const act = async (fn, message) => {
      try {
        await fn();
        dlg.close();
        toast(message, 'ok');
        await reload();
      } catch (err) { toast(err.message, 'error'); }
    };
    $('#edit-form', dlg).addEventListener('submit', (e) => {
      e.preventDefault();
      act(() => api.put(`/api/items/${it.id}`, { name: $('#e-name', dlg).value }), 'Saved');
    });
    $('[data-close]', dlg).addEventListener('click', () => dlg.close());
    $('[data-del-photo]', dlg)?.addEventListener('click', () => act(() => api.del(`/api/items/${it.id}/photo`), 'Photo removed'));
    $('[data-del]', dlg).addEventListener('click', () => {
      if (!confirm(`Delete ${it.name}? Its ${it.total} in stock will be gone from the totals. Past orders and purchases keep its name.`)) return;
      act(() => api.del(`/api/items/${it.id}`), 'Item deleted');
    });
    dlg.showModal();
  }

  draw();
  return { destroy: () => stopSorting?.() };
}
