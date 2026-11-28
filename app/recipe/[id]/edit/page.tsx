import { notFound } from "next/navigation";
import { supabasePublic } from "@/lib/supabase";
import type { Recipe } from "@/lib/types";
import { DETAIL_COLUMNS } from "@/lib/recipe-meta";
import { listRecipes } from "@/lib/recipes";
import { Editor } from "../../Editor";
import { knownTags } from "@/lib/tags";

export const revalidate = 0;
export const metadata = { title: "تعديل الوصفة" };

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data }, all] = await Promise.all([
    supabasePublic().from("recipes").select(DETAIL_COLUMNS).eq("id", id).maybeSingle(),
    listRecipes(),
  ]);
  if (!data) notFound();
  return (
    <div className="page narrow">
      <header className="page-head">
        <div>
          <p className="page-kicker">تعديل</p>
          <h1 className="page-title">{(data as unknown as Recipe).title || "وصفة"}</h1>
        </div>
      </header>
      <Editor recipe={data as unknown as Recipe} knownTags={knownTags(all)} />
    </div>
  );
}
