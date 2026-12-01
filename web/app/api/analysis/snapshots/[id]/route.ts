import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../../../lib/auth";
import { getDb } from "../../../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: NextRequest, context: { params: { id: string } }) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to delete saved analyses." }, { status: 401 });
    const snapshotId = context.params.id;
    const sql = getDb();
    const result = await sql`DELETE FROM pulse_analysis_snapshots s
      USING pulse_workspace_memberships m
      WHERE s.id = ${snapshotId}::uuid
        AND m.workspace_id = s.workspace_id
        AND m.user_id = ${session.user.id}
      RETURNING s.id`;
    const deletedRows = Array.isArray(result) ? result : result.rows;
    if (!deletedRows.length) {
      return NextResponse.json({ error: "Saved analysis not found in your workspace." }, { status: 404 });
    }
    return NextResponse.json({ deleted: true, id: snapshotId });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to delete this saved analysis." }, { status: 500 });
  }
}
