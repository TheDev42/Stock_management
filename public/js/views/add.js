import { $, api, html, mount, toast, fmtDateTime, fmtMoney } from '../util.js';

export default async function addView({ el, isActive }) {
  let items;
  let data;
  const load = async () => {
    [items, data] = await Promise.all([api.get('/api/items'), api.get('/api/purchases')]);
  };
  const lineTotal = (qty, price) => fmtMoney(Number((qty * price).toFixed(2)));
  await load();
  if (!isActive()) return null;

  function draw() {
    mount(el, html`
      <div class="page-head"><div><h1>Add stock</h1><div class="sub">Been shopping? Enter what you bought and it goes on to the total.</div></div></div>
      <form class="card" id="add-form" autocomplete="off">
        <div class="form-grid">
          <div class="field"><label for="a-item">Item *</label>
            <select id="a-item" required>
              ${items.length ? html`<option value="" selected disabled>Choose an item…</option>` : ''}
              ${items.map((i) => html`<option value="${i.id}">${i.name} (${i.total} in stock)</option>`)}
              <option value="new" ${items.length ? '' : 'selected'}>+ New item…</option>
            </select></div>
          <div class="field" id="new-field" hidden><label for="a-new">New item name *</label><input id="a-new" type="text" maxlength="120"></div>
          <div class="field"><label for="a-qty">Quantity *</label><input id="a-qty" type="number" min="1" max="1000000" step="1" inputmode="numeric" required></div>
          <div class="field"><label for="a-supplier">Supplier</label><input id="a-supplier" type="text" maxlength="120" list="suppliers">
            <datalist id="suppliers">${data.suppliers.map((s) => html`<option value="${s}"></option>`)}</datalist></div>
          <div class="field"><label for="a-price">Item price (£ each)</label><input id="a-price" type="number" min="0" max="1000000" step="any" inputmode="decimal" placeholder="0.00"></div>
        </div>
        <div class="form-actions"><button class="btn" type="submit" id="a-save">Add to stock</button><span class="muted cost" id="a-cost"></span></div>
      </form>
      <h2 class="section-title">Recent purchases</h2>
      ${data.purchases.length ? html`<div class="table-wrap"><table class="data">
        <thead><tr><th>Date</th><th>Item</th><th class="num">Quantity</th><th>Supplier</th><th class="num">Item price</th><th class="num">Total</th><th></th></tr></thead>
        <tbody>${data.purchases.map((p) => html`<tr>
          <td class="nowrap">${fmtDateTime(p.created_at)}</td>
          <td class="cell-main">${p.name}${p.archived ? html` <span class="muted small-text">(deleted)</span>` : ''}</td>
          <td class="num">${p.qty}</td><td>${p.supplier}</td>
          <td class="num">${p.unit_price === null ? '' : fmtMoney(p.unit_price)}</td>
          <td class="num">${p.unit_price === null ? '' : lineTotal(p.qty, p.unit_price)}</td>
          <td class="right"><button class="btn ghost small" type="button" data-remove="${p.id}" aria-label="Remove this purchase of ${p.name}">Remove</button></td>
        </tr>`)}</tbody></table></div>` : html`<div class="card empty">Nothing bought yet.</div>`}`);

    const form = $('#add-form', el);
    const item = $('#a-item', form);
    const name = $('#a-new', form);
    const qty = $('#a-qty', form);
    const supplier = $('#a-supplier', form);
    const price = $('#a-price', form);
    const sync = () => {
      const isNew = item.value === 'new';
      $('#new-field', form).hidden = !isNew;
      name.required = isNew;
      $('#a-cost', form).textContent = Number(qty.value) > 0 && price.value !== '' ? `Total ${lineTotal(Number(qty.value), Number(price.value))}` : '';
    };
    form.addEventListener('input', sync);
    item.addEventListener('change', () => { sync(); if (item.value === 'new') name.focus(); });
    sync();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const save = $('#a-save', form);
      if (save.disabled) return;
      save.disabled = true;
      const body = { qty: Number(qty.value), supplier: supplier.value, unit_price: price.value };
      if (item.value === 'new') body.new_item = name.value;
      else body.item_id = Number(item.value);
      try {
        const it = await api.post('/api/purchases', body);
        toast(`${it.name}: now ${it.total} in stock`, 'ok');
      } catch (err) {
        toast(err.message, 'error');
        save.disabled = false;
        return;
      }
      // The next thing on the receipt usually came from the same shop, so keep the supplier
      await redraw(body.supplier);
    });

    $('tbody', el)?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-remove]');
      if (!btn || !confirm('Remove this purchase? Its quantity comes off the total.')) return;
      try {
        await api.del(`/api/purchases/${btn.dataset.remove}`);
        toast('Purchase removed', 'ok');
        await redraw(supplier.value);
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function redraw(supplier) {
    // If the list can't be fetched, clear the form anyway so the same purchase isn't sent twice
    try { await load(); } catch (err) { toast(err.message, 'error'); }
    if (!isActive()) return;
    draw();
    $('#a-supplier', el).value = supplier;
  }

  draw();
  return null;
}
