"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { migrateLegacy, syncAll, useStore } from "@/lib/store";
import { consolidate } from "@/lib/ingredients";
import { addTime, markRung, removeTimer, ring, secondsLeft, toggleTimer, useNow, useTimers } from "@/lib/timers";
import { formatClock } from "@/lib/cook";

const TABS = [
  { href: "/", label: "اليوم", icon: "home" },
  { href: "/recipes", label: "الوصفات", icon: "book" },
  { href: "/new", label: "إضافة", icon: "plus", add: true },
  { href: "/plan", label: "الأسبوع", icon: "calendar" },
  { href: "/shopping", label: "التسوق", icon: "basket" },
];

function isActive(path: string, href: string) {
  if (href === "/") return path === "/";
  return path === href || path.startsWith(href + "/") || (href === "/recipes" && path.startsWith("/recipe/"));
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/";
  const [shopping] = useStore("shopping");
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const toBuy = consolidate(shopping).filter((r) => !r.checked).length;
  const cooking = /\/cook$/.test(path);

  useEffect(() => {
    migrateLegacy();
    void syncAll();
    const again = () => void syncAll();
    window.addEventListener("online", again);
    const onVis = () => document.visibilityState === "visible" && again();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <div className={`app ${cooking ? "cook-open" : ""}`}>
      <a href="#main" className="skip-link">
        تخطَّ إلى المحتوى
      </a>
      {!cooking && (
        <nav className="nav" aria-label="التنقل الرئيسي">
          <Link href="/" className="nav-brand" aria-label="كتاب وصفات أمير">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" width={36} height={36} />
            <span className="nav-brand-text">كتاب وصفات أمير</span>
          </Link>
          {TABS.map((t) =>
            t.add ? (
              <Link key={t.href} href={t.href} className="nav-add" aria-label="إضافة وصفة">
                <span className="nav-add-btn">
                  <Icon name="plus" size={22} />
                  <span className="nav-add-label">إضافة وصفة</span>
                </span>
              </Link>
            ) : (
              <Link
                key={t.href}
                href={t.href}
                className="nav-item"
                aria-current={isActive(path, t.href) ? "page" : undefined}
              >
                <Icon name={t.icon} size={22} />
                <span>{t.label}</span>
                {t.href === "/shopping" && toBuy > 0 && (
                  <span className="nav-badge num" aria-label={`${toBuy} للشراء`}>
                    {toBuy}
                  </span>
                )}
              </Link>
            )
          )}
          <div className="nav-foot">
            <Link
              href="/settings"
              className="nav-item"
              aria-current={isActive(path, "/settings") ? "page" : undefined}
            >
              <Icon name="settings" size={22} />
              <span>الإعدادات</span>
            </Link>
          </div>
        </nav>
      )}
      <main id="main" className={cooking ? "" : "main"}>
        {!online && <div className="offline-bar">أنت غير متصل — الخطة وقائمة التسوق تعمل، والتغييرات ستُزامَن لاحقًا.</div>}
        {children}
      </main>
      <TimerDock />
    </div>
  );
}

function TimerDock() {
  const timers = useTimers();
  const now = useNow(timers.some((t) => t.endsAt));
  useEffect(() => {
    for (const t of timers) {
      if (t.endsAt && !t.rang && secondsLeft(t, now) <= 0) {
        markRung(t.id); // persisted, so a reload or second tab stays quiet
        // Only alert if it just ended, not for one that expired while the app was closed long ago.
        if (now - t.endsAt < 10 * 60_000) ring(t.label);
      }
    }
  }, [timers, now]);

  if (!timers.length) return null;
  return (
    <div className="timers" role="region" aria-label="المؤقتات">
      {timers.map((t) => {
        const left = secondsLeft(t, now);
        const done = left <= 0;
        return (
          <div key={t.id} className={`timer ${done ? "done" : ""}`}>
            <span className="timer-time" aria-live={done ? "assertive" : "off"}>
              {done ? "انتهى" : formatClock(left)}
            </span>
            <span className="timer-label">{t.label}</span>
            {!done && (
              <button className="icon-btn" onClick={() => toggleTimer(t.id)} aria-label={t.endsAt ? "إيقاف مؤقت" : "استئناف"}>
                <Icon name={t.endsAt ? "pause" : "play"} size={16} />
              </button>
            )}
            {done ? (
              <button className="icon-btn" onClick={() => addTime(t.id, 60)} aria-label="دقيقة إضافية">
                +1
              </button>
            ) : null}
            <button className="icon-btn" onClick={() => removeTimer(t.id)} aria-label="إلغاء المؤقت">
              <Icon name="x" size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
