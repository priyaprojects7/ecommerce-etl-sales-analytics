import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../lib/auth";
import { getDb } from "../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getUserWorkspace(userId: string, userName?: string) {
  const sql = getDb();
  const memberships = await sql`SELECT w.id, w.name, w.created_at, w.updated_at, m.role
    FROM pulse_workspaces w
    INNER JOIN pulse_workspace_memberships m ON m.workspace_id = w.id
    WHERE m.user_id = ${userId}
    ORDER BY CASE WHEN m.role = 'owner' THEN 0 ELSE 1 END, w.created_at ASC
    LIMIT 1`;
  if (memberships[0]) return memberships[0];

  const owned = await sql`SELECT id, name, created_at, updated_at FROM pulse_workspaces
    WHERE owner_user_id = ${userId}
    ORDER BY created_at ASC LIMIT 1`;
  let workspace = owned[0];
  if (!workspace) {
    const workspaceName = (userName || "My") + "'s Workspace";
    const created = await sql`INSERT INTO pulse_workspaces (name, owner_user_id)
      VALUES (${workspaceName}, ${userId})
      RETURNING id, name, created_at, updated_at`;
    workspace = created[0];
  }
  if (!workspace) return undefined;

  const membership = await sql`SELECT id FROM pulse_workspace_memberships
    WHERE workspace_id = ${workspace.id} AND user_id = ${userId}
    LIMIT 1`;
  if (!membership[0]) {
    await sql`INSERT INTO pulse_workspace_memberships (workspace_id, user_id, role)
      VALUES (${workspace.id}, ${userId}, 'owner')`;
  }
  return { ...workspace, role: "owner" };
}

export async function GET(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured yet." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to access your workspace." }, { status: 401 });

    const workspace = await getUserWorkspace(session.user.id, session.user.name);
    if (!workspace) return NextResponse.json({ error: "Could not create your private workspace." }, { status: 500 });

    return NextResponse.json({ workspace: { id: workspace.id, name: workspace.name, createdAt: workspace.created_at, updatedAt: workspace.updated_at, role: workspace.role || "owner" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load your workspace." }, { status: 500 });
  }
}
