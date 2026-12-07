import "server-only";
import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { PostgresDialect } from "kysely";
import { sendPasswordResetEmail } from "./email";

// The placeholder lets Next.js compile in CI/build environments without production secrets.
// Auth API routes refuse requests until the real DATABASE_URL and BETTER_AUTH_SECRET exist.
const connectionString = process.env.DATABASE_URL || "postgresql://build:build@127.0.0.1:5432/pulse_build";
const pool = new Pool({ connectionString, max: 1, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
const appUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";

export const auth = betterAuth({
  database: { dialect: new PostgresDialect({ pool }), type: "postgres", schemaName: "pulse_auth" },
  baseURL: appUrl,
  secret: process.env.BETTER_AUTH_SECRET || "build-only-secret-do-not-use-in-production",
  trustedOrigins: [appUrl, "https://ecommerce-etl-sales-analytics.vercel.app", "http://localhost:3000"],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail({ to: user.email, name: user.name, resetUrl: url });
    },
  },
});
