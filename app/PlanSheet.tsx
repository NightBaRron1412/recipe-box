"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "./ui";
import { toast } from "./Toast";
import { SERVINGS } from "@/lib/recipe-meta";
import { addToPlan, dayKey, SLOT_LABEL, SLOTS, useStore, type Slot } from "@/lib/store";

const dayName = new Intl.DateTimeFormat("ar-u-nu-latn", { weekday: "long" });
const dayNum = new Intl.DateTimeFormat("ar-u-nu-latn", { day: "numeric", month: "short" });

export function nextDays(n: number, from = new Date()): Date[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(from);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + i);
    return d;
  });
}

export function dayLabel(d: Date): string {
  const today = dayKey(new Date());
  const k = dayKey(d);
  if (k === today) return "اليوم";
  if (k === dayKey(new Date(Date.now() + 86400000))) return "غدًا";
  return dayName.format(d);
}

export function PlanSheet({
  open, onClose, recipeId, recipeTitle, servings,
}: {
  open: boolean; onClose: () => void; recipeId: string; recipeTitle: string; servings: number | null;
}) {
  const router = useRouter();
  const [plan] = useStore("plan");
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [slot, setSlot] = useState<Slot>(() => {
    const h = new Date().getHours();
    return h < 11 ? "breakfast" : h < 17 ? "lunch" : "dinner";
  });
  const days = nextDays(7);

  const add = () => {
    addToPlan(day, recipeId, slot, servings);
    onClose();
    const d = days.find((x) => dayKey(x) === day)!;
    toast(`أضيفت «${recipeTitle}» إلى ${dayLabel(d)}`, "success", { label: "عرض الأسبوع", run: () => router.push("/plan") });
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="أضف إلى خطة الأسبوع"
      footer={
        <button className="btn btn-primary" onClick={add}>
          أضف إلى الخطة
        </button>
      }
    >
      <div className="field">
        <span className="field-label">اليوم</span>
        <div className="chips wrap" role="radiogroup" aria-label="اليوم">
          {days.map((d) => {
            const k = dayKey(d);
            const count = plan[k]?.length || 0;
            return (
              <button key={k} className="chip" role="radio" aria-checked={day === k} aria-pressed={day === k} onClick={() => setDay(k)}>
                {dayLabel(d)} <span className="num" style={{ opacity: 0.7, fontSize: 12 }}>{dayNum.format(d)}</span>
                {count > 0 && <span className="num" style={{ opacity: 0.7, fontSize: 12 }}>· {count}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="field" style={{ marginTop: 20 }}>
        <span className="field-label">الوجبة</span>
        <div className="seg block" role="radiogroup" aria-label="الوجبة">
          {SLOTS.map((s) => (
            <button key={s} role="radio" aria-checked={slot === s} aria-pressed={slot === s} onClick={() => setSlot(s)}>
              {SLOT_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
      {servings && (
        <p className="field-hint" style={{ marginTop: 16 }}>
          لـ{SERVINGS(servings)} — ستُحسب الكميات في قائمة التسوق على هذا الأساس.
        </p>
      )}
    </Sheet>
  );
}
