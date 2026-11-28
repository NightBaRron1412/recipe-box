/** Tags in use, most common first — suggestions for the editor. */
export function knownTags(recipes: { tags: string[] | null }[]): string[] {
  const m = new Map<string, number>();
  for (const r of recipes) for (const t of r.tags || []) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}
