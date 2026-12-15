# E-Commerce Customer Behaviour Intelligence Platform

A local, end-to-end analytics project: a FastAPI backend that runs five statistical
analyses over four public e-commerce datasets, and a Next.js/TypeScript/Tailwind/Recharts
frontend that turns each analysis into an explainable dashboard page.

Every number shown in the UI is computed on demand from the CSV files in `Datasets/`,
and every endpoint returns its own parameters, metric definitions, method notes and
limitations so results stay self-describing.

## Modules

| # | Module | Dataset | Backend endpoint | Frontend page |
|---|--------|---------|------------------|---------------|
| 01 | Customer behaviour analytics — sessions, funnel, engagement, chi-square tests, correlations | Retailrocket `events.csv` + Online Shoppers Purchasing Intention | `GET /api/analysis/customer-behaviour` | `/behaviour` |
| 02 | Product recommendations — market-basket association rules (support, confidence, lift) | Instacart `orders`, `order_products__train`, `products` | `GET /api/analysis/product-recommendations` | `/recommendations` |
| 03 | Cart abandonment — cart-add → purchase matching, recovery delay | Retailrocket `events.csv` | `GET /api/analysis/cart-abandonment` | `/abandonment` |
| 04 | Retention & churn — RFM segments, retention curves, churn by value, win-back list | Online Retail II | `GET /api/analysis/retention-churn` | `/retention` |
| 05 | Purchase intention prediction — regularised logistic regression, ROC, calibration, thresholds | Online Shoppers Purchasing Intention | `GET /api/analysis/purchase-intention` | `/prediction` |

Supporting endpoints:

- `GET /api/health` — liveness probe.
- `GET /api/datasets/status` — are the dataset files and required columns present?
- `GET /api/recommendations/search?q=...` — search Instacart product names or ids.
- `GET /api/recommendations/related?product_id=...` — products co-purchased with one product.
- `GET /docs` — interactive Swagger UI for the whole API.

## Repository layout

```
backend/
  app/
    main.py            FastAPI app and routes
    config.py          dataset paths + documented analysis defaults
    data_loader.py     CSV loading, schema validation, dataset status
    stats_utils.py     shared statistical helpers (Wilson CIs, chi-square, etc.)
    errors.py          DatasetError
    modules/
      customer_analytics/   Module 01
      recommendations/      Module 02
      cart_abandonment/     Module 03
      retention_churn/      Module 04
      purchase_intention/   Module 05
  requirements.txt
frontend/
  app/                 Next.js App Router pages (one folder per module)
  components/          shared UI primitives and chart wrappers
  lib/                 API client, formatters, hook, shared types
Datasets/              the four public datasets (not committed)
```

## Datasets

Place the CSV files under `Datasets/` with this layout (or set `ECOMMERCE_DATA_DIR`
to point somewhere else):

```
Datasets/
  retailrocket/
    events.csv                              # Kaggle: Retailrocket e-commerce dataset
  instacart/
    orders.csv                              # Kaggle: Instacart Market Basket Analysis
    order_products__train.csv
    products.csv
  online_retail_II.csv                      # Kaggle: Online Retail II (UCI)
  online_shoppers_intention.csv             # Kaggle: Online Shoppers Purchasing Intention
```

`/api/datasets/status` (and the home page of the frontend) reports which files or
columns are missing if something is out of place.

## Running the backend

```powershell
cd backend
python -m venv .venv            # optional
.\.venv\Scripts\Activate.ps1    # optional
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The API then lives at `http://localhost:8000`, with CORS enabled for
`http://localhost:3000` and `http://127.0.0.1:3000`.

## Running the frontend

```powershell
cd frontend
npm install
npm run dev          # http://localhost:3000
```

Other scripts:

- `npm run build` / `npm start` — production build and serve on port 3000.
- `npm run typecheck` — TypeScript check without emitting.

The frontend talks to `http://localhost:8000` by default. To use another backend URL,
create `frontend/.env.local` containing:

```
NEXT_PUBLIC_API_BASE=http://localhost:8000
```

## How the pages work

Each module page mirrors its endpoint payload:

1. **Controls** (`RunBar`) — the documented parameters (session gap, matching window,
   inactivity threshold, product cap, test split, regularisation…) can be changed and
   the analysis re-run; the request is a plain `GET` with query parameters, so a run
   can be replayed from the URL.
2. **Metric cards** — headline rates and counts with their denominators.
3. **Charts and tables** — Recharts wrappers (`CategoryBar`, `MultiLine`,
   `StackedColumns`, `SignedBar`, `RocChart`, `CalibrationChart`) plus a shared
   sortable-style `DataTable` for the detailed rows.
4. **Interpretation, method notes and limitations** — served by the backend itself so
   the caveats travel with the numbers.

## Notes on interpretation

- Churn in Module 04 is "possibly inactive": customers whose last purchase is older
  than the inactivity threshold. It is a recency definition, not a confirmed
  cancellation.
- Cart abandonment in Module 03 is a proxy: the Retailrocket event log has no basket
  ids, so a cart-add is "recovered" only when the same visitor buys the same item
  inside the matching window.
- Module 05 excludes `PageValues` from the feature set on purpose — the field is
  recorded after the session and would leak the outcome. The payload includes a
  leakage check showing how much the AUC would inflate if it were used.
- Confidence intervals accompany retention, churn and conversion rates; with very large
  samples, small differences can be "significant", so effect sizes (Cramér's V, lift,
  odds ratios) are reported alongside p-values.
