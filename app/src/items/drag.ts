// Dragging inventory lines (and coin boxes) between the inventory, the Equipped card, the slot grid and the treasury:
// what's being dragged, found again by its line id. Split out of sheet.ts.
import { reactive } from 'vue'
import type { CharacterSheet, Entry, Id } from '../model/types'
import { get } from '../data/store'
import { sheetOf } from '../character/sheetData'

/** The inventory line being dragged: from the inventory, out of the equipped or attunement list, or from the
 * treasury (`i` is then its place in the treasury). */
/** 'coins': a coin box in the slot grid (`i`: the container line it's in, -1 the character's own). */
export type DragFrom = 'inventory' | 'equipped' | 'attuned' | 'treasury' | 'coins'
/** `id`: the dragged line's id, which finds it again however the list changed meanwhile (a live update, a merge). */
export const dragged = reactive<{ pc: Id | null; i: number; from: DragFrom; id?: string; /** One of a stack is dragged (its own box in the slot grid), not all of it. */ one?: boolean }>({ pc: null, i: -1, from: 'inventory' })
const dragList = (s: CharacterSheet | undefined, from: DragFrom) => (from === 'coins' ? undefined : from === 'treasury' ? s?.treasury : s?.inventory)
export function startDrag(ev: DragEvent, pc: Entry, i: number, from: DragFrom, one = false) {
  Object.assign(dragged, { pc: pc.id, i, from, one, id: dragList(sheetOf(pc), from)?.[i]?.id })
  ev.dataTransfer?.setData('text/plain', get(dragList(sheetOf(pc), from)?.[i]?.item)?.name ?? '')
  if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'
}
export const endDrag = () => { dragged.pc = null }
/** What was just dropped, with the drag ended: asking how many of it to move may take a while. */
export function takeDrop(pc: Entry) {
  const line = draggedLine(pc), { from, one } = dragged
  endDrag()
  return line && { line, from, one: !!one }
}
/** The line being dragged, if it belongs to this PC. */
export const draggedLine = (pc: Entry) => { const i = draggedIndex(pc); return i < 0 ? undefined : dragList(sheetOf(pc), dragged.from)?.[i] }
/** Where the dragged line is now in its list (by its id); -1 when it isn't this character's or is gone. */
export function draggedIndex(pc: Entry): number {
  if (dragged.pc !== pc.id) return -1
  const l = dragList(sheetOf(pc), dragged.from)
  if (!l) return -1
  if (!dragged.id) return dragged.i < l.length ? dragged.i : -1
  return l.findIndex(x => x.id === dragged.id)
}
