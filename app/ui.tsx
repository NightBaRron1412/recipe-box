"use client";

// Shared building blocks: sheet dialog, recipe card/row, stepper.

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "./Icon";
import { metaLine, titleOf, type RecipeLite } from "@/lib/recipe-meta";

/**
 * Bottom sheet on phones, centered dialog on larger screens. Native <dialog>
 * gives focus trapping, Escape-to-close and inert background for free.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`sheet ${wide ? "wide" : ""}`}
      onClose={onClose}
      onClick={(e) => {
        // Click on the backdrop (the dialog element itself) closes.
        if (e.target === ref.current) onClose();
      }}
      aria-label={title}
    >
      <div className="sheet-grip" aria-hidden />
      {title && (
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button className="icon-btn sm" onClick={onClose} aria-label="إغلاق">
            <Icon name="x" size={20} />
          </button>
        </div>
      )}
      <div className="sheet-body">{open ? children : null}</div>
      {footer && <div className="sheet-foot">{footer}</div>}
    </dialog>
  );
}

export function Photo({ src, alt, priority }: { src: string | null; alt: string; priority?: boolean }) {
  if (!src) {
    return (
      <div className="photo-ph" aria-hidden>
        <Icon name="hat" size={28} />
      </div>
    );
  }
  // Images are already sized in Supabase storage; plain <img> keeps it simple
  // and lazy by default.
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
    />
  );
}

export function RecipeCard({
  r,
  flag,
  priority,
}: {
  r: RecipeLite;
  flag?: { text: string; tone?: "miss" | "ok" };
  priority?: boolean;
}) {
  const meta = metaLine(r);
  return (
    <Link href={`/recipe/${r.id}`} className="rcard" prefetch={false}>
      <div className="rcard-media">
        <Photo src={r.image_url} alt="" priority={priority} />
        {r.favorite && (
          <span className="rcard-fav" aria-label="مفضلة">
            <Icon name="heartFilled" size={15} />
          </span>
        )}
        {flag && <span className={`rcard-flag ${flag.tone || ""}`}>{flag.text}</span>}
      </div>
      <h3 className="rcard-title">{titleOf(r)}</h3>
      {meta.length > 0 && (
        <div className="rcard-meta num">
          {meta.map((m, i) => (
            <span key={m} className={i ? "dot" : ""}>
              {m}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}

export function RecipeRow({
  r,
  sub,
  href,
  onClick,
  trailing,
}: {
  r: RecipeLite;
  sub?: ReactNode;
  href?: string;
  onClick?: () => void;
  trailing?: ReactNode;
}) {
  const body = (
    <>
      <div className="rrow-img">
        <Photo src={r.image_url} alt="" />
      </div>
      <div className="rrow-body">
        <div className="rrow-title">{titleOf(r)}</div>
        <div className="rrow-meta num">{sub ?? metaLine(r).join(" · ")}</div>
      </div>
    </>
  );
  return (
    <div className="rrow">
      {onClick ? (
        <button className="rrow-hit" onClick={onClick}>
          {body}
        </button>
      ) : (
        <Link href={href || `/recipe/${r.id}`} className="rrow-hit" prefetch={false}>
          {body}
        </Link>
      )}
      {trailing}
    </div>
  );
}

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 40,
  format,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  format?: (n: number) => string;
  label: string;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="زيادة">
        <Icon name="plus" size={18} />
      </button>
      <output aria-live="polite" className="num">
        {format ? format(value) : value}
      </output>
      <button onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="إنقاص">
        <Icon name="minus" size={18} />
      </button>
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={40} />
      <h2>{title}</h2>
      {children}
    </div>
  );
}
