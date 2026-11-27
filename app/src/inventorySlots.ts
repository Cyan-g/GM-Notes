// Inventory slots (the Ruleset's "Carrying capacity: Inventory slots", Shadowdark's gear slots): what a stack of an
// item and the coins take. Pure, for the tests: node --experimental-strip-types tests/inventorySlots.mjs

/**
 * The slots a stack takes: each piece's share times how many, rounded up for the stack on its own (Shadowdark: 21
 * arrows at 20 a slot take 2, 4 rations at 3 a slot take 2), and at least one. None for an empty stack or for
 * something that takes no slot (the first backpack, a holy symbol).
 */
export function stackSlots(qty: number, perPiece: number): number {
  if (!(qty > 0) || !(perPiece > 0)) return 0
  // a hair under, so 20 × 0.05 is 1 slot and 3 × 0.3333 is 1, not 2 and 1
  return Math.max(1, Math.ceil(qty * perPiece - 1e-6))
}

/** The slots coins take: 100 to a slot, the first 100 free. */
export const coinSlots = (coins: number) => Math.max(0, Math.ceil((coins - 100) / 100 - 1e-9))

/** A box in the slot grid: an inventory line (or the coins) and how many slots it covers. */
export interface SlotBox { key: string; size: number }
/** A box's piece on one row of the grid: a box that runs past a row's end goes on at the next row's start. */
export interface SlotPiece { key: string; row: number; col: number; span: number; first: boolean; last: boolean }

/**
 * The slot grid: boxes one after another in their order, `cols` cells to a row, `capacity` cells in all. A box that
 * runs past a row's end is cut into pieces, so the order stays exact and the cells add up to the capacity. From the
 * first box that doesn't fit in the cells left, the rest are over capacity (the order says what's left behind).
 */
export function layoutSlots(boxes: SlotBox[], capacity: number, cols: number) {
  const pieces: SlotPiece[] = [], over: string[] = []
  let p = 0
  for (const b of boxes) {
    if (b.size <= 0) continue
    if (over.length || p + b.size > capacity) { over.push(b.key); continue }
    let left = b.size
    while (left > 0) {
      const row = Math.floor(p / cols), col = p % cols, span = Math.min(left, cols - col)
      pieces.push({ key: b.key, row, col, span, first: left === b.size, last: left === span })
      p += span; left -= span
    }
  }
  const free: { row: number; col: number }[] = []
  for (let q = p; q < capacity; q++) free.push({ row: Math.floor(q / cols), col: q % cols })
  return { pieces, over, free, used: p, rows: Math.max(1, Math.ceil(capacity / cols)) }
}
