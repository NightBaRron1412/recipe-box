import { cache } from "react";
import { supabasePublic } from "./supabase";
import { classifyRecipeTags } from "./tags";
import { LITE_COLUMNS, type RecipeLite } from "./recipe-meta";

/**
 * Every recipe with the light columns list screens need, deduped per request.
 * Supabase caps a read at 1000 rows, so fetch in batches until a short page.
 */
export const listRecipes = cache(async (): Promise<RecipeLite[]> => {
  const sb = supabasePublic();
  const out: RecipeLite[] = [];
  const size = 500;
  for (let from = 0; ; from += size) {
    const { data, error } = await sb
      .from("recipes")
      .select(LITE_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + size - 1);
    if (error) throw new Error("تعذّر تحميل كتاب الوصفات. حاول مرة أخرى.");
    const batch = (data as unknown as RecipeLite[]) || [];
    out.push(...batch.map((r) => ({ ...r, tags: classifyRecipeTags(r) })));
    if (batch.length < size) break;
  }
  return out;
});
