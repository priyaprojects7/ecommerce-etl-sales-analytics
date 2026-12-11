# PULSE

PULSE is a browser-based analytics workspace. Upload a dataset, review its structure and data quality, explore the numbers, and ask questions in plain language.

The repository also contains the original Python and DuckDB e-commerce pipeline. The instructions below distinguish using the deployed app from running the code as a developer.

## Use PULSE

Open the deployed application:

https://ecommerce-etl-sales-analytics.vercel.app/

Create a PULSE account or sign in with email and password. Each account receives a private workspace. The current version analyses one uploaded file at a time; uploaded files are not yet stored in Neon or synced across devices.

**You do not need an OpenAI API key to use the hosted app.** The hosted app sends AI requests through its server-side configuration. The platform owner manages the API key and pays the associated API usage. Never enter an API key into the PULSE interface.

## What is available now

- Dashboard with dataset overview, filters and summary metrics.
- Upload and inspect CSV, Excel and JSON files.
- Dataset profiling for numeric fields, dimensions, missing values, duplicates and possible personal-information columns.
- Charts and grouped summaries based on detected fields.
- Ask PULSE questions about the active dataset and request charts.
- Save a report or export the filtered rows.
- Save analysis snapshots to the signed-in user's Neon workspace; snapshots include the selected filters, metric summary, dataset label and semantic-model context.
- Compare the latest 30 days with the preceding 30 days and quantify the largest group contributions to the change when both periods contain valid dated numeric records.
- Keep chat history in the signed-in user's current browser profile.

## Current limitations

- Authentication and private workspace records are stored in Neon. Dataset uploads are still processed in the browser and are not yet persisted to Neon.
- Saved analysis snapshots are stored in Neon and sync with the signed-in account. Chat history remains in browser local storage and does not sync across devices.
- Snapshot metadata is persisted, but the original uploaded data file and its complete rows are not. A saved summary cannot independently recalculate an old dataset.
- The current upload flow handles one file at a time. Multi-table joins and relationship validation are not available yet.
- The period investigation is descriptive: it calculates group-level contributions to a change. It does not establish causation, and it requires valid dates and numeric values in both comparison windows.
- Detected measures are suggestions, not approved business definitions. Confirm what fields such as revenue, conversion or active customers mean before relying on them.
- PULSE is not continuously monitoring a live data source. There are no scheduled refreshes or alert notifications yet.
- Possible PII is flagged during profiling. Column masking and full workspace membership management are not yet implemented.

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

## Authentication and database setup (platform owner)

PULSE uses Better Auth with Neon PostgreSQL for email/password accounts and private workspaces. The authentication tables live in the separate `pulse_auth` schema. The app creates one private workspace for each signed-in user. Saved analysis snapshot metadata is persisted in Neon. Uploaded source files and their complete rows are still processed in the browser and are not yet persisted server-side.

1. Create a Neon project and database.
2. Run `web/db/migrations/0001_initial_schema.sql` if it has not already been applied.
3. Run `web/db/migrations/0002_auth_and_workspaces.sql` in the Neon SQL Editor to create Better Auth tables and workspace memberships.
4. In Vercel, set `DATABASE_URL`, `BETTER_AUTH_URL=https://ecommerce-etl-sales-analytics.vercel.app`, and a unique `BETTER_AUTH_SECRET` generated with `openssl rand -base64 32`. Keep all three server-side.
5. Redeploy the `product-redesign` branch.
6. Check `/api/db/health`, then test account creation, sign-in, sign-out and `/api/workspace`.
7. Test saving, listing and deleting an analysis snapshot while signed in. Snapshot metadata is stored in Neon; uploaded source rows are not.

Email verification is disabled in this first release because no production email sender has been configured. Add a verified email delivery provider and password-reset flow before treating accounts as production-ready.

## Architecture

- Web app: Next.js, React, TypeScript and Recharts.
- AI endpoint: Next.js server route using the platform's server-side OpenAI configuration.
- Database: Neon PostgreSQL.
- Authentication: Better Auth with email/password and database-backed sessions.
- Workspace isolation: one owner workspace per account, with membership records.
- Existing ETL pipeline: Python, Streamlit and DuckDB.
- Further work: multi-file relationships and join validation, governed metric definitions, verified email delivery and password reset, and scheduled monitoring.

## Quality checks

Run from the `web` directory:

```bash
npm install
npm test
npx tsc --noEmit
npm run build
```


## Data connectors

The current connector registry reports local CSV, Excel and JSON imports, the configured Neon workspace database, and the optional PostgreSQL source adapter. The PostgreSQL adapter is server-side only and requires `SOURCE_DATABASE_URL` in the deployment environment. It is available to workspace owners, uses a read-only transaction, validates tables through `information_schema`, and limits each import to 25,000 rows. Connection strings are never returned to the browser.

PostgreSQL imports are manual in this release. MySQL, Snowflake, Google Sheets and S3 are listed as unavailable until their provider adapters and credentials are implemented. Scheduled refresh is not enabled; do not assume an imported external table will update automatically.
