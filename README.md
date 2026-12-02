# Stock Management

Keeps the total of each stock item, what each order used, and what was bought.

| Page | What it does |
| --- | --- |
| **Stock** | Every item with its total and photo. Drag to rearrange (on a phone, use the dots). Click a picture to add or change it; the pencil renames or deletes. |
| **Make** | The same items in the same order with − / + and a number box. **Create** saves the order and takes the items out of stock. |
| **Add stock** | Enter what you bought: item (or a new one), quantity, supplier and price each. Below it, recent purchases. |
| **Orders** | What each order used. **Undo** puts it all back. |

## Dashboard summary

`GET /api/v1/dashboard` is a read-only summary for the network Dashboard: stock levels (each item, low and out of stock),
stock value, orders and units used (today / 7 / 30 days), purchases and spend. An item at or below `LOW_STOCK_THRESHOLD`
(default 5, in `docker-compose.yml`) counts as low. Set `API_KEY` in `docker-compose.yml` to require a key for it
(`X-API-Key` header, the same one typed into the Dashboard's settings); it also lets the Dashboard past `AUTH_USER` / `AUTH_PASS`.

## Run it

```
docker compose up -d --build
```

Then open `http://<server>:8085`. To use another port, change the `8085` in `docker-compose.yml`.

Everything, photos included, is stored in `data/stock.db` next to `docker-compose.yml`. The **Backup** button downloads a copy.

There is no login by default. To require one, uncomment `AUTH_USER` and `AUTH_PASS` in `docker-compose.yml`. Do this before making it reachable from the internet.
