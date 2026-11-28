import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isOwner } from "@/lib/auth";

export const runtime = "nodejs";

const KEYS = new Set(["plan", "shopping", "pantry", "staples", "history"]);
const MAX_BYTES = 256 * 1024;

export async function GET(req: NextRequest) {
  if (!isOwner(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data, error } = await supabaseAdmin().from("app_state").select("key,value,updated_at");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ state: data ?? [] });
}

export async function PUT(req: NextRequest) {
  if (!isOwner(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const key = String(body?.key || "");
  if (!KEYS.has(key) || body?.value === undefined) {
    return NextResponse.json({ error: "bad key" }, { status: 400 });
  }
  if (JSON.stringify(body.value).length > MAX_BYTES) {
    return NextResponse.json({ error: "too large" }, { status: 413 });
  }
  const updated_at = new Date().toISOString();
  const { error } = await supabaseAdmin()
    .from("app_state")
    .upsert({ key, value: body.value, updated_at });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, updated_at });
}
