// Packs (an item whose Contents list what it holds: an Explorer's Pack, a Crawling Kit) and putting items in an
// inventory. A pack never sits in an inventory whole: it comes unpacked, its container (the pack itself if it's one,
// else the Backpack among its contents) holding the rest. Every way of adding an item goes through putUnpacked: the
// creator's starting gear, the shop, Give, the inventory's add and crafting.
import type { Equipment, Id, InventoryLine } from '../model/types'
import { get } from '../data/store'
import { canStack, newLineId } from '../character/sheetData'

/** One thing a pack holds as it goes into an inventory: an item, or a name the world has no item for. */
export interface PackPart { item?: Id; name?: string; amount?: number }

const isBox = (id: Id | undefined) => get(id)?.fields.kind === 'Container'

/** What an item holds as a pack (its Contents): the world's items, else their names; nothing if it isn't a pack. */
export function packParts(id: Id | undefined): PackPart[] {
  const lines = (get(id)?.fields.contents as Equipment | undefined)?.items ?? []
  return lines.flatMap((x): PackPart[] => {
    const amount = (x.amount ?? 1) > 1 ? { amount: x.amount } : {}
    if (x.item && get(x.item)) return [{ item: x.item, ...amount }]
    return x.name ? [{ name: x.name, ...amount }] : []
  })
}

/**
 * Put n of one thing in an inventory, in a place (the pack, or a container line by its id): onto a plain line of it
 * there (canStack: not equipped, named or noted), else as a new line. A container is always a line of its own (what
 * goes in it points at it). A negative n takes some off a line of it there that isn't equipped (a plain one first),
 * and never adds one. Returns the line.
 */
export function putItem(inv: InventoryLine[], part: PackPart, n: number, inside?: string): InventoryLine | undefined {
  const here = (x: InventoryLine) => (x.inside ?? '') === (inside ?? '') && (part.item ? x.item === part.item : !x.item && x.name === part.name)
  const line: InventoryLine = { id: newLineId(), ...(part.item ? { item: part.item } : { name: part.name ?? '?' }), qty: n, ...(inside ? { inside } : {}) }
  const plain = (x: InventoryLine) => here(x) && (part.item ? canStack(x, line) : !x.equipped && !x.label && !x.note)
  if (n < 0) {
    const l = inv.find(plain) ?? inv.find(x => here(x) && !x.equipped)
    if (l) l.qty = (l.qty || 0) + n
    return l
  }
  const same = !isBox(part.item) && inv.find(plain)
  if (same) { same.qty = (same.qty || 0) + n; return same }
  inv.push(line)
  return line
}

/**
 * Put n of an item in an inventory (putItem), a pack unpacked: each one's container goes where the pack would and
 * holds the rest of its contents (no container among them: they go where the pack would). `parts`: what the pack holds
 * (default its Contents, packParts). Taking some off (a negative n) takes off the item itself.
 */
export function putUnpacked(inv: InventoryLine[], id: Id, n: number, parts: PackPart[] = packParts(id), inside?: string) {
  if (!parts.length || n <= 0) { putItem(inv, { item: id }, n, inside); return }
  for (let i = 0; i < n; i++) {
    // the pack itself if it's a container, else the Backpack among its contents
    const box = isBox(id) ? undefined : parts.find(p => isBox(p.item))
    const boxId = isBox(id) ? id : box?.item
    const into = boxId ? putItem(inv, { item: boxId }, 1, inside)?.id : inside
    for (const p of parts) if (p !== box) putItem(inv, p, p.amount ?? 1, into)
  }
}
