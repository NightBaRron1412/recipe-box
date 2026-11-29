"use client";

import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { toast } from "../Toast";
import { UnlockForm } from "../Unlock";
import { ownerFetch, setEditKey, syncAll, useIsOwner, useStore } from "@/lib/store";
import { DEFAULT_STAPLES } from "@/lib/ingredients";

type Theme = "system" | "light" | "dark";

function applyTheme(t: Theme) {
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  if (dark) document.documentElement.setAttribute("data-theme", "dark");
  else document.documentElement.removeAttribute("data-theme");
  if (t === "system") localStorage.removeItem("theme");
  else localStorage.setItem("theme", t);
}

export default function SettingsClient() {
  const owner = useIsOwner();
  const [theme, setTheme] = useState<Theme>("system");
  const [staples, setStaples] = useStore("staples");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setTheme((localStorage.getItem("theme") as Theme) || "system");
  }, []);

  const tool = async (path: string, label: string, done: (j: Record<string, number>) => string) => {
    setBusy(path);
    const res = await ownerFetch(path, { method: "POST" }).catch(() => null);
    setBusy(null);
    if (res?.ok) toast(done(await res.json()), "success");
    else toast(`تعذّر ${label}`, "error");
  };

  const exportBackup = async () => {
    setBusy("export");
    const res = await ownerFetch("/api/export").catch(() => null);
    setBusy(null);
    if (!res?.ok) return toast("تعذّر التصدير", "error");
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `recipes-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="page narrow">
      <header className="page-head">
        <h1 className="page-title">الإعدادات</h1>
      </header>

      <h2 className="settings-title">المظهر</h2>
      <div className="settings-group">
        <div className="setting">
          <div className="setting-text">
            <b>السمة</b>
          </div>
          <div className="seg" role="radiogroup" aria-label="السمة">
            {(
              [
                ["system", "تلقائي"],
                ["light", "فاتح"],
                ["dark", "داكن"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                role="radio"
                aria-checked={theme === v}
                aria-pressed={theme === v}
                onClick={() => {
                  setTheme(v);
                  applyTheme(v);
                }}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      <h2 className="settings-title" id="staples">
        دائمًا في مطبخي
      </h2>
      <div className="settings-group">
        <div className="setting stack">
          <div className="setting-text">
            <span>لا تُحسب ناقصة عند البحث بالمكونات، وتظهر في «غالبًا عندك» بقائمة التسوق</span>
          </div>
          <div className="chips wrap">
            {staples.map((s) => (
              <button key={s} className="chip have" onClick={() => setStaples(staples.filter((x) => x !== s))} aria-label={`إزالة ${s}`}>
                {s}
                <span className="x">
                  <Icon name="x" size={13} />
                </span>
              </button>
            ))}
          </div>
          <form
            style={{ display: "flex", gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              const add = draft.split(/[،,]+/).map((x) => x.trim()).filter((x) => x && !staples.includes(x));
              if (add.length) setStaples([...staples, ...add]);
              setDraft("");
            }}
          >
            <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="أرز، بصل، ثوم" aria-label="أضف مكونًا متوفرًا دائمًا" />
            <button className="btn btn-secondary" type="submit" disabled={!draft.trim()}>
              أضف
            </button>
          </form>
          {staples.join() !== DEFAULT_STAPLES.join() && (
            <button className="link-btn" style={{ alignSelf: "flex-start", fontSize: "var(--t-sm)" }} onClick={() => setStaples(DEFAULT_STAPLES)}>
              استعادة الافتراضي
            </button>
          )}
        </div>
      </div>

      <h2 className="settings-title">وضع التحرير</h2>
      <div className="settings-group">
        {owner ? (
          <>
            <div className="setting">
              <div className="setting-text">
                <b>مفعّل على هذا الجهاز</b>
                <span>يمكنك الإضافة والتعديل والحذف. الخطة وقائمة التسوق تتزامن بين أجهزتك</span>
              </div>
              <button
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  setBusy("sync");
                  await syncAll();
                  setBusy(null);
                  toast("تمت المزامنة", "success");
                }}
                disabled={busy === "sync"}
              >
                <Icon name="refresh" size={15} className={busy === "sync" ? "spin" : ""} /> مزامنة
              </button>
            </div>
            <div className="setting">
              <div className="setting-text">
                <b>إيقاف وضع التحرير</b>
                <span>تبقى الوصفات قابلة للتصفح</span>
              </div>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setEditKey("");
                  toast("أُوقف وضع التحرير");
                }}
              >
                إيقاف
              </button>
            </div>
          </>
        ) : (
          <div className="setting stack">
            <div className="setting-text">
              <span>للإضافة والتعديل، ولمزامنة الخطة وقائمة التسوق بين أجهزتك</span>
            </div>
            <UnlockForm compact />
          </div>
        )}
      </div>

      {owner && (
        <>
          <h2 className="settings-title">الصيانة</h2>
          <div className="settings-group">
            <div className="setting">
              <div className="setting-text">
                <b>توحيد التصنيفات</b>
                <span>يدمج التصنيفات المتشابهة، مثل «حلى» و«حلويات»</span>
              </div>
              <button
                className="btn btn-secondary btn-sm"
                disabled={!!busy}
                onClick={() => tool("/api/retag", "توحيد التصنيفات", (j) => `التصنيفات: ${j.tagsBefore} ← ${j.tagsAfter}`)}
              >
                {busy === "/api/retag" ? "…" : "تشغيل"}
              </button>
            </div>
            <div className="setting">
              <div className="setting-text">
                <b>تقسيم المكونات</b>
                <span>يجمع مكونات الوصفات متعددة الأجزاء، كالعجينة والصوص</span>
              </div>
              <button
                className="btn btn-secondary btn-sm"
                disabled={!!busy}
                onClick={() => tool("/api/sections", "تقسيم المكونات", (j) => `قُسّمت ${j.updated} وصفة`)}
              >
                {busy === "/api/sections" ? "…" : "تشغيل"}
              </button>
            </div>
            <div className="setting">
              <div className="setting-text">
                <b>نسخة احتياطية</b>
                <span>كل الوصفات في ملف <bdi>JSON</bdi></span>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={exportBackup} disabled={!!busy}>
                <Icon name="download" size={15} /> تصدير
              </button>
            </div>
          </div>
        </>
      )}

      <h2 className="settings-title">الإضافة من الهاتف</h2>
      <div className="settings-group">
        <a className="setting" href="https://t.me/AmirRecipeBook_bot" target="_blank" rel="noopener noreferrer">
          <div className="setting-text">
            <b>بوت تيليجرام</b>
            <span>شارك ريل أو صورة أو رابط مع @AmirRecipeBook_bot ليُحفظ تلقائيًا.</span>
          </div>
          <Icon name="external" size={18} />
        </a>
      </div>
    </div>
  );
}
