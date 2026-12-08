import "server-only";
import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { PostgresDialect } from "kysely";

// The placeholder lets Next.js compile in CI/build environments without production secrets.
// Auth API routes refuse requests until the real DATABASE_URL and BETTER_AUTH_SECRET exist.
const connectionString = process.env.DATABASE_URL || "postgresql://build:build@127.0.0.1:5432/pulse_build";
const pool = new Pool({ connectionString, max: 1, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
const appUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";
// Vercel assigns a unique hostname to each deployment. Trust the active deployment's
// own origin as well as the canonical app URL so Better Auth accepts login requests.
const deploymentOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null;

export const auth = betterAuth({
  database: { dialect: new PostgresDialect({ pool }), type: "postgres", schemaName: "pulse_auth" },
  baseURL: appUrl,
  secret: process.env.BETTER_AUTH_SECRET || "build-only-secret-do-not-use-in-production",
  trustedOrigins: [appUrl, deploymentOrigin, "https://ecommerce-etl-sales-analytics.vercel.app", "http://localhost:3000"].filter((origin): origin is string => Boolean(origin)),
  emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128, requireEmailVerification: false },
});
