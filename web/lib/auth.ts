import "server-only";
import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { PostgresDialect } from "kysely";

// The placeholder lets Next.js compile in CI/build environments without production secrets.
// Auth API routes refuse requests until the real DATABASE_URL and BETTER_AUTH_SECRET exist.
const connectionString = process.env.DATABASE_URL || "postgresql://build:build@127.0.0.1:5432/pulse_build";
// pg-connection-string currently treats prefer/require/verify-ca as verify-full.
// Set the effective mode explicitly to preserve today's secure behavior and avoid
// the driver's deprecation warning when its next major version changes semantics.
function explicitSslMode(value: string) {
  const url = new URL(value);
  const mode = url.searchParams.get("sslmode");
  if (!mode || ["prefer", "require", "verify-ca"].includes(mode)) {
    url.searchParams.set("sslmode", "verify-full");
  }
  return url.toString();
}
const pool = new Pool({ connectionString: explicitSslMode(connectionString), max: 1, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
const appUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";
const deploymentOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null;

export const auth = betterAuth({
  database: { dialect: new PostgresDialect({ pool }), type: "postgres", schemaName: "pulse_auth" },
  baseURL: appUrl,
  secret: process.env.BETTER_AUTH_SECRET || "build-only-secret-do-not-use-in-production",
  trustedOrigins: [...new Set([appUrl, deploymentOrigin, "https://ecommerce-etl-sales-analytics-pri-712b.vercel.app", "https://ecommerce-etl-sales-analytics.vercel.app", "http://localhost:3000"].filter((origin): origin is string => Boolean(origin)))],
  emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128, requireEmailVerification: false },
});
