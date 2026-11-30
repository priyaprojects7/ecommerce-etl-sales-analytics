import { NextResponse } from "next/server";
import { checkDbConnection } from "../../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ configured: false, connected: false, message: "Database is not configured." }, { status: 503 });
  }
  try {
    const result = await checkDbConnection();
    return NextResponse.json({ configured: true, ...result });
  } catch {
    return NextResponse.json({ configured: true, connected: false, message: "Database connection failed. Check the server-side DATABASE_URL." }, { status: 503 });
  }
}
