import { NextRequest, NextResponse } from "next/server";
import { isOwner } from "@/lib/auth";
import { extractUrl, saveFromUrl } from "@/lib/pipeline";

export const runtime = "nodejs";
export const maxDuration = 300;


export async function POST(req: NextRequest) {
  if (!isOwner(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const url = extractUrl(String(body?.url || ""));
  if (!url) {
    return NextResponse.json({ error: "no url" }, { status: 400 });
  }
  try {
    const r = await saveFromUrl(url);
    if (r.duplicate) {
      return NextResponse.json({ error: "duplicate", ...r }, { status: 409 });
    }
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("web-save failed", e);
    return NextResponse.json({ error: "save failed" }, { status: 500 });
  }
}
