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

/** A box in the slot grid: an inventory line (or the coins) and how many slots it covers. One that `split`s (the
 * coins) fills the cells left and only the rest is over capacity. */
export interface SlotBox { key: string; size: number; split?: boolean }
/** A box's piece on one row of the grid: a box that runs past a row's end goes on at the next row's start. */
/** `down`: the piece runs down its column (`span` rows), as in a grid filled column by column. */
export interface SlotPiece { key: string; row: number; col: number; span: number; first: boolean; last: boolean; down?: boolean }

/**
 * The slot grid: boxes one after another in their order, `cols` cells to a row, `capacity` cells in all. A box that
 * runs past a row's end is cut into pieces, so the order stays exact and the cells add up to the capacity. From the
 * first box that doesn't fit in the cells left, the rest are over capacity (the order says what's left behind); a box
 * that splits takes the cells left and only its rest is over (`cut`: how many of its slots).
 */
export function layoutSlots(boxes: SlotBox[], capacity: number, cols: number, byColumn = false) {
  // by column: the slots run down the first column, then the next (10 slots in 2: 1–5, 6–10), a box down its column
  const rowsOf = Math.max(1, Math.ceil(capacity / cols))
  const cell = (q: number) => (byColumn ? { row: q % rowsOf, col: Math.floor(q / rowsOf) } : { row: Math.floor(q / cols), col: q % cols })
  const pieces: SlotPiece[] = [], over: string[] = [], cut: Record<string, number> = {}
  let p = 0
  for (const b of boxes) {
    if (b.size <= 0) continue
    let size = b.size
    if (!over.length && b.split && p < capacity && p + size > capacity) { cut[b.key] = p + size - capacity; size = capacity - p }
    if (over.length || p + size > capacity) { over.push(b.key); continue }
    let left = size
    while (left > 0) {
      const { row, col } = cell(p), span = Math.min(left, byColumn ? rowsOf - row : cols - col)
      pieces.push({ key: b.key, row, col, span, first: left === size, last: left === span, ...(byColumn ? { down: true } : {}) })
      p += span; left -= span
    }
    if (cut[b.key]) over.push(b.key)
  }
  const free: { row: number; col: number }[] = []
  for (let q = p; q < capacity; q++) free.push(cell(q))
  return { pieces, over, cut, free, used: p, rows: rowsOf }
}
