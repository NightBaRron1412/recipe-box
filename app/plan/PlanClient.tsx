"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "../Icon";
import { toast } from "../Toast";
import { Empty, RecipeRow, Sheet } from "../ui";
import { dayLabel, nextDays } from "../PlanSheet";
import {
  addToPlan, addToShopping, dayKey, readShopping, removeFromPlan, SLOT_LABEL, SLOTS, update, useHydrated, useStore,
  type PlanItem, type Slot,
} from "@/lib/store";
import { servingsNumber } from "@/lib/ingredients";
import { scaleIngredient } from "@/lib/scale";
import { searchScore } from "@/lib/search";
import { ING, MEALS, SERVINGS, titleOf, type RecipeLite } from "@/lib/recipe-meta";

const dateFmt = new Intl.DateTimeFormat("ar-u-nu-latn", { day: "numeric", month: "short" });

export default function PlanClient({ recipes }: { recipes: RecipeLite[] }) {
  const hydrated = useHydrated();
  const [plan, setPlan] = useStore("plan");
  const [offset, setOffset] = useState(0);
  const [picker, setPicker] = useState<string | null>(null); // day key
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  const start = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + offset * 7);
    return d;
  }, [offset]);
  const days = hydrated ? nextDays(7, start) : [];
  const keys = days.map(dayKey);
  const today = hydrated ? dayKey(new Date()) : "";

  const items = keys.flatMap((k) => (plan[k] || []).filter((p) => byId.has(p.recipeId)).map((p) => ({ k, p })));
  const prevKeys = hydrated ? nextDays(7, new Date(start.getTime() - 7 * 86400000)).map(dayKey) : [];
  const prevCount = prevKeys.reduce((n, k) => n + (plan[k]?.length || 0), 0);

  const shopWeek = () => {
    const before = readShopping();
    // A recipe planned twice is bought for twice: sum its factors, then add once.
    const factors = new Map<string, number>();
    for (const { p } of items) {
      const r = byId.get(p.recipeId)!;
      const base = servingsNumber(r.servings);
      factors.set(r.id, (factors.get(r.id) || 0) + (base && p.servings ? p.servings / base : 1));
    }
    let count = 0;
    for (const [id, factor] of factors) {
      const r = byId.get(id)!;
      count += addToShopping(r.id, titleOf(r), (r.ingredients || []).map((l) => scaleIngredient(l, factor))).length;
    }
    toast(`أضيف ${ING(count)} من ${MEALS(items.length)}`, "success", {
      label: "تراجع",
      run: () => update("shopping", () => before),
    });
  };

  const copyLastWeek = () => {
    const before = plan;
    prevKeys.forEach((pk, i) => {
      for (const p of plan[pk] || []) addToPlan(keys[i], p.recipeId, p.slot, p.servings);
    });
    toast("نُسخت وجبات الأسبوع الماضي", "success", { label: "تراجع", run: () => setPlan(before) });
  };

  const remove = (k: string, p: PlanItem) => {
    removeFromPlan(k, p.id);
    toast(`أزيلت «${titleOf(byId.get(p.recipeId)!)}»`, "info", {
      label: "تراجع",
      run: () => update("plan", (cur) => ({ ...cur, [k]: [...(cur[k] || []), p] })),
    });
  };

  const rangeLabel = days.length ? `${dateFmt.format(days[0])} – ${dateFmt.format(days[6])}` : " ";

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="page-kicker">{offset === 0 ? "الأيام السبعة القادمة" : rangeLabel}</p>
          <h1 className="page-title">خطة الأسبوع</h1>
        </div>
        <div className="week-nav">
          <button className="icon-btn" onClick={() => setOffset((o) => o - 1)} aria-label="الأسبوع السابق">
            <Icon name="chevronRight" size={22} />
          </button>
          {offset !== 0 && (
            <button className="btn btn-ghost btn-sm" onClick={() => setOffset(0)}>
              اليوم
            </button>
          )}
          <button className="icon-btn" onClick={() => setOffset((o) => o + 1)} aria-label="الأسبوع التالي">
            <Icon name="chevronLeft" size={22} />
          </button>
        </div>
      </header>

      {hydrated && (
        <div className="plan-summary">
          <span className="num">
            {items.length ? `${MEALS(items.length)} في الخطة` : "لا وجبات مخططة بعد"}
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {items.length === 0 && prevCount > 0 && (
              <button className="btn btn-secondary btn-sm" onClick={copyLastWeek}>
                <Icon name="copy" size={16} /> كرّر الأسبوع الماضي
              </button>
            )}
            {items.length > 0 && (
              <button className="btn btn-dark btn-sm" onClick={shopWeek}>
                <Icon name="basket" size={16} /> أضف مكونات الأسبوع للتسوق
              </button>
            )}
          </div>
        </div>
      )}

      <div className="days">
        {days.map((d, i) => {
          const k = keys[i];
          const list = (plan[k] || []).filter((p) => byId.has(p.recipeId));
          const sorted = [...list].sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
          return (
            <section key={k} className={`day ${k === today ? "today" : ""}`} aria-label={`${dayLabel(d)} ${dateFmt.format(d)}`}>
              <div className="day-head">
                <div>
                  <span className="day-name">{dayLabel(d)}</span>{" "}
                  <span className="day-date num">{dateFmt.format(d)}</span>
                </div>
                <button className="icon-btn sm" onClick={() => setPicker(k)} aria-label={`أضف وجبة ليوم ${dayLabel(d)}`}>
                  <Icon name="plus" size={20} />
                </button>
              </div>
              {sorted.length === 0 ? (
                <button className="day-empty" onClick={() => setPicker(k)}>
                  لا شيء بعد
                </button>
              ) : (
                sorted.map((p) => {
                  const r = byId.get(p.recipeId)!;
                  return (
                    <RecipeRow
                      key={p.id}
                      r={r}
                      sub={
                        <>
                          <span className="slot-label">{SLOT_LABEL[p.slot]}</span>
                          {p.servings ? ` · ${SERVINGS(p.servings)}` : ""}
                        </>
                      }
                      trailing={
                        <button className="icon-btn sm" onClick={() => remove(k, p)} aria-label={`إزالة ${titleOf(r)}`}>
                          <Icon name="x" size={18} />
                        </button>
                      }
                    />
                  );
                })
              )}
            </section>
          );
        })}
      </div>

      {hydrated && recipes.length === 0 && (
        <Empty icon="calendar" title="لا وصفات لتخطيطها">
          <Link href="/new" className="btn btn-primary">
            أضف وصفة
          </Link>
        </Empty>
      )}

      <Picker
        open={picker !== null}
        dayTitle={picker ? dayLabel(days[keys.indexOf(picker)] || new Date()) : ""}
        recipes={recipes}
        onClose={() => setPicker(null)}
        onPick={(r, slot) => {
          if (!picker) return;
          addToPlan(picker, r.id, slot, servingsNumber(r.servings));
          toast(`أضيفت «${titleOf(r)}»`, "success");
          setPicker(null);
        }}
      />
    </div>
  );
}

function Picker({
  open, dayTitle, recipes, onClose, onPick,
}: {
  open: boolean; dayTitle: string; recipes: RecipeLite[]; onClose: () => void; onPick: (r: RecipeLite, slot: Slot) => void;
}) {
  const [q, setQ] = useState("");
  const [slot, setSlot] = useState<Slot>("lunch");
  const [history] = useStore("history");

  const list = useMemo(() => {
    const usable = recipes.filter((r) => r.status === "ok");
    if (q.trim()) {
      return usable
        .map((r) => ({ r, s: searchScore(r, q) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.r)
        .slice(0, 40);
    }
    // No query: favorites and recently cooked first, then the rest.
    const recent = new Set(history.slice(0, 30).map((h) => h.recipeId));
    return [...usable].sort((a, b) => Number(b.favorite || recent.has(b.id)) - Number(a.favorite || recent.has(a.id))).slice(0, 40);
  }, [recipes, q, history]);

  return (
    <Sheet open={open} onClose={onClose} title={`أضف وجبة — ${dayTitle}`} wide>
      <div className="seg block" role="radiogroup" aria-label="الوجبة" style={{ marginBottom: 12 }}>
        {SLOTS.map((s) => (
          <button key={s} role="radio" aria-checked={slot === s} aria-pressed={slot === s} onClick={() => setSlot(s)}>
            {SLOT_LABEL[s]}
          </button>
        ))}
      </div>
      <div className="search" style={{ marginBottom: 8 }}>
        <span className="search-icon">
          <Icon name="search" size={18} />
        </span>
        <input
          className="input"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث عن وصفة…"
          aria-label="ابحث عن وصفة"
        />
      </div>
      {list.map((r) => (
        <RecipeRow key={r.id} r={r} onClick={() => onPick(r, slot)} />
      ))}
      {list.length === 0 && <p className="muted" style={{ padding: "20px 0" }}>لا نتائج.</p>}
    </Sheet>
  );
}
