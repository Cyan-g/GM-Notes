// One side's change merged into what's there now, without the store (data/panelSave.ts uses it for the TaleSpire
// panel; tests/mergeChanges.mjs checks it): what changed from `base` to `next` is taken, key by key, and everything
// else stays as it is now, so a change that arrived meanwhile isn't undone.
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

/**
 * `now` with what changed from `base` to `next`, key by key; under the keys in `deeper` (an object in all three) one
 * level further, so two changes to different parts of the sheet both stay.
 */
export function mergeChanges(now: Obj, base: Obj, next: Obj, deeper: Record<string, Record<string, unknown>> = {}): Obj {
  const out: Obj = { ...now }
  for (const k of new Set([...Object.keys(base), ...Object.keys(next)])) {
    if (same(base[k], next[k])) continue
    if (k in deeper && isObj(now[k]) && isObj(base[k]) && isObj(next[k])) out[k] = mergeChanges(now[k] as Obj, base[k] as Obj, next[k] as Obj, deeper[k] as Record<string, Record<string, unknown>>)
    else if (next[k] === undefined) delete out[k]
    else out[k] = clone(next[k])
  }
  return out
}
