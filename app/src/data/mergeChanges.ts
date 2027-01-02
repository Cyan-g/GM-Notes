// One side's change merged into what's there now, without the store (data/panelSave.ts uses it for the TaleSpire
// panel, a player's character and the GM's fight; tests/mergeChanges.mjs checks it): what changed from `base` to `next` is taken, key by key, and everything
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

/**
 * A fight (Tracker) with what changed from `base` to `next`: its own parts key by key, and its fighters each by id (a
 * fighter added there is added, one removed there is removed, one changed there takes only its changed parts), in
 * `next`'s order when the order was changed there.
 */
export function mergeFight(now: Obj, base: Obj, next: Obj): Obj {
  const list = (o: Obj) => (Array.isArray(o.combatants) ? (o.combatants as Obj[]) : [])
  const byId = (l: Obj[]) => new Map(l.map(c => [String(c.id), c]))
  const { combatants: _n, ...nowRest } = now, { combatants: _b, ...baseRest } = base, { combatants: _x, ...nextRest } = next
  const out = mergeChanges(nowRest, baseRest, nextRest)
  const was = byId(list(base)), will = byId(list(next)), here = byId(list(now))
  const fighters = new Map<string, Obj>()
  for (const [id, c] of here) {
    if (was.has(id) && !will.has(id)) continue
    const b = was.get(id), x = will.get(id)
    fighters.set(id, b && x ? mergeChanges(c, b, x) : c)
  }
  for (const [id, x] of will) if (!was.has(id) && !fighters.has(id)) fighters.set(id, clone(x))
  const order = (l: Obj[]) => l.map(c => String(c.id)).join('\n')
  const ids = order(list(base)) !== order(list(next)) ? [...will.keys(), ...here.keys()] : [...here.keys(), ...will.keys()]
  out.combatants = [...new Set(ids)].filter(id => fighters.has(id)).map(id => fighters.get(id))
  return out
}
