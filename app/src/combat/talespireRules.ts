// The tracker and TaleSpire, as rules without the store (src/combat/talespire.ts runs them; tests/talespireRules.mjs
// checks them): what the panel in TaleSpire sends (TsNews) and how it adds up (the board as known), which fighter a
// mini belongs to, the HP an enemy is offered from its mini, and the steps
// that bring the tracker's turn to TaleSpire's.

/** A mini as TaleSpire last told it: its name and HP (the HP may be unknown until TaleSpire says). */
export interface TsMini { id: string; name: string; hp?: number; max?: number }
/** What the panel in TaleSpire sends GM Notes (POST /ts), in the panel's DM mode only. */
export type TsNews =
  /** Minis it looked up (those in the initiative order, and the ones the GM selected), with their HP. */
  | { kind: 'minis'; minis: TsMini[] }
  /** TaleSpire's initiative order (mini ids) and whose turn it is (null before it starts). */
  | { kind: 'queue'; order: string[]; active: string | null }
  | { kind: 'hp'; id: string; hp: number; max: number }
  | { kind: 'name'; id: string; name: string }
  | { kind: 'removed'; id: string }
  /** The minis the GM has selected in TaleSpire now (ids; none: an empty list). */
  | { kind: 'selected'; ids: string[] }
  /** A link picked in the panel: GM Notes links fighter `fighter` to mini `mini` (or none). */
  | { kind: 'link'; fighter: string; mini: string | null }
/** The board as GM Notes knows it from the panel's news: never saved. */
export interface TsBoard { minis: Record<string, TsMini>; order: string[]; active: string | null
  /** The minis selected in TaleSpire now: a fighter's right-click menu links one. */
  selected: string[] }

export const emptyBoard = (): TsBoard => ({ minis: {}, order: [], active: null, selected: [] })

/** The board after one piece of news (anything not understood changes nothing). */
export function applyNews(b: TsBoard, n: unknown): TsBoard {
  const m = n as TsNews
  if (!m || typeof m !== 'object') return b
  if (m.kind === 'minis' && Array.isArray(m.minis)) {
    const minis = { ...b.minis }
    for (const x of m.minis) if (x && typeof x.id === 'string') minis[x.id] = { ...minis[x.id], ...x, name: String(x.name ?? minis[x.id]?.name ?? '') }
    return { ...b, minis }
  }
  if (m.kind === 'queue' && Array.isArray(m.order)) return { ...b, order: m.order.map(String), active: m.active == null ? null : String(m.active) }
  if (m.kind === 'hp' && typeof m.id === 'string' && Number.isFinite(m.hp)) return { ...b, minis: { ...b.minis, [m.id]: { ...(b.minis[m.id] ?? { id: m.id, name: '' }), hp: m.hp, max: Number.isFinite(m.max) ? m.max : undefined } } }
  if (m.kind === 'name' && typeof m.id === 'string' && b.minis[m.id]) return { ...b, minis: { ...b.minis, [m.id]: { ...b.minis[m.id], name: String(m.name) } } }
  if (m.kind === 'removed' && typeof m.id === 'string') {
    const { [m.id]: _gone, ...minis } = b.minis
    return { ...b, minis, order: b.order.filter(x => x !== m.id), active: b.active === m.id ? null : b.active, selected: b.selected.filter(x => x !== m.id) }
  }
  if (m.kind === 'selected' && Array.isArray(m.ids)) return { ...b, selected: m.ids.map(String) }
  return b
}

/** A mini in a menu, told apart from others of its name: "Goblin · 2 / 7 HP · 2nd in TaleSpire's order". */
export function miniLabel(m: TsMini, b: TsBoard): string {
  const i = b.order.indexOf(m.id)
  const nth = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`
  return [m.name || 'A mini without a name', m.hp != null ? `${m.hp}${m.max ? ` / ${m.max}` : ''} HP` : '', i >= 0 ? `${nth(i + 1)} in TaleSpire's order` : 'selected'].filter(Boolean).join(' · ')
}

/** The part of a fighter these rules need. */
export interface Linkable { id: string; name: string; tsMini?: string }
const plain = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * The fighter a mini belongs to: the one linked to it, else the only fighter of its name that isn't linked to
 * another mini (so a party whose minis carry their characters' names follows without linking).
 */
export function fighterOf<C extends Linkable>(miniId: string, mini: TsMini | undefined, fighters: C[]): C | undefined {
  const linked = fighters.find(c => c.tsMini === miniId)
  if (linked || !mini?.name) return linked
  const same = fighters.filter(c => !c.tsMini && plain(c.name) === plain(mini.name))
  return same.length === 1 ? same[0] : undefined
}

/**
 * The HP an enemy is offered from its mini ("TaleSpire: 22 / 111"): only when the mini's HP is known and differs from
 * the tracker's, and the GM didn't set this same value aside (`ignored`, the mini's HP they dismissed).
 */
export function hpOffer(trackerHp: number | undefined, mini: TsMini | undefined, ignored?: number): { hp: number; max?: number } | undefined {
  if (!mini || mini.hp == null || !Number.isFinite(mini.hp)) return undefined
  if (mini.hp === trackerHp || mini.hp === ignored) return undefined
  return { hp: mini.hp, max: mini.max || undefined }
}

/**
 * How the tracker's turn gets to fighter `target` (an index): steps of Next (+1) or Previous (-1), the shorter way
 * round, so end-of-turn rules (rounds counting down, a new round) run as if the GM pressed them; 0 when it's there.
 */
export function turnSteps(current: number, target: number, n: number): number {
  if (n <= 0 || target < 0 || target >= n || current === target) return 0
  if (current < 0) return 1
  const ahead = (target - current + n) % n
  return ahead <= n - ahead ? ahead : -(n - ahead)
}
