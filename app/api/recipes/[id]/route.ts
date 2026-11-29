import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isOwner } from "@/lib/auth";
import { sanitizeRecipeFields, withSections } from "@/lib/recipe-fields";

export const runtime = "nodejs";
export const maxDuration = 60;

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
  // JSON, or multipart with `data` (JSON) + optional `image` so a cover and an edit save together.
  const form = req.headers.get("content-type")?.includes("multipart/form-data") ? await req.formData().catch(() => null) : null;
  const body = form
    ? (() => {
        try {
          return JSON.parse(String(form.get("data") || "{}"));
        } catch {
          return null;
        }
      })()
    : await req.json().catch(() => null);
  const image = form?.get("image");
  if (image instanceof File && (!image.size || image.size > 10 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(image.type))) {
    return NextResponse.json({ error: "invalid image" }, { status: 415 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "bad body" }, { status: 400 });

  const result = sanitizeRecipeFields(body);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  const { update } = result;
  if (Object.keys(update).length === 0 && !(image instanceof File)) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }

  const sb = supabaseAdmin();

  // A recipe marked complete must actually have a title, ingredients and steps.
  if (update.status === "ok" || "ingredients" in update || "steps" in update || "title" in update) {
    const { data: current, error } = await sb.from("recipes").select("title,ingredients,steps,status").eq("id", id).single();
    if (error || !current) return NextResponse.json({ error: "not found" }, { status: 404 });
    const c = { ...current, ...update } as { title?: string; ingredients?: unknown; steps?: unknown; status?: string };
    const filled = (v: unknown) => Array.isArray(v) && v.length > 0;
    if (c.status === "ok" && (!String(c.title || "").trim() || !filled(c.ingredients) || !filled(c.steps))) {
      return NextResponse.json({ error: "title, ingredients and steps required" }, { status: 400 });
    }
    if ("ingredients" in update) await withSections(update, String(c.title || ""));
  }

  let uploadedPath: string | null = null;
  if (image instanceof File) {
    const ext = image.type === "image/png" ? "png" : image.type === "image/webp" ? "webp" : "jpg";
    uploadedPath = `${id}-${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage
      .from("recipe-images")
      .upload(uploadedPath, Buffer.from(await image.arrayBuffer()), { contentType: image.type });
    if (error) return NextResponse.json({ error: "image upload failed" }, { status: 500 });
    update.image_url = sb.storage.from("recipe-images").getPublicUrl(uploadedPath).data.publicUrl;
  }

  const { data, error } = await sb.from("recipes").update(update).eq("id", id).select().single();
  if (error) {
    if (uploadedPath) await sb.storage.from("recipe-images").remove([uploadedPath]);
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
