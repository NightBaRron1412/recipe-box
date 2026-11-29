"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Recipe } from "@/lib/types";
import { Icon } from "@/app/Icon";
import { toast } from "@/app/Toast";
import { Sheet } from "@/app/ui";
import { IngredientText, StepText } from "../parts";
import { scaleIngredient, scaleInstruction } from "@/lib/scale";
import { ingredientsForStep } from "@/lib/cook";
import { getCookProgress, logCooked, ownerFetch, setCookProgress, useIsOwner } from "@/lib/store";
import { titleOf } from "@/lib/recipe-meta";

type WakeLockSentinelLike = { release: () => Promise<void> };

/** Keep the screen on while cooking; re-acquire after the tab comes back. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinelLike | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } };
    const get = () => nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    void get();
    const onVis = () => document.visibilityState === "visible" && void get();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => {});
    };
  }, []);
}

export default function CookMode({ recipe, initialFactor }: { recipe: Recipe; initialFactor: number | null }) {
  const router = useRouter();
  const owner = useIsOwner();
  const steps = useMemo(() => recipe.steps || [], [recipe.steps]);
  const ingredients = useMemo(() => recipe.ingredients || [], [recipe.ingredients]);
  const title = titleOf(recipe);
  // 0 = prep (gather ingredients), 1..n = steps, n+1 = done
  const [pos, setPos] = useState(0);
  const [factor, setFactor] = useState(initialFactor ?? 1);
  const [have, setHave] = useState<Set<number>>(new Set());
  const [allOpen, setAllOpen] = useState(false);
  const [rating, setRating] = useState<number | null>(recipe.rating);
  const restored = useRef(false);
  const logged = useRef(false);
  const last = steps.length + 1;

  useWakeLock();

  // Resume where you left off (same device).
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const p = getCookProgress(recipe.id);
    if (p && p.step > 0 && p.step < last) {
      setPos(p.step);
      if (!initialFactor) setFactor(p.factor);
      toast(`تابعنا من الخطوة ${p.step}`, "info", {
        label: "من البداية",
        run: () => setPos(0),
      });
    }
  }, [recipe.id, last, initialFactor]);

  useEffect(() => {
    if (!restored.current) return;
    if (pos >= last) setCookProgress(recipe.id, null);
    // Only real steps count as "in progress" — peeking at the prep list doesn't.
    else if (pos > 0) setCookProgress(recipe.id, { step: pos, factor, at: Date.now() });
  }, [pos, factor, recipe.id, last]);

  // Finishing logs the meal once.
  useEffect(() => {
    if (pos !== last || logged.current) return;
    logged.current = true;
    logCooked(recipe.id);
    if (owner && !recipe.cooked) {
      void ownerFetch(`/api/recipes/${recipe.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cooked: true }),
      }).catch(() => {});
    }
  }, [pos, last, owner, recipe.id, recipe.cooked]);

  const go = useCallback((d: number) => setPos((p) => Math.min(last, Math.max(0, p + d))), [last]);

  // Keyboard: RTL reading order — left arrow moves forward.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,dialog")) return;
      if (e.key === "ArrowLeft" || e.key === " " || e.key === "PageDown") {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowRight" || e.key === "PageUp") {
        e.preventDefault();
        go(-1);
      } else if (e.key === "Escape") router.push(`/recipe/${recipe.id}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, router, recipe.id]);

  // Swipe like turning an Arabic book page: drag right to go forward.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    touch.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? 1 : -1);
  };

  const stepIdx = pos - 1;
  const stepIngredients = useMemo(
    () => (stepIdx >= 0 && stepIdx < steps.length ? ingredientsForStep(steps[stepIdx], ingredients) : []),
    [stepIdx, steps, ingredients]
  );

  const toggleHave = (i: number) =>
    setHave((cur) => {
      const n = new Set(cur);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  const ingredientCheck = (i: number) => (
    <li key={i}>
      <button className="check" role="checkbox" aria-checked={have.has(i)} onClick={() => toggleHave(i)}>
        <span className="check-box">
          <Icon name="check" size={14} />
        </span>
        <span className="check-text">
          <IngredientText line={scaleIngredient(ingredients[i], factor)} />
        </span>
      </button>
    </li>
  );

  const rate = (n: number) => {
    const next = rating === n ? null : n;
    setRating(next);
    void ownerFetch(`/api/recipes/${recipe.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rating: next }),
    }).catch(() => toast("تعذّر حفظ التقييم", "error"));
  };

  return (
    <div className="cook" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
      <div className="cook-top">
        <Link href={`/recipe/${recipe.id}`} className="icon-btn" aria-label="إنهاء وضع الطبخ">
          <Icon name="x" size={24} />
        </Link>
        <div className="cook-title">{title}</div>
        {ingredients.length > 0 && (
          <button className="btn btn-ghost btn-sm" onClick={() => setAllOpen(true)}>
            <Icon name="basket" size={18} /> كل المكونات
          </button>
        )}
      </div>

      <div className="cook-progress" aria-hidden>
        {steps.map((_, i) => (
          <span key={i} className={i < pos ? "done" : ""} />
        ))}
      </div>

      <div className="cook-body" aria-live="polite">
        {pos === 0 && (
          <>
            <div>
              <p className="cook-step-n">قبل أن تبدأ</p>
              <h1 className="cook-step" style={{ fontFamily: "var(--font-display), sans-serif", fontWeight: 600 }}>
                جهّز المكونات
              </h1>
              <p className="muted" style={{ marginTop: 8 }}>
                {ingredients.length} مكوّن · {steps.length} خطوة
                {factor !== 1 ? ` · الكميات × ${Math.round(factor * 100) / 100}` : ""}
              </p>
            </div>
            <div className="cook-aside">
              <h3>علّم ما جهّزته</h3>
              <ul className="checklist">{ingredients.map((_, i) => ingredientCheck(i))}</ul>
            </div>
          </>
        )}

        {stepIdx >= 0 && stepIdx < steps.length && (
          <>
            <div>
              <p className="cook-step-n num">
                الخطوة {pos} من {steps.length}
              </p>
              <p className="cook-step">
                <StepText text={scaleInstruction(steps[stepIdx], factor)} recipeId={recipe.id} />
              </p>
            </div>
            {stepIngredients.length > 0 && (
              <div className="cook-aside">
                <h3>في هذه الخطوة</h3>
                <ul className="checklist">{stepIngredients.map((i) => ingredientCheck(i))}</ul>
              </div>
            )}
          </>
        )}

        {pos === last && (
          <div className="cook-done" style={{ gridColumn: "1 / -1" }}>
            <Icon name="hat" size={48} />
            <h2>بالهناء والشفاء</h2>
            <p className="muted">سُجّلت «{title}» في وجبات اليوم</p>
            {owner && (
              <div className="stars" role="radiogroup" aria-label="كيف كانت؟">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    className={`star ${n <= (rating || 0) ? "on" : ""}`}
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} من 5`}
                    onClick={() => rate(n)}
                  >
                    <Icon name={n <= (rating || 0) ? "starFilled" : "star"} size={28} />
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <Link href={`/recipe/${recipe.id}`} className="btn btn-primary">
                العودة للوصفة
              </Link>
              <Link href="/" className="btn btn-secondary">
                الرئيسية
              </Link>
            </div>
          </div>
        )}
      </div>

      {pos < last && (
        <div className="cook-nav">
          <button className="btn btn-secondary" onClick={() => go(-1)} disabled={pos === 0} aria-label="الخطوة السابقة">
            <Icon name="chevronRight" size={22} /> السابق
          </button>
          <button className="btn btn-dark" onClick={() => go(1)}>
            {pos === 0 ? "ابدأ" : pos === steps.length ? "انتهيت" : "التالي"} <Icon name="chevronLeft" size={22} />
          </button>
        </div>
      )}

      <Sheet open={allOpen} onClose={() => setAllOpen(false)} title="كل المكونات">
        <ul className="checklist">{ingredients.map((_, i) => ingredientCheck(i))}</ul>
      </Sheet>
    </div>
  );
}
