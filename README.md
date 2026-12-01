# Stock Management

Keeps the total of each stock item, what each order used, and what was bought.

| Page | What it does |
| --- | --- |
| **Stock** | Every item with its total and photo. Drag to rearrange (on a phone, use the dots). Click a picture to add or change it; the pencil renames or deletes. |
| **Make** | The same items in the same order with − / + and a number box. **Create** saves the order and takes the items out of stock. |
| **Add stock** | Enter what you bought: item (or a new one), quantity, supplier and price each. Below it, recent purchases. |
| **Orders** | What each order used. **Undo** puts it all back. |

## Run it

```
docker compose up -d --build
```

Then open `http://<server>:8085`. To use another port, change the `8085` in `docker-compose.yml`.

Everything, photos included, is stored in `data/stock.db` next to `docker-compose.yml`. The **Backup** button downloads a copy.

There is no login by default. To require one, uncomment `AUTH_USER` and `AUTH_PASS` in `docker-compose.yml`. Do this before making it reachable from the internet.
