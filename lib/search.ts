// Forgiving client-side recipe search. Every query word must match somewhere;
// title hits outrank tag/author hits, which outrank ingredient hits.

import { arabicNormalize } from "./arabic";

export interface Searchable {
  title: string | null;
  tags: string[] | null;
  ingredients: string[] | null;
  author: string | null;
}

function words(s: string): string[] {
  return arabicNormalize(s)
    .replace(/[()،,.:؛\-–#]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 ? w.replace(/^(?:و|ب|ف|ل|ك)?ال/, "") : w));
}

// Words of the record are prefixes-matched so "شوكو" finds "شوكولاته".
function fieldHit(fieldWords: string[], q: string): boolean {
  return fieldWords.some((w) => w.startsWith(q) || (q.length >= 4 && w.includes(q)));
}

const cache = new WeakMap<object, { t: string[]; m: string[]; i: string[] }>();

function index(r: Searchable) {
  let x = cache.get(r);
  if (!x) {
    x = {
      t: words(r.title || ""),
      m: words([...(r.tags || []), r.author || ""].join(" ")),
      i: words((r.ingredients || []).join(" ")),
    };
    cache.set(r, x);
  }
  return x;
}

/** 0 = no match. Higher is better. */
export function searchScore(r: Searchable, query: string): number {
  const qs = words(query);
  if (!qs.length) return 1;
  const ix = index(r);
  let score = 0;
  for (const q of qs) {
    if (fieldHit(ix.t, q)) score += 10;
    else if (fieldHit(ix.m, q)) score += 4;
    else if (fieldHit(ix.i, q)) score += 2;
    else return 0;
  }
  return score;
}
