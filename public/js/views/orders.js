import { $$, api, html, mount, toast, fmtDateTime } from '../util.js';

export default async function ordersView({ el, isActive }) {
  async function draw() {
    const orders = await api.get('/api/orders');
    if (!isActive()) return;
    mount(el, html`
      <div class="page-head"><div><h1>Orders</h1><div class="sub">What was used on each order.</div></div>
        <div class="actions"><a class="btn" href="#/make">Make</a></div></div>
      ${orders.length ? html`<div class="table-wrap"><table class="data">
        <thead><tr><th>Date</th><th>Order</th><th>Items used</th><th></th></tr></thead>
        <tbody>${orders.map((o) => html`<tr>
          <td class="nowrap">${fmtDateTime(o.created_at)}</td>
          <td class="cell-main">${o.reference || `Order ${o.id}`}</td>
          <td><div class="used">${o.lines.map((l) => html`<span class="chip">${l.qty} × ${l.name}</span>`)}</div></td>
          <td class="right"><button class="btn ghost small" type="button" data-undo="${o.id}">Undo</button></td>
        </tr>`)}</tbody></table></div>` : html`<div class="card empty">No orders yet.</div>`}`);
    for (const btn of $$('[data-undo]', el)) {
      btn.addEventListener('click', async () => {
        if (!confirm('Undo this order? It is removed and everything it used goes back into stock.')) return;
        try {
          await api.del(`/api/orders/${btn.dataset.undo}`);
          toast('Order undone, stock put back', 'ok');
          await draw();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  }
  await draw();
  return null;
}
