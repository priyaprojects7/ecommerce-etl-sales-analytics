# InsightPeer

InsightPeer is a browser-based analytics workspace for exploring uploaded business data. It combines an interactive dashboard with Ivy, an AI data assistant that helps explain metrics, investigate changes, and answer questions about the active dataset.

**Live application:** https://ecommerce-etl-sales-analytics-pri-712b.vercel.app/

> The repository also contains the original Python e-commerce ETL and Streamlit prototype. The current product is the Next.js application in `web/`.

## What InsightPeer does

- Upload CSV, Excel and JSON datasets and inspect their structure.
- Profile fields, identify dimensions and numeric measures, and review missing values, duplicates, parsing issues and possible personal-information columns.
- Explore summary metrics, trends, grouped results and interactive charts.
- Filter the dashboard and use chart selections to narrow the data being analysed.
- Ask Ivy questions in plain language about the active dataset.
- Generate and review charts, export filtered records and save analysis snapshots.
- Compare recent and previous time periods and inspect which groups contribute most to a measured change.
- Use account-based sign-in and private workspaces. Saved analysis snapshots are stored in Neon.

### Features in the current development branch

The development branch adds further analysis tools that are not necessarily available in the live production version yet:

- Save and reapply up to 20 named filter views in the current browser.
- Screen a numeric measure for unusual observations using the 1.5× IQR rule. These are review signals, not confirmed errors or fraud.
- Preview safe text-cleaning actions and export a separate cleaned CSV copy. The uploaded source is left unchanged.
- Build a time-series forecast with a held-out backtest, MAE/MAPE error measures and approximate uncertainty ranges. The current model is a linear-trend baseline; it does not model seasonality, holidays or external events.
- Adjust Ivy's period comparison and run it against the currently filtered records.

These tools are in the product-redesign development branch and are not necessarily available on the live production deployment until the release is deployed. Forecasts and anomaly flags should be treated as prompts for review, not guarantees or proof of cause.

- Discover additional patterns automatically: monthly trend shifts, robust MAD deviations, IQR outliers, segment concentration and strong numeric relationships. Findings include evidence and caveats.
- Test business scenarios by changing price, discounts, unit costs and assumed demand elasticity. Profit and margin are shown only when cost data is available; scenario outputs are not forecasts.
- Ask Ivy to investigate period-over-period KPI changes using quantified segment contributions. These are descriptive drivers, not proof of causation.
- Ask common natural-language SQL questions such as totals, averages and record counts grouped by detected dimensions. Queries are parameterized and read-only; arbitrary SQL and multi-table joins are not supported in this first version.
- Use the connector registry for CSV, Excel and JSON uploads and Neon workspace storage. A manual, read-only PostgreSQL source import is available when `SOURCE_DATABASE_URL` is configured server-side and the user is a workspace owner. MySQL, Snowflake, Google Sheets and S3 adapters are not implemented, and scheduled refresh is not enabled.
- The interface uses a bright light theme with muted blue, soft lavender and teal accents.


## Run the web app locally

Requirements: Node.js 20 or newer.

```bash
cd web
npm install
npm run dev
```

Open http://localhost:3000.

For local AI development, create `web/.env.local` with:

```dotenv
OPENAI_API_KEY=your_openai_api_key
OPENAI_MODEL=gpt-4o-mini
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
BETTER_AUTH_SECRET=replace_with_a_random_secret
BETTER_AUTH_URL=http://localhost:3000
```

Use a unique secret, for example generate one with `openssl rand -base64 32`. Keep secrets on the server. Do not use a `NEXT_PUBLIC_` prefix for them or commit `.env.local`. The hosted application is configured by the platform owner; users of the hosted app do not need to provide an API key.

### Database and authentication

The web app uses Neon PostgreSQL and Better Auth for email/password authentication and private workspaces.

1. Create a Neon project and set `DATABASE_URL`.
2. Apply the SQL migrations in `web/db/migrations/` in order.
3. Set `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` for the environment.
4. Set `OPENAI_API_KEY` and, optionally, `OPENAI_MODEL` for Ivy's server-side AI requests.

Check the database health endpoint at `/api/db/health` after starting the app. Email verification and password-reset email delivery require a configured email provider.

## Run tests and build

From the `web/` directory:

```bash
npm test
npx tsc --noEmit
npm run build
```

## Existing Python ETL prototype

The repository retains the original e-commerce sample-data pipeline, which extracts public DummyJSON data, transforms it with Python and loads reporting tables into DuckDB. Its Streamlit interface is the earlier prototype, separate from the current InsightPeer web app.

To run the prototype from the repository root:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m src.pipeline
streamlit run app.py
```

On Windows PowerShell, activate the environment with `.venv\\Scripts\\Activate.ps1`.

**Sample-data limitation:** DummyJSON provides demonstration data, not a merchant's real transaction history. Its carts do not contain genuine purchase dates; any generated dates in the prototype are sample dates for demonstrating time-series views.

## Project structure

- `web/` — InsightPeer Next.js application, UI, API routes, analytics logic and tests.
- `web/db/migrations/` — PostgreSQL schema migrations.
- `src/` — Python ETL pipeline for the original sample-data project.
- `app.py` — Streamlit interface for the original prototype.
- `data/` — local pipeline data and generated warehouse files (not committed).

## Current limitations

- Uploaded datasets are processed in the browser and are not yet stored as complete source files and rows in Neon.
- Chat history is browser-local and does not sync across devices. Saved analysis snapshots are stored in Neon, but they do not contain the full original dataset.
- The current upload flow analyses one file at a time; multi-table joins and relationship validation are not yet available.
- The period investigation describes contributions to a change. It does not establish causation.
- Detected measures and dimensions are suggestions. Confirm their business meaning before relying on the results.
- Forecasting uses a simple linear trend baseline and needs enough valid dated observations. It does not account for seasonality or external events.
- InsightPeer does not yet provide scheduled data refreshes or alert notifications.

## Contributing

Keep changes on a feature branch and run the web tests, TypeScript check and production build before opening or updating a pull request. Do not commit credentials, uploaded customer data or generated local warehouse files.
