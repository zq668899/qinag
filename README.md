# QQQ vs CGDV trend

Reproduce the 3-year total-return overlay from the 2026-08-01 screenshot, then roll the same series forward to the latest close so the QQQ/CGDV gap can be compared.

```bash
npm install
npm test
npm run dev
```

Prices are Yahoo adjusted closes baked into `src/data/prices.json`. Refresh with `npm run fetch-data`.
