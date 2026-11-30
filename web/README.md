# PULSE

PULSE is a browser-based analytics workspace. Upload a dataset, review its structure and data quality, explore the numbers, and ask questions in plain language.

The repository also contains the original Python and DuckDB e-commerce pipeline. The instructions below distinguish using the deployed app from running the code as a developer.

## Use PULSE

Open the deployed application:

https://ecommerce-etl-sales-analytics.vercel.app/

You can upload a CSV, Excel (.xlsx/.xls), or JSON file from the dashboard. The current browser-based version analyses one uploaded file at a time. It does not yet save uploaded files to a PULSE account or sync them across devices.

**You do not need an OpenAI API key to use the hosted app.** The hosted app sends AI requests through its server-side configuration. The platform owner manages the API key and pays the associated API usage. Never enter an API key into the PULSE interface.

## What is available now

- Dashboard with dataset overview, filters and summary metrics.
- Upload and inspect CSV, Excel and JSON files.
- Dataset profiling for numeric fields, dimensions, missing values, duplicates and possible personal-information columns.
- Charts and grouped summaries based on detected fields.
- Ask PULSE questions about the active dataset and request charts.
- Save a report or export the filtered rows.
- Save analysis snapshots and chat history in the current browser profile.

## Current limitations

- Uploads are processed in the browser and are not yet persisted to a user account or Neon database.
- Chat history and saved analysis snapshots are stored in browser local storage. They do not sync across devices and can be lost if browser site data is cleared.
- The current upload flow handles one file at a time. Multi-table joins and relationship validation are not available yet.
- Detected measures are suggestions, not approved business definitions. Confirm what fields such as revenue, conversion or active customers mean before relying on them.
- PULSE is not continuously monitoring a live data source. There are no scheduled refreshes or alert notifications yet.
- Possible PII is flagged during profiling; full account-based access control and column masking are not yet implemented.

Treat results as analytical assistance and verify definitions and source data before using them for financial or operational decisions.

## Run the web app locally (developers)

Requirements: Node.js 20 or newer.

```bash
cd web
npm install
npm run dev
```

Open http://localhost:3000.

For local AI development only, create `.env.local` in the `web` directory and set:

```bash
OPENAI_API_KEY=your_api_key
OPENAI_MODEL=gpt-4o-mini
```

This local key is used by the developer's local server. It is not required by people using the hosted PULSE app. The key must stay server-side: do not use a `NEXT_PUBLIC_` prefix, commit `.env.local`, or paste the key into chat. In the deployed app, the platform owner configures the key in the hosting environment.

## Neon database setup (platform owner)

PULSE includes a server-only Neon client, an initial SQL migration and a database health endpoint. The schema is a foundation; dataset and snapshot persistence is not connected yet.

1. Create a Neon project and database.
2. Run `web/db/migrations/0001_initial_schema.sql` in the Neon SQL Editor.
3. Add the pooled Neon connection string to Vercel as `DATABASE_URL` for the environments you use. Keep it server-side and do not commit it.
4. Redeploy the `product-redesign` branch.
5. Check `/api/db/health`. A successful connection reports `configured: true` and `connected: true`.

Do not store real customer or employee data in Neon until user identity, workspace ownership and access controls are implemented and reviewed.

## Architecture

- Web app: Next.js, React, TypeScript and Recharts.
- AI endpoint: Next.js server route using the platform's server-side OpenAI configuration.
- Database foundation: Neon PostgreSQL.
- Existing ETL pipeline: Python, Streamlit and DuckDB.
- Planned work: authenticated workspaces, secure dataset storage, multi-file relationships, governed metric definitions, cross-device analysis memory and scheduled monitoring.

## Quality checks

Run from the `web` directory:

```bash
npm install
npm test
npx tsc --noEmit
npm run build
```
