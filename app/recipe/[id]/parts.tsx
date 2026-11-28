"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import { Icon } from "@/app/Icon";
import { toast } from "@/app/Toast";
import { parseIngredient } from "@/lib/ingredients";
import { prettyQuantity } from "@/lib/scale";
import { findTemperatures, findTimers } from "@/lib/cook";
import { startTimer } from "@/lib/timers";

/** Bold the amount so the eye finds quantities fast. */
export function IngredientText({ line: raw }: { line: string }) {
  const line = prettyQuantity(raw);
  const p = parseIngredient(line);
  const at = p.qty != null || p.unit ? line.indexOf(p.name) : -1;
  if (at <= 0) return <>{line}</>;
  return (
    <>
      <span className="qty">{line.slice(0, at).trim()}</span> {line.slice(at)}
    </>
  );
}

/** Step text with tappable timers and °F hints next to temperatures. */
export function StepText({ text, recipeId }: { text: string; recipeId: string }) {
  const parts = useMemo(() => {
    const marks: { at: number; len: number; node: (k: number) => ReactNode }[] = [];
    for (const t of findTimers(text)) {
      const at = text.indexOf(t.label);
      if (at < 0) continue;
      marks.push({
        at,
        len: t.label.length,
        node: (k) => (
          <button
            key={k}
            className="timer-chip"
            onClick={() => {
              startTimer(text.length > 40 ? `${text.slice(0, 38)}…` : text, t.seconds, recipeId);
              toast(`بدأ مؤقت ${t.label}`);
            }}
            aria-label={`ابدأ مؤقت ${t.label}`}
          >
            <Icon name="timer" size={15} /> {t.label}
          </button>
        ),
      });
    }
    for (const t of findTemperatures(text)) {
      const at = text.indexOf(t.label);
      if (at < 0 || marks.some((m) => at >= m.at && at < m.at + m.len)) continue;
      marks.push({
        at,
        len: t.label.length,
        node: (k) => (
          <Fragment key={k}>
            {t.label} <span className="temp-note num">({t.fahrenheit}°F)</span>
          </Fragment>
        ),
      });
    }
    marks.sort((a, b) => a.at - b.at);
    const out: ReactNode[] = [];
    let i = 0;
    marks.forEach((m, k) => {
      if (m.at < i) return;
      out.push(text.slice(i, m.at));
      out.push(m.node(k));
      i = m.at + m.len;
    });
    out.push(text.slice(i));
    return out;
  }, [text, recipeId]);
  return <>{parts}</>;
}
