/**
 * Deep-merges a per-language strings overlay onto the shared base manifest, reconstructing a full
 * manifest. Mirrors the split logic in build/split-d1-manifests.js:
 *  - objects merge per key (a key lives in exactly one of base/strings),
 *  - arrays merge per index, where a `null` strings slot means "use the base value".
 */
export function mergeManifest(base: unknown, strings: unknown): unknown {
  if (strings === undefined) {
    return base;
  }
  if (Array.isArray(base) && Array.isArray(strings)) {
    const baseArr = base as unknown[];
    return (strings as unknown[]).map((s, i) =>
      s === null ? baseArr[i] : mergeManifest(baseArr[i], s),
    );
  }
  if (
    base &&
    typeof base === 'object' &&
    !Array.isArray(base) &&
    strings &&
    typeof strings === 'object' &&
    !Array.isArray(strings)
  ) {
    const baseObj = base as Record<string, unknown>;
    const stringsObj = strings as Record<string, unknown>;
    const out: Record<string, unknown> = { ...baseObj };
    for (const k of Object.keys(stringsObj)) {
      out[k] = mergeManifest(baseObj[k], stringsObj[k]);
    }
    return out;
  }
  return strings;
}
