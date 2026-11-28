import { listRecipes } from "@/lib/recipes";
import { knownTags } from "@/lib/tags";
import NewClient from "./NewClient";

export const revalidate = 0;
export const metadata = { title: "إضافة وصفة" };

export default async function NewPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return <NewClient tags={knownTags(await listRecipes())} initialMode={mode} />;
}
