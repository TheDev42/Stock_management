import { all, get, run, tx, now, HttpError } from './db.js';

const MAX_QTY = 1_000_000;
const TOTAL = `(COALESCE((SELECT SUM(qty) FROM purchases p WHERE p.item_id = i.id), 0)
              - COALESCE((SELECT SUM(qty) FROM order_lines l WHERE l.item_id = i.id), 0))`;

/* ---------- checking what was sent ---------- */
function text(value, label, { max = 120, required = false } = {}) {
  if (value !== undefined && value !== null && typeof value !== 'string') throw new HttpError(400, `${label} must be text`);
  const s = (value || '').trim().replace(/\s+/g, ' ');
  if (required && !s) throw new HttpError(400, `${label} is required`);
  if (s.length > max) throw new HttpError(400, `${label} is too long (${max} characters max)`);
  return s || null;
}
function quantity(value) {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) throw new HttpError(400, 'Quantity must be a whole number, 1 or more');
  return n;
}
function price(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw new HttpError(400, 'Item price must be 0 or more');
  return n;
}

/* ---------- items ---------- */
const getItem = (id) => {
  const row = get(`SELECT i.id, i.name, ${TOTAL} AS total FROM items i WHERE i.id = ? AND i.archived = 0`, id);
  if (!row) throw new HttpError(404, 'Item not found');
  return row;
};
const checkNameFree = (name, exceptId = 0) => {
  if (get('SELECT 1 FROM items WHERE name = ? COLLATE NOCASE AND archived = 0 AND id <> ?', name, exceptId)) {
    throw new HttpError(409, `You already have an item called "${name}"`);
  }
};

export const listItems = () =>
  all(`SELECT i.id, i.name, ${TOTAL} AS total, CASE WHEN i.photo IS NULL THEN NULL ELSE i.photo_version END AS photo
       FROM items i WHERE i.archived = 0 ORDER BY i.position, i.id`);

function createItem(rawName) {
  const name = text(rawName, 'Item name', { required: true });
  checkNameFree(name);
  const { next } = get('SELECT COALESCE(MAX(position), 0) + 1 AS next FROM items');
  return Number(run('INSERT INTO items (name, position, created_at) VALUES (?, ?, ?)', name, next, now()).lastInsertRowid);
}

export function renameItem(id, body) {
  getItem(id);
  const name = text(body.name, 'Item name', { required: true });
  checkNameFree(name, id);
  run('UPDATE items SET name = ? WHERE id = ?', name, id);
  return getItem(id);
}

// Hidden rather than erased, so past orders and purchases still say what they were for
export function deleteItem(id) {
  getItem(id);
  run('UPDATE items SET archived = 1, photo = NULL, photo_mime = NULL WHERE id = ?', id);
  return { ok: true };
}

export function saveOrder(ids) {
  if (!Array.isArray(ids) || !ids.every(Number.isInteger)) throw new HttpError(400, 'Expected a list of item ids');
  return tx(() => {
    const current = listItems().map((i) => i.id);
    const known = new Set(current);
    const wanted = [...new Set(ids)].filter((id) => known.has(id));
    const listed = new Set(wanted);
    // Anything added since the page was opened goes after the rest
    [...wanted, ...current.filter((id) => !listed.has(id))].forEach((id, n) => run('UPDATE items SET position = ? WHERE id = ?', n + 1, id));
    return listItems();
  });
}

/* ---------- photos ---------- */
const sniff = (b) => {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
};
export function savePhoto(id, buf) {
  getItem(id);
  const mime = Buffer.isBuffer(buf) ? sniff(buf) : null;
  if (!mime) throw new HttpError(400, 'Photos must be JPEG, PNG or WebP');
  run('UPDATE items SET photo = ?, photo_mime = ?, photo_version = photo_version + 1 WHERE id = ?', buf, mime, id);
  return { photo: get('SELECT photo_version AS v FROM items WHERE id = ?', id).v };
}
export function deletePhoto(id) {
  getItem(id);
  run('UPDATE items SET photo = NULL, photo_mime = NULL WHERE id = ?', id);
  return { ok: true };
}
export function getPhoto(id) {
  const row = get('SELECT photo, photo_mime FROM items WHERE id = ? AND photo IS NOT NULL', id);
  if (!row) throw new HttpError(404, 'No photo');
  return row;
}

/* ---------- buying stock ---------- */
export const listPurchases = () => ({
  purchases: all(`SELECT p.id, p.qty, p.supplier, p.unit_price, p.created_at, i.name, i.archived
                  FROM purchases p JOIN items i ON i.id = p.item_id ORDER BY p.id DESC LIMIT 200`),
  suppliers: all('SELECT DISTINCT supplier FROM purchases WHERE supplier IS NOT NULL ORDER BY supplier COLLATE NOCASE').map((r) => r.supplier),
});

export function addPurchase(body) {
  const qty = quantity(body.qty);
  const supplier = text(body.supplier, 'Supplier');
  const unitPrice = price(body.unit_price);
  return tx(() => {
    let itemId = body.item_id;
    if (body.new_item !== undefined) itemId = createItem(body.new_item);
    else if (!Number.isInteger(itemId)) throw new HttpError(400, 'Choose an item');
    getItem(itemId);
    run('INSERT INTO purchases (item_id, qty, supplier, unit_price, created_at) VALUES (?, ?, ?, ?, ?)', itemId, qty, supplier, unitPrice, now());
    return getItem(itemId);
  });
}

export function deletePurchase(id) {
  return tx(() => {
    const p = get('SELECT item_id, qty FROM purchases WHERE id = ?', id);
    if (!p) throw new HttpError(404, 'Purchase not found');
    const { total, name } = get(`SELECT i.name, ${TOTAL} AS total FROM items i WHERE i.id = ?`, p.item_id);
    if (total < p.qty) throw new HttpError(409, `Some of this ${name} has already been used, so it cannot be removed`);
    run('DELETE FROM purchases WHERE id = ?', id);
    return { ok: true };
  });
}

/* ---------- using stock on an order ---------- */
export function listOrders() {
  const orders = all('SELECT id, reference, created_at FROM orders ORDER BY id DESC LIMIT 200');
  const lines = Map.groupBy(
    all(`SELECT l.order_id, l.qty, i.name FROM order_lines l JOIN items i ON i.id = l.item_id
         WHERE l.order_id >= ? ORDER BY i.position, i.id`, orders.at(-1)?.id ?? 0),
    (l) => l.order_id,
  );
  return orders.map((o) => ({ ...o, lines: lines.get(o.id) || [] }));
}

export function createOrder(body) {
  const reference = text(body.reference, 'Order name');
  if (!Array.isArray(body.lines) || !body.lines.length) throw new HttpError(400, 'Choose at least one item');
  const wanted = new Map();
  for (const l of body.lines) {
    if (!Number.isInteger(l?.item_id)) throw new HttpError(400, 'Choose an item');
    wanted.set(l.item_id, (wanted.get(l.item_id) || 0) + quantity(l.qty));
  }
  return tx(() => {
    for (const [itemId, qty] of wanted) {
      const it = getItem(itemId);
      if (it.total < qty) throw new HttpError(409, `Not enough ${it.name}: ${it.total} in stock, ${qty} needed`);
    }
    const id = Number(run('INSERT INTO orders (reference, created_at) VALUES (?, ?)', reference, now()).lastInsertRowid);
    for (const [itemId, qty] of wanted) run('INSERT INTO order_lines (order_id, item_id, qty) VALUES (?, ?, ?)', id, itemId, qty);
    return { id };
  });
}

// The stock it used goes back into the totals
export function deleteOrder(id) {
  if (!run('DELETE FROM orders WHERE id = ?', id).changes) throw new HttpError(404, 'Order not found');
  return { ok: true };
}
