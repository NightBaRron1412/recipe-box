import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabasePublic } from "@/lib/supabase";
import type { Recipe } from "@/lib/types";
import { DETAIL_COLUMNS } from "@/lib/recipe-meta";
import CookMode from "./CookMode";

export const revalidate = 0;
export const metadata: Metadata = { title: "وضع الطبخ" };

export default async function CookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ f?: string }>;
}) {
  const { id } = await params;
  const { f } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data } = await supabasePublic().from("recipes").select(DETAIL_COLUMNS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const factor = Number(f);
  return <CookMode recipe={data as unknown as Recipe} initialFactor={Number.isFinite(factor) && factor > 0 && factor <= 20 ? factor : null} />;
}
