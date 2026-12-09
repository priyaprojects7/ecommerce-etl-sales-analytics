# InsightPeer

InsightPeer is a browser-based analytics workspace for exploring business data. It combines interactive dashboards with Ivy, an AI data assistant for questions, evidence-backed KPI investigations, and analysis workflows.

**Production application:** https://ecommerce-etl-sales-analytics-pri-712b.vercel.app/

The repository also retains the original Python e-commerce ETL and Streamlit prototype. The current InsightPeer product is the Next.js application in `web/`.

## Product capabilities

- Import CSV, Excel and JSON files, upload multiple files, and keep datasets in a private workspace library.
- Profile fields, identify likely dimensions and measures, and review missing values, duplicates, parsing issues and possible personal information.
- Explore KPIs, trends, grouped summaries and interactive charts. Dashboard filters and chart selections narrow the active analysis.
- Save and reapply named filter views in the browser.
- Review statistical outliers and data-quality findings. Preview supported text-cleaning actions and export a separate cleaned CSV; source datasets are not overwritten.
- Compare periods and investigate the largest segment contributions to a KPI change. Ivy can explain quantified contributors and show supporting investigation evidence. Contributions are descriptive and do not establish causation.
- Discover trends, unusual observations, segment concentration and numeric relationships automatically. Findings include supporting evidence and caveats.
- Build baseline time-series forecasts with a held-out backtest, error measures and approximate uncertainty ranges. The current model is a linear-trend baseline; it does not model seasonality, holidays or external events.
- Test business scenarios by adjusting price, discounts, unit costs and assumed demand elasticity. Profit and margin are shown only when cost data is available. Scenario estimates are separate from forecasts.
- Ask common natural-language aggregate questions in the SQL workspace. It generates a parameterized, read-only query preview for supported totals, averages, counts and grouping operations. Arbitrary SQL is not accepted.
- Detect candidate relationships between saved datasets and preview inner or left joins using exact-value overlap. Join results are capped and saved as a new dataset; source datasets remain unchanged.
- Use the connector workspace to see which sources are actually configured. A manual, read-only PostgreSQL import is available only when the server-side `SOURCE_DATABASE_URL` is configured and the user has workspace-owner access.
- Sign in to private workspaces. Saved datasets and analysis snapshots are stored in Neon.

## Connector availability

CSV, Excel and JSON file imports and Neon workspace storage are supported. PostgreSQL source import is a manual snapshot workflow, not a live connection with automatic refresh. MySQL, Snowflake, Google Sheets and Amazon S3 are listed as future providers but their adapters are not implemented. Scheduled refresh and external alert notifications are not enabled. The app must not be treated as supporting a provider until its adapter, credentials, and end-to-end tests exist.

## Forecasting and analytical limits

Forecasts use a simple linear-trend baseline and require enough valid dated observations. They are exploratory estimates, not guarantees. Anomaly flags and data-quality findings are prompts for review, not proof of fraud or data errors. KPI contribution analysis describes which segments account for an observed change; it does not prove why the change happened. Scenario outputs depend on the assumptions shown in the simulator and are not forecasts.

Natural-language SQL currently supports a defined set of safe aggregate and group-by questions over the selected saved dataset. It does not execute arbitrary SQL or perform joins. Multi-dataset joins are a separate workflow in the Data model workspace.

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

Generate a unique secret, for example with `openssl rand -base64 32`. Keep secrets server-side. Do not use a `NEXT_PUBLIC_` prefix for secrets or commit `.env.local`. Hosted users do not need to provide an API key.

### Database and authentication

The web app uses Neon PostgreSQL and Better Auth for email/password authentication and private workspaces.

1. Create a Neon project and set `DATABASE_URL`.
2. Apply the SQL migrations in `web/db/migrations/` in order.
3. Set `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` for the environment.
4. Set `OPENAI_API_KEY` and, optionally, `OPENAI_MODEL` for Ivy's server-side AI requests.
5. Configure `SOURCE_DATABASE_URL` only if enabling the optional read-only PostgreSQL source importer.

Check `/api/db/health` after starting the app. Email verification and password-reset delivery require a configured email provider.

## Tests and production build

From the `web/` directory:

```bash
npm test
npx tsc --noEmit
npm run build
```

The GitHub Actions workflow runs the web analytics tests, TypeScript check and Next.js production build on pull requests.

## Original Python ETL prototype

The repository retains the original sample-data pipeline, which extracts public DummyJSON data, transforms it with Python and loads reporting tables into DuckDB. Its Streamlit interface is the earlier prototype, separate from the Next.js InsightPeer product.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m src.pipeline
streamlit run app.py
```

On Windows PowerShell, activate the environment with `.venv\\Scripts\\Activate.ps1`.

DummyJSON provides demonstration data, not a merchant's real transaction history. Its carts do not contain genuine purchase dates; generated dates in the prototype are sample dates for time-series demonstrations.

## Project structure

- `web/` — InsightPeer Next.js application, UI, API routes, analytics logic and tests.
- `web/db/migrations/` — PostgreSQL schema migrations.
- `src/` — Python ETL pipeline for the original sample-data project.
- `app.py` — Streamlit interface for the original prototype.
- `data/` — local pipeline data and generated warehouse files (not committed).

## Release status

The product-redesign branch contains the capabilities described above. The public production deployment can lag behind that branch until a production deployment is successfully built and verified. A successful preview or GitHub build does not by itself mean the production site has been updated. Check the Vercel production deployment before describing a feature as live.

## Contributing

Keep changes on a feature branch. Run the web tests, TypeScript check and production build before opening or updating a pull request. Do not commit credentials, uploaded customer data or generated local warehouse files.
