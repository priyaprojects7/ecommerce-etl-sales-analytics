import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../../lib/auth";
import { getDb } from "../../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getUserWorkspace(userId: string) {
  const sql = getDb();
  const rows = await sql`SELECT w.id FROM pulse_workspaces w
    INNER JOIN pulse_workspace_memberships m ON m.workspace_id = w.id
    WHERE m.user_id = ${userId}
    ORDER BY CASE WHEN m.role = 'owner' THEN 0 ELSE 1 END, w.created_at ASC
    LIMIT 1`;
  return rows[0]?.id as string | undefined;
}

export async function GET(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to view saved analyses." }, { status: 401 });
    const workspaceId = await getUserWorkspace(session.user.id);
    if (!workspaceId) return NextResponse.json({ snapshots: [] });
    const sql = getDb();
    const rows = await sql`SELECT id, title, question, filters, query_plan, result_summary, evidence, created_at
      FROM pulse_analysis_snapshots
      WHERE workspace_id = ${workspaceId}
      ORDER BY created_at DESC
      LIMIT 50`;
    const snapshots = (rows as any[]).map((row: any) => ({
      id: row.id,
      title: row.title,
      question: row.question,
      dataset: row.evidence?.dataset || "Saved dataset",
      savedAt: row.created_at,
      filters: row.filters || {},
      semanticModel: row.query_plan?.semanticModel || null,
      profile: row.evidence?.profile || {},
      summary: row.result_summary || {}
    }));
    return NextResponse.json({ snapshots });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load saved analyses." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to save an analysis." }, { status: 401 });
    const body = await request.json();
    const dataset = String(body.dataset || "Uploaded dataset").slice(0, 240);
    const title = String(body.title || dataset || "Saved analysis").slice(0, 240);
    const question = String(body.question || "Dashboard overview").slice(0, 1000);
    const filters = body.filters && typeof body.filters === "object" ? body.filters : {};
    const profile = body.profile && typeof body.profile === "object" ? body.profile : {};
    const summary = body.summary && typeof body.summary === "object" ? body.summary : {};
    const semanticModel = body.semanticModel && typeof body.semanticModel === "object" ? body.semanticModel : null;
    const serialized = JSON.stringify({ filters, profile, summary, semanticModel });
    if (serialized.length > 50000) return NextResponse.json({ error: "This analysis contains too much metadata to save." }, { status: 413 });
    if (!Number.isFinite(Number(summary.records)) || Number(summary.records) < 0) return NextResponse.json({ error: "The analysis summary is invalid." }, { status: 400 });

    const workspaceId = await getUserWorkspace(session.user.id);
    if (!workspaceId) return NextResponse.json({ error: "Your private workspace is not ready. Refresh the page and try again." }, { status: 409 });
    const sql = getDb();
    const existingRows = await sql`SELECT id, title, question, filters, query_plan, result_summary, evidence, created_at
      FROM pulse_analysis_snapshots
      WHERE workspace_id = ${workspaceId}
        AND created_by = ${session.user.id}
        AND title = ${title}
        AND filters = ${JSON.stringify(filters)}::jsonb
        AND query_plan = ${JSON.stringify({ semanticModel })}::jsonb
        AND result_summary = ${JSON.stringify(summary)}::jsonb
        AND evidence = ${JSON.stringify({ dataset, profile })}::jsonb
        AND created_at > NOW() - INTERVAL '2 minutes'
      ORDER BY created_at DESC
      LIMIT 1`;
    const existingSnapshotRows = existingRows as any[];
    if (existingSnapshotRows.length) {
      const row: any = existingSnapshotRows[0];
      return NextResponse.json({ duplicate: true, snapshot: {
        id: row.id,
        title: row.title,
        question: row.question,
        dataset: row.evidence?.dataset || dataset,
        savedAt: row.created_at,
        filters: row.filters || {},
        semanticModel: row.query_plan?.semanticModel || null,
        profile: row.evidence?.profile || {},
        summary: row.result_summary || {}
      } });
    }
    const rows = await sql`INSERT INTO pulse_analysis_snapshots
      (workspace_id, title, question, filters, query_plan, result_summary, evidence, created_by)
      VALUES (
        ${workspaceId}, ${title}, ${question},
        ${JSON.stringify(filters)}::jsonb,
        ${JSON.stringify({ semanticModel })}::jsonb,
        ${JSON.stringify(summary)}::jsonb,
        ${JSON.stringify({ dataset, profile })}::jsonb,
        ${session.user.id}
      )
      RETURNING id, title, question, filters, query_plan, result_summary, evidence, created_at`;
    const row: any = rows[0];
    const snapshot = {
      id: row.id,
      title: row.title,
      question: row.question,
      dataset: row.evidence?.dataset || dataset,
      savedAt: row.created_at,
      filters: row.filters || {},
      semanticModel: row.query_plan?.semanticModel || null,
      profile: row.evidence?.profile || {},
      summary: row.result_summary || {}
    };
    return NextResponse.json({ snapshot }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save this analysis." }, { status: 500 });
  }
}
