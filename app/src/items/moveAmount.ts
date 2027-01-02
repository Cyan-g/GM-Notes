// How many of a stack to move between the pack, a container and the treasury: a single thing goes at once, a stack asks
// (ask.ts askAmount), saying how many there's room for under the character's Carrying capacity rule or in the container.
import type { CharacterSheet, Entry, InventoryLine } from '../model/types'
import { get } from '../data/store'
import { askAmount } from '../app/ask'
import { sheetOrBlank } from '../character/sheetData'
import { gearTotals, loadOf } from '../character/effects'
import { fromTreasury, putInto, staysWhole } from './gear'
import { boxCoinSlots, containerLoad, contentsOf, holdsLbOf, holdsOf, lineSlots, slotInventory } from './items'

/** Where a line goes: the treasury, the pack (out of a container or the treasury), or into a container line. */
export type MoveTo = 'treasury' | 'pack' | InventoryLine

/** Where a line is in its list now: itself, or by its id when the sheet was replaced meanwhile (a sync, an undo). */
export const lineIndex = (list: InventoryLine[] | undefined, l: InventoryLine) => {
  const i = list?.indexOf(l) ?? -1
  return i >= 0 || !l.id ? i : list?.findIndex(x => x.id === l.id) ?? -1
}

/** What a container's contents take of its room, and that room; undefined without a limit. */
function roomIn(s: CharacterSheet, c: InventoryLine): { used: number; room: number } | undefined {
  if (slotInventory(s)) return { used: contentsOf(s, c).reduce((n, l) => n + lineSlots(l, s), 0) + boxCoinSlots(c), room: holdsOf(c, s) }
  const room = holdsLbOf(c, s)
  return room ? { used: containerLoad(s, c), room } : undefined
}

/**
 * How many of line `l` there's room for where it goes, 0 to all of it; undefined when nothing limits it. Found by
 * trying it on a copy of the sheet, so every rule of what weighs and takes slots counts as it does on the sheet.
 */
export function roomFor(pc: Entry, l: InventoryLine, to: MoveTo): number | undefined {
  if (to === 'treasury') return undefined
  const s = sheetOrBlank(pc), stored = lineIndex(s.treasury, l), i = stored >= 0 ? stored : lineIndex(s.inventory, l)
  const c = to === 'pack' ? -1 : lineIndex(s.inventory, to)
  if (i < 0) return undefined
  const plain = JSON.stringify(s), load = (x: CharacterSheet) => loadOf(pc, x, gearTotals(pc, x))
  const before = load(s)
  if (!before && (c < 0 || !roomIn(s, s.inventory[c]))) return undefined
  const ok = (n: number) => {
    const x = JSON.parse(plain) as CharacterSheet, into = c >= 0 ? x.inventory[c] : undefined
    const at = stored >= 0 ? fromTreasury(x, i, n) : i
    if (into || stored < 0) putInto(x, at, into, n)
    const after = load(x), box = into && roomIn(x, into)
    // what it already carried over its capacity is no reason to refuse what adds nothing to it (out of a backpack)
    return (!after || !before || after.carried <= Math.max(after.capacity, before.carried) + 1e-6) && (!box || box.used <= box.room + 1e-6)
  }
  let lo = 0, hi = l.qty
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (ok(mid)) lo = mid; else hi = mid - 1 }
  return lo
}

const nameOf = (l: InventoryLine) => l.label || get(l.item)?.name || l.name || 'it'

/** How many of line `l` to move: all of it when there's nothing to choose, else asked; undefined when cancelled.
 * `one`: a single one was dragged. */
export async function amountToMove(pc: Entry, l: InventoryLine, to: MoveTo, one = false): Promise<number | undefined> {
  const s = sheetOrBlank(pc), stored = lineIndex(s.treasury, l) >= 0
  if (!(l.qty > 1) || staysWhole(stored ? s.treasury! : s.inventory, l)) return l.qty
  if (one) return 1
  const fits = roomFor(pc, l, to), where = to === 'treasury' ? 'the treasury' : to === 'pack' ? 'the inventory' : nameOf(to)
  return askAmount({
    title: `${nameOf(l)}: how many into ${where}?`,
    text: `You have ${l.qty} here.${fits == null || fits >= l.qty ? '' : fits ? ` There's room for ${fits}.` : " There's no room for even one: any would go over the limit."}`,
    yes: 'Move', amount: { max: l.qty, fits },
  })
}
