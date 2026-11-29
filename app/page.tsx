import { redirect } from "next/navigation";
import { listRecipes } from "@/lib/recipes";
import { autoRetryLatestFailure } from "@/lib/queue";
import HomeClient from "./HomeClient";

export const revalidate = 0; // new recipes from the bot show immediately

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tag?: string }>;
}) {
  // Old gallery links (/?q=, /?tag=) now live in the library.
  const { q, tag } = await searchParams;
  if (q || tag) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (tag) p.set("tag", tag);
    redirect(`/recipes?${p}`);
  }
  // Don't make the owner wait for the nightly sweep after a transient import
  // failure. Idempotent: queues at most one retry per recipe.
  const [, recipes] = await Promise.all([autoRetryLatestFailure().catch(() => {}), listRecipes()]);
  return <HomeClient recipes={recipes} />;
}
