# PULSE

PULSE is a browser-based analytics workspace. Upload a dataset, review its structure and data quality, explore the numbers, and ask questions in plain language.

The repository also contains the original Python and DuckDB e-commerce pipeline. The instructions below distinguish using the deployed app from running the code as a developer.

## Use PULSE

Open the deployed application:

https://ecommerce-etl-sales-analytics.vercel.app/

Create a PULSE account or sign in with email and password. Each account receives a private workspace. Uploaded files are processed in the browser and are not yet synced across devices.

## Account access and password recovery

PULSE uses Better Auth with Neon PostgreSQL. Passwords are stored as secure hashes in the database, not as readable text and not in the browser. Sign-in uses the email and password chosen at account creation. The sign-in screen includes **Forgot password?**; reset links are valid for one hour and revoke existing sessions after the password is changed.

Password reset email delivery uses Resend. Configure these environment variables in the Vercel project (Production and Preview as needed):

- `RESEND_API_KEY`: API key from Resend.
- `RESEND_FROM_EMAIL`: sender address on a domain verified in Resend, for example `PULSE <no-reply@your-domain.com>`.

Also keep `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` configured. Redeploy after changing environment variables. Without the Resend variables, the password-reset email cannot be delivered.

## What is available now

- Dashboard with dataset overview, filters and summary metrics.
- Upload and inspect CSV, Excel and JSON files.
- Dataset profiling for numeric fields, dimensions, missing values, duplicates and possible personal-information columns.
- Charts and grouped summaries based on detected fields.
- Ask PULSE questions about the active dataset and request charts.
- Save a report or export the filtered rows.
- Save multiple uploaded datasets to the signed-in user's Neon workspace, switch between saved datasets, and restore earlier versions.
- Save analysis snapshots and conversation history to the signed-in user's Neon workspace.
- Compare the latest 30 days with the preceding 30 days when valid dates and numeric measures are available.

## Current limitations

- Uploads are limited to 25,000 rows and 3.5 MB of serialized records per dataset version in the current Neon JSONB storage path.
- The current upload flow handles one file at a time. Multi-table joins and relationship validation are not available yet.
- Dataset files are stored as parsed records in Neon; the original binary file is not retained.
- The period investigation is descriptive and does not establish causation.
- The period investigation is descriptive and does not establish causation.
- PULSE is not continuously monitoring a live data source. There are no scheduled refreshes or alert notifications yet.

Treat results as analytical assistance and verify definitions and source data before using them for financial or operational decisions.

## Run the web app locally (developers)

Requirements: Node.js 20 or newer.

```bash
cd web
npm install
npm run dev
```

Open http://localhost:3000.

## Authentication and database setup (platform owner)

1. Create a Neon project and database.
2. Run `web/db/migrations/0001_initial_schema.sql` if it has not already been applied.
3. Run `web/db/migrations/0002_auth_and_workspaces.sql` in the Neon SQL Editor.
4. In Vercel, set `DATABASE_URL`, `BETTER_AUTH_URL=https://ecommerce-etl-sales-analytics.vercel.app`, and a unique `BETTER_AUTH_SECRET` generated with `openssl rand -base64 32`.
5. Create a Resend account, verify the sending domain, then set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in Vercel.
6. Redeploy and test account creation, sign-in, sign-out, requesting a reset email, and completing a password reset.

## Architecture

- Web app: Next.js, React, TypeScript and Recharts.
- AI endpoint: Next.js server route using the platform's server-side OpenAI configuration.
- Database: Neon PostgreSQL.
- Authentication: Better Auth with email/password and database-backed sessions.
- Email: Resend for password reset messages.
- Existing ETL pipeline: Python, Streamlit and DuckDB.

## Quality checks

Run from the `web` directory:

```bash
npm install
npm test
npx tsc --noEmit
npm run build
```
