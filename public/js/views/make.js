import { $, $$, api, html, mount, toast, plural } from '../util.js';
import { tile, picture } from '../tile.js';

const makeTile = (it) => tile(it, {
  thumb: html`<div class="tile-thumb">${picture(it)}</div>`,
  foot: html`<div class="stepper">
      <button class="btn secondary" type="button" data-step="-1" aria-label="One less ${it.name}">−</button>
      <input type="number" min="0" max="${it.total}" step="1" inputmode="numeric" value="0" aria-label="Quantity of ${it.name}">
      <button class="btn secondary" type="button" data-step="1" aria-label="One more ${it.name}">+</button>
    </div><div class="tile-warn" hidden></div>`,
});

export default async function makeView({ el, isActive }) {
  const items = await api.get('/api/items');
  if (!isActive()) return null;

  mount(el, html`
    <div class="page-head"><div><h1>Make</h1><div class="sub">Choose what you used on this order, then press Create to take it out of stock.</div></div></div>
    ${items.length ? html`<form id="make-form" autocomplete="off" novalidate>
      <div class="tiles" id="tiles">${items.map(makeTile)}</div>
      <div class="make-bar card">
        <input type="text" id="reference" maxlength="120" placeholder="Order name or number (optional)" aria-label="Order name or number">
        <span class="muted" id="summary" aria-live="polite"></span>
        <div class="actions"><button class="btn secondary" type="reset">Clear</button><button class="btn" type="submit" id="create">Create</button></div>
      </div></form>`
      : html`<div class="card empty"><p>There is no stock to use yet.</p><a class="btn" href="#/add">+ Add stock</a></div>`}`);
  const form = $('#make-form', el);
  if (!form) return null;

  const rows = $$('.tile', form).map((t) => ({
    t, it: items.find((i) => i.id === Number(t.dataset.id)), input: $('input', t), warn: $('.tile-warn', t),
  }));
  const value = (r) => {
    if (r.input.validity.badInput) return NaN;
    return r.input.value === '' ? 0 : Number(r.input.value);
  };
  let busy = false;

  function update() {
    let bad = false;
    let kinds = 0;
    let units = 0;
    for (const r of rows) {
      const n = value(r);
      const problem = !Number.isInteger(n) || n < 0 ? 'Whole numbers only' : n > r.it.total ? `Only ${r.it.total} in stock` : '';
      r.warn.textContent = problem;
      r.warn.hidden = !problem;
      r.t.classList.toggle('tile-used', !problem && n > 0);
      r.t.classList.toggle('tile-bad', !!problem);
      $('[data-step="-1"]', r.t).disabled = !(n > 0);
      $('[data-step="1"]', r.t).disabled = n >= r.it.total;
      if (problem) bad = true;
      else if (n > 0) { kinds += 1; units += n; }
    }
    $('#summary', form).textContent = bad ? 'Check the quantities marked in red' : kinds ? `${plural(kinds, 'item')}, ${units} in total` : 'Nothing chosen yet';
    $('#create', form).disabled = busy || bad || !kinds;
  }

  form.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-step]');
    if (!btn) return;
    const r = rows.find((x) => x.t.contains(btn));
    const n = Math.trunc(value(r)) || 0;
    r.input.value = Math.min(r.it.total, Math.max(0, n + Number(btn.dataset.step)));
    update();
  });
  form.addEventListener('input', update);
  // Always select the whole number, so typing replaces it (otherwise 5 typed next to the 0 becomes 50)
  const selectAll = (e) => { if (e.target.matches('.stepper input')) e.target.select(); };
  form.addEventListener('focusin', selectAll);
  form.addEventListener('click', selectAll);
  form.addEventListener('reset', () => setTimeout(update, 0));
  // Enter in a box shouldn't take stock out by accident: only the Create button does
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.target.blur(); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const lines = rows.filter((r) => value(r) > 0).map((r) => ({ item_id: r.it.id, qty: value(r) }));
    busy = true;
    update();
    try {
      await api.post('/api/orders', { reference: $('#reference', form).value, lines });
    } catch (err) {
      toast(err.message, 'error');
      busy = false;
      // Some may have been used from another device meanwhile: show the real totals, keep what was typed
      try {
        const fresh = await api.get('/api/items');
        for (const r of rows) {
          r.it.total = fresh.find((i) => i.id === r.it.id)?.total ?? 0;
          $('.tile-total strong', r.t).textContent = r.it.total;
          $('.tile-total', r.t).classList.toggle('none', r.it.total === 0);
          r.input.max = r.it.total;
        }
      } catch { /* still offline: keep the page as it is */ }
      update();
      return;
    }
    toast('Order created and stock updated', 'ok');
    if (isActive()) location.hash = '#/stock';
  });
  update();
  return null;
}
