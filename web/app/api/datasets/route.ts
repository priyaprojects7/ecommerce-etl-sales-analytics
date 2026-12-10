import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { auth } from "../../../lib/auth";
import { getDb } from "../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getUserWorkspace(userId: string, userName?: string) {
  const sql = getDb();
  const rows = await sql`SELECT w.id FROM pulse_workspaces w
    INNER JOIN pulse_workspace_memberships m ON m.workspace_id = w.id
    WHERE m.user_id = ${userId}
    ORDER BY CASE WHEN m.role = 'owner' THEN 0 ELSE 1 END, w.created_at ASC
    LIMIT 1`;
  if (rows[0]?.id) return rows[0].id as string;
  // A membership may not exist yet for older accounts. Look up the owner's
  // workspace directly before creating one; avoid ON CONFLICT so deployments
  // with legacy/missing unique constraints can still initialize safely.
  const owned = await sql`SELECT id FROM pulse_workspaces
    WHERE owner_user_id = ${userId}
    ORDER BY created_at ASC LIMIT 1`;
  let workspaceId = owned[0]?.id as string | undefined;
  if (!workspaceId) {
    const workspaceName = (userName || "My") + "'s Workspace";
    const created = await sql`INSERT INTO pulse_workspaces (name, owner_user_id)
      VALUES (${workspaceName}, ${userId})
      RETURNING id`;
    workspaceId = created[0]?.id as string | undefined;
  }
  if (!workspaceId) return undefined;
  const membership = await sql`SELECT id FROM pulse_workspace_memberships
    WHERE workspace_id = ${workspaceId} AND user_id = ${userId}
    LIMIT 1`;
  if (!membership[0]) {
    await sql`INSERT INTO pulse_workspace_memberships (workspace_id, user_id, role)
      VALUES (${workspaceId}, ${userId}, 'owner')`;
  }
  return workspaceId;
}

export async function GET(request: NextRequest) {
  let stage = "configuration";
  const buildCommit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "unknown";
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured.", stage, buildCommit }, { status: 503 });
    stage = "authentication";
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to access saved datasets." }, { status: 401 });
    stage = "workspace lookup or creation";
    const workspaceId = await getUserWorkspace(session.user.id, session.user.name);
    if (!workspaceId) return NextResponse.json({ dataset: null, buildCommit });
    const sql = getDb();
    const params = new URL(request.url).searchParams;
    const requestedVersion = Number(params.get("version") || 0);
    const requestedDatasetId = params.get("datasetId");
    if (params.get("list") === "1") {
      stage = "loading dataset library";
      const datasetRows = await sql`SELECT d.id, d.name, d.original_file_name, d.row_count,
          d.column_names, d.profile, d.updated_at,
          v.version_number, v.row_count AS version_row_count, v.created_at AS version_created_at
        FROM pulse_datasets d
        LEFT JOIN LATERAL (
          SELECT version_number, row_count, created_at
          FROM pulse_dataset_versions WHERE dataset_id = d.id
          ORDER BY version_number DESC LIMIT 1
        ) v ON true
        WHERE d.workspace_id = ${workspaceId} AND d.status = 'active'
        ORDER BY d.updated_at DESC LIMIT 100`;
      return NextResponse.json({ datasets: (datasetRows as any[]).map(row => ({
        id: row.id, name: row.name, fileName: row.original_file_name || row.name,
        rowCount: Number(row.version_row_count ?? row.row_count ?? 0),
        columns: row.column_names || [], profile: row.profile || {},
        version: Number(row.version_number) || null, savedAt: row.version_created_at || row.updated_at
      })) });
    }
    if (requestedDatasetId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedDatasetId)) {
      return NextResponse.json({ error: "The selected dataset ID is invalid." }, { status: 400 });
    }
    stage = "loading selected dataset and versions";
    const rows = await sql`SELECT d.id AS dataset_id, d.name, d.original_file_name, d.row_count,
        d.column_names, d.profile, d.quality_report, d.created_at AS dataset_created_at,
        v.id AS version_id, v.version_number, v.row_count AS version_row_count,
        v.schema_snapshot AS version_schema_snapshot, v.quality_report AS version_quality_report,
        v.created_at AS version_created_at, data.records
      FROM pulse_datasets d
      INNER JOIN LATERAL (
        SELECT id, version_number, row_count, created_at FROM pulse_dataset_versions
        WHERE dataset_id = d.id AND (${requestedVersion} <= 0 OR version_number = ${requestedVersion})
        ORDER BY version_number DESC LIMIT 1
      ) v ON true
      INNER JOIN pulse_dataset_version_data data ON data.dataset_version_id = v.id
      WHERE d.workspace_id = ${workspaceId} AND d.status = 'active'
        AND (${requestedDatasetId}::uuid IS NULL OR d.id = ${requestedDatasetId}::uuid)
      ORDER BY d.updated_at DESC
      LIMIT 1`;
    const datasetRows = rows as any[];
    if (!datasetRows.length) return NextResponse.json({ dataset: null });
    const row: any = datasetRows[0];
    stage = "loading dataset version history";
    const versions = await sql`SELECT version_number, row_count, content_hash, created_at
      FROM pulse_dataset_versions WHERE dataset_id = ${row.dataset_id}
      ORDER BY version_number DESC LIMIT 50`;
    return NextResponse.json({ dataset: {
      id: row.dataset_id, name: row.name, fileName: row.original_file_name,
      rowCount: Number(row.version_row_count), columns: row.version_schema_snapshot?.columns || row.column_names || [],
      profile: row.version_schema_snapshot?.profile || row.profile || {}, qualityReport: row.version_quality_report || row.quality_report || {},
      versionId: row.version_id, version: Number(row.version_number),
      savedAt: row.version_created_at, records: row.records || [],
      versions: (versions as any[]).map(v=>({version:Number(v.version_number),rowCount:Number(v.row_count),contentHash:v.content_hash,createdAt:v.created_at}))
    } });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Unable to load your saved dataset.",
      stage,
      buildCommit
    }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let stage = "configuration";
  const buildCommit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "unknown";
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured.", stage, buildCommit }, { status: 503 });
    stage = "authentication";
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to save a dataset." }, { status: 401 });
    stage = "request parsing";
    const body = await request.json();
    const name = String(body.name || body.fileName || "Uploaded dataset").trim().slice(0, 240);
    const fileName = String(body.fileName || name).trim().slice(0, 240);
    const records = Array.isArray(body.records) ? body.records : [];
    const profile = body.profile && typeof body.profile === "object" ? body.profile : {};
    const qualityReport = profile.quality && typeof profile.quality === "object" ? profile.quality : {};
    const columns = Array.isArray(profile.headers) ? profile.headers.slice(0, 500) : Object.keys(records[0] || {}).slice(0, 500);
    if (!records.length || records.length > 25000) return NextResponse.json({ error: "Upload between 1 and 25,000 data rows per dataset version." }, { status: 400 });
    const serialized = JSON.stringify(records);
    const bytes = Buffer.byteLength(serialized, "utf8");
    if (bytes > 3500000) return NextResponse.json({ error: "This dataset is too large for the current database upload path (3.5 MB limit). Split the file into smaller uploads or use a dedicated object-storage integration." }, { status: 413 });
    stage = "workspace lookup or creation";
    const workspaceId = await getUserWorkspace(session.user.id);
    if (!workspaceId) return NextResponse.json({ error: "Your private workspace is not ready. Refresh and try again.", stage, buildCommit }, { status: 409 });
    const hash = createHash("sha256").update(serialized).digest("hex");
    const sql = getDb();
    const existingDatasetId = body.datasetId ? String(body.datasetId) : "";
    if (existingDatasetId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existingDatasetId)) {
        return NextResponse.json({ error: "The dataset to version is invalid." }, { status: 400 });
      }
      stage = "creating cleaned dataset version";
      const versionRows = await sql`WITH owned AS (
          SELECT id FROM pulse_datasets
          WHERE id = ${existingDatasetId}::uuid AND workspace_id = ${workspaceId} AND status = 'active'
          FOR UPDATE
        ), version AS (
          INSERT INTO pulse_dataset_versions
            (dataset_id, version_number, content_hash, row_count, schema_snapshot, quality_report)
          SELECT owned.id,
            COALESCE((SELECT MAX(v.version_number) FROM pulse_dataset_versions v WHERE v.dataset_id = owned.id), 0) + 1,
            ${hash}, ${records.length}, ${JSON.stringify({ columns, profile })}::jsonb,
            ${JSON.stringify(qualityReport)}::jsonb
          FROM owned
          RETURNING id, dataset_id, version_number
        ), stored AS (
          INSERT INTO pulse_dataset_version_data (dataset_version_id, records, content_bytes)
          SELECT v.id, ${serialized}::jsonb, ${bytes} FROM version v
          RETURNING dataset_version_id
        )
        UPDATE pulse_datasets d
        SET row_count = ${records.length}, column_names = ${JSON.stringify(columns)}::jsonb,
            profile = ${JSON.stringify(profile)}::jsonb, quality_report = ${JSON.stringify(qualityReport)}::jsonb,
            updated_at = NOW()
        FROM version v INNER JOIN stored s ON s.dataset_version_id = v.id
        WHERE d.id = v.dataset_id
        RETURNING d.id AS dataset_id, v.id AS version_id, v.version_number`;
      const savedVersion: any = versionRows[0];
      if (!savedVersion) return NextResponse.json({ error: "Dataset not found in this workspace, or a new version could not be created." }, { status: 404 });
      return NextResponse.json({ saved: true, datasetId: savedVersion.dataset_id, versionId: savedVersion.version_id, version: Number(savedVersion.version_number), rowCount: records.length, bytes, buildCommit }, { status: 201 });
    }
    stage = "dataset, version, and record inserts";
    const rows = await sql`WITH dataset AS (
        INSERT INTO pulse_datasets
          (workspace_id, name, source_type, original_file_name, content_type, row_count, column_names, profile, quality_report, status)
        VALUES
          (${workspaceId}, ${name}, 'upload', ${fileName}, ${String(body.contentType || "text/csv").slice(0,120)},
           ${records.length}, ${JSON.stringify(columns)}::jsonb, ${JSON.stringify(profile)}::jsonb,
           ${JSON.stringify(qualityReport)}::jsonb, 'active')
        RETURNING id
      ), version AS (
        INSERT INTO pulse_dataset_versions
          (dataset_id, version_number, content_hash, row_count, schema_snapshot, quality_report)
        SELECT d.id,
          COALESCE((SELECT MAX(v.version_number) FROM pulse_dataset_versions v WHERE v.dataset_id = d.id), 0) + 1,
          ${hash}, ${records.length}, ${JSON.stringify({ columns, profile })}::jsonb,
          ${JSON.stringify(qualityReport)}::jsonb
        FROM dataset d
        RETURNING id, dataset_id, version_number
      ), stored AS (
        INSERT INTO pulse_dataset_version_data (dataset_version_id, records, content_bytes)
        SELECT v.id, ${serialized}::jsonb, ${bytes} FROM version v
        RETURNING dataset_version_id
      )
      SELECT v.dataset_id, v.id AS version_id, v.version_number
      FROM version v INNER JOIN stored s ON s.dataset_version_id = v.id`;
    const saved: any = rows[0];
    if (!saved) throw new Error("The dataset version could not be stored.");
    return NextResponse.json({ saved: true, datasetId: saved.dataset_id, versionId: saved.version_id, version: Number(saved.version_number), rowCount: records.length, bytes, buildCommit }, { status: 201 });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Unable to save this dataset.",
      stage,
      buildCommit
    }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to manage saved datasets." }, { status: 401 });
    const workspaceId = await getUserWorkspace(session.user.id, session.user.name);
    const datasetId = new URL(request.url).searchParams.get("datasetId");
    if (!workspaceId || !datasetId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(datasetId)) {
      return NextResponse.json({ error: "A valid dataset must be selected." }, { status: 400 });
    }
    const sql = getDb();
    const deleted: any = await sql`DELETE FROM pulse_datasets WHERE id = ${datasetId}::uuid AND workspace_id = ${workspaceId} RETURNING id`;
    if (!deleted.length) return NextResponse.json({ error: "Dataset not found in this workspace." }, { status: 404 });
    return NextResponse.json({ deleted: true, datasetId });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to delete this dataset." }, { status: 500 });
  }
}
