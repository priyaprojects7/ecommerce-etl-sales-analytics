-- PULSE authentication and private-workspace migration.
-- Run after 0001_initial_schema.sql. Safe to re-run.
CREATE SCHEMA IF NOT EXISTS pulse_auth;

CREATE TABLE IF NOT EXISTS pulse_auth."user" (
  "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "email" TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT FALSE, "image" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pulse_auth."session" (
  "id" TEXT PRIMARY KEY, "expiresAt" TIMESTAMPTZ NOT NULL, "token" TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "ipAddress" TEXT, "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES pulse_auth."user"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS pulse_auth_session_user_idx ON pulse_auth."session"("userId");

CREATE TABLE IF NOT EXISTS pulse_auth."account" (
  "id" TEXT PRIMARY KEY, "accountId" TEXT NOT NULL, "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES pulse_auth."user"("id") ON DELETE CASCADE,
  "accessToken" TEXT, "refreshToken" TEXT, "idToken" TEXT,
  "accessTokenExpiresAt" TIMESTAMPTZ, "refreshTokenExpiresAt" TIMESTAMPTZ,
  "scope" TEXT, "password" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pulse_auth_account_user_idx ON pulse_auth."account"("userId");
CREATE INDEX IF NOT EXISTS pulse_auth_account_provider_idx ON pulse_auth."account"("providerId", "accountId");

CREATE TABLE IF NOT EXISTS pulse_auth."verification" (
  "id" TEXT PRIMARY KEY, "identifier" TEXT NOT NULL, "value" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pulse_auth_verification_identifier_idx ON pulse_auth."verification"("identifier");

CREATE UNIQUE INDEX IF NOT EXISTS pulse_workspaces_owner_user_uidx
  ON pulse_workspaces(owner_user_id) WHERE owner_user_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS pulse_workspace_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES pulse_workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','admin','member','viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);
CREATE INDEX IF NOT EXISTS pulse_workspace_memberships_user_idx ON pulse_workspace_memberships(user_id, created_at DESC);
