-- PULSE persistent dataset versions and cross-device AI conversation history.
-- Apply after 0002_auth_and_workspaces.sql in the Neon SQL editor.
-- Dataset rows are stored as JSONB in Neon for the initial implementation.
-- API upload limit is enforced to keep requests within serverless payload limits.

CREATE UNIQUE INDEX IF NOT EXISTS pulse_datasets_workspace_name_uidx ON pulse_datasets(workspace_id, name);

CREATE TABLE IF NOT EXISTS pulse_dataset_version_data (
  dataset_version_id UUID PRIMARY KEY REFERENCES pulse_dataset_versions(id) ON DELETE CASCADE,
  records JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_bytes INTEGER NOT NULL DEFAULT 0 CHECK (content_bytes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pulse_chat_messages (
  id BIGSERIAL PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES pulse_workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id, message_id)
);
CREATE INDEX IF NOT EXISTS pulse_chat_messages_user_idx
  ON pulse_chat_messages(workspace_id, user_id, created_at DESC);
