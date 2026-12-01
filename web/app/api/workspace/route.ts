import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../lib/auth";
import { getDb } from "../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured yet." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to access your workspace." }, { status: 401 });

    const sql = getDb();
    const workspaceName = (session.user.name || "My") + "'s Workspace";
    const workspaces = await sql`INSERT INTO pulse_workspaces (name, owner_user_id)
      VALUES (${workspaceName}, ${session.user.id})
      ON CONFLICT (owner_user_id) WHERE owner_user_id IS NOT NULL
      DO UPDATE SET updated_at = now()
      RETURNING id, name, created_at, updated_at`;
    const workspace = workspaces[0];
    if (!workspace) return NextResponse.json({ error: "Could not create your private workspace." }, { status: 500 });

    await sql`INSERT INTO pulse_workspace_memberships (workspace_id, user_id, role)
      VALUES (${workspace.id}, ${session.user.id}, 'owner')
      ON CONFLICT (workspace_id, user_id) DO NOTHING`;

    return NextResponse.json({ workspace: { id: workspace.id, name: workspace.name, createdAt: workspace.created_at, updatedAt: workspace.updated_at, role: "owner" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load your workspace." }, { status: 500 });
  }
}
