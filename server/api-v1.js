// Read-only summary for the network Dashboard (GET /api/v1/dashboard).
// Every figure is one "metric": { key, label, group, format, value, tone? }. A list metric's value is
// [{ title, sub?, value?, tone? }]. Keys are stable; the Dashboard stores them in its layout, so rename with care.
import { all, get } from './db.js';

// At or below this many left, an item counts as "low"
const LOW = Math.max(0, Number(process.env.LOW_STOCK_THRESHOLD ?? 5) || 0);

const TOTAL = `(COALESCE((SELECT SUM(qty) FROM purchases p WHERE p.item_id = i.id), 0)
              - COALESCE((SELECT SUM(qty) FROM order_lines l WHERE l.item_id = i.id), 0))`;
// Latest price paid for one, to value what is on the shelf
const LAST_PRICE = `(SELECT p.unit_price FROM purchases p WHERE p.item_id = i.id AND p.unit_price IS NOT NULL ORDER BY p.id DESC LIMIT 1)`;

const daysAgo = (d) => new Date(Date.now() - d * 86400000).toISOString();
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const startOfMonth = () => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d.toISOString(); };

export function dashboardMetrics() {
  const metrics = [];
  const add = (group, key, label, value, format = 'number', extra = {}) => metrics.push({ key, label, group, format, value, ...extra });
  const toneFor = (total) => (total <= 0 ? 'critical' : total <= LOW ? 'warning' : undefined);

  /* ---------- stock levels ---------- */
  const items = all(`SELECT i.id, i.name, ${TOTAL} AS total, ${LAST_PRICE} AS price FROM items i WHERE i.archived = 0 ORDER BY i.position, i.id`);
  const out = items.filter((i) => i.total <= 0);
  const low = items.filter((i) => i.total > 0 && i.total <= LOW);
  add('Stock', 'items_count', 'Kinds of stock item', items.length);
  add('Stock', 'units_total', 'Units in stock', items.reduce((s, i) => s + Math.max(0, i.total), 0));
  add('Stock', 'out_of_stock_count', 'Items out of stock', out.length, 'number', { tone: out.length ? 'critical' : 'good' });
  add('Stock', 'low_stock_count', `Items low on stock (${LOW} or fewer)`, low.length, 'number', { tone: low.length ? 'warning' : 'good' });
  add('Stock', 'stock_value', 'Stock value (at last price paid)', items.reduce((s, i) => s + Math.max(0, i.total) * (i.price || 0), 0), 'money');
  add('Stock', 'stock_levels', 'Stock levels', items.map((i) => ({ title: i.name, value: String(i.total), tone: toneFor(i.total) })), 'list');
  add('Stock', 'low_stock_list', 'Low / out of stock', [...out, ...low].sort((a, b) => a.total - b.total)
    .map((i) => ({ title: i.name, value: String(i.total), tone: toneFor(i.total) })), 'list');
  for (const i of items) add('Each item', `item_${i.id}_total`, `In stock: ${i.name}`, i.total, 'number', { tone: toneFor(i.total) });

  /* ---------- orders (stock used) ---------- */
  const used = (since) => get(
    `SELECT COUNT(DISTINCT o.id) AS orders, COALESCE(SUM(l.qty), 0) AS units
     FROM orders o LEFT JOIN order_lines l ON l.order_id = o.id WHERE o.created_at >= ?`, since
  );
  const today = used(startOfToday()), week = used(daysAgo(7)), month = used(daysAgo(30));
  add('Orders', 'orders_today', 'Orders today', today.orders);
  add('Orders', 'orders_7d', 'Orders, last 7 days', week.orders);
  add('Orders', 'orders_30d', 'Orders, last 30 days', month.orders);
  add('Orders', 'units_used_today', 'Units used today', today.units);
  add('Orders', 'units_used_7d', 'Units used, last 7 days', week.units);
  add('Orders', 'units_used_30d', 'Units used, last 30 days', month.units);
  add('Orders', 'orders_total', 'Orders, all time', get('SELECT COUNT(*) AS n FROM orders').n);

  const recentOrders = all('SELECT id, reference, created_at FROM orders ORDER BY id DESC LIMIT 20');
  const lines = all(
    `SELECT l.order_id, l.qty, i.name FROM order_lines l JOIN items i ON i.id = l.item_id WHERE l.order_id >= ? ORDER BY i.position`,
    recentOrders.at(-1)?.id ?? 0
  );
  add('Orders', 'recent_orders', 'Recent orders', recentOrders.map((o) => {
    const ls = lines.filter((l) => l.order_id === o.id);
    return {
      title: o.reference || `Order #${o.id}`,
      sub: ls.map((l) => `${l.qty} × ${l.name}`).join(', '),
      value: new Date(o.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    };
  }), 'list');
  add('Orders', 'most_used_30d', 'Most used, last 30 days', all(
    `SELECT i.name, SUM(l.qty) AS qty FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN items i ON i.id = l.item_id
     WHERE o.created_at >= ? GROUP BY i.id ORDER BY qty DESC LIMIT 15`, daysAgo(30)
  ).map((r) => ({ title: r.name, value: String(r.qty) })), 'list');

  /* ---------- purchases (stock bought) ---------- */
  const bought = (since) => get(
    `SELECT COUNT(*) AS n, COALESCE(SUM(qty), 0) AS units, COALESCE(SUM(qty * COALESCE(unit_price, 0)), 0) AS spend
     FROM purchases WHERE created_at >= ?`, since
  );
  const b30 = bought(daysAgo(30)), bMonth = bought(startOfMonth());
  add('Purchases', 'purchases_30d', 'Purchases, last 30 days', b30.n);
  add('Purchases', 'units_bought_30d', 'Units bought, last 30 days', b30.units);
  add('Purchases', 'spend_30d', 'Spent on stock, last 30 days', b30.spend, 'money');
  add('Purchases', 'spend_month', 'Spent on stock this month', bMonth.spend, 'money');
  add('Purchases', 'recent_purchases', 'Recent purchases', all(
    `SELECT p.qty, p.supplier, p.unit_price, p.created_at, i.name FROM purchases p JOIN items i ON i.id = p.item_id ORDER BY p.id DESC LIMIT 20`
  ).map((p) => ({
    title: `${p.qty} × ${p.name}`,
    sub: [p.supplier, p.unit_price != null && `£${Number(p.unit_price).toFixed(2)} each`].filter(Boolean).join(' · '),
    value: new Date(p.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
  })), 'list');

  return { app: 'stock', name: process.env.APP_NAME || 'Stock Management', generated_at: new Date().toISOString(), metrics };
}
