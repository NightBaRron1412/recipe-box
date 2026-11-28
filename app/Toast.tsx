"use client";

import { useEffect, useState } from "react";

type ToastType = "info" | "success" | "error";
interface ToastAction {
  label: string;
  run: () => void;
}
interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  action?: ToastAction;
}

let counter = 0;

/** Show a short message. Pass an action (e.g. Undo) to make it actionable. */
export function toast(message: string, type: ToastType = "info", action?: ToastAction) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("app-toast", { detail: { message, type, action } }));
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail as Omit<ToastItem, "id">;
      const id = ++counter;
      // One toast at a time keeps the bottom of the screen calm.
      setItems([{ id, ...d }]);
      setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), d.action ? 5500 : 3200);
    };
    window.addEventListener("app-toast", handler);
    return () => window.removeEventListener("app-toast", handler);
  }, []);

  return (
    <div className="toast-host" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.type}`} role={t.type === "error" ? "alert" : "status"}>
          <span>{t.message}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                setItems([]);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
