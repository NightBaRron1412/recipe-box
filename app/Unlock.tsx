"use client";

import { useState } from "react";
import { setEditKey } from "@/lib/store";
import { toast } from "./Toast";

/** Owner sign-in: the edit key is checked server-side on every write. */
export function UnlockForm({ onDone, compact }: { onDone?: () => void; compact?: boolean }) {
  const [key, setKey] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const k = key.trim();
    if (!k) return;
    setChecking(true);
    setError("");
    // Verify before storing so a typo doesn't look like "unlocked".
    const res = await fetch("/api/state", { headers: { "x-edit-key": k } }).catch(() => null);
    setChecking(false);
    if (res?.status === 401) return setError("المفتاح غير صحيح.");
    if (!res?.ok) return setError("تعذّر التحقق من المفتاح الآن. حاول مرة أخرى.");
    setEditKey(k);
    setKey("");
    toast("تم فتح وضع التحرير", "success");
    onDone?.();
  };

  return (
    <form onSubmit={submit} className="field" style={{ gap: 8 }}>
      {!compact && <span className="field-label">مفتاح التحرير</span>}
      <div style={{ display: "flex", gap: 8 }}>
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="أدخل مفتاحك"
          aria-label="مفتاح التحرير"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "unlock-err" : undefined}
        />
        <button className="btn btn-dark" type="submit" disabled={!key.trim() || checking}>
          {checking ? "…" : "فتح"}
        </button>
      </div>
      {error && (
        <span id="unlock-err" className="field-hint" style={{ color: "var(--danger)" }} role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
