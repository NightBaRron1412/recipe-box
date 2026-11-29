"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { Photo, RecipeCard, RecipeRow } from "./ui";
import { dayKey, lastCooking, SLOT_LABEL, useHydrated, useStore } from "@/lib/store";
import { matchPantry } from "@/lib/ingredients";
import {
  dailyIndex, fitsMeal, ING, kcalPerServing, MEAL_LABEL, mealForHour, timeLabel, titleOf,
  type RecipeLite,
} from "@/lib/recipe-meta";

export default function HomeClient({ recipes }: { recipes: RecipeLite[] }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [plan] = useStore("plan");
  const [history] = useStore("history");
  const [shuffle, setShuffle] = useState(0);
  const [q, setQ] = useState("");

  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const usable = useMemo(() => recipes.filter((r) => r.status === "ok"), [recipes]);

  // Time-dependent parts only after hydration (server clock/zone differ).
  const now = hydrated ? new Date() : null;
  const meal = now ? mealForHour(now.getHours()) : "lunch";
  const today = now ? dayKey(now) : "";
  const todays = (plan[today] || []).filter((p) => byId.has(p.recipeId));
  const resume = hydrated ? lastCooking() : null;
  const resumeRecipe = resume ? byId.get(resume.id) : undefined;

  const recentlyCooked = useMemo(() => {
    const seen = new Set<string>();
    const out: RecipeLite[] = [];
    for (const h of history) {
      const r = byId.get(h.recipeId);
      if (r && !seen.has(r.id)) {
        seen.add(r.id);
        out.push(r);
      }
    }
    // Fall back to recipes marked cooked on the server.
    for (const r of usable) if (r.cooked && !seen.has(r.id)) out.push(r);
    return out.slice(0, 10);
  }, [history, byId, usable]);

  // Picks depend on the local date, so they're made only in the browser —
  // the server's UTC day can differ from the user's (hydration mismatch).
  const feature = useMemo(() => {
    if (!hydrated) return null;
    const cookedLately = new Set(history.filter((h) => Date.now() - h.at < 4 * 86400000).map((h) => h.recipeId));
    let pool = usable.filter((r) => r.image_url && fitsMeal(r, meal) && !cookedLately.has(r.id));
    if (pool.length < 3) pool = usable.filter((r) => r.image_url);
    return pool.length ? pool[(dailyIndex(pool.length) + shuffle) % pool.length] : null;
  }, [hydrated, usable, meal, history, shuffle]);

  const quick = useMemo(() => {
    if (!hydrated) return [];
    const list = usable.filter((r) => r.time_minutes && r.time_minutes <= 30 && r.id !== feature?.id);
    const start = dailyIndex(list.length, 1);
    return [...list.slice(start), ...list.slice(0, start)].slice(0, 10);
  }, [hydrated, usable, feature]);

  const recent = useMemo(() => usable.slice(0, 10), [usable]);

  const greeting = now ? (now.getHours() < 12 && now.getHours() >= 4 ? "صباح الخير" : "مساء الخير") : " ";
  const dateLabel = now
    ? new Intl.DateTimeFormat("ar-u-nu-latn", { weekday: "long", day: "numeric", month: "long" }).format(now)
    : " ";

  return (
    <div className="page">
      <header className="home-head">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <p className="greet" suppressHydrationWarning>
              {greeting} · {dateLabel}
            </p>
            <h1 className="home-q">ماذا نطبخ اليوم؟</h1>
          </div>
          <Link href="/settings" className="icon-btn settings-link" aria-label="الإعدادات">
            <Icon name="settings" size={22} />
          </Link>
        </div>
        <form
          className="search home-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(q.trim() ? `/recipes?q=${encodeURIComponent(q.trim())}` : "/recipes");
          }}
        >
          <span className="search-icon">
            <Icon name="search" size={19} />
          </span>
          <input
            className="input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`ابحث في ${recipes.length} وصفة…`}
            aria-label="ابحث في الوصفات"
            enterKeyHint="search"
          />
        </form>
      </header>

      {resume && resumeRecipe && (
        <Link href={`/recipe/${resume.id}/cook`} className="resume">
          <div className="rrow-img">
            <Photo src={resumeRecipe.image_url} alt="" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="resume-title">تابع الطبخ: {titleOf(resumeRecipe)}</div>
            <div className="resume-sub">الخطوة {resume.progress.step + 1}</div>
          </div>
          <Icon name="chevronLeft" size={22} />
        </Link>
      )}

      {todays.length > 0 && (
        <section className="section" aria-labelledby="today-h">
          <div className="section-head">
            <h2 className="section-title" id="today-h">
              خطة اليوم
            </h2>
            <Link href="/plan" className="section-link">
              الأسبوع
            </Link>
          </div>
          <div className="today-list">
            {todays.map((p) => {
              const r = byId.get(p.recipeId)!;
              return (
                <RecipeRow
                  key={p.id}
                  r={r}
                  sub={
                    <>
                      <span className="slot-label">{SLOT_LABEL[p.slot]}</span>
                      {r.time_minutes ? ` · ${timeLabel(r.time_minutes)}` : ""}
                    </>
                  }
                  trailing={
                    <Link href={`/recipe/${r.id}/cook`} className="btn btn-secondary btn-sm">
                      اطبخ
                    </Link>
                  }
                />
              );
            })}
          </div>
        </section>
      )}

      {feature ? (
        <article className="feature" aria-labelledby="feature-title">
          <Link href={`/recipe/${feature.id}`} className="feature-media" tabIndex={-1} aria-hidden>
            <Photo src={feature.image_url} alt="" priority />
          </Link>
          <div className="feature-body">
            <p className="feature-kicker" suppressHydrationWarning>
              اقتراح {MEAL_LABEL[meal]}
            </p>
            <h2 className="feature-title" id="feature-title">
              <Link href={`/recipe/${feature.id}`}>{titleOf(feature)}</Link>
            </h2>
            <div className="feature-facts num">
              {feature.time_minutes ? (
                <span>
                  <Icon name="clock" size={16} /> {timeLabel(feature.time_minutes)}
                </span>
              ) : null}
              {kcalPerServing(feature) ? (
                <span>
                  <Icon name="flame" size={16} /> {kcalPerServing(feature)} سعرة/حصة
                </span>
              ) : null}
              {feature.ingredients?.length ? (
                <span>
                  <Icon name="basket" size={16} /> {ING(feature.ingredients.length)}
                </span>
              ) : null}
            </div>
            <div className="feature-actions">
              <Link href={`/recipe/${feature.id}`} className="btn btn-primary">
                افتح الوصفة
              </Link>
              <button className="btn btn-ghost" onClick={() => setShuffle((s) => s + 1)}>
                <Icon name="refresh" size={17} /> اقتراح آخر
              </button>
            </div>
          </div>
        </article>
      ) : !hydrated && usable.length > 0 ? (
        <div className="feature skeleton" style={{ minHeight: 340 }} aria-hidden />
      ) : (
        recipes.length === 0 && (
          <div className="empty">
            <Icon name="book" size={40} />
            <h2>كتابك فارغ</h2>
            <p>أضف أول وصفة برابط من انستغرام أو فيسبوك، أو بصورة، أو اكتبها بنفسك.</p>
            <Link href="/new" className="btn btn-primary">
              أضف وصفة
            </Link>
          </div>
        )
      )}

      {usable.length > 0 && <PantryFinder recipes={usable} />}

      {quick.length > 0 && <Rail title="سريعة — نصف ساعة أو أقل" href="/recipes?time=30" items={quick} />}
      {recentlyCooked.length > 0 && <Rail title="اطبخها مرة أخرى" href="/recipes?cooked=1" items={recentlyCooked} />}
      {recent.length > 0 && <Rail title="أضيفت مؤخرًا" href="/recipes" items={recent} />}
    </div>
  );
}

function Rail({ title, href, items }: { title: string; href: string; items: RecipeLite[] }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">{title}</h2>
        <Link href={href} className="section-link">
          عرض الكل
        </Link>
      </div>
      <div className="rail">
        {items.map((r) => (
          <RecipeCard key={r.id} r={r} />
        ))}
      </div>
    </section>
  );
}

function PantryFinder({ recipes }: { recipes: RecipeLite[] }) {
  const [pantry, setPantry] = useStore("pantry");
  const [staples] = useStore("staples");
  const [draft, setDraft] = useState("");
  const [showAll, setShowAll] = useState(false);

  const add = (raw: string) => {
    const terms = raw.split(/[،,\n]+/).map((s) => s.trim()).filter(Boolean);
    if (!terms.length) return;
    setPantry((cur) => [...cur, ...terms.filter((t) => !cur.includes(t))]);
    setDraft("");
  };

  const results = useMemo(() => {
    if (!pantry.length) return [];
    return recipes
      .map((r) => ({ r, m: matchPantry(r.ingredients || [], pantry, staples) }))
      .filter((x) => x.m.usedTerms.length > 0)
      .sort(
        (a, b) =>
          a.m.missing.length - b.m.missing.length ||
          b.m.usedTerms.length - a.m.usedTerms.length ||
          (a.r.time_minutes ?? 999) - (b.r.time_minutes ?? 999)
      );
  }, [recipes, pantry, staples]);

  const visible = showAll ? results.slice(0, 30) : results.slice(0, 5);

  return (
    <section className="section pantry-box" aria-labelledby="pantry-h">
      <h2 className="section-title" id="pantry-h">
        ماذا عندك في المطبخ؟
      </h2>
      <p className="muted" style={{ fontSize: "var(--t-sm)" }}>
        اكتب ما لديك وسأرتب الوصفات حسب ما ينقصك.
      </p>
      <form
        className="pantry-input"
        onSubmit={(e) => {
          e.preventDefault();
          add(draft);
        }}
      >
        <input
          className="input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="دجاج، بطاطس، طماطم…"
          aria-label="أضف مكونات متوفرة"
          enterKeyHint="done"
        />
        <button className="btn btn-dark" type="submit" disabled={!draft.trim()}>
          أضف
        </button>
      </form>
      {pantry.length > 0 && (
        <div className="chips wrap" style={{ marginTop: 12 }}>
          {pantry.map((t) => (
            <button
              key={t}
              className="chip have"
              onClick={() => setPantry((cur) => cur.filter((x) => x !== t))}
              aria-label={`إزالة ${t}`}
            >
              {t}
              <span className="x">
                <Icon name="x" size={14} />
              </span>
            </button>
          ))}
          <button className="chip" onClick={() => setPantry([])}>
            مسح الكل
          </button>
        </div>
      )}
      {pantry.length > 0 && (
        <div className="pantry-results">
          {results.length === 0 ? (
            <p className="muted">لا توجد وصفة تستخدم هذه المكونات بعد.</p>
          ) : (
            <>
              {visible.map(({ r, m }) => (
                <RecipeRow
                  key={r.id}
                  r={r}
                  sub={
                    m.missing.length === 0 ? (
                      <span style={{ color: "var(--herb)", fontWeight: 600 }}>عندك كل المكونات</span>
                    ) : (
                      <span className="miss-line">
                        ينقصك {m.missing.length}: <b>{m.missing.slice(0, 3).map((x) => x.name).join("، ")}</b>
                        {m.missing.length > 3 ? "…" : ""}
                      </span>
                    )
                  }
                />
              ))}
              {results.length > 5 && (
                <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => setShowAll((s) => !s)}>
                  {showAll ? "عرض أقل" : `عرض ${Math.min(results.length, 30) - 5} أخرى`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
