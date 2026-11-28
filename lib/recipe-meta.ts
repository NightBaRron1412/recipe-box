// Display helpers shared by cards, detail, plan and home. Pure.

import type { Recipe } from "./types";
import { servingsNumber } from "./ingredients";

export type RecipeLite = Pick<
  Recipe,
  | "id" | "created_at" | "title" | "image_url" | "ingredients" | "tags" | "servings"
  | "time_minutes" | "status" | "favorite" | "rating" | "cooked" | "author" | "nutrition" | "platform"
>;

/** Columns the list screens need (no steps / caption / raw). */
export const LITE_COLUMNS =
  "id,created_at,title,image_url,ingredients,tags,servings,time_minutes,status,favorite,rating,cooked,author,nutrition,platform";

/** Full columns for the detail view. `notes` is private (anon can't read it). */
export const DETAIL_COLUMNS =
  "id,created_at,source_url,platform,author,title,caption,image_url,ingredients,ingredient_sections,steps,tags,servings,time_minutes,status,favorite,collections,nutrition,rating,cooked,lang";

export const PLATFORM_LABEL: Record<string, string> = {
  instagram: "انستغرام", facebook: "فيسبوك", tiktok: "تيك توك", youtube: "يوتيوب",
  video: "فيديو", photo: "صورة", manual: "يدوي", text: "نص", other: "الويب",
};

export function titleOf(r: { title: string | null }): string {
  return r.title?.trim() || "وصفة بدون عنوان";
}

export function timeLabel(min: number | null | undefined): string | null {
  if (!min) return null;
  if (min < 60) return `${min} د`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} س ${m} د` : `${h} س`;
}

/** Calories per serving when both are known, rounded to 10. */
export function kcalPerServing(r: Pick<Recipe, "nutrition" | "servings">): number | null {
  const total = r.nutrition?.calories;
  const n = servingsNumber(r.servings);
  if (!total || !n) return null;
  return Math.round(total / n / 10) * 10;
}

export function metaLine(r: Pick<Recipe, "time_minutes" | "nutrition" | "servings">): string[] {
  const out: string[] = [];
  const t = timeLabel(r.time_minutes);
  if (t) out.push(t);
  const k = kcalPerServing(r);
  if (k) out.push(`${k} سعرة/حصة`);
  return out;
}

export type Meal = "breakfast" | "lunch" | "dinner" | "dessert";

const MEAL_TAGS: Record<Meal, RegExp> = {
  breakfast: /فطور|إفطار|افطار|بيض|فطائر|معجنات|مخبوزات|بان كيك|شوفان|ساندويتش|قهوة|مشروبات/,
  lunch: /أطباق رئيسية|اطباق رئيسية|لحوم|دجاج|أرز|ارز|محشي|مكرونة|باستا|أسماك|طاجن|فتة|قدر واحد/,
  dinner: /سلطات|شوربة|خفيف|سندويتش|ساندويتش|بيتزا|مقبلات|أسماك|صحي|بيض/,
  dessert: /حلويات|حلى|كيك|شوكولاتة|تيراميسو|بارد|مشروبات|قهوة/,
};

/** What kind of meal fits the current hour (local time). */
export function mealForHour(h: number): Meal {
  if (h >= 5 && h < 11) return "breakfast";
  if (h >= 11 && h < 17) return "lunch";
  if (h >= 17 && h < 21) return "dinner";
  return "dessert";
}

export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: "للفطور",
  lunch: "للغداء",
  dinner: "للعشاء",
  dessert: "لشيء حلو",
};

export function fitsMeal(r: Pick<Recipe, "tags">, meal: Meal): boolean {
  return (r.tags || []).some((t) => MEAL_TAGS[meal].test(t));
}

/** Deterministic daily pick so the suggestion is stable for the day. */
export function dailyIndex(len: number, salt = 0): number {
  if (!len) return 0;
  const d = new Date();
  const seed = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate() + salt * 7919;
  return Math.abs((seed * 2654435761) % 4294967296) % len;
}

/** Arabic counted noun: 1 مكوّن، مكوّنان، 3 مكوّنات، 11 مكوّنًا. */
export function arCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
export const ING = (n: number) => arCount(n, "مكوّن واحد", "مكوّنان", "مكوّنات", "مكوّنًا");
export const MEALS = (n: number) => arCount(n, "وجبة واحدة", "وجبتان", "وجبات", "وجبة");
export const SERVINGS = (n: number) => arCount(n, "حصة واحدة", "حصتان", "حصص", "حصة");
