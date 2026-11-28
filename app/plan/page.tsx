import { listRecipes } from "@/lib/recipes";
import PlanClient from "./PlanClient";

export const revalidate = 0;
export const metadata = { title: "خطة الأسبوع" };

export default async function PlanPage() {
  return <PlanClient recipes={await listRecipes()} />;
}
