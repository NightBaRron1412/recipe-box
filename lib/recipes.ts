import { cache } from "react";
import { supabasePublic } from "./supabase";
import { LITE_COLUMNS, type RecipeLite } from "./recipe-meta";

/** All recipes with the light columns list screens need. Deduped per request. */
export const listRecipes = cache(async (): Promise<RecipeLite[]> => {
  const { data, error } = await supabasePublic()
    .from("recipes")
    .select(LITE_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    console.error("listRecipes failed", error);
    return [];
  }
  return (data as unknown as RecipeLite[]) || [];
});
