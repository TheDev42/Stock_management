import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { db, HttpError } from './db.js';
import * as stock from './stock.js';
import { dashboardMetrics } from './api-v1.js';

const app = express();
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const id = (req) => {
  if (!/^\d{1,12}$/.test(req.params.id)) throw new HttpError(400, 'Invalid id');
  return Number(req.params.id);
};

app.disable('x-powered-by');
app.get('/healthz', (_req, res) => res.json({ ok: true }));

const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

/* Read-only summary for the network Dashboard. With API_KEY set, it needs that key (X-API-Key header or ?key=)
   and skips the basic-auth login below; without API_KEY it is treated like any other page. */
const API_KEY = process.env.API_KEY || '';
app.get('/api/v1/dashboard', (req, res, next) => {
  if (!API_KEY) return next();
  if (!same(req.get('x-api-key') || req.query.key || '', API_KEY)) return res.status(401).json({ error: 'Wrong or missing API key' });
  res.set('Cache-Control', 'no-store').json(dashboardMetrics());
});

/* Optional basic-auth: set AUTH_USER and AUTH_PASS */
if (process.env.AUTH_USER && process.env.AUTH_PASS) {
  app.use((req, res, next) => {
    const [scheme, b64] = (req.headers.authorization || '').split(' ');
    if (scheme === 'Basic' && b64) {
      const decoded = Buffer.from(b64, 'base64').toString();
      const i = decoded.indexOf(':');
      if (i >= 0 && same(decoded.slice(0, i), process.env.AUTH_USER) && same(decoded.slice(i + 1), process.env.AUTH_PASS)) return next();
    }
    res.set('WWW-Authenticate', 'Basic realm="Stock"').status(401).send('Authentication required');
  });
}

app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });
app.use(express.json({ limit: '1mb' }));

app.get('/api/v1/dashboard', (_req, res) => res.set('Cache-Control', 'no-store').json(dashboardMetrics()));
app.get('/api/meta', (_req, res) => res.json({ name: process.env.APP_NAME || 'Stock Management' }));

/* ---------- items ---------- */
app.get('/api/items', (_req, res) => res.json(stock.listItems()));
app.put('/api/items/order', (req, res) => res.json(stock.saveOrder(req.body?.ids)));
app.put('/api/items/:id', (req, res) => res.json(stock.renameItem(id(req), req.body || {})));
app.delete('/api/items/:id', (req, res) => res.json(stock.deleteItem(id(req))));
app.get('/api/items/:id/photo', (req, res) => {
  const p = stock.getPhoto(id(req));
  // The address changes (?v=) whenever the photo does, so it can be kept for good
  res.set({ 'Content-Type': p.photo_mime, 'Cache-Control': 'private, max-age=31536000, immutable' }).send(Buffer.from(p.photo));
});
app.put('/api/items/:id/photo', express.raw({ type: 'image/*', limit: '2mb' }), (req, res) => res.json(stock.savePhoto(id(req), req.body)));
app.delete('/api/items/:id/photo', (req, res) => res.json(stock.deletePhoto(id(req))));

/* ---------- buying and using stock ---------- */
app.get('/api/purchases', (_req, res) => res.json(stock.listPurchases()));
app.post('/api/purchases', (req, res) => res.status(201).json(stock.addPurchase(req.body || {})));
app.delete('/api/purchases/:id', (req, res) => res.json(stock.deletePurchase(id(req))));
app.get('/api/orders', (_req, res) => res.json(stock.listOrders()));
app.post('/api/orders', (req, res) => res.status(201).json(stock.createOrder(req.body || {})));
app.delete('/api/orders/:id', (req, res) => res.json(stock.deleteOrder(id(req))));

/* ---------- backup ---------- */
app.get('/api/backup', (_req, res, next) => {
  const file = path.join(os.tmpdir(), `stock-backup-${crypto.randomUUID()}.db`);
  db.prepare('VACUUM INTO ?').run(file);
  res.download(file, `stock-${new Date().toISOString().slice(0, 10)}.db`, (err) => {
    fs.rm(file, { force: true }, () => {});
    if (err && !res.headersSent) next(err);
  });
});

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));
app.use(express.static(publicDir, { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  const message = err.type === 'entity.too.large' ? 'That file is too big' : status >= 500 ? 'Something went wrong on the server' : err.message;
  res.status(status).json({ error: message });
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => console.log(`Stock Management listening on port ${port}`));
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close(() => { db.close(); process.exit(0); });
    server.closeAllConnections();
  });
}
