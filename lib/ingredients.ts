// Pure ingredient-line understanding for Arabic recipes: split a line into
// quantity / unit / name, derive a stable matching key, guess a grocery aisle,
// and merge duplicate lines for the shopping list. No I/O — unit-tested.

import { arabicNormalize } from "./arabic";
import { fmt, normalizeQuantity, toLatin } from "./scale";

export interface ParsedIngredient {
  raw: string;
  qty: number | null;
  unit: string | null; // canonical unit label, e.g. "ملعقة كبيرة"
  name: string; // what you buy: "بصل", "لحم بقري مفروم"
  note: string | null; // "(اختياري)", "مقطع شرائح"
  optional: boolean;
  key: string; // normalized identity used to merge / match
}

const FRAC: Record<string, number> = {
  "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3,
  "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875,
};

// Longest first so "ملعقة كبيرة" wins over "ملعقة".
const UNITS: [RegExp, string][] = [
  [/^(?:ملاعق|ملعقة|ملعقه|ملعقتان|ملعقتين)\s+(?:كبيرة|كبيره|كبيرتان|كبيرتين|كبار)(?=\s|$)/, "ملعقة كبيرة"],
  [/^(?:ملاعق|ملعقة|ملعقه|ملعقتان|ملعقتين)\s+(?:صغيرة|صغيره|صغيرتان|صغيرتين|صغار)(?=\s|$)/, "ملعقة صغيرة"],
  [/^(?:ملاعق|ملعقة|ملعقه)(?=\s|$)/, "ملعقة"],
  [/^(?:أكواب|اكواب|كوب|كوباية|كوبايه|كاسات|كأس|كاس|كاسة)(?=\s|$)/, "كوب"],
  [/^(?:كيلوجرام|كيلوغرام|كيلو|كجم|كغ|kg)(?=\s|$)/i, "كيلو"],
  [/^(?:جرامات|غرامات|جرام|غرام|جم|غم|غ|g)(?=\s|$)/i, "جرام"],
  [/^(?:مليلتر|ملليلتر|مل|ml)(?=\s|$)/i, "مل"],
  [/^(?:لترات|لتر)(?=\s|$)/, "لتر"],
  [/^(?:حبات|حبة|حبه|حبتان|حبتين)(?=\s|$)/, "حبة"],
  [/^(?:فصوص|فص)(?=\s|$)/, "فص"],
  [/^(?:علب|علبة|علبه)(?=\s|$)/, "علبة"],
  [/^(?:أكياس|اكياس|كيس|مغلفات|مغلف|ظروف|ظرف|باكيتات|باكيت|باكت)(?=\s|$)/, "كيس"],
  [/^(?:شرائح|شريحة|شريحه)(?=\s|$)/, "شريحة"],
  [/^(?:قطع|قطعة|قطعه)(?=\s|$)/, "قطعة"],
  [/^(?:أوراق|اوراق|ورقة|ورقه|ورق)(?=\s|$)/, "ورقة"],
  [/^(?:أعواد|اعواد|عود)(?=\s|$)/, "عود"],
  [/^(?:مكعبات|مكعب)(?=\s|$)/, "مكعب"],
  [/^(?:رشات|رشة|رشه)(?=\s|$)/, "رشة"],
  [/^(?:حزم|حزمة|حزمه|ربطة|ربطه)(?=\s|$)/, "حزمة"],
  [/^(?:رؤوس|رأس|راس)(?=\s|$)/, "رأس"],
];

// Words that describe preparation, not what to buy. Stripped from the key.
const PREP = /\s+(?:ال)?(?:مفروم|مفرومة|مفرومه|مقطع|مقطعة|مقطعه|مبشور|مبشورة|مبشوره|مغسول|مغسولة|مسلوق|مسلوقة|مذاب|مذابة|مذابه|ناعم|ناعمة|طازج|طازجة|مكعبات|شرائح|حلقات|كبيرة|كبيره|كبير|صغيرة|صغيره|صغير|متوسطة|متوسطه|متوسط|دافئ|دافئة|بارد|باردة|ساخن|ساخنة|مثلج|مغلي|مقشر|مقشرة|منزوع|اختياري|حسب الرغبة|للتزيين|للتقديم|للتغميس)(?=\s|$).*$/;

const STOP = new Set(["من", "او", "أو", "مع", "حسب", "الرغبه", "الرغبة", "كميه", "كمية", "مناسبه", "مناسبة", "قليل", "بعض", "حوالي"]);


/** Strip a leading Arabic definite article so "البصل" and "بصل" match. */
function stripAl(word: string): string {
  return word.length > 3 && word.startsWith("ال") ? word.slice(2) : word;
}

export function ingredientKey(name: string): string {
  const words = arabicNormalize(name)
    .replace(/[()،,.:؛\-–]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map(stripAl);
  return words.slice(0, 3).join(" ");
}

export function parseIngredient(line: string): ParsedIngredient {
  const raw = (line || "").trim();
  let s = toLatin(normalizeQuantity(raw)).replace(/\s+/g, " ").trim();

  // Notes in parentheses ("(اختياري)", "(للتغميس)") are kept separately.
  const notes: string[] = [];
  s = s.replace(/\(([^)]*)\)/g, (_m, inner: string) => {
    if (inner.trim()) notes.push(inner.trim());
    return " ";
  }).replace(/\s+/g, " ").trim();

  let qty: number | null = null;
  const num = s.match(/^(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?(?:\s*([½¼¾⅓⅔⅛⅜⅝⅞]))?\s*/);
  if (num && num[0].trim()) {
    qty = parseFloat(num[1]) + (num[3] ? FRAC[num[3]] : 0);
    s = s.slice(num[0].length);
  } else {
    const f = s.match(/^([½¼¾⅓⅔⅛⅜⅝⅞])\s*/);
    if (f) {
      qty = FRAC[f[1]];
      s = s.slice(f[0].length);
    }
  }

  let unit: string | null = null;
  for (const [re, label] of UNITS) {
    const m = s.match(re);
    if (m) {
      unit = label;
      s = s.slice(m[0].length).trim();
      break;
    }
  }
  s = s.replace(/^(?:كمية مناسبة|كميه مناسبه|قليل|رشة)\s+/, "").replace(/^من\s+/, "").trim();

  // A comma usually separates the thing from how to prepare it.
  const [head, ...rest] = s.split(/[،,]/);
  let name = head.trim();
  const prep = name.match(PREP);
  if (prep) {
    const tail = prep[0].trim();
    // Keep size words in the note, not the name.
    name = name.slice(0, name.length - prep[0].length).trim() || name;
    notes.unshift(tail);
  }
  if (rest.length) notes.push(rest.join("،").trim());

  const note = notes.filter(Boolean).join("، ") || null;
  const optional = /اختياري/.test(raw);
  return { raw, qty, unit, name: name || raw, note, optional, key: ingredientKey(name || raw) };
}

// ---------- Grocery aisles ----------

export const AISLES = [
  "خضار وفواكه",
  "لحوم ودواجن وأسماك",
  "ألبان وبيض",
  "مخبوزات",
  "بقالة",
  "توابل وبهارات",
  "أخرى",
] as const;
export type Aisle = (typeof AISLES)[number];

const AISLE_WORDS: [Aisle, string[]][] = [
  ["توابل وبهارات", ["ملح", "فلفل اسود", "كمون", "كزبره ناشفه", "كركم", "بابريكا", "قرفه", "هيل", "قرنفل", "بهارات", "اوريغانو", "زعتر", "ورق غار", "غار", "لوريل", "جوزه الطيب", "زعفران", "لومي", "سماق", "شطه", "مستكه", "فانيليا", "بيكنج", "بيكينج", "خميره", "ثوم بودر", "بصل بودر", "كاري", "زنجبيل بودر", "حبهان", "لورا", "لورل", "روزماري", "اكليل الجبل", "تايم", "بهار", "فلفل ابيض", "فلفل احمر مجروش", "بودره تشيلي", "شطه", "بيكربونات", "اعشاب مجففه", "ريحان مجفف", "توابل", "مطيبات", "بودره خردل"]],
  ["لحوم ودواجن وأسماك", ["لحم", "دجاج", "دجاجه", "فراخ", "صدور", "كبده", "سمك", "جمبري", "روبيان", "تونه", "سجق", "نقانق", "بسطرمه", "لانشون", "كفته", "ريش", "ستيك", "ديك رومي", "سلمون", "كاليماري", "فرخه", "قلب", "كلاوي", "ليه", "دهنه", "مومبار", "كوارع"]],
  ["ألبان وبيض", ["حليب", "لبن", "زبادي", "جبن", "جبنه", "زبده", "قشطه", "كريمه", "كريم", "بيض", "بيضه", "سمن", "موتزاريلا", "شيدر", "بارميزان", "فيتا", "لبنه", "ماسكربوني", "رايب"]],
  ["خضار وفواكه", ["بصل", "ثوم", "طماطم", "بندوره", "خيار", "جزر", "بطاطس", "بطاطا", "فلفل اخضر", "فلفل الوان", "فلفل حار", "فلفل رومي", "كوسه", "باذنجان", "ليمون", "خس", "بقدونس", "كزبره", "نعناع", "شبت", "كرفس", "مشروم", "فطر", "سبانخ", "ملفوف", "كرنب", "بروكلي", "قرنبيط", "موز", "تفاح", "فراوله", "مانجو", "برتقال", "افوكادو", "زنجبيل", "بازلاء", "فاصوليا خضراء", "ذره", "شمندر", "بنجر", "رمان", "عنب", "اناناس", "جرجير", "فلفل", "فلفله", "ريحان", "زيتون", "فواكه", "بطيخ", "شمام"]],
  ["مخبوزات", ["خبز", "عيش", "باجيت", "توست", "تورتيلا", "صاج", "كرواسون", "بقسماط"]],
  ["بقالة", ["دقيق", "طحين", "سكر", "ارز", "رز", "مكرونه", "معكرونه", "باستا", "لازانيا", "شعيريه", "عدس", "حمص", "فول", "برغل", "شوفان", "زيت", "خل", "معجون", "صلصه", "عصير طماطم", "مرقه", "مكعب", "نشا", "كاكاو", "شوكولاته", "نسكافيه", "قهوه", "شاي", "عسل", "دبس", "طحينه", "صويا", "كاتشب", "مايونيز", "مستردة", "مسطرده", "بسكويت", "كنافه", "جوز الهند", "زبيب", "مكسرات", "لوز", "فستق", "جوز", "بندق", "صنوبر", "سمسم", "تمر", "جيلاتين", "حليب مكثف", "حليب بودره", "كريم شانتيه", "ورق عنب", "ماء ورد", "ماء زهر", "وورسترشاير", "ورشسترشاير", "صوص", "خردل", "مسترده", "شعريه", "سميد", "كاجو", "سوداني", "نوتيلا", "شيره", "شربات", "كاسترد", "لون طعام", "هريسه", "مخلل", "شوربه", "بسكوت"]],
];

export function aisleOf(name: string): Aisle {
  const n = " " + arabicNormalize(name).split(/\s+/).map(stripAl).join(" ") + " ";
  // Longest phrase wins so "فلفل اسود" (spice) beats "فلفل اخضر" heuristics.
  let best: { aisle: Aisle; len: number } | null = null;
  for (const [aisle, words] of AISLE_WORDS) {
    for (const w of words) {
      if (n.includes(" " + w + " ") || n.includes(" " + w)) {
        if (!best || w.length > best.len) best = { aisle, len: w.length };
      }
    }
  }
  return best?.aisle ?? "أخرى";
}

// ---------- Pantry matching ----------

/** Things almost every kitchen has; never counted as "missing". */
export const DEFAULT_STAPLES = ["ملح", "فلفل أسود", "ماء", "زيت", "سكر"];

/** True when a pantry term covers this ingredient ("دجاج" covers "صدور دجاج"). */
export function pantryCovers(term: string, ing: ParsedIngredient): boolean {
  const t = ingredientKey(term);
  if (!t) return false;
  const k = " " + ing.key + " ";
  return k.includes(" " + t + " ") || k.includes(" " + t) || ing.key === t;
}

export interface PantryMatch {
  have: ParsedIngredient[];
  missing: ParsedIngredient[];
  /** Pantry terms that matched at least one ingredient. */
  usedTerms: string[];
}

export function matchPantry(lines: string[], pantry: string[], staples: string[] = DEFAULT_STAPLES): PantryMatch {
  const have: ParsedIngredient[] = [];
  const missing: ParsedIngredient[] = [];
  const used = new Set<string>();
  for (const line of lines) {
    const ing = parseIngredient(line);
    if (!ing.key) continue;
    const term = pantry.find((p) => pantryCovers(p, ing));
    if (term) {
      used.add(term);
      have.push(ing);
    } else if (staples.some((s) => pantryCovers(s, ing)) || ing.optional) {
      have.push(ing);
    } else missing.push(ing);
  }
  return { have, missing, usedTerms: [...used] };
}

// ---------- Shopping consolidation ----------

export interface ShoppingSource {
  recipeId: string;
  title: string;
}

export interface ShoppingEntry {
  id: string;
  text: string; // already scaled ingredient line, or free text
  recipeId: string | null;
  title: string | null;
  checked: boolean;
  addedAt: number;
}

export interface ShoppingRow {
  key: string;
  name: string;
  amount: string | null; // "3 كوب + 2 ملعقة كبيرة"
  aisle: Aisle;
  entries: ShoppingEntry[];
  sources: ShoppingSource[];
  checked: boolean;
}


/** Merge entries that name the same thing; sum amounts that share a unit. */
export function consolidate(entries: ShoppingEntry[]): ShoppingRow[] {
  const rows = new Map<string, { row: ShoppingRow; sums: Map<string, number>; loose: number }>();
  for (const e of entries) {
    const p = parseIngredient(e.text);
    const key = p.key || arabicNormalize(e.text);
    let slot = rows.get(key);
    if (!slot) {
      slot = {
        row: { key, name: p.name, amount: null, aisle: aisleOf(p.name), entries: [], sources: [], checked: true },
        sums: new Map(),
        loose: 0,
      };
      rows.set(key, slot);
    }
    slot.row.entries.push(e);
    if (!e.checked) slot.row.checked = false;
    if (e.recipeId && !slot.row.sources.some((s) => s.recipeId === e.recipeId)) {
      slot.row.sources.push({ recipeId: e.recipeId, title: e.title || "" });
    }
    if (p.qty != null) {
      const u = p.unit || "";
      slot.sums.set(u, (slot.sums.get(u) || 0) + p.qty);
    } else slot.loose++;
  }
  const out: ShoppingRow[] = [];
  for (const { row, sums } of rows.values()) {
    const parts = [...sums.entries()].map(([u, q]) => (u ? `${fmt(q)} ${u}` : fmt(q)));
    row.amount = parts.length ? parts.join(" + ") : null;
    out.push(row);
  }
  return out.sort(
    (a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name, "ar")
  );
}

/** Parse a servings string like "4", "4-6", "6 حصص" → first number, else null. */
export function servingsNumber(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = toLatin(String(s)).match(/\d+/);
  const n = m ? parseInt(m[0], 10) : NaN;
  return Number.isFinite(n) && n > 0 && n < 100 ? n : null;
}

/**
 * One current batch per recipe: replace that recipe's earlier lines with the
 * new ones (deduped), keeping the tick on lines that didn't change. Free-text
 * items (recipeId null) are always appended.
 */
export function replaceRecipeBatch(
  cur: ShoppingEntry[],
  recipeId: string | null,
  title: string | null,
  lines: string[],
  makeId: () => string,
  now = Date.now()
): { list: ShoppingEntry[]; added: ShoppingEntry[] } {
  const prior = new Map(cur.filter((e) => recipeId && e.recipeId === recipeId).map((e) => [e.text, e.checked]));
  const added = [...new Set(lines)].map((text) => ({
    id: makeId(), text, recipeId, title, checked: prior.get(text) ?? false, addedAt: now,
  }));
  return { list: [...cur.filter((e) => !recipeId || e.recipeId !== recipeId), ...added], added };
}
