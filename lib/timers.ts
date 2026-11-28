"use client";

// Kitchen timers that outlive the page that started them. Stored as absolute
// end times in localStorage, so a reload or navigation never loses one.

import { useEffect, useState, useSyncExternalStore } from "react";

export interface KitchenTimer {
  id: string;
  label: string;
  recipeId: string | null;
  endsAt: number | null; // running
  remaining: number; // seconds left when paused
  total: number;
  rang?: boolean; // alarm already fired for the current end time
}

const KEY = "rb:timers";
const EVENT = "rb-timers";
let snapshot: KitchenTimer[] = [];
let raw: string | null = null;

function load(): KitchenTimer[] {
  if (typeof window === "undefined") return [];
  const r = window.localStorage.getItem(KEY);
  if (r !== raw) {
    raw = r;
    try {
      snapshot = r ? JSON.parse(r) : [];
    } catch {
      snapshot = [];
    }
  }
  return snapshot;
}

function save(list: KitchenTimer[]) {
  window.localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useTimers(): KitchenTimer[] {
  return useSyncExternalStore(subscribe, load, () => []);
}

export function startTimer(label: string, seconds: number, recipeId: string | null) {
  // Asking once, at the moment the user clearly wants an alert.
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    Notification.requestPermission().catch(() => {});
  }
  unlockAudio();
  const t: KitchenTimer = {
    id: Math.random().toString(36).slice(2, 9),
    label,
    recipeId,
    endsAt: Date.now() + seconds * 1000,
    remaining: seconds,
    total: seconds,
  };
  save([...load(), t]);
  return t.id;
}

export function toggleTimer(id: string) {
  save(
    load().map((t) => {
      if (t.id !== id) return t;
      if (t.endsAt) return { ...t, endsAt: null, remaining: Math.max(0, (t.endsAt - Date.now()) / 1000) };
      return { ...t, endsAt: Date.now() + t.remaining * 1000 };
    })
  );
}

export function addTime(id: string, seconds: number) {
  save(
    load().map((t) =>
      t.id !== id
        ? t
        : t.endsAt
          ? { ...t, rang: false, endsAt: Math.max(Date.now(), t.endsAt) + seconds * 1000 }
          : { ...t, rang: false, remaining: t.remaining + seconds }
    )
  );
}

/** Mark the alarm as fired so it doesn't repeat on reload or in other tabs. */
export function markRung(id: string) {
  save(load().map((t) => (t.id === id ? { ...t, rang: true } : t)));
}

export function removeTimer(id: string) {
  save(load().filter((t) => t.id !== id));
}

export function secondsLeft(t: KitchenTimer, now: number): number {
  return t.endsAt ? (t.endsAt - now) / 1000 : t.remaining;
}

/** Re-render every second while any timer runs. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now()); // a timer just started — don't render a stale clock
    const i = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(i);
  }, [active]);
  return now;
}

// ---------- Alert ----------

let ctx: AudioContext | null = null;

function unlockAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = ctx || new AC();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function ring(label: string) {
  try {
    navigator.vibrate?.([300, 150, 300, 150, 600]);
  } catch {}
  if (ctx) {
    const t0 = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.5);
      g.gain.exponentialRampToValueAtTime(0.3, t0 + i * 0.5 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.5 + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + i * 0.5);
      o.stop(t0 + i * 0.5 + 0.4);
    }
  }
  if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
    try {
      new Notification("انتهى المؤقت", { body: label, tag: "rb-timer" });
    } catch {}
  }
}
