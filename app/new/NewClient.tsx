"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "../Icon";
import { toast } from "../Toast";
import { UnlockForm } from "../Unlock";
import { Editor } from "../recipe/Editor";
import { ownerFetch, useHydrated, useIsOwner } from "@/lib/store";

type Mode = "link" | "photo" | "text" | "write";
const MODES: { id: Mode; label: string; icon: string }[] = [
  { id: "link", label: "رابط", icon: "link" },
  { id: "photo", label: "صورة", icon: "camera" },
  { id: "text", label: "نص", icon: "text" },
  { id: "write", label: "اكتبها", icon: "edit" },
];

export default function NewClient({ tags, initialMode }: { tags: string[]; initialMode?: string }) {
  const router = useRouter();
  const owner = useIsOwner();
  const hydrated = useHydrated();
  const [mode, setMode] = useState<Mode>(MODES.some((m) => m.id === initialMode) ? (initialMode as Mode) : "link");
  const [working, setWorking] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const finish = async (res: Response | null, fallback: string) => {
    const j = res ? await res.json().catch(() => null) : null;
    if (res?.ok && j?.id) {
      toast(j.status === "ok" ? "حُفظت الوصفة" : "حُفظت — راجع ما استُخرج", j.status === "ok" ? "success" : "info");
      router.push(`/recipe/${j.id}`);
      router.refresh();
      return;
    }
    setWorking(null);
    if (res?.status === 409 && j?.id) {
      toast("هذه الوصفة محفوظة من قبل — فتحتها لك", "info");
      router.push(`/recipe/${j.id}`);
    } else if (res?.status === 401) toast("مفتاح التحرير غير صحيح", "error");
    else toast(fallback, "error");
  };

  const saveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setWorking("نقرأ المنشور ونستخرج الوصفة. الفيديوهات قد تستغرق حتى دقيقة.");
    const res = await ownerFetch("/api/web-save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: url.trim() }),
    }).catch(() => null);
    await finish(res, "تعذّر حفظ الرابط. تأكد أنه منشور عام.");
  };

  const savePhoto = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast("اختر صورة", "error");
    if (file.size > 12 * 1024 * 1024) return toast("الصورة أكبر من 12 ميجابايت", "error");
    setWorking("نقرأ الصورة ونستخرج الوصفة…");
    const fd = new FormData();
    fd.append("file", file);
    const res = await ownerFetch("/api/photo-save", { method: "POST", body: fd }).catch(() => null);
    await finish(res, "تعذّرت قراءة الصورة.");
  };

  const saveText = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorking("نرتّب النص إلى مكونات وخطوات…");
    const res = await ownerFetch("/api/text-save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    }).catch(() => null);
    await finish(res, "تعذّر استخراج الوصفة من النص.");
  };

  if (hydrated && !owner) {
    return (
      <div className="page narrow">
        <header className="page-head">
          <h1 className="page-title">إضافة وصفة</h1>
        </header>
        <p className="muted" style={{ marginBottom: 16 }}>
          الإضافة متاحة للمالك. أدخل مفتاح التحرير مرة واحدة على هذا الجهاز.
        </p>
        <UnlockForm />
      </div>
    );
  }

  return (
    <div className="page narrow">
      <header className="page-head">
        <h1 className="page-title">إضافة وصفة</h1>
      </header>

      {working ? (
        <div className="working" role="status">
          <Icon name="refresh" size={32} className="spin" />
          <h2>جارٍ الحفظ</h2>
          <p className="muted">{working}</p>
        </div>
      ) : (
        <>
          <div className="seg block add-tabs" role="tablist" aria-label="طريقة الإضافة">
            {MODES.map((m) => (
              <button key={m.id} role="tab" aria-selected={mode === m.id} onClick={() => setMode(m.id)}>
                <Icon name={m.icon} size={16} /> {m.label}
              </button>
            ))}
          </div>

          {mode === "link" && (
            <form onSubmit={saveLink} className="field" style={{ gap: 12 }}>
              <label className="field">
                <span className="field-label">رابط المنشور أو الفيديو</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    className="input"
                    type="url"
                    inputMode="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://www.instagram.com/reel/…"
                    style={{ textAlign: "end" }}
                    dir="ltr"
                    autoFocus
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => navigator.clipboard?.readText().then((t) => setUrl(t.trim())).catch(() => toast("اسمح بالوصول للحافظة أو ألصق يدويًا"))}
                  >
                    لصق
                  </button>
                </div>
                <span className="field-hint">انستغرام، فيسبوك، تيك توك، يوتيوب، أو أي موقع وصفات. إن لم تكن الوصفة في النص نستمع للفيديو.</span>
              </label>
              <button className="btn btn-primary btn-lg" type="submit" disabled={!url.trim()}>
                احفظ الوصفة
              </button>
            </form>
          )}

          {mode === "photo" && (
            <div
              className={`dropzone ${over ? "over" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void savePhoto(f);
              }}
            >
              <Icon name="camera" size={34} />
              <p>صورة لصفحة كتاب، أو لقطة شاشة، أو وصفة مكتوبة بخط اليد.</p>
              <button className="btn btn-primary" onClick={() => fileRef.current?.click()}>
                اختر صورة أو التقطها
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void savePhoto(f);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {mode === "text" && (
            <form onSubmit={saveText} className="field" style={{ gap: 12 }}>
              <label className="field">
                <span className="field-label">ألصق نص الوصفة</span>
                <textarea
                  className="textarea"
                  rows={10}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="المقادير والطريقة كما هي — من رسالة أو موقع أو ملاحظة."
                />
                <span className="field-hint">
                  نستخرج المكونات والخطوات كما وردت فقط. القيم الغذائية تُقدَّر وتُعلَّم بأنها تقديرية.
                </span>
              </label>
              <button className="btn btn-primary btn-lg" type="submit" disabled={text.trim().length < 20}>
                استخرج الوصفة
              </button>
            </form>
          )}

          {mode === "write" && <Editor recipe={{}} knownTags={tags} />}

          {mode !== "write" && (
            <p className="add-alt">
              <Icon name="telegram" size={15} /> من الهاتف: شارك أي ريل مع بوت تيليجرام{" "}
              <a className="link-btn" href="https://t.me/AmirRecipeBook_bot" target="_blank" rel="noopener noreferrer">
                @AmirRecipeBook_bot
              </a>{" "}
              ليُحفظ تلقائيًا.
            </p>
          )}
        </>
      )}
    </div>
  );
}
