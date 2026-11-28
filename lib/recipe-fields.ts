// Validation + normalization for recipe writes, shared by create (POST) and
// edit (PATCH) so both enforce the same rules.

import { sectionizeIngredients } from "./gemini";
import { normalizeQuantity } from "./scale";

const EDITABLE = new Set([
  "title", "author", "servings", "time_minutes", "ingredients", "steps", "tags", "status",
  "image_url", "favorite", "collections", "nutrition", "notes", "rating", "cooked",
]);
const STATUSES = new Set(["ok", "needs_review", "fetch_failed"]);
const MAX_TEXT = 20_000;

export function sanitizeRecipeFields(
  body: Record<string, unknown>
): { update: Record<string, unknown> } | { error: string } {
  const update: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (!EDITABLE.has(k)) continue;
    if (k === "time_minutes") {
      const n = Number(v);
      update[k] = Number.isFinite(n) && n > 0 && n < 100_000 ? Math.round(n) : null;
    } else if (k === "favorite" || k === "cooked") {
      update[k] = Boolean(v);
    } else if (k === "rating") {
      const n = Number(v);
      update[k] = v != null && Number.isFinite(n) && n >= 1 && n <= 5 ? Math.round(n) : null;
    } else if (k === "status") {
      if (!STATUSES.has(String(v))) return { error: "invalid status" };
      update[k] = v;
    } else if (k === "nutrition") {
      if (v == null) {
        update[k] = null;
        continue;
      }
      if (typeof v !== "object" || Array.isArray(v)) return { error: "invalid nutrition" };
      const source = v as Record<string, unknown>;
      const nutrition: Record<string, number | null> = {};
      for (const field of ["calories", "protein_g", "carbs_g", "fat_g"]) {
        const raw = source[field];
        if (raw == null || raw === "") {
          nutrition[field] = null;
          continue;
        }
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > 100_000) return { error: `invalid nutrition.${field}` };
        nutrition[field] = field === "calories" ? Math.round(n) : Math.round(n * 10) / 10;
      }
      update[k] = Object.values(nutrition).every((x) => x == null) ? null : nutrition;
    } else if (k === "ingredients" || k === "steps" || k === "tags" || k === "collections") {
      update[k] = Array.isArray(v)
        ? v.map((x) => String(x).trim().slice(0, 2000)).filter(Boolean).slice(0, 300)
        : [];
    } else if (k === "image_url") {
      update[k] = typeof v === "string" && /^https:\/\//.test(v) ? v : null;
    } else {
      const s = v == null ? "" : String(v).slice(0, MAX_TEXT).trim();
      update[k] = s === "" ? null : s;
    }
  }
  return { update };
}

/**
 * Normalize quantities and re-slice ingredients into titled sections (multi-part
 * recipes) via Gemini. Falls back to a flat list if sectioning doesn't help.
 */
export async function withSections(update: Record<string, unknown>, title: string): Promise<void> {
  if (!("ingredients" in update)) return;
  const ings = (update.ingredients as string[]).map(normalizeQuantity);
  const secs = ings.length
    ? (await sectionizeIngredients(title, ings))
        .map((s) => ({ title: s.title, items: s.items.map(normalizeQuantity) }))
        .filter((s) => s.title && s.items.length)
    : [];
  if (secs.length >= 2 && secs.flatMap((s) => s.items).length >= ings.length) {
    update.ingredient_sections = secs;
    update.ingredients = secs.flatMap((s) => s.items);
  } else {
    update.ingredient_sections = null;
    update.ingredients = ings;
  }
}
