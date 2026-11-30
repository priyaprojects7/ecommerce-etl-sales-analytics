-- PULSE initial persistent data model.
-- Apply once to the Neon database using the Neon SQL Editor.

CREATE TABLE IF NOT EXISTS pulse_workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'My Workspace',
  owner_user_id TEXT,
  access_token_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pulse_datasets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES pulse_workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'upload' CHECK (source_type IN ('upload','connector','demo')),
  original_file_name TEXT,
  content_type TEXT,
  row_count BIGINT NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  column_names JSONB NOT NULL DEFAULT '[]'::jsonb,
  profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  quality_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  pii_columns JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pulse_datasets_workspace_idx ON pulse_datasets(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pulse_dataset_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id UUID NOT NULL REFERENCES pulse_datasets(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  content_hash TEXT,
  storage_uri TEXT,
  row_count BIGINT NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  schema_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  quality_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(dataset_id, version_number)
);
CREATE INDEX IF NOT EXISTS pulse_dataset_versions_dataset_idx ON pulse_dataset_versions(dataset_id, version_number DESC);

CREATE TABLE IF NOT EXISTS pulse_semantic_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES pulse_workspaces(id) ON DELETE CASCADE,
  dataset_id UUID REFERENCES pulse_datasets(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','retired')),
  timezone TEXT NOT NULL DEFAULT 'America/New_York',
  calendar_definition JSONB NOT NULL DEFAULT '{"weekStartsOn":1,"weekEndsOn":0}'::jsonb,
  definitions JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(workspace_id, dataset_id, version_number)
);
CREATE INDEX IF NOT EXISTS pulse_semantic_workspace_idx ON pulse_semantic_models(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pulse_analysis_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES pulse_workspaces(id) ON DELETE CASCADE,
  dataset_id UUID REFERENCES pulse_datasets(id) ON DELETE SET NULL,
  dataset_version_id UUID REFERENCES pulse_dataset_versions(id) ON DELETE SET NULL,
  semantic_model_id UUID REFERENCES pulse_semantic_models(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT 'Saved analysis',
  question TEXT,
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  query_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pulse_snapshots_workspace_idx ON pulse_analysis_snapshots(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS pulse_snapshots_dataset_idx ON pulse_analysis_snapshots(dataset_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pulse_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES pulse_workspaces(id) ON DELETE CASCADE,
  left_dataset_id UUID NOT NULL REFERENCES pulse_datasets(id) ON DELETE CASCADE,
  right_dataset_id UUID NOT NULL REFERENCES pulse_datasets(id) ON DELETE CASCADE,
  left_column TEXT NOT NULL,
  right_column TEXT NOT NULL,
  cardinality TEXT NOT NULL CHECK (cardinality IN ('one_to_one','one_to_many','many_to_one','many_to_many','unknown')),
  status TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','approved','rejected')),
  diagnostics JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (left_dataset_id <> right_dataset_id)
);
CREATE INDEX IF NOT EXISTS pulse_relationships_workspace_idx ON pulse_relationships(workspace_id, status);

CREATE TABLE IF NOT EXISTS pulse_monitoring_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES pulse_workspaces(id) ON DELETE CASCADE,
  dataset_id UUID REFERENCES pulse_datasets(id) ON DELETE CASCADE,
  semantic_model_id UUID REFERENCES pulse_semantic_models(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  metric_id TEXT,
  schedule TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'America/New_York',
  condition JSONB NOT NULL DEFAULT '{}'::jsonb,
  recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT false,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pulse_monitoring_due_idx ON pulse_monitoring_rules(enabled, next_run_at) WHERE enabled = true;

CREATE TABLE IF NOT EXISTS pulse_monitoring_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id UUID NOT NULL REFERENCES pulse_monitoring_rules(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed','skipped')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  result JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS pulse_monitoring_runs_rule_idx ON pulse_monitoring_runs(rule_id, started_at DESC);

CREATE TABLE IF NOT EXISTS pulse_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES pulse_workspaces(id) ON DELETE CASCADE,
  dataset_id UUID REFERENCES pulse_datasets(id) ON DELETE CASCADE,
  monitoring_run_id UUID REFERENCES pulse_monitoring_runs(id) ON DELETE SET NULL,
  insight_type TEXT NOT NULL,
  title TEXT NOT NULL,
  explanation TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','critical')),
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','dismissed','actioned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pulse_insights_workspace_idx ON pulse_insights(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pulse_audit_events (
  id BIGSERIAL PRIMARY KEY,
  workspace_id UUID REFERENCES pulse_workspaces(id) ON DELETE SET NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pulse_audit_workspace_idx ON pulse_audit_events(workspace_id, created_at DESC);
