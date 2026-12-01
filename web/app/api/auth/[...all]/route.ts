import { NextRequest, NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const handlers = toNextJsHandler(auth);

function missingConfiguration() {
  return NextResponse.json({ error: "Authentication is not configured. Add DATABASE_URL and BETTER_AUTH_SECRET to the server environment." }, { status: 503 });
}

export async function GET(request: NextRequest) {
  if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return missingConfiguration();
  return handlers.GET(request);
}

export async function POST(request: NextRequest) {
  if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return missingConfiguration();
  return handlers.POST(request);
}
