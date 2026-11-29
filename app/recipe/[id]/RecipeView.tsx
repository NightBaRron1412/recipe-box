"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Nutrition, Recipe } from "@/lib/types";
import { Icon } from "@/app/Icon";
import { toast } from "@/app/Toast";
import { Photo, RecipeCard, Sheet, Stepper } from "@/app/ui";
import { PlanSheet } from "@/app/PlanSheet";
import { scaleIngredient, scaleInstruction, SCALE_OPTIONS } from "@/lib/scale";
import { servingsNumber } from "@/lib/ingredients";
import { IngredientText, StepText } from "./parts";
import { recipeSource } from "@/lib/recipe-format";
import { addToShopping, ownerFetch, readShopping, update, useIsOwner, useStore } from "@/lib/store";
import { ING, PLATFORM_LABEL, SERVINGS, timeLabel, titleOf, type RecipeLite } from "@/lib/recipe-meta";

type RetryState = "idle" | "queued" | "processing" | "success" | "review" | "failed";
interface RetryStatus {
  state: RetryState;
  title: string;
  detail: string;
  jobId: string | null;
  createdAt: string | null;
  attempts: number;
}

export default function RecipeView({ recipe, related }: { recipe: Recipe; related: RecipeLite[] }) {
  const router = useRouter();
  const owner = useIsOwner();
  const [history] = useStore("history");
  const [r, setR] = useState<Recipe>(recipe);
  const base = servingsNumber(r.servings);
  const [target, setTarget] = useState<number>(base ?? 1);
  const [factorChoice, setFactorChoice] = useState(1);
  const factor = base ? target / base : factorChoice;
  const [tab, setTab] = useState<"ing" | "steps">("ing");
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [planOpen, setPlanOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [retry, setRetry] = useState<RetryStatus | null>(null);
  const refreshedAfterRetry = useRef(false);

  useEffect(() => setR((c) => ({ ...recipe, notes: c.notes })), [recipe]);

  // Private notes load only for the owner.
  useEffect(() => {
    if (!owner) return;
    ownerFetch(`/api/recipes/${recipe.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => d && setR((c) => ({ ...c, notes: d.notes ?? "" })))
      .catch(() => {});
  }, [owner, recipe.id]);

  // Re-extraction runs server-side in the queue; its state survives refreshes and tabs.
  const canRetry = owner && r.status !== "ok" && /^https?:/.test(r.source_url || "");
  useEffect(() => {
    if (!canRetry) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const res = await ownerFetch(`/api/recipes/${r.id}/retry`, { cache: "no-store" }).catch(() => null);
      if (stopped) return;
      if (!res?.ok) {
        if (res?.status !== 401 && res?.status !== 404) timer = setTimeout(poll, 5000);
        return;
      }
      const next = (await res.json().catch(() => null)) as RetryStatus | null;
      if (stopped || !next) return;
      setRetry(next);
      if (next.state === "queued" || next.state === "processing") timer = setTimeout(poll, 3000);
      else if (next.state === "success" && !refreshedAfterRetry.current) {
        refreshedAfterRetry.current = true;
        router.refresh();
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [canRetry, r.id, retry?.jobId, router]);

  const ingredients = r.ingredients || [];
  const steps = r.steps || [];
  const sections = r.ingredient_sections?.length ? r.ingredient_sections : [{ title: "", items: ingredients }];
  const hasSource = Boolean(recipeSource(r.source_url));
  const timesCooked = history.filter((h) => h.recipeId === r.id).length;
  const title = titleOf(r);

  /** Optimistic write of personal fields with rollback. */
  const patch = async (fields: Partial<Recipe>, silent = false): Promise<boolean> => {
    if (!owner) {
      toast("افتح وضع التحرير من الإعدادات أولًا.", "error");
      return false;
    }
    const prev = Object.fromEntries(Object.keys(fields).map((k) => [k, r[k as keyof Recipe]]));
    setR((c) => ({ ...c, ...fields }));
    const res = await ownerFetch(`/api/recipes/${r.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fields),
    }).catch(() => null);
    if (!res?.ok) {
      setR((c) => ({ ...c, ...prev }));
      toast("تعذّر الحفظ. تحقق من الاتصال.", "error");
      return false;
    }
    if (!silent) router.refresh();
    return true;
  };

  const scaledLines = () => ingredients.map((i) => scaleIngredient(i, factor));

  const addAllToShopping = () => {
    const before = readShopping();
    const added = addToShopping(r.id, title, scaledLines());
    toast(`أضيف ${ING(added.length)} لقائمة التسوق`, "success", {
      label: "تراجع",
      run: () => update("shopping", () => before),
    });
  };

  const toggleCheck = (i: number) =>
    setChecked((cur) => {
      const n = new Set(cur);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  const back = () => {
    if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) router.back();
    else router.push("/recipes");
  };

  const share = async () => {
    setMoreOpen(false);
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url);
      toast("نُسخ الرابط");
    }
  };

  const copyText = async () => {
    setMoreOpen(false);
    const txt = [
      title, "", "المكونات:", ...scaledLines().map((x) => `• ${x}`), "", "الطريقة:",
      ...steps.map((x, i) => `${i + 1}. ${scaleInstruction(x, factor)}`),
      hasSource ? `\nالمصدر: ${r.source_url}` : "",
    ].join("\n");
    await navigator.clipboard.writeText(txt);
    toast("نُسخت الوصفة");
  };

  const retryActive = retry?.state === "queued" || retry?.state === "processing";
  const reextract = async () => {
    setMoreOpen(false);
    if (retryActive) return;
    setBusy("reextract");
    refreshedAfterRetry.current = false;
    const res = await ownerFetch(`/api/recipes/${r.id}/retry`, { method: "POST" }).catch(() => null);
    setBusy(null);
    const j = res?.ok ? await res.json().catch(() => null) : null;
    if (j?.retry) setRetry(j.retry);
    else if (j?.already_complete) router.refresh();
    else toast("تعذّر بدء إعادة الاستخراج", "error");
  };

  const duplicate = async () => {
    setMoreOpen(false);
    setBusy("dup");
    const res = await ownerFetch("/api/recipes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: `${title} (نسختي)`,
        author: r.author, servings: r.servings, time_minutes: r.time_minutes, tags: r.tags,
        ingredients: r.ingredients, steps: r.steps, nutrition: r.nutrition, image_url: r.image_url,
        source_url: hasSource ? r.source_url : null, copy_of: r.id,
      }),
    }).catch(() => null);
    setBusy(null);
    const j = res?.ok ? await res.json() : null;
    if (j?.id) router.push(`/recipe/${j.id}/edit`);
    else toast("تعذّر إنشاء النسخة", "error");
  };

  const remove = async () => {
    setBusy("delete");
    const res = await ownerFetch(`/api/recipes/${r.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(null);
    setConfirmDelete(false);
    if (res?.ok) {
      toast("حُذفت الوصفة");
      router.push("/recipes");
      router.refresh();
    } else toast("تعذّر الحذف", "error");
  };

  const estimate = async () => {
    setBusy("nutrition");
    const res = await ownerFetch("/api/nutrition", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: r.id }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) return toast("تعذّر التقدير الآن", "error");
    const { nutrition } = (await res.json()) as { nutrition: Nutrition };
    setR((c) => ({ ...c, nutrition }));
    toast("قُدّرت القيم الناقصة (تقديرية)", "success");
  };

  const cookHref = `/recipe/${r.id}/cook${factor !== 1 ? `?f=${Math.round(factor * 1000) / 1000}` : ""}`;

  return (
    <article className="recipe">
      <div className="page recipe-layout" style={{ paddingInline: 0 }}>
        <div className={`recipe-hero ${r.image_url ? "" : "empty"}`}>
          <div className="recipe-top">
            <button className="icon-btn solid" onClick={back} aria-label="رجوع">
              <Icon name="back" size={22} />
            </button>
            <div className="group">
              <button
                className={`icon-btn solid ${r.favorite ? "on" : ""}`}
                onClick={() => patch({ favorite: !r.favorite }, true)}
                aria-pressed={r.favorite}
                aria-label={r.favorite ? "إزالة من المفضلة" : "أضف للمفضلة"}
              >
                <Icon name={r.favorite ? "heartFilled" : "heart"} size={21} />
              </button>
              <button className="icon-btn solid" onClick={() => setMoreOpen(true)} aria-label="خيارات أخرى">
                <Icon name="more" size={22} />
              </button>
            </div>
          </div>
          {r.image_url && <Photo src={r.image_url} alt={title} priority />}
        </div>

        <div style={{ paddingInline: "var(--page-pad)", minWidth: 0 }}>
          <header className="recipe-head">
            <h1 className="recipe-title">{title}</h1>
            <p className="recipe-source">
              {r.author && <span>{r.author}</span>}
              {r.author && hasSource && <span aria-hidden>·</span>}
              {hasSource && (
                <a href={r.source_url} target="_blank" rel="noopener noreferrer">
                  {PLATFORM_LABEL[r.platform || "other"] || "المصدر"}
                </a>
              )}
              {timesCooked > 0 && (
                <>
                  <span aria-hidden>·</span>
                  <span>طبختها {timesCooked === 1 ? "مرة" : timesCooked === 2 ? "مرتين" : `${timesCooked} مرات`}</span>
                </>
              )}
            </p>
          </header>

          <div className="facts num">
            <div className="fact">
              <b>{timeLabel(r.time_minutes) ?? "—"}</b>
              <span>الوقت</span>
            </div>
            <div className="fact">
              <b>{base ? target : r.servings || "—"}</b>
              <span>حصص</span>
            </div>
            <div className="fact">
              <b>{perServing(r.nutrition?.calories, base) ?? "—"}</b>
              <span>{base ? "سعرة/حصة" : "سعرة"}</span>
            </div>
          </div>

          {r.status !== "ok" && (
            <div className="banner" role="status">
              <Icon name="alert" size={18} />
              <div>
                {r.status === "needs_review"
                  ? "لم يُستخرج كل شيء تلقائيًا. راجع الوصفة أو أعد الاستخراج."
                  : "تعذّر الوصول إلى المنشور الأصلي (قد يكون خاصًا أو محذوفًا)."}
                {retry && retry.state !== "idle" && (
                  <div className="retry" aria-live="polite">
                    <b>{retry.title}</b>
                    <span>{retry.detail}</span>
                    <ol className="retry-steps" aria-label="مراحل إعادة الاستخراج">
                      {["استلام الطلب", "انتظار الدور", "قراءة المصدر", "تحديث الوصفة"].map((label, i) => {
                        const level = retry.state === "queued" ? 1 : retry.state === "processing" ? 2 : 3;
                        const cls = i < level ? "done" : i === level && retryActive ? "active" : i === 3 && level === 3 && retry.state !== "success" ? "problem" : "";
                        return (
                          <li key={label} className={cls}>
                            {label}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
                {owner && (
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <Link href={`/recipe/${r.id}/edit`} className="btn btn-secondary btn-sm">
                      تعديل يدوي
                    </Link>
                    {hasSource && (
                      <button className="btn btn-ghost btn-sm" onClick={reextract} disabled={busy === "reextract" || retryActive}>
                        <Icon name="refresh" size={16} className={busy === "reextract" || retryActive ? "spin" : ""} />{" "}
                        {retryActive ? "جارٍ الاستخراج…" : "إعادة الاستخراج"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="recipe-cta">
            {steps.length > 0 && (
              <Link href={cookHref} className="btn btn-primary btn-lg">
                <Icon name="play" size={16} /> ابدأ الطبخ
              </Link>
            )}
            <button className="btn btn-secondary btn-lg" onClick={() => setPlanOpen(true)} aria-label="أضف لخطة الأسبوع">
              <Icon name="calendar" size={20} />
              <span className="hide-sm">للخطة</span>
            </button>
            {ingredients.length > 0 && (
              <button className="btn btn-secondary btn-lg" onClick={addAllToShopping} aria-label="أضف المكونات لقائمة التسوق">
                <Icon name="basket" size={20} />
                <span className="hide-sm">للتسوق</span>
              </button>
            )}
          </div>

          {ingredients.length > 0 && steps.length > 0 && (
            <div className="tabs" role="tablist" aria-label="أقسام الوصفة">
              <div className="seg block">
                <button role="tab" aria-selected={tab === "ing"} aria-controls="ing-panel" onClick={() => setTab("ing")}>
                  المكونات <span className="num">({ingredients.length})</span>
                </button>
                <button role="tab" aria-selected={tab === "steps"} aria-controls="steps-panel" onClick={() => setTab("steps")}>
                  الخطوات <span className="num">({steps.length})</span>
                </button>
              </div>
            </div>
          )}

          {ingredients.length > 0 && (
            <section className="block" id="ing-panel" role={steps.length > 0 ? "tabpanel" : undefined} hidden={tab !== "ing" && steps.length > 0} aria-labelledby="ing-h">
              <div className="block-head">
                <h2 className="block-title" id="ing-h">
                  المكونات
                </h2>
                {base ? (
                  <Stepper
                    label="عدد الحصص"
                    value={target}
                    onChange={setTarget}
                    format={SERVINGS}
                  />
                ) : (
                  <div className="seg" role="group" aria-label="مضاعفة الكمية">
                    {SCALE_OPTIONS.map((o) => (
                      <button key={o.value} aria-pressed={factorChoice === o.value} onClick={() => setFactorChoice(o.value)}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {(() => {
                let gi = -1;
                return sections.map((sec, si) => (
                  <div key={si} className="ing-group">
                    {sec.title && <h3 className="ing-section">{sec.title}</h3>}
                    <ul className="checklist">
                      {sec.items.map((line) => {
                        gi++;
                        const i = gi;
                        return (
                          <li key={i}>
                            <button className="check" role="checkbox" aria-checked={checked.has(i)} onClick={() => toggleCheck(i)}>
                              <span className="check-box">
                                <Icon name="check" size={14} />
                              </span>
                              <span className="check-text">
                                <IngredientText line={scaleIngredient(line, factor)} />
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ));
              })()}
            </section>
          )}

          {steps.length > 0 && (
            <section className="block" id="steps-panel" role={ingredients.length > 0 ? "tabpanel" : undefined} hidden={tab !== "steps" && ingredients.length > 0} aria-labelledby="steps-h">
              <div className="block-head">
                <h2 className="block-title" id="steps-h">
                  الطريقة
                </h2>
              </div>
              <ol className="steps">
                {steps.map((s, i) => (
                  <li key={i}>
                    <StepText text={scaleInstruction(s, factor)} recipeId={r.id} />
                  </li>
                ))}
              </ol>
            </section>
          )}

          {ingredients.length === 0 && steps.length === 0 && r.caption && (
            <section className="block">
              <h2 className="block-title">النص الأصلي</h2>
              <p className="caption-raw" style={{ marginTop: 8 }}>
                {r.caption}
              </p>
            </section>
          )}

          <NutritionBlock r={r} base={base} factor={factor} owner={owner} busy={busy === "nutrition"} onEstimate={estimate} />

          {owner && <PersonalBlock r={r} timesCooked={timesCooked} patch={patch} />}

          {(r.caption && (ingredients.length > 0 || steps.length > 0)) || (r.tags || []).length ? (
            <div className="block no-print">
              {(r.tags || []).length > 0 && (
                <div className="chips wrap" style={{ marginBottom: 16 }}>
                  {r.tags.map((t) => (
                    <Link key={t} href={`/recipes?tag=${encodeURIComponent(t)}`} className="chip">
                      {t}
                    </Link>
                  ))}
                </div>
              )}
              {r.caption && (ingredients.length > 0 || steps.length > 0) && (
                <details className="disclose">
                  <summary>
                    النص الأصلي من المصدر <Icon name="chevronLeft" size={18} />
                  </summary>
                  <p className="caption-raw">{r.caption}</p>
                </details>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {related.length > 0 && (
        <section className="page section no-print" aria-labelledby="rel-h">
          <div className="section-head">
            <h2 className="section-title" id="rel-h">
              قد يعجبك أيضًا
            </h2>
          </div>
          <div className="rail">
            {related.map((x) => (
              <RecipeCard key={x.id} r={x} />
            ))}
          </div>
        </section>
      )}

      <PlanSheet
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        recipeId={r.id}
        recipeTitle={title}
        servings={base ? target : null}
      />

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title={title}>
        <div className="menu-list" style={{ marginInline: -20 }}>
          {owner && (
            <Link href={`/recipe/${r.id}/edit`} className="menu-item">
              <Icon name="edit" size={20} /> تعديل الوصفة
            </Link>
          )}
          {owner && (
            <button className="menu-item" onClick={duplicate} disabled={busy === "dup"}>
              <Icon name="copy" size={20} /> نسخة خاصة للتعديل
            </button>
          )}
          <button className="menu-item" onClick={share}>
            <Icon name="share" size={20} /> مشاركة الرابط
          </button>
          <button className="menu-item" onClick={copyText}>
            <Icon name="text" size={20} /> نسخ الوصفة كنص
          </button>
          <button
            className="menu-item"
            onClick={() => {
              setMoreOpen(false);
              setTimeout(() => window.print(), 250);
            }}
          >
            <Icon name="printer" size={20} /> طباعة
          </button>
          {hasSource && (
            <a className="menu-item" href={r.source_url} target="_blank" rel="noopener noreferrer">
              <Icon name="external" size={20} /> فتح المصدر الأصلي
            </a>
          )}
          {canRetry && (
            <button className="menu-item" onClick={reextract} disabled={retryActive}>
              <Icon name="refresh" size={20} /> إعادة الاستخراج من المصدر
            </button>
          )}
          {owner && (
            <button
              className="menu-item danger"
              onClick={() => {
                setMoreOpen(false);
                setConfirmDelete(true);
              }}
            >
              <Icon name="trash" size={20} /> حذف الوصفة
            </button>
          )}
        </div>
      </Sheet>

      <Sheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="حذف الوصفة؟"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              إلغاء
            </button>
            <button className="btn btn-danger" onClick={remove} disabled={busy === "delete"}>
              {busy === "delete" ? "جارٍ الحذف…" : "حذف نهائيًا"}
            </button>
          </>
        }
      >
        <p className="muted">ستُحذف «{title}» وصورتها نهائيًا، ولا يمكن التراجع.</p>
      </Sheet>
    </article>
  );
}

function perServing(total: number | null | undefined, base: number | null): number | null {
  if (!total) return null;
  return base ? Math.round(total / base) : Math.round(total);
}

function NutritionBlock({
  r, base, factor, owner, busy, onEstimate,
}: {
  r: Recipe; base: number | null; factor: number; owner: boolean; busy: boolean; onEstimate: () => void;
}) {
  const [mode, setMode] = useState<"serving" | "total">(base ? "serving" : "total");
  const n = r.nutrition;
  const anyMissing = !n || n.calories == null || n.protein_g == null || n.carbs_g == null || n.fat_g == null;
  if (!n && !owner) return null;
  const div = mode === "serving" && base ? base : 1 / factor;
  const val = (v: number | null | undefined, unit = "") =>
    v == null ? "—" : `${unit ? Math.round((v / div) * 10) / 10 : Math.round(v / div)}${unit}`;
  return (
    <section className="block" aria-labelledby="nut-h">
      <div className="block-head">
        <h2 className="block-title" id="nut-h">
          القيم الغذائية
        </h2>
        {base && n && (
          <div className="seg" role="group" aria-label="عرض القيم">
            <button aria-pressed={mode === "serving"} onClick={() => setMode("serving")}>
              للحصة
            </button>
            <button aria-pressed={mode === "total"} onClick={() => setMode("total")}>
              للكل
            </button>
          </div>
        )}
      </div>
      <div className="nutri num">
        {(
          [
            ["سعرات", n?.calories, ""],
            ["بروتين", n?.protein_g, "غ"],
            ["كربوهيدرات", n?.carbs_g, "غ"],
            ["دهون", n?.fat_g, "غ"],
          ] as const
        ).map(([label, v, unit]) => (
          <div key={label} className={v == null ? "missing" : ""}>
            <b>{val(v, unit)}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <p className="disclaimer">
        قيم تقديرية محسوبة من المكونات، وليست دقيقة.
        {mode === "total" && base == null && factor !== 1 ? ` (× ${factor})` : ""}
      </p>
      {owner && anyMissing && (
        <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={onEstimate} disabled={busy}>
          <Icon name="sparkle" size={16} className={busy ? "spin" : ""} /> {busy ? "جارٍ التقدير…" : "قدّر القيم الناقصة بالذكاء الاصطناعي"}
        </button>
      )}
    </section>
  );
}

function PersonalBlock({
  r, timesCooked, patch,
}: {
  r: Recipe; timesCooked: number; patch: (f: Partial<Recipe>, silent?: boolean) => Promise<boolean>;
}) {
  const [notes, setNotes] = useState(r.notes ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const loaded = r.notes !== null;

  useEffect(() => {
    if (r.notes !== null) setNotes(r.notes);
  }, [r.notes]);

  // Autosave notes a moment after typing stops.
  useEffect(() => {
    if (!loaded) return;
    if (notes === (r.notes ?? "")) return;
    setState("saving");
    const t = setTimeout(async () => {
      const ok = await patch({ notes }, true);
      setState(ok ? "saved" : "idle");
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  return (
    <section className="block no-print" aria-labelledby="mine-h">
      <div className="block-head">
        <h2 className="block-title" id="mine-h">
          ملاحظاتي
        </h2>
        <span className="muted" style={{ fontSize: "var(--t-xs)" }} aria-live="polite">
          {state === "saving" ? "جارٍ الحفظ…" : state === "saved" ? "حُفظت" : ""}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <div className="stars" role="radiogroup" aria-label="تقييمي">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              className={`star ${n <= (r.rating || 0) ? "on" : ""}`}
              role="radio"
              aria-checked={r.rating === n}
              aria-label={`${n} من 5`}
              onClick={() => patch({ rating: r.rating === n ? null : n }, true)}
            >
              <Icon name={n <= (r.rating || 0) ? "starFilled" : "star"} size={22} />
            </button>
          ))}
        </div>
        <button className="chip" aria-pressed={r.cooked} onClick={() => patch({ cooked: !r.cooked }, true)}>
          <Icon name="check" size={15} /> {r.cooked || timesCooked ? "طبختها" : "لم أطبخها بعد"}
        </button>
      </div>
      <textarea
        className="textarea"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="تعديلاتي، بدائل جربتها، طريقة التخزين…"
        aria-label="ملاحظاتي على الوصفة"
        disabled={!loaded}
        rows={3}
      />
    </section>
  );
}
