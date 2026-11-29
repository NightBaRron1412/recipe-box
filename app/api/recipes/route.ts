import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { isOwner } from "@/lib/auth";
import { sanitizeRecipeFields, withSections } from "@/lib/recipe-fields";
import { canonicalizeRecipeUrl } from "@/lib/dedupe";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Create a recipe by hand, or as a personal copy of an existing one. */
export async function POST(req: NextRequest) {
  if (!isOwner(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "bad body" }, { status: 400 });

  const result = sanitizeRecipeFields(body);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  const { update } = result;
  const title = typeof update.title === "string" ? update.title : "";
  if (!title) return NextResponse.json({ error: "title required" }, { status: 400 });

  await withSections(update, title);
  const id = randomUUID();
  const src = typeof body.source_url === "string" && /^https?:\/\//.test(body.source_url) ? body.source_url : null;
  const copyOf = typeof body.copy_of === "string" ? body.copy_of : null;
  // source_url identifies a recipe for dedupe; a copy or a hand-written recipe
  // gets its own synthetic source so it never collides with the original.
  const sourceUrl = copyOf ? `copy:${copyOf}:${id}` : src ? canonicalizeRecipeUrl(src) : `manual:${id}`;

  const { error } = await supabaseAdmin()
    .from("recipes")
    .insert({
      id,
      source_url: sourceUrl,
      platform: "manual",
      // Complete only with both parts — same rule PATCH enforces.
      status: (update.ingredients as string[] | undefined)?.length && (update.steps as string[] | undefined)?.length ? "ok" : "needs_review",
      lang: "ar",
      raw: { via: copyOf ? "copy" : "manual", copy_of: copyOf },
      ...update,
    });
  if (error) {
    console.error("create failed", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id });
}
