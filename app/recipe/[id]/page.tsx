import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabasePublic } from "@/lib/supabase";
import type { Recipe } from "@/lib/types";
import { DETAIL_COLUMNS, LITE_COLUMNS, timeLabel, type RecipeLite } from "@/lib/recipe-meta";
import { classifyRecipeTags } from "@/lib/tags";
import RecipeView from "./RecipeView";

export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { data } = await supabasePublic()
    .from("recipes")
    .select("title,image_url,ingredients,time_minutes")
    .eq("id", id)
    .maybeSingle();
  if (!data) return { title: "وصفة" };
  const desc = [timeLabel(data.time_minutes), `${(data.ingredients || []).length} مكوّن`].filter(Boolean).join(" · ");
  const images = data.image_url ? [data.image_url] : [];
  return {
    title: data.title || "وصفة",
    description: desc,
    openGraph: { title: data.title || "وصفة", description: desc, images, type: "article" },
    twitter: { card: "summary_large_image", title: data.title || "وصفة", description: desc, images },
  };
}

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Guard against non-uuid paths so Postgres doesn't throw.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = supabasePublic();
  const { data, error } = await sb.from("recipes").select(DETAIL_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error("تعذّر تحميل الوصفة. حاول مرة أخرى.");
  if (!data) notFound();
  const recipe = { ...(data as unknown as Recipe), notes: null };
  recipe.tags = classifyRecipeTags(recipe);

  let related: RecipeLite[] = [];
  if (recipe.tags?.length) {
    const { data: rel } = await sb
      .from("recipes")
      .select(LITE_COLUMNS)
      .overlaps("tags", recipe.tags)
      .neq("id", id)
      .eq("status", "ok")
      .limit(12);
    // Most shared tags first.
    related = ((rel as unknown as RecipeLite[]) || [])
      .map((r) => ({ r, n: (r.tags || []).filter((t) => recipe.tags.includes(t)).length }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 5)
      .map((x) => x.r);
  }

  return <RecipeView recipe={recipe} related={related} />;
}
