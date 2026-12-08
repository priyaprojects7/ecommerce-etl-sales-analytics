import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../../lib/auth";
import { getDb } from "../../../../lib/db";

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
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to restore your conversations." }, { status: 401 });
    const workspaceId = await getUserWorkspace(session.user.id, session.user.name);
    if (!workspaceId) return NextResponse.json({ messages: [] });
    const sql = getDb();
    const rows = await sql`SELECT message_id, role, content, metadata, created_at
      FROM (
        SELECT message_id, role, content, metadata, created_at
        FROM pulse_chat_messages
        WHERE workspace_id = ${workspaceId} AND user_id = ${session.user.id}
        ORDER BY created_at DESC
        LIMIT 200
      ) recent
      ORDER BY created_at ASC`;
    return NextResponse.json({ messages: (rows as any[]).map(row => ({
      id: row.message_id, role: row.role, content: row.content,
      createdAt: row.created_at, ...(row.metadata || {})
    })) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to restore your conversations." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to save your conversation." }, { status: 401 });
    const body = await request.json();
    const messages = Array.isArray(body.messages) ? body.messages.slice(-200) : [];
    if (messages.some((m: any) => !m || !["user","assistant"].includes(m.role) || !String(m.content || "").trim() || String(m.content).length > 12000)) {
      return NextResponse.json({ error: "Conversation contains an invalid message." }, { status: 400 });
    }
    const workspaceId = await getUserWorkspace(session.user.id);
    if (!workspaceId) return NextResponse.json({ error: "Your private workspace is not ready. Refresh and try again." }, { status: 409 });
    if (!messages.length) return NextResponse.json({ saved: true, count: 0 });
    const payload = messages.map((m: any, index: number) => ({
      message_id: String(m.id ?? (String(m.createdAt || "") + "-" + index)).slice(0,160),
      role: m.role,
      content: String(m.content).slice(0,12000),
      created_at: Number.isFinite(new Date(m.createdAt).getTime()) ? new Date(m.createdAt).toISOString() : new Date().toISOString(),
      metadata: {
        chart: m.chart || null, charts: Array.isArray(m.charts) ? m.charts : [],
        insight: String(m.insight || "").slice(0,4000), evidence: m.evidence || null,
        conversationId: String(m.conversationId || "legacy").slice(0,160),
        datasetName: String(m.datasetName || "").slice(0,240)
      }
    }));
    const sql = getDb();
    await sql`WITH incoming AS (
        SELECT item.message_id, item.role, item.content,
          COALESCE(item.metadata, '{}'::jsonb) AS metadata, item.created_at
        FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) AS item(
          message_id text, role text, content text, created_at timestamptz, metadata jsonb
        )
      ), updated AS (
        UPDATE pulse_chat_messages existing
        SET role = incoming.role,
            content = incoming.content,
            metadata = incoming.metadata,
            created_at = incoming.created_at,
            updated_at = now()
        FROM incoming
        WHERE existing.workspace_id = ${workspaceId}
          AND existing.user_id = ${session.user.id}
          AND existing.message_id = incoming.message_id
        RETURNING existing.message_id
      ), inserted AS (
        INSERT INTO pulse_chat_messages
          (workspace_id, user_id, message_id, role, content, metadata, created_at)
        SELECT ${workspaceId}, ${session.user.id}, incoming.message_id, incoming.role,
          incoming.content, incoming.metadata, incoming.created_at
        FROM incoming
        WHERE NOT EXISTS (
          SELECT 1 FROM pulse_chat_messages existing
          WHERE existing.workspace_id = ${workspaceId}
            AND existing.user_id = ${session.user.id}
            AND existing.message_id = incoming.message_id
        )
        RETURNING message_id
      )
      SELECT (SELECT COUNT(*) FROM updated) + (SELECT COUNT(*) FROM inserted) AS saved_count`;
    return NextResponse.json({ saved: true, count: payload.length });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save your conversation." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to clear your conversation." }, { status: 401 });
    const workspaceId = await getUserWorkspace(session.user.id, session.user.name);
    if (!workspaceId) return NextResponse.json({ deleted: 0 });
    const sql = getDb();
    const result = await sql`DELETE FROM pulse_chat_messages
      WHERE workspace_id = ${workspaceId} AND user_id = ${session.user.id}
      RETURNING id`;
    return NextResponse.json({ deleted: (result as any[]).length });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to clear your conversation." }, { status: 500 });
  }
}
