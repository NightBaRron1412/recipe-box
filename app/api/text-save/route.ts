import { NextRequest, NextResponse } from "next/server";
import { saveFromText } from "@/lib/pipeline";
import { isOwner } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  if (!isOwner(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const text = String(body?.text || "").trim();
  if (text.length < 20) return NextResponse.json({ error: "too short" }, { status: 400 });
  if (text.length > 30_000) return NextResponse.json({ error: "too long" }, { status: 413 });
  try {
    const r = await saveFromText(text);
    if (r.duplicate) return NextResponse.json({ error: "duplicate", ...r }, { status: 409 });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("text-save failed", e);
    return NextResponse.json({ error: "save failed" }, { status: 500 });
  }
}
