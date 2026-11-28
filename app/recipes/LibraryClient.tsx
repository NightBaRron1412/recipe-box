"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Icon } from "../Icon";
import { Empty, RecipeCard, Sheet } from "../ui";
import { searchScore } from "@/lib/search";
import { kcalPerServing, type RecipeLite } from "@/lib/recipe-meta";

type Sort = "relevance" | "newest" | "fastest" | "lightest" | "rating" | "az";
const SORT_LABEL: Record<Sort, string> = {
  relevance: "الأنسب",
  newest: "الأحدث",
  fastest: "الأسرع",
  lightest: "الأقل سعرات",
  rating: "الأعلى تقييمًا",
  az: "أبجديًا",
};
const TIMES = [15, 30, 60];
const KCALS = [400, 600, 800];

interface Filters {
  q: string;
  tags: string[];
  time: number | null;
  kcal: number | null;
  fav: boolean;
  cooked: boolean;
  review: boolean;
  sort: Sort;
}

function fromParams(p: URLSearchParams): Filters {
  const n = (k: string) => (p.get(k) ? Number(p.get(k)) || null : null);
  return {
    q: p.get("q") || "",
    tags: (p.get("tag") || "").split(",").filter(Boolean),
    time: n("time"),
    kcal: n("kcal"),
    fav: p.get("fav") === "1",
    cooked: p.get("cooked") === "1",
    review: p.get("review") === "1",
    sort: (p.get("sort") as Sort) || "relevance",
  };
}

function toParams(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.tags.length) p.set("tag", f.tags.join(","));
  if (f.time) p.set("time", String(f.time));
  if (f.kcal) p.set("kcal", String(f.kcal));
  if (f.fav) p.set("fav", "1");
  if (f.cooked) p.set("cooked", "1");
  if (f.review) p.set("review", "1");
  if (f.sort !== "relevance") p.set("sort", f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}

const EMPTY: Omit<Filters, "q" | "sort"> = { tags: [], time: null, kcal: null, fav: false, cooked: false, review: false };

export default function LibraryClient({ recipes }: { recipes: RecipeLite[] }) {
  const params = useSearchParams();
  const [f, setF] = useState<Filters>(() => fromParams(new URLSearchParams(params.toString())));
  const [sheet, setSheet] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Mirror filters into the URL without a server round-trip.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = `/recipes${toParams(f)}`;
      if (next !== window.location.pathname + window.location.search) window.history.replaceState(null, "", next);
    }, 250);
    return () => clearTimeout(t);
  }, [f]);

  // "/" focuses search on desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of recipes) for (const t of r.tags || []) m.set(t, (m.get(t) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [recipes]);
  const reviewCount = useMemo(() => recipes.filter((r) => r.status !== "ok").length, [recipes]);

  const results = useMemo(() => {
    const scored: { r: RecipeLite; s: number }[] = [];
    for (const r of recipes) {
      if (f.fav && !r.favorite) continue;
      if (f.cooked && !r.cooked) continue;
      if (f.review && r.status === "ok") continue;
      if (f.time && !(r.time_minutes && r.time_minutes <= f.time)) continue;
      if (f.kcal) {
        const k = kcalPerServing(r);
        if (!k || k > f.kcal) continue;
      }
      if (f.tags.length && !f.tags.every((t) => (r.tags || []).includes(t))) continue;
      const s = f.q ? searchScore(r, f.q) : 1;
      if (!s) continue;
      scored.push({ r, s });
    }
    const sort = f.sort === "relevance" && !f.q ? "newest" : f.sort;
    scored.sort((a, b) => {
      switch (sort) {
        case "relevance":
          return b.s - a.s || b.r.created_at.localeCompare(a.r.created_at);
        case "fastest":
          return (a.r.time_minutes ?? 1e9) - (b.r.time_minutes ?? 1e9);
        case "lightest":
          return (kcalPerServing(a.r) ?? 1e9) - (kcalPerServing(b.r) ?? 1e9);
        case "rating":
          return (b.r.rating ?? 0) - (a.r.rating ?? 0) || b.r.created_at.localeCompare(a.r.created_at);
        case "az":
          return (a.r.title || "").localeCompare(b.r.title || "", "ar");
        default:
          return b.r.created_at.localeCompare(a.r.created_at);
      }
    });
    return scored.map((x) => x.r);
  }, [recipes, f]);

  const activeCount =
    f.tags.length + (f.time ? 1 : 0) + (f.kcal ? 1 : 0) + (f.fav ? 1 : 0) + (f.cooked ? 1 : 0) + (f.review ? 1 : 0);
  const set = (patch: Partial<Filters>) => setF((cur) => ({ ...cur, ...patch }));
  const toggleTag = (t: string) =>
    set({ tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] });
  const clear = () => setF((cur) => ({ ...cur, ...EMPTY, q: "" }));

  const quickTags = tagCounts.slice(0, 8).map(([t]) => t);
  // Keep active tags visible in the quick row even when they're rare.
  const rowTags = [...f.tags.filter((t) => !quickTags.includes(t)), ...quickTags];

  return (
    <div className="page">
      <header className="page-head" style={{ paddingBottom: 6 }}>
        <div>
          <h1 className="page-title">الوصفات</h1>
        </div>
        <Link href="/new" className="btn btn-secondary btn-sm">
          <Icon name="plus" size={17} /> إضافة
        </Link>
      </header>

      <div className="lib-bar">
        <div className="lib-bar-row">
          <div className="search" role="search">
            <span className="search-icon">
              <Icon name="search" size={19} />
            </span>
            <input
              ref={searchRef}
              className="input"
              type="search"
              value={f.q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="اسم، مكوّن، أو تصنيف…"
              aria-label="ابحث في الوصفات"
              enterKeyHint="search"
              autoComplete="off"
            />
            {f.q && (
              <button className="icon-btn sm search-clear" onClick={() => set({ q: "" })} aria-label="مسح البحث">
                <Icon name="x" size={18} />
              </button>
            )}
          </div>
          <button
            className="icon-btn filter-dot"
            data-count={activeCount || undefined}
            onClick={() => setSheet(true)}
            aria-label={`الفلاتر${activeCount ? ` (${activeCount} مفعّل)` : ""}`}
          >
            <Icon name="filter" size={22} />
          </button>
        </div>
        <div className="chips lib-filters" role="group" aria-label="فلاتر سريعة">
          <button className="chip" aria-pressed={f.fav} onClick={() => set({ fav: !f.fav })}>
            <Icon name={f.fav ? "heartFilled" : "heart"} size={15} /> المفضلة
          </button>
          <button className="chip" aria-pressed={f.time === 30} onClick={() => set({ time: f.time === 30 ? null : 30 })}>
            <Icon name="clock" size={15} /> ≤ 30 د
          </button>
          {rowTags.map((t) => (
            <button key={t} className="chip" aria-pressed={f.tags.includes(t)} onClick={() => toggleTag(t)}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="lib-count">
        <span aria-live="polite" className="num">
          {results.length === recipes.length ? `${recipes.length} وصفة` : `${results.length} من ${recipes.length}`}
        </span>
        <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="sr-only">ترتيب</span>
          <select
            className="select"
            style={{ minHeight: 36, width: "auto", padding: "4px 10px", fontSize: "var(--t-sm)" }}
            value={f.sort === "relevance" && !f.q ? "newest" : f.sort}
            onChange={(e) => set({ sort: e.target.value as Sort })}
          >
            {(Object.keys(SORT_LABEL) as Sort[])
              .filter((s) => s !== "relevance" || f.q)
              .map((s) => (
                <option key={s} value={s}>
                  {SORT_LABEL[s]}
                </option>
              ))}
          </select>
        </label>
      </div>

      {results.length === 0 ? (
        <Empty icon="search" title={recipes.length ? "لا توجد نتائج" : "لا توجد وصفات بعد"}>
          {recipes.length ? (
            <>
              <p>جرّب كلمة أقصر، أو اسم مكوّن بدل اسم الطبق.</p>
              {(activeCount > 0 || f.q) && (
                <button className="btn btn-secondary" onClick={clear}>
                  مسح البحث والفلاتر
                </button>
              )}
            </>
          ) : (
            <Link href="/new" className="btn btn-primary">
              أضف وصفة
            </Link>
          )}
        </Empty>
      ) : (
        <div className="grid">
          {results.map((r, i) => (
            <RecipeCard
              key={r.id}
              r={r}
              priority={i < 4}
              flag={r.status !== "ok" ? { text: "تحتاج مراجعة", tone: "miss" } : undefined}
            />
          ))}
        </div>
      )}

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="الفلاتر"
        footer={
          <>
            <button className="btn btn-secondary" onClick={clear} disabled={!activeCount}>
              مسح الكل
            </button>
            <button className="btn btn-primary" onClick={() => setSheet(false)}>
              عرض {results.length} وصفة
            </button>
          </>
        }
      >
        <div className="filter-group">
          <h3>وقت التحضير</h3>
          <div className="chips wrap">
            {TIMES.map((t) => (
              <button key={t} className="chip" aria-pressed={f.time === t} onClick={() => set({ time: f.time === t ? null : t })}>
                {t === 60 ? "ساعة أو أقل" : `${t} دقيقة أو أقل`}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <h3>السعرات للحصة (تقديرية)</h3>
          <div className="chips wrap">
            {KCALS.map((k) => (
              <button key={k} className="chip" aria-pressed={f.kcal === k} onClick={() => set({ kcal: f.kcal === k ? null : k })}>
                أقل من {k}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <h3>وصفاتي</h3>
          <div className="chips wrap">
            <button className="chip" aria-pressed={f.fav} onClick={() => set({ fav: !f.fav })}>
              المفضلة
            </button>
            <button className="chip" aria-pressed={f.cooked} onClick={() => set({ cooked: !f.cooked })}>
              طبختها من قبل
            </button>
            {reviewCount > 0 && (
              <button className="chip" aria-pressed={f.review} onClick={() => set({ review: !f.review })}>
                تحتاج مراجعة ({reviewCount})
              </button>
            )}
          </div>
        </div>
        <div className="filter-group">
          <h3>التصنيف</h3>
          <div className="chips wrap">
            {tagCounts.map(([t, n]) => (
              <button key={t} className="chip" aria-pressed={f.tags.includes(t)} onClick={() => toggleTag(t)}>
                {t} <span className="muted num" style={{ fontSize: 11 }}>{n}</span>
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  );
}
