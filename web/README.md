# PULSE — Company Intelligence

PULSE is the React-based product interface for the E-Commerce ETL & Sales Analytics project. The existing Python/ DuckDB pipeline remains in the repository; this new interface is being built as the shareable product experience.

## Run the web application

Requirements: Node.js 20 or newer.

```bash
cd web
npm install
npm run dev
```

Open http://localhost:3000.

## Current capabilities

- Responsive SaaS-style workspace with overview, navigation and KPI cards.
- Interactive date-window and category filters.
- Revenue trend chart with sales/orders metric toggle.
- Category mix, product rankings, recent order table and calculated data observations.
- Search across order IDs, customers, products and cities.
- Upload CSV, Excel (.xlsx/.xls) or JSON files in the browser.
- Export the currently filtered rows to CSV.
- What-if control and deeper business workspaces are planned for subsequent iterations.

## Data handling

The first screen uses clearly labeled synthetic demonstration data. Uploaded files are parsed in the browser and replace the current in-memory view; files are not sent to a server or saved. The current single-file parser maps common sales fields. It does not yet perform a full multi-table relational model or guarantee that every source schema is interpreted correctly. Check the field mapping and data definitions before using results for business decisions.

## Architecture roadmap

- Frontend: Next.js, React, TypeScript, Recharts.
- Analytics API: Python + FastAPI.
- Storage/query layer: retain DuckDB for local analytical workloads; add PostgreSQL if persistent multi-user workspaces are needed.
- Deployment: web frontend and API deployed separately, with environment-based API configuration.

## AI analyst

The Ask PULSE panel answers questions using the currently filtered dataset, can propose a chart, and renders that chart on the dashboard. Conversation history is saved in the browser's local storage for later reference on the same browser/profile. It is not yet a cross-device or account-synced history.

To enable AI answers:

1. Copy `.env.example` to `.env.local` in the `web` folder.
2. Set `OPENAI_API_KEY` to your own API key and optionally set `OPENAI_MODEL`.
3. Restart `npm run dev`.

The key is read only by the Next.js server route at `/api/chat`; it is not sent to the browser. Do not commit `.env.local` or paste the key into chat.

The current AI context includes up to 250 rows from the active filtered view. The assistant explains this limitation and should not be treated as an audited financial system. More complete aggregation, saved named conversations, user accounts, and server-side dataset storage are planned for the FastAPI-backed release.


## Dynamic chart engine

AI-generated charts use the exact detected source columns rather than a fixed retail-only grouping list. Bar and pie charts can group by any detected dimension; line and area charts use the detected date field; scatter charts use any two detected numeric fields. Numeric aggregations include sum, average, count, minimum and maximum. Missing or invalid values are excluded from numeric aggregates, and chart results are recalculated from the current dashboard filters.

## Quality checks

Run the web checks from this directory:

```bash
npm install
npm test
npx tsc --noEmit
npm run build
```

The analytics tests cover currency/number parsing, arbitrary dimension grouping, sum/average/count aggregation and scatter points. GitHub Actions runs these checks for changes to both `main` and `product-redesign`.


## Trust and governance foundation (in progress)

- A draft semantic model is generated from detected fields. Detected numeric fields are explicitly marked unapproved until a business owner confirms what they mean.
- Weekly reporting defaults to Monday through Sunday in America/New_York. The calendar and timezone are carried with AI requests; they are not silently inferred from a browser's locale.
- AI responses now receive semantic definitions and saved analysis snapshots as context, and return an evidence summary with dataset, record count, date range, metric source column, aggregation and approval status.
- Users can save an aggregate analysis snapshot separately from chat history. The last 50 snapshots are stored in browser local storage and the latest 10 are available to Ask PULSE for explicit historical comparisons.
- Upload profiling now reports missing cells, exact duplicate rows, likely unique-key columns, numeric/date parsing failures and fields that may contain personal information. It does not silently rewrite the source file.

## Important limits

PULSE is not yet a continuous monitoring service. The browser must be open to upload and analyse a file; there is no connected source, server-side dataset store, scheduled refresh, alert delivery or background worker yet. Saved analysis memory is local to the same browser profile and device. Clearing browser site data removes it.

The semantic model is a draft, not a company-wide governed catalog. The default weekly calendar is a starting convention and must be confirmed by each organisation. Metric definitions such as product views, conversion, active customers, profit and revenue need explicit event, inclusion and exclusion rules before PULSE can treat them as approved.

Multiple uploaded tables, automatic join inference, join-cardinality checks, role-based access, column masking, account-synced memory and a persistent monitoring backend remain planned work. Sensitive-field detection currently flags possible PII; it is not a substitute for access controls or a complete privacy review.


## Neon PostgreSQL setup

PULSE now includes a server-only Neon client, an initial SQL migration, and a database health endpoint.

1. Create a Neon project and database.
2. In Neon, open **SQL Editor** and run the complete file at `web/db/migrations/0001_initial_schema.sql`.
3. Copy the pooled connection string from Neon. Add it to Vercel as `DATABASE_URL` for the Production, Preview and Development environments you use. Keep it server-side; do not prefix it with `NEXT_PUBLIC_` and do not commit it.
4. Redeploy the `product-redesign` branch.
5. Open `/api/db/health` on the deployed app. A successful response reports `configured: true` and `connected: true`.

For local development, put the same value in `web/.env.local`. That file must remain untracked.

The initial schema creates workspace, dataset, dataset-version, semantic-model, analysis-snapshot, relationship, monitoring-rule, monitoring-run, insight and audit-event tables. This is the storage foundation; the app does not write uploaded raw data or snapshots to Neon until the workspace identity and access-control layer is connected. Do not put real customer or employee data into the database until that layer is enabled and reviewed.
