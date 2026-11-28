import { listRecipes } from "@/lib/recipes";
import LibraryClient from "./LibraryClient";

export const revalidate = 0;
export const metadata = { title: "الوصفات" };

export default async function RecipesPage() {
  return <LibraryClient recipes={await listRecipes()} />;
}
