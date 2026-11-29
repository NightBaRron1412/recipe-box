import { NextRequest, NextResponse } from "next/server";
import { isOwner } from "@/lib/auth";

/** Lets a client verify an edit key without side effects. */
export async function GET(req: NextRequest) {
  const ok = isOwner(req);
  return NextResponse.json({ authorized: ok }, { status: ok ? 200 : 401, headers: { "Cache-Control": "no-store" } });
}
