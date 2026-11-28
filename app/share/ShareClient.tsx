"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "../Icon";
import { UnlockForm } from "../Unlock";
import { getEditKey, ownerFetch } from "@/lib/store";

type State = "saving" | "done" | "duplicate" | "error" | "nokey" | "nourl";

/** PWA share target: a link shared from Instagram/Facebook lands here. */
export default function ShareClient({ shared }: { shared: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>("saving");
  const [msg, setMsg] = useState("");
  const started = useRef(false);

  const run = useCallback(async () => {
    if (!/https?:\/\//.test(shared)) return setState("nourl");
    if (!getEditKey()) return setState("nokey");
    setState("saving");
    try {
      const res = await ownerFetch("/api/web-save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: shared }),
      });
      const r = await res.json().catch(() => null);
      if (res.status === 409 && r?.id) {
        setState("duplicate");
        setMsg(r.title || "");
        setTimeout(() => router.replace(`/recipe/${r.id}`), 1200);
      } else if (res.ok && r?.id) {
        setState("done");
        setMsg(r.title || "");
        setTimeout(() => router.replace(`/recipe/${r.id}`), 800);
      } else {
        setState("error");
        setMsg(res.status === 401 ? "مفتاح التحرير غير صحيح." : "تعذّر الحفظ. تأكد أن المنشور عام.");
      }
    } catch {
      setState("error");
      setMsg("تعذّر الاتصال.");
    }
  }, [shared, router]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
  }, [run]);

  return (
    <div className="page narrow">
      <div className="working" role="status" aria-live="polite">
        {state === "saving" && (
          <>
            <Icon name="refresh" size={32} className="spin" />
            <h2>جارٍ حفظ الوصفة</h2>
            <p className="muted">نقرأ المنشور ونستخرج الوصفة — قد يستغرق حتى دقيقة.</p>
          </>
        )}
        {state === "done" && (
          <>
            <Icon name="check" size={36} />
            <h2>حُفظت</h2>
            <p className="muted">{msg}</p>
          </>
        )}
        {state === "duplicate" && (
          <>
            <Icon name="book" size={36} />
            <h2>محفوظة من قبل</h2>
            <p className="muted">{msg} — أفتحها لك…</p>
          </>
        )}
        {state === "nourl" && (
          <>
            <Icon name="link" size={36} />
            <h2>لم أجد رابطًا في المشاركة</h2>
            <Link className="btn btn-primary" href="/new">
              أضف يدويًا
            </Link>
          </>
        )}
        {state === "nokey" && (
          <>
            <Icon name="lock" size={36} />
            <h2>افتح وضع التحرير أولًا</h2>
            <p className="muted">مرة واحدة على هذا الجهاز.</p>
            <div style={{ width: "100%", maxWidth: 380, textAlign: "start" }}>
              <UnlockForm onDone={run} />
            </div>
          </>
        )}
        {state === "error" && (
          <>
            <Icon name="alert" size={36} />
            <h2>لم تُحفظ</h2>
            <p className="muted">{msg}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-primary" onClick={run}>
                إعادة المحاولة
              </button>
              <Link className="btn btn-secondary" href="/">
                الرئيسية
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
