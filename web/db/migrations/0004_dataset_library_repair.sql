-- Repair live PULSE dataset schema and allow multiple datasets with identical names.
-- Safe to run on databases where the original columns/index already exist.

ALTER TABLE pulse_datasets
  ADD COLUMN IF NOT EXISTS row_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS column_names JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS quality_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS original_file_name TEXT,
  ADD COLUMN IF NOT EXISTS content_type TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';

ALTER TABLE pulse_dataset_versions
  ADD COLUMN IF NOT EXISTS row_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS schema_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS quality_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS content_hash TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP INDEX IF EXISTS pulse_datasets_workspace_name_uidx;
CREATE INDEX IF NOT EXISTS pulse_datasets_workspace_name_idx
  ON pulse_datasets(workspace_id, name);
