"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Nutrition, Recipe } from "@/lib/types";
import { Icon } from "@/app/Icon";
import { toast } from "@/app/Toast";
import { Photo, Sheet } from "@/app/ui";
import { ownerFetch, useHydrated, useIsOwner } from "@/lib/store";

interface Draft {
  title: string;
  author: string;
  servings: string;
  time: string;
  tags: string[];
  ingredients: string[];
  steps: string[];
  nutrition: { calories: string; protein_g: string; carbs_g: string; fat_g: string };
  nutritionEstimated: boolean;
}

function toDraft(r: Partial<Recipe>): Draft {
  const n = r.nutrition;
  const s = (v: number | null | undefined) => (v == null ? "" : String(v));
  return {
    title: r.title || "",
    author: r.author || "",
    servings: r.servings || "",
    time: r.time_minutes ? String(r.time_minutes) : "",
    tags: r.tags || [],
    ingredients: r.ingredients?.length ? r.ingredients : [""],
    steps: r.steps?.length ? r.steps : [""],
    nutrition: { calories: s(n?.calories), protein_g: s(n?.protein_g), carbs_g: s(n?.carbs_g), fat_g: s(n?.fat_g) },
    nutritionEstimated: false,
  };
}

const same = (a: Draft, b: Draft) => JSON.stringify({ ...a, nutritionEstimated: 0 }) === JSON.stringify({ ...b, nutritionEstimated: 0 });

export function Editor({ recipe, knownTags = [] }: { recipe: Partial<Recipe> & { id?: string }; knownTags?: string[] }) {
  const router = useRouter();
  const owner = useIsOwner();
  const hydrated = useHydrated();
  const isNew = !recipe.id;
  const draftKey = `draft:${recipe.id || "new"}`;
  const initial = useMemo(() => toDraft(recipe), [recipe]);
  const [d, setD] = useState<Draft>(initial);
  const [restored, setRestored] = useState(false);
  const [saving, setSaving] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [image, setImage] = useState<string | null>(recipe.image_url || null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [triedSave, setTriedSave] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = !same(d, initial) || pendingFile !== null;

  // Restore an unsaved draft from a previous session.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const saved = JSON.parse(raw) as Draft;
        if (!same(saved, initial)) {
          setD(saved);
          setRestored(true);
        }
      }
    } catch {}
  }, [draftKey, initial]);

  // Autosave the draft locally.
  useEffect(() => {
    const t = setTimeout(() => {
      if (!same(d, initial)) localStorage.setItem(draftKey, JSON.stringify(d));
      else localStorage.removeItem(draftKey);
    }, 500);
    return () => clearTimeout(t);
  }, [d, initial, draftKey]);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((cur) => ({ ...cur, [k]: v }));
  const titleMissing = !d.title.trim();

  const exit = () => router.push(recipe.id ? `/recipe/${recipe.id}` : "/recipes");

  const uploadImage = async (id: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await ownerFetch(`/api/recipes/${id}/image`, { method: "POST", body: fd }).catch(() => null);
    if (!res?.ok) throw new Error("upload");
    return ((await res.json()) as { image_url: string }).image_url;
  };

  const onPickImage = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) return toast("الصورة أكبر من 10 ميجابايت", "error");
    if (isNew) {
      setPendingFile(file);
      setImage(URL.createObjectURL(file));
      return;
    }
    setSaving(true);
    try {
      setImage(await uploadImage(recipe.id!, file));
      toast("تم تحديث الصورة", "success");
    } catch {
      toast("تعذّر رفع الصورة", "error");
    } finally {
      setSaving(false);
    }
  };

  const estimate = async () => {
    if (!recipe.id) return;
    setEstimating(true);
    const res = await ownerFetch("/api/nutrition", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: recipe.id }),
    }).catch(() => null);
    setEstimating(false);
    if (!res?.ok) return toast("تعذّر التقدير الآن", "error");
    const { nutrition } = (await res.json()) as { nutrition: Nutrition };
    const s = (v: number | null | undefined, cur: string) => cur || (v == null ? "" : String(v));
    setD((cur) => ({
      ...cur,
      nutrition: {
        calories: s(nutrition.calories, cur.nutrition.calories),
        protein_g: s(nutrition.protein_g, cur.nutrition.protein_g),
        carbs_g: s(nutrition.carbs_g, cur.nutrition.carbs_g),
        fat_g: s(nutrition.fat_g, cur.nutrition.fat_g),
      },
      nutritionEstimated: true,
    }));
  };

  const save = async () => {
    setTriedSave(true);
    if (titleMissing) {
      document.getElementById("ed-title")?.focus();
      return;
    }
    setSaving(true);
    const num = (v: string) => (v.trim() === "" ? null : Number(v));
    const body = {
      title: d.title.trim(),
      author: d.author,
      servings: d.servings,
      time_minutes: d.time ? Number(d.time) : null,
      tags: d.tags,
      // Unchanged ingredients are left out so the server doesn't re-section them (a Gemini call).
      ...(isNew || d.ingredients.join("\n") !== initial.ingredients.join("\n")
        ? { ingredients: d.ingredients.map((x) => x.trim()).filter(Boolean) }
        : {}),
      steps: d.steps.map((x) => x.trim()).filter(Boolean),
      nutrition: {
        calories: num(d.nutrition.calories),
        protein_g: num(d.nutrition.protein_g),
        carbs_g: num(d.nutrition.carbs_g),
        fat_g: num(d.nutrition.fat_g),
      },
      ...(isNew ? {} : { status: "ok" }),
    };
    const res = await ownerFetch(isNew ? "/api/recipes" : `/api/recipes/${recipe.id}`, {
      method: isNew ? "POST" : "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (!res?.ok) {
      setSaving(false);
      return toast(
        res?.status === 401
          ? "مفتاح التحرير غير صحيح"
          : res?.status === 400
            ? "أضف مكوّنًا واحدًا وخطوة واحدة على الأقل."
            : "تعذّر الحفظ. مسودتك محفوظة على هذا الجهاز.",
        "error"
      );
    }
    const id: string = isNew ? (await res.json()).id : recipe.id!;
    if (pendingFile) {
      await uploadImage(id, pendingFile).catch(() => toast("حُفظت الوصفة لكن تعذّر رفع الصورة", "error"));
    }
    localStorage.removeItem(draftKey);
    toast(isNew ? "حُفظت الوصفة" : "حُفظت التعديلات", "success");
    router.push(`/recipe/${id}`);
    router.refresh();
  };

  if (hydrated && !owner) {
    return (
      <div className="empty">
        <Icon name="lock" size={40} />
        <h2>التعديل للمالك فقط</h2>
        <p>افتح وضع التحرير من الإعدادات بمفتاحك.</p>
        <a href="/settings" className="btn btn-primary">
          الإعدادات
        </a>
      </div>
    );
  }

  return (
    <div className="editor">
      {restored && (
        <div className="banner">
          <Icon name="alert" size={18} />
          <div style={{ flex: 1 }}>
            استعدنا تعديلات لم تُحفظ من المرة السابقة.{" "}
            <button
              className="link-btn"
              onClick={() => {
                setD(initial);
                setRestored(false);
                localStorage.removeItem(draftKey);
              }}
            >
              تجاهلها
            </button>
          </div>
        </div>
      )}

      <div className="editor-photo">
        <div className="rrow-img">
          <Photo src={image} alt="" />
        </div>
        <div>
          <button className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()} disabled={saving}>
            <Icon name="camera" size={17} /> {image ? "تغيير الصورة" : "إضافة صورة"}
          </button>
          <p className="field-hint" style={{ marginTop: 6 }}>
            JPG أو PNG أو WebP، حتى 10 ميجابايت
          </p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onPickImage(f);
            e.target.value = "";
          }}
        />
      </div>

      <label className="field">
        <span className="field-label">اسم الوصفة</span>
        <input
          id="ed-title"
          className="input"
          value={d.title}
          onChange={(e) => set("title", e.target.value)}
          aria-invalid={triedSave && titleMissing}
          aria-describedby={triedSave && titleMissing ? "ed-title-err" : undefined}
          style={{ fontSize: "1.15rem", fontWeight: 600 }}
        />
        {triedSave && titleMissing && (
          <span id="ed-title-err" className="field-hint" style={{ color: "var(--danger)" }}>
            اكتب اسمًا للوصفة.
          </span>
        )}
      </label>

      <div className="field-row">
        <label className="field">
          <span className="field-label">الوقت الكلي (دقيقة)</span>
          <input className="input num" inputMode="numeric" value={d.time} onChange={(e) => set("time", e.target.value.replace(/[^\d]/g, ""))} />
        </label>
        <label className="field">
          <span className="field-label">عدد الحصص</span>
          <input className="input" value={d.servings} onChange={(e) => set("servings", e.target.value)} placeholder="4" />
        </label>
        <label className="field">
          <span className="field-label">الطاهي / المصدر</span>
          <input className="input" value={d.author} onChange={(e) => set("author", e.target.value)} />
        </label>
      </div>

      <ListEditor
        label="المكونات"
        hint="سطر لكل مكوّن، مع الكمية في أوله: «2 كوب دقيق». تُنظَّم الأقسام تلقائيًا عند الحفظ."
        items={d.ingredients}
        onChange={(v) => set("ingredients", v)}
        placeholder="مثال: 1 حبة بصل مفرومة"
      />

      <ListEditor
        label="الخطوات"
        hint="خطوة في كل سطر. الأوقات مثل «20 دقيقة» تصبح مؤقتات في وضع الطبخ."
        items={d.steps}
        onChange={(v) => set("steps", v)}
        placeholder="صف الخطوة…"
        numbered
      />

      <div className="field">
        <span className="field-label">التصنيفات</span>
        <TagInput value={d.tags} onChange={(v) => set("tags", v)} suggestions={knownTags} />
      </div>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label" style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center", marginBottom: 6 }}>
          <span>
            القيم الغذائية للوصفة كاملة {d.nutritionEstimated && <span className="ai-mark">· تقدير بالذكاء الاصطناعي، راجعه</span>}
          </span>
          {!isNew && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={estimate} disabled={estimating}>
              <Icon name="sparkle" size={15} className={estimating ? "spin" : ""} /> {estimating ? "جارٍ التقدير…" : "قدّر الناقص"}
            </button>
          )}
        </legend>
        <div className="field-row">
          {(
            [
              ["calories", "سعرات"],
              ["protein_g", "بروتين (غ)"],
              ["carbs_g", "كربوهيدرات (غ)"],
              ["fat_g", "دهون (غ)"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="field">
              <span className="field-hint">{label}</span>
              <input
                className="input num"
                inputMode="decimal"
                value={d.nutrition[k]}
                onChange={(e) => set("nutrition", { ...d.nutrition, [k]: e.target.value.replace(/[^\d.]/g, "") })}
              />
            </label>
          ))}
        </div>
      </fieldset>

      <div className="editor-bar">
        <span className="status" aria-live="polite">
          {saving ? "جارٍ الحفظ…" : dirty ? "تغييرات غير محفوظة · المسودة محفوظة على الجهاز" : ""}
        </span>
        <button className="btn btn-ghost" onClick={() => (dirty ? setLeaving(true) : exit())} disabled={saving}>
          إلغاء
        </button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? <Icon name="refresh" size={17} className="spin" /> : <Icon name="check" size={17} />} حفظ
        </button>
      </div>

      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="تجاهل التغييرات؟"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setLeaving(false)}>
              متابعة التعديل
            </button>
            <button
              className="btn btn-danger"
              onClick={() => {
                localStorage.removeItem(draftKey);
                exit();
              }}
            >
              تجاهل
            </button>
          </>
        }
      >
        <p className="muted">لن تُحفظ تعديلاتك على هذه الوصفة.</p>
      </Sheet>
    </div>
  );
}

function ListEditor({
  label, hint, items, onChange, placeholder, numbered,
}: {
  label: string; hint: string; items: string[]; onChange: (v: string[]) => void; placeholder: string; numbered?: boolean;
}) {
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const focusAt = useRef<number | null>(null);

  useEffect(() => {
    if (focusAt.current != null) {
      const el = refs.current[focusAt.current];
      el?.focus();
      if (el) el.selectionStart = el.selectionEnd = el.value.length;
      focusAt.current = null;
    }
  });

  // Auto-grow each row to its content.
  useEffect(() => {
    refs.current.forEach((el) => {
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + 2}px`;
    });
  }, [items]);

  const update = (i: number, v: string) => onChange(items.map((x, j) => (j === i ? v : x)));
  const insertAfter = (i: number, vals: string[] = [""]) => {
    focusAt.current = i + vals.length;
    onChange([...items.slice(0, i + 1), ...vals, ...items.slice(i + 1)]);
  };
  const removeAt = (i: number) => {
    if (items.length === 1) return onChange([""]);
    focusAt.current = Math.max(0, i - 1);
    onChange(items.filter((_, j) => j !== i));
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    focusAt.current = j;
    onChange(next);
  };

  return (
    <div className="field">
      <span className="field-label">
        {label} <span className="num muted">({items.filter((x) => x.trim()).length})</span>
      </span>
      <span className="field-hint">{hint}</span>
      <div className="list-editor">
        {items.map((v, i) => (
          <div key={i} className="le-row">
            <span className="le-n">{numbered ? i + 1 : "•"}</span>
            <textarea
              ref={(el) => {
                refs.current[i] = el;
              }}
              className="textarea"
              rows={1}
              value={v}
              placeholder={i === 0 ? placeholder : ""}
              aria-label={`${label} ${i + 1}`}
              onChange={(e) => update(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  insertAfter(i);
                } else if (e.key === "Backspace" && v === "" && items.length > 1) {
                  e.preventDefault();
                  removeAt(i);
                } else if (e.altKey && e.key === "ArrowUp") {
                  e.preventDefault();
                  move(i, -1);
                } else if (e.altKey && e.key === "ArrowDown") {
                  e.preventDefault();
                  move(i, 1);
                }
              }}
              onPaste={(e) => {
                const text = e.clipboardData.getData("text");
                const lines = text.split(/\r?\n/).map((s) => s.replace(/^\s*(?:[-•*]|\d+[.)-])\s*/, "").trim()).filter(Boolean);
                if (lines.length > 1) {
                  e.preventDefault();
                  const next = [...items];
                  next[i] = (v ? v + " " : "") + lines[0];
                  focusAt.current = i + lines.length - 1;
                  onChange([...next.slice(0, i + 1), ...lines.slice(1), ...next.slice(i + 1)]);
                }
              }}
            />
            <div className="le-tools">
              <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="تحريك لأعلى">
                <Icon name="arrowUp" size={16} />
              </button>
              <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="تحريك لأسفل">
                <Icon name="arrowDown" size={16} />
              </button>
              <button type="button" className="icon-btn" onClick={() => removeAt(i)} aria-label="حذف السطر">
                <Icon name="x" size={16} />
              </button>
            </div>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => insertAfter(items.length - 1)}>
          <Icon name="plus" size={16} /> سطر جديد
        </button>
      </div>
    </div>
  );
}

function TagInput({ value, onChange, suggestions }: { value: string[]; onChange: (v: string[]) => void; suggestions: string[] }) {
  const [text, setText] = useState("");
  const add = (t: string) => {
    const v = t.trim().replace(/^#/, "");
    if (v && !value.includes(v)) onChange([...value, v]);
    setText("");
  };
  const matches = text.trim() ? suggestions.filter((s) => s.includes(text.trim()) && !value.includes(s)).slice(0, 6) : [];
  return (
    <>
      <div className="tag-input">
        {value.map((t) => (
          <button key={t} type="button" className="chip on" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`إزالة ${t}`}>
            {t} <span className="x"><Icon name="x" size={13} /></span>
          </button>
        ))}
        <input
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            if (/[،,]$/.test(v)) add(v.slice(0, -1));
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(text);
            } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
          }}
          placeholder={value.length ? "" : "حلويات، سريع، دجاج…"}
          aria-label="أضف تصنيفًا"
        />
      </div>
      {matches.length > 0 && (
        <div className="chips wrap" style={{ marginTop: 8 }}>
          {matches.map((m) => (
            <button key={m} type="button" className="chip" onClick={() => add(m)}>
              + {m}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
