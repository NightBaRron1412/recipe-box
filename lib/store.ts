"use client";

// Local-first app state. Every key lives in localStorage so it works offline
// and instantly; when edit mode is unlocked the synced keys are mirrored to
// /api/state (last write wins per key) so phone and laptop share one plan.

import { useCallback, useSyncExternalStore } from "react";
import type { ShoppingEntry } from "./ingredients";
import { DEFAULT_STAPLES, parseIngredient, replaceRecipeBatch } from "./ingredients";

// ---------- Edit key (owner mode) ----------

const EDIT_KEY = "recipebox_edit_key";

export function getEditKey(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(EDIT_KEY) || "";
}

export function setEditKey(v: string) {
  if (v) window.localStorage.setItem(EDIT_KEY, v);
  else window.localStorage.removeItem(EDIT_KEY);
  window.dispatchEvent(new Event("editkey-changed"));
  if (v) void syncAll();
}

function subscribeEditKey(cb: () => void) {
  window.addEventListener("editkey-changed", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("editkey-changed", cb);
    window.removeEventListener("storage", cb);
  };
}

export function useIsOwner(): boolean {
  return useSyncExternalStore(subscribeEditKey, () => getEditKey().length > 0, () => false);
}

/** fetch() with the edit key attached. */
export function ownerFetch(input: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("x-edit-key", getEditKey());
  return fetch(input, { ...init, headers });
}

// ---------- Typed keys ----------

export type Slot = "breakfast" | "lunch" | "dinner" | "snack";
export const SLOT_LABEL: Record<Slot, string> = { breakfast: "فطور", lunch: "غداء", dinner: "عشاء", snack: "سناك" };
export const SLOTS: Slot[] = ["breakfast", "lunch", "dinner", "snack"];
export interface PlanItem {
  id: string;
  recipeId: string;
  slot: Slot;
  servings: number | null;
}
export type Plan = Record<string, PlanItem[]>; // YYYY-MM-DD → meals
export interface CookLog {
  recipeId: string;
  at: number;
}

interface Schema {
  plan: Plan;
  shopping: ShoppingEntry[];
  pantry: string[]; // what I have right now (ad hoc)
  staples: string[]; // always in my kitchen
  history: CookLog[];
}
type Key = keyof Schema;

const DEFAULTS: Schema = {
  plan: {},
  shopping: [],
  pantry: [],
  staples: DEFAULT_STAPLES,
  history: [],
};
const SYNCED: Key[] = ["plan", "shopping", "pantry", "staples", "history"];

const lsKey = (k: Key) => `rb:${k}`;
const dirtyKey = (k: Key) => `rb:${k}:dirty`; // local change not yet on the server
const seenKey = (k: Key) => `rb:${k}:seen`; // server updated_at this device last saw
const EVENT = "rb-store";

// Snapshot cache so useSyncExternalStore gets a stable reference per write.
const cache = new Map<Key, { raw: string | null; value: unknown }>();

function read<K extends Key>(k: K): Schema[K] {
  if (typeof window === "undefined") return DEFAULTS[k];
  const raw = window.localStorage.getItem(lsKey(k));
  const hit = cache.get(k);
  if (hit && hit.raw === raw) return hit.value as Schema[K];
  let value: Schema[K] = DEFAULTS[k];
  if (raw) {
    try {
      value = JSON.parse(raw);
    } catch {
      /* corrupt entry → defaults */
    }
  }
  cache.set(k, { raw, value });
  return value;
}

function writeLocal<K extends Key>(k: K, value: Schema[K]) {
  window.localStorage.setItem(lsKey(k), JSON.stringify(value));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: k }));
}

const timers = new Map<Key, ReturnType<typeof setTimeout>>();

export function write<K extends Key>(k: K, value: Schema[K]) {
  writeLocal(k, value);
  window.localStorage.setItem(dirtyKey(k), "1");
  if (!SYNCED.includes(k) || !getEditKey()) return;
  clearTimeout(timers.get(k));
  timers.set(k, setTimeout(() => void push(k), 1200));
}

export function update<K extends Key>(k: K, fn: (cur: Schema[K]) => Schema[K]) {
  write(k, fn(read(k)));
}

async function push(k: Key) {
  try {
    const res = await ownerFetch("/api/state", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: k, value: read(k) }),
    });
    if (!res.ok) return; // stays dirty; retried on next sync
    const { updated_at } = (await res.json()) as { updated_at: string };
    window.localStorage.setItem(seenKey(k), updated_at);
    window.localStorage.removeItem(dirtyKey(k));
  } catch {
    /* offline — stays dirty, retried on 'online' */
  }
}

/** Union two values of the same key — used when a device syncs for the first time. */
export function merge<K extends Key>(k: K, local: Schema[K], remote: Schema[K]): Schema[K] {
  const byId = <T,>(a: T[], b: T[], id: (x: T) => string) => {
    const m = new Map<string, T>();
    for (const x of [...b, ...a]) m.set(id(x), x);
    return [...m.values()];
  };
  switch (k) {
    case "shopping":
      return byId(local as ShoppingEntry[], remote as ShoppingEntry[], (e) => e.id) as Schema[K];
    case "history":
      return byId(local as CookLog[], remote as CookLog[], (h) => `${h.recipeId}@${h.at}`)
        .sort((x, y) => y.at - x.at)
        .slice(0, 300) as Schema[K];
    case "pantry":
    case "staples":
      return [...new Set([...(remote as string[]), ...(local as string[])])] as Schema[K];
    case "plan": {
      const out: Plan = { ...(remote as Plan) };
      for (const [d, items] of Object.entries(local as Plan)) out[d] = byId(items, out[d] || [], (i) => i.id);
      return out as Schema[K];
    }
  }
  return local;
}

let syncing: Promise<void> | null = null;

/**
 * Reconcile every synced key without trusting device clocks:
 * - local unsynced change → merge with the server copy if it moved, then push,
 * - otherwise, server version differs from what we last saw → pull it.
 */
export function syncAll(): Promise<void> {
  if (typeof window === "undefined" || !getEditKey()) return Promise.resolve();
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      const res = await ownerFetch("/api/state");
      if (!res.ok) return;
      const { state } = (await res.json()) as { state: { key: Key; value: unknown; updated_at: string }[] };
      const remote = new Map(state.map((r) => [r.key, r]));
      for (const k of SYNCED) {
        const r = remote.get(k);
        const seen = window.localStorage.getItem(seenKey(k));
        const dirty = window.localStorage.getItem(dirtyKey(k)) === "1";
        if (dirty) {
          // Server changed since we last saw it (another device, or first sync): merge, never overwrite.
          if (r && r.updated_at !== seen) writeLocal(k, merge(k, read(k), r.value as Schema[typeof k]));
          await push(k);
        } else if (r && r.updated_at !== seen) {
          writeLocal(k, r.value as Schema[typeof k]);
          window.localStorage.setItem(seenKey(k), r.updated_at);
        }
      }
    } catch {
      /* offline — local state still works */
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith("rb:")) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** React binding: [value, set]. Server render sees defaults. */
export function useStore<K extends Key>(k: K): [Schema[K], (v: Schema[K] | ((cur: Schema[K]) => Schema[K])) => void] {
  const value = useSyncExternalStore(subscribe, () => read(k), () => DEFAULTS[k]);
  const set = useCallback(
    (v: Schema[K] | ((cur: Schema[K]) => Schema[K])) =>
      write(k, typeof v === "function" ? (v as (c: Schema[K]) => Schema[K])(read(k)) : v),
    [k]
  );
  return [value, set];
}

/** True once the client has hydrated (avoids flashing default/empty state). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
}

/** Current shopping entries (for undo snapshots). */
export const readShopping = () => read("shopping");

// ---------- One-time migration from the previous shopping format ----------

export function migrateLegacy() {
  if (typeof window === "undefined") return;
  const old = window.localStorage.getItem("recipebox_shopping");
  if (!old) return;
  try {
    const items = JSON.parse(old) as { text: string; from: string; recipeId: string; checked: boolean }[];
    const now = Date.now();
    const entries: ShoppingEntry[] = items.map((it, i) => ({
      id: `m${now}${i}`,
      text: it.text,
      recipeId: it.recipeId || null,
      title: it.from || null,
      checked: Boolean(it.checked),
      addedAt: now,
    }));
    update("shopping", (cur) => [...cur, ...entries]);
  } catch {
    /* ignore unreadable legacy data */
  }
  window.localStorage.removeItem("recipebox_shopping");
}

// ---------- Domain helpers ----------

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addToPlan(date: string, recipeId: string, slot: Slot, servings: number | null) {
  update("plan", (plan) => {
    const next: Plan = {};
    // Drop days more than two weeks old so the synced blob stays small.
    const cutoff = dayKey(new Date(Date.now() - 14 * 86400000));
    for (const [d, items] of Object.entries(plan)) if (d >= cutoff && items.length) next[d] = items;
    next[date] = [...(next[date] || []), { id: uid(), recipeId, slot, servings }];
    return next;
  });
}

export function removeFromPlan(date: string, itemId: string) {
  update("plan", (plan) => {
    const items = (plan[date] || []).filter((i) => i.id !== itemId);
    const next = { ...plan };
    if (items.length) next[date] = items;
    else delete next[date];
    return next;
  });
}

// Plain tap water is never bought; "ماء ورد" / "مياه معدنية" are.
const WATER = /^(?:ماء|مياه|ميا)(?:\s+(?:مغل\S*|ساخن\S*|بارد\S*|دافي\S*|مثلج\S*|فاتر\S*|للدقه|للتخفيف|للعجن|للتقديم))*$/;
export const isPlainWater = (line: string) => WATER.test(parseIngredient(line).key);

/**
 * Add scaled ingredient lines (plain water skipped). A recipe keeps one current
 * batch: re-adding it replaces its earlier lines instead of doubling them, and
 * lines that didn't change stay ticked. Returns the entries now on the list.
 */
export function addToShopping(recipeId: string | null, title: string | null, lines: string[]): ShoppingEntry[] {
  const now = Date.now();
  const clean = lines.map((l) => l.trim()).filter((l) => l && !isPlainWater(l));
  const { list, added } = replaceRecipeBatch(read("shopping"), recipeId, title, clean, uid, now);
  write("shopping", list);
  return added;
}

export function logCooked(recipeId: string) {
  update("history", (h) => [{ recipeId, at: Date.now() }, ...h].slice(0, 300));
}

// ---------- Cook-mode progress (device-local, not synced) ----------

export interface CookProgress {
  step: number;
  factor: number;
  at: number;
}

export function getCookProgress(id: string): CookProgress | null {
  try {
    const p = JSON.parse(window.localStorage.getItem(`cook:${id}`) || "null") as CookProgress | null;
    // Stale after 12 hours — you're not still cooking that.
    return p && Date.now() - p.at < 12 * 3600_000 ? p : null;
  } catch {
    return null;
  }
}

export function setCookProgress(id: string, p: CookProgress | null) {
  if (p) window.localStorage.setItem(`cook:${id}`, JSON.stringify(p));
  else window.localStorage.removeItem(`cook:${id}`);
  if (p) window.localStorage.setItem("cook:last", id);
  else if (window.localStorage.getItem("cook:last") === id) window.localStorage.removeItem("cook:last");
}

export function lastCooking(): { id: string; progress: CookProgress } | null {
  if (typeof window === "undefined") return null;
  const id = window.localStorage.getItem("cook:last");
  if (!id) return null;
  const progress = getCookProgress(id);
  return progress ? { id, progress } : null;
}
