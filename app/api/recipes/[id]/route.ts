import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isOwner } from "@/lib/auth";
import { sanitizeRecipeFields, withSections } from "@/lib/recipe-fields";

export const runtime = "nodejs";
export const maxDuration = 30;

// Returns private fields (notes) — only for the owner (edit key).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isOwner(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const { data, error } = await supabaseAdmin().from("recipes").select("notes").eq("id", id).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 404 });
  return NextResponse.json({ notes: data?.notes ?? null });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isOwner(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "bad body" }, { status: 400 });

  const result = sanitizeRecipeFields(body);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  const { update } = result;
  if (Object.keys(update).length === 0) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

  const sb = supabaseAdmin();
  if ("ingredients" in update) {
    let title = typeof update.title === "string" ? update.title : "";
    if (!title) {
      const { data: cur } = await sb.from("recipes").select("title").eq("id", id).single();
      title = cur?.title || "";
    }
    await withSections(update, title);
  }
  const { data, error } = await sb.from("recipes").update(update).eq("id", id).select().single();
  if (error) {
    console.error("update failed", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, recipe: data });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isOwner(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const sb = supabaseAdmin();

  // Remove the stored cover image (best effort) before deleting the row —
  // unless another recipe (e.g. a personal copy) still uses it.
  const { data: row } = await sb.from("recipes").select("image_url").eq("id", id).single();
  const marker = "/recipe-images/";
  if (row?.image_url?.includes(marker)) {
    const { count } = await sb
      .from("recipes")
      .select("id", { count: "exact", head: true })
      .eq("image_url", row.image_url)
      .neq("id", id);
    const path = row.image_url.split(marker)[1];
    if (path && !count) await sb.storage.from("recipe-images").remove([path]);
  }

  const { error } = await sb.from("recipes").delete().eq("id", id);
  if (error) {
    console.error("delete failed", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
