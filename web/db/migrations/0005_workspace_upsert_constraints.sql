-- Ensure workspace upsert targets have matching unique indexes.
-- The API uses ON CONFLICT (owner_user_id) WHERE owner_user_id IS NOT NULL
-- and ON CONFLICT (workspace_id, user_id) for workspace memberships.

CREATE UNIQUE INDEX IF NOT EXISTS pulse_workspaces_owner_user_uidx
  ON pulse_workspaces(owner_user_id)
  WHERE owner_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS pulse_workspace_memberships_workspace_user_uidx
  ON pulse_workspace_memberships(workspace_id, user_id);
