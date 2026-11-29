import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aisleOf, consolidate, ingredientKey, matchPantry, parseIngredient, servingsNumber,
  type ShoppingEntry,
} from "../lib/ingredients";
import { findTemperatures, findTimers, formatClock, ingredientsForStep } from "../lib/cook";
import { searchScore } from "../lib/search";
import { prettyQuantity } from "../lib/scale";
import { ING } from "../lib/recipe-meta";

test("parseIngredient splits quantity, unit, name and note", () => {
  const a = parseIngredient("1 ملعقة كبيرة زيت زيتون");
  assert.equal(a.qty, 1);
  assert.equal(a.unit, "ملعقة كبيرة");
  assert.equal(a.name, "زيت زيتون");

  const b = parseIngredient("3 حبة جزر مقطع شرائح طولية");
  assert.equal(b.qty, 3);
  assert.equal(b.unit, "حبة");
  assert.equal(b.name, "جزر");
  assert.match(b.note || "", /مقطع/);

  const c = parseIngredient("½ كوب حليب دافئ (للتغميس)");
  assert.equal(c.qty, 0.5);
  assert.equal(c.unit, "كوب");
  assert.equal(c.name, "حليب");

  const d = parseIngredient("1 علبة قشطة (اختياري)");
  assert.equal(d.optional, true);
  assert.equal(d.name, "قشطة");

  const e = parseIngredient("كمية مناسبة من الماء الساخن");
  assert.equal(e.qty, null);
  assert.equal(e.key, ingredientKey("ماء"));

  const f = parseIngredient("750 جرام لحم بقري مفروم");
  assert.equal(f.unit, "جرام");
  assert.equal(f.name, "لحم بقري");

  // Written quantities are normalized first.
  assert.equal(parseIngredient("كوبين حليب").qty, 2);
});

test("ingredient keys ignore the article and spelling variants", () => {
  assert.equal(ingredientKey("البصل"), ingredientKey("بصل"));
  assert.equal(ingredientKey("الطماطم"), ingredientKey("طماطم"));
  assert.equal(ingredientKey("جبنة"), ingredientKey("جبنه"));
});

test("aisle guesses group groceries sensibly", () => {
  assert.equal(aisleOf("بصل"), "خضار وفواكه");
  assert.equal(aisleOf("لحم بقري"), "لحوم ودواجن وأسماك");
  assert.equal(aisleOf("جبنة موتزاريلا"), "ألبان وبيض");
  assert.equal(aisleOf("فلفل أسود"), "توابل وبهارات");
  assert.equal(aisleOf("فلفل أخضر"), "خضار وفواكه");
  assert.equal(aisleOf("أرز بسمتي"), "بقالة");
  assert.equal(aisleOf("شيء غريب"), "أخرى");
});

test("consolidate merges the same ingredient across recipes and sums units", () => {
  const e = (text: string, recipeId: string, checked = false): ShoppingEntry => ({
    id: text + recipeId, text, recipeId, title: recipeId, checked, addedAt: 0,
  });
  const rows = consolidate([
    e("2 حبة بصل", "a"),
    e("1 حبة بصل كبيرة", "b"),
    e("1 كوب حليب", "a"),
    e("½ كوب حليب", "b"),
    e("2 ملعقة كبيرة حليب", "b"),
    e("ملح", "a", true),
  ]);
  const onion = rows.find((r) => r.name === "بصل")!;
  assert.equal(onion.amount, "3 حبة");
  assert.equal(onion.sources.length, 2);
  const milk = rows.find((r) => r.name === "حليب")!;
  assert.equal(milk.amount, "1 ½ كوب + 2 ملعقة كبيرة");
  assert.equal(rows.find((r) => r.name === "ملح")!.checked, true);
  assert.equal(onion.checked, false);
});

test("pantry matching counts what's missing, ignoring staples and optional items", () => {
  const lines = ["500 جرام لحم", "2 حبة بصل", "1 ملعقة صغيرة ملح", "1 كوب أرز بسمتي", "1 علبة قشطة (اختياري)"];
  const m = matchPantry(lines, ["لحم", "بصل"]);
  assert.deepEqual(m.missing.map((x) => x.name), ["أرز بسمتي"]);
  assert.deepEqual(m.usedTerms.sort(), ["بصل", "لحم"].sort());
  // "دجاج" covers "صدور دجاج" but "لحم" does not cover "دجاج".
  assert.equal(matchPantry(["2 صدور دجاج"], ["دجاج"]).missing.length, 0);
  assert.equal(matchPantry(["2 صدور دجاج"], ["لحم"]).missing.length, 1);
});

test("servingsNumber reads loose servings strings", () => {
  assert.equal(servingsNumber("4"), 4);
  assert.equal(servingsNumber("4-6"), 4);
  assert.equal(servingsNumber("6 حصص"), 6);
  assert.equal(servingsNumber("٨"), 8);
  assert.equal(servingsNumber(null), null);
  assert.equal(servingsNumber("حسب الرغبة"), null);
});

test("findTimers reads numeric, ranged and written durations", () => {
  assert.deepEqual(
    findTimers("ترك المزيج على نار هادئة لمدة 30 دقيقة مع تغطية الطاسة").map((t) => t.seconds),
    [1800]
  );
  assert.deepEqual(findTimers("اخبز 10-15 دقيقة").map((t) => t.seconds), [600]);
  assert.deepEqual(findTimers("في الثلاجة لمدة لا تقل عن 3 ساعات").map((t) => t.seconds), [10800]);
  assert.deepEqual(findTimers("اتركه نصف ساعة ثم دقيقتين").map((t) => t.seconds), [1800, 120]);
  assert.deepEqual(findTimers("أضف 2 كوب دقيق"), []);
  // Temperatures and quantities are not durations.
  assert.deepEqual(findTimers("على حرارة 180 درجة مئوية لمدة 45 دقيقة").map((t) => t.seconds), [2700]);
});

test("findTemperatures converts oven temperatures", () => {
  const t = findTemperatures("خبزها في فرن ساخن مسبقاً على حرارة 180 درجة مئوية");
  assert.equal(t.length, 1);
  assert.equal(t[0].celsius, 180);
  assert.equal(t[0].fahrenheit, 356);
  assert.equal(findTemperatures("أضف 2 كوب").length, 0);
});

test("ingredientsForStep finds the ingredients a step uses", () => {
  const ings = ["2 حبة بصل مقطع شرائح", "500 جرام لحم", "1 ملعقة كبيرة كمون", "2 كوب أرز بسمتي", "1 كوب عصير طماطم"];
  assert.deepEqual(ingredientsForStep("في نفس القدر، أضيفي البصل وشوحيه حتى يصبح ذهبي اللون.", ings), [0]);
  assert.deepEqual(ingredientsForStep("أضيفي قطع اللحم وقلبيها مع البصل", ings), [0, 1]);
  assert.deepEqual(ingredientsForStep("أضيفي الأرز البسمتي إلى مرق اللحم", ings), [1, 3]);
  assert.deepEqual(ingredientsForStep("أضيفي الكمون وعصير الطماطم", ings), [2, 4]);
});

test("formatClock renders countdowns", () => {
  assert.equal(formatClock(65), "1:05");
  assert.equal(formatClock(3725), "1:02:05");
  assert.equal(formatClock(0), "0:00");
});

test("search matches every word, tolerant of articles and spelling", () => {
  const r = { title: "أرز بخاري باللحم", tags: ["أطباق رئيسية"], ingredients: ["500 جرام لحم", "2 كوب أرز بسمتي"], author: null };
  assert.ok(searchScore(r, "ارز") > 0);
  assert.ok(searchScore(r, "الأرز لحم") > 0);
  assert.ok(searchScore(r, "بخاري") > searchScore(r, "بسمتي"), "title beats ingredient");
  assert.equal(searchScore(r, "دجاج"), 0);
  assert.equal(searchScore(r, "رئيسيه"), searchScore(r, "رئيسية"));
});

test("prettyQuantity shows decimals as kitchen fractions", () => {
  assert.equal(prettyQuantity("0.5 ملعقة صغيرة كمون"), "½ ملعقة صغيرة كمون");
  assert.equal(prettyQuantity("1.75 كوب ماء"), "1 ¾ كوب ماء");
  assert.equal(prettyQuantity("2 كوب أرز"), "2 كوب أرز");
  assert.equal(prettyQuantity("ملح"), "ملح");
  assert.equal(prettyQuantity("0.25-0.5 كوب سكر"), "¼-½ كوب سكر");
});

test("Arabic counted nouns", () => {
  assert.equal(ING(1), "مكوّن واحد");
  assert.equal(ING(2), "مكوّنان");
  assert.equal(ING(7), "7 مكوّنات");
  assert.equal(ING(19), "19 مكوّنًا");
});

test("ingredientsForStep matches compound names by their second word", () => {
  const ings = ["2 ملعقة كبيرة معجون طماطم", "1 كوب ماء"];
  assert.deepEqual(ingredientsForStep("أضيفي الطماطم وقلبي", ings), [0]);
});

// Sync merge decides which data survives when two devices edited the same list.
import { merge, type Plan } from "../lib/store";
import type { ShoppingEntry as SE } from "../lib/ingredients";

const se = (id: string, text: string, checked = false): SE => ({ id, text, recipeId: null, title: null, checked, addedAt: 0 });

test("merge keeps items from both devices; local wins on the same id", () => {
  const out = merge("shopping", [se("a", "خبز", true), se("b", "لبن")], [se("a", "خبز", false), se("c", "بيض")]);
  assert.deepEqual(out.map((e) => e.id).sort(), ["a", "b", "c"]);
  assert.equal(out.find((e) => e.id === "a")!.checked, true);
});

test("merge unions plan days and meals", () => {
  const local: Plan = { "2026-12-01": [{ id: "x", recipeId: "r1", slot: "lunch", servings: 4 }] };
  const remote: Plan = {
    "2026-12-01": [{ id: "y", recipeId: "r2", slot: "dinner", servings: null }],
    "2026-12-02": [{ id: "z", recipeId: "r3", slot: "lunch", servings: null }],
  };
  const out = merge("plan", local, remote);
  assert.deepEqual(out["2026-12-01"].map((i) => i.id).sort(), ["x", "y"]);
  assert.equal(out["2026-12-02"].length, 1);
});

test("merge dedupes pantry/staples and keeps history newest first, capped", () => {
  assert.deepEqual(merge("pantry", ["بصل", "ثوم"], ["ثوم", "أرز"]).sort(), ["أرز", "بصل", "ثوم"].sort());
  const h = merge("history", [{ recipeId: "a", at: 3 }], [{ recipeId: "b", at: 5 }, { recipeId: "a", at: 3 }]);
  assert.deepEqual(h.map((x) => x.at), [5, 3]);
});
