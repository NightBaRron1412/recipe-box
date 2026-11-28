import { timingSafeEqual } from "crypto";
import type { NextRequest } from "next/server";

/** Owner check shared by write routes: x-edit-key must match EDIT_KEY (constant-time). */
export function isOwner(req: NextRequest): boolean {
  const key = process.env.EDIT_KEY;
  const got = req.headers.get("x-edit-key");
  if (!key || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}
