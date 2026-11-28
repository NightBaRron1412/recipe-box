// Pure helpers for cooking mode: find timers and temperatures inside a step,
// and which ingredients a step uses. Heuristic but conservative — unit-tested.

import { arabicNormalize } from "./arabic";
import { parseIngredient } from "./ingredients";
import { toLatin } from "./scale";

export interface StepTimer {
  label: string; // the phrase as written, e.g. "30 دقيقة"
  seconds: number;
}


const NUM = "(\\d+(?:\\.\\d+)?)(?:\\s*(?:-|–|إلى|الى|او|أو)\\s*(\\d+(?:\\.\\d+)?))?";
const NUMERIC_TIME = new RegExp(
  `${NUM}\\s*(ساعات|ساعة|ساعه|دقائق|دقيقة|دقيقه|دقايق|ثواني|ثوان|ثانية|ثانيه|د)(?![\\p{L}])`,
  "gu"
);
// Written durations without digits.
const WORD_TIME: [RegExp, number][] = [
  [/(?:ساعة|ساعه)\s+(?:و|إلا\s+)?نصف|ساعة ونص/gu, 90 * 60],
  [/نصف\s+(?:ساعة|ساعه)|نص\s+ساعة/gu, 30 * 60],
  [/ربع\s+(?:ساعة|ساعه)/gu, 15 * 60],
  [/ساعتين|ساعتان/gu, 120 * 60],
  [/دقيقتين|دقيقتان/gu, 2 * 60],
];

/** Every duration mentioned in a step, in reading order, de-duplicated. */
export function findTimers(step: string): StepTimer[] {
  const s = toLatin(step || "");
  const found: { at: number; t: StepTimer }[] = [];
  for (const m of s.matchAll(NUMERIC_TIME)) {
    const lo = parseFloat(m[1]);
    const hi = m[2] ? parseFloat(m[2]) : lo;
    const unit = m[3];
    const mult = /^س/.test(unit) ? 3600 : /^ث/.test(unit) ? 1 : 60;
    // Ranges: start with the shorter bound; you can always add time.
    const seconds = Math.round(Math.min(lo, hi) * mult);
    if (seconds > 0 && seconds <= 48 * 3600) found.push({ at: m.index ?? 0, t: { label: m[0].trim(), seconds } });
  }
  for (const [re, seconds] of WORD_TIME) {
    for (const m of s.matchAll(re)) {
      const at = m.index ?? 0;
      // Skip if a numeric match already covers this spot.
      if (found.some((f) => Math.abs(f.at - at) < 4)) continue;
      found.push({ at, t: { label: m[0].trim(), seconds } });
    }
  }
  found.sort((a, b) => a.at - b.at);
  const seen = new Set<string>();
  return found
    .map((f) => f.t)
    .filter((t) => (seen.has(t.label) ? false : (seen.add(t.label), true)));
}

export interface StepTemp {
  label: string;
  celsius: number;
  fahrenheit: number;
}

const TEMP = /(\d{2,3})\s*(?:°\s*[cCم]?|درجة|درجه|درجات)(?:\s*(?:مئوية|مئويه|سيليزية))?/gu;

export function findTemperatures(step: string): StepTemp[] {
  const out: StepTemp[] = [];
  for (const m of toLatin(step || "").matchAll(TEMP)) {
    const c = parseInt(m[1], 10);
    if (c < 40 || c > 300) continue; // not an oven/fry temperature
    out.push({ label: m[0].trim(), celsius: c, fahrenheit: Math.round((c * 9) / 5 + 32) });
  }
  return out;
}

const WEAK = new Set(["حبه", "كبيره", "صغيره", "متوسطه", "مفروم", "مقطع", "طازج", "ناعم", "سائل", "سائله", "بودره", "خام", "اسود", "ابيض", "احمر", "اخضر"]);

function stemTokens(text: string): string[] {
  return arabicNormalize(text)
    .replace(/[()،,.:؛\-–]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^(?:و|ف|ب|ل|ك)?ال/, "").replace(/^و(?=\S{3,})/, ""))
    .filter((w) => w.length >= 3 && !WEAK.has(w));
}

/**
 * Indices of ingredients that a step mentions by name. Matches on the
 * ingredient's main noun (first meaningful word), tolerant of the Arabic
 * article and attached conjunctions ("والبصل" → بصل).
 */
export function ingredientsForStep(step: string, ingredients: string[]): number[] {
  const stepWords = new Set(stemTokens(step));
  const hits: number[] = [];
  ingredients.forEach((line, i) => {
    const name = parseIngredient(line).name;
    const words = stemTokens(name);
    if (!words.length) return;
    // The head noun must appear; for compound names ("معجون طماطم") the head
    // alone is enough because steps abbreviate.
    if (stepWords.has(words[0]) || (words[1] && stepWords.has(words[1]))) {
      hits.push(i);
    }
  });
  return hits;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
