"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/app/Icon";
import { toast } from "@/app/Toast";
import { Empty } from "@/app/ui";
import { addToShopping, useHydrated, useStore } from "@/lib/store";
import { consolidate, pantryCovers, parseIngredient, type ShoppingRow } from "@/lib/ingredients";

export default function ShoppingClient() {
  const hydrated = useHydrated();
  const [entries, setEntries] = useStore("shopping");
  const [staples] = useStore("staples");
  const [draft, setDraft] = useState("");

  const rows = useMemo(() => consolidate(entries), [entries]);
  const isStaple = (row: ShoppingRow) => staples.some((s) => pantryCovers(s, parseIngredient(row.name)));
  const main = rows.filter((r) => !isStaple(r));
  const likelyHave = rows.filter(isStaple);
  const aisles = useMemo(() => {
    const m = new Map<string, ShoppingRow[]>();
    for (const r of main) m.set(r.aisle, [...(m.get(r.aisle) || []), r]);
    // Bought items sink to the bottom of their aisle.
    for (const list of m.values()) list.sort((a, b) => Number(a.checked) - Number(b.checked));
    return [...m.entries()];
  }, [main]);

  const done = rows.filter((r) => r.checked).length;

  const toggle = (row: ShoppingRow) => {
    const ids = new Set(row.entries.map((e) => e.id));
    setEntries((cur) => cur.map((e) => (ids.has(e.id) ? { ...e, checked: !row.checked } : e)));
  };

  const removeRow = (row: ShoppingRow) => {
    const before = entries;
    const ids = new Set(row.entries.map((e) => e.id));
    setEntries((cur) => cur.filter((e) => !ids.has(e.id)));
    toast(`حُذف «${row.name}»`, "info", { label: "تراجع", run: () => setEntries(before) });
  };

  const clearChecked = () => {
    const before = entries;
    setEntries((cur) => cur.filter((e) => !e.checked));
    toast("أزيلت العناصر المشتراة", "info", { label: "تراجع", run: () => setEntries(before) });
  };

  const clearAll = () => {
    const before = entries;
    setEntries([]);
    toast("أُفرغت القائمة", "info", { label: "تراجع", run: () => setEntries(before) });
  };

  const asText = () =>
    [
      "قائمة التسوق",
      ...aisles.flatMap(([aisle, list]) => [
        "",
        aisle,
        ...list.map((r) => `${r.checked ? "✓" : "□"} ${r.name}${r.amount ? ` — ${r.amount}` : ""}`),
      ]),
    ].join("\n");

  const share = async () => {
    const text = asText();
    if (navigator.share) await navigator.share({ title: "قائمة التسوق", text }).catch(() => {});
    else {
      await navigator.clipboard.writeText(text);
      toast("نُسخت القائمة");
    }
  };

  const addFree = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = draft.split(/[،,\n]+/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length) return;
    addToShopping(null, null, lines);
    setDraft("");
  };

  return (
    <div className="page narrow">
      <header className="page-head">
        <div>
          <p className="page-kicker num">{hydrated && rows.length ? `${rows.length - done} متبقية من ${rows.length}` : " "}</p>
          <h1 className="page-title">قائمة التسوق</h1>
        </div>
        {rows.length > 0 && (
          <div className="head-actions">
            <button className="icon-btn" onClick={share} aria-label="مشاركة القائمة">
              <Icon name="share" size={21} />
            </button>
          </div>
        )}
      </header>

      <form className="shop-add" onSubmit={addFree}>
        <input
          className="input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="أضف شيئًا: خبز، 1 كيلو موز…"
          aria-label="أضف عنصرًا للقائمة"
          enterKeyHint="done"
        />
        <button className="btn btn-dark" type="submit" disabled={!draft.trim()}>
          أضف
        </button>
      </form>

      {hydrated && rows.length === 0 ? (
        <Empty icon="basket" title="القائمة فارغة">
          <p>أضف مكونات وصفة من صفحتها، أو أضف مكونات الأسبوع كله من الخطة.</p>
          <Link href="/plan" className="btn btn-secondary">
            افتح خطة الأسبوع
          </Link>
        </Empty>
      ) : (
        <>
          {rows.length > 0 && (
            <div
              className="progress-line"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={rows.length}
              aria-valuenow={done}
              aria-label="تقدّم التسوق"
            >
              <span style={{ width: `${(done / rows.length) * 100}%` }} />
            </div>
          )}

          {aisles.map(([aisle, list]) => (
            <section key={aisle} className="aisle" aria-label={aisle}>
              <h2 className="aisle-title">{aisle}</h2>
              <ul className="checklist">
                {list.map((row) => (
                  <Row key={row.key} row={row} onToggle={toggle} onRemove={removeRow} />
                ))}
              </ul>
            </section>
          ))}

          {likelyHave.length > 0 && (
            <section className="aisle" aria-label="غالبًا عندك">
              <h2 className="aisle-title">
                <span>غالبًا عندك</span>
                <Link href="/settings#staples" className="link-btn" style={{ fontSize: "var(--t-xs)" }}>
                  تعديل
                </Link>
              </h2>
              <ul className="checklist">
                {likelyHave.map((row) => (
                  <Row key={row.key} row={row} onToggle={toggle} onRemove={removeRow} />
                ))}
              </ul>
            </section>
          )}

          {rows.length > 0 && (
            <div style={{ display: "flex", gap: 8, marginTop: 28 }}>
              <button className="btn btn-secondary" onClick={clearChecked} disabled={!done}>
                إزالة المشتراة
              </button>
              <button className="btn btn-ghost" onClick={clearAll}>
                إفراغ القائمة
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Row({ row, onToggle, onRemove }: { row: ShoppingRow; onToggle: (r: ShoppingRow) => void; onRemove: (r: ShoppingRow) => void }) {
  const from = row.sources.map((s) => s.title).filter(Boolean);
  return (
    <li className="shop-row">
      <button className="check" role="checkbox" aria-checked={row.checked} onClick={() => onToggle(row)}>
        <span className="check-box">
          <Icon name="check" size={14} />
        </span>
        <span className="check-text">
          {row.name}
          {row.amount && <span className="shop-amount"> — {row.amount}</span>}
          {from.length > 0 && <span className="shop-from">{from.join("، ")}</span>}
        </span>
      </button>
      <button className="icon-btn sm" onClick={() => onRemove(row)} aria-label={`حذف ${row.name}`} style={{ marginTop: 6 }}>
        <Icon name="x" size={16} />
      </button>
    </li>
  );
}
