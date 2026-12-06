// A sale between a shop and a character, one item at a time: the shop's page ("Sell to …") and the board use these.
// Buying takes the price from the purse (counted coins give change), puts the item in the inventory and takes one
// from the stock. Selling takes one off an inventory line, pays what the shop pays (shopPrices.ts) and adds it to the
// stock. What the shop pays comes out of its budget, what it sells goes into it. Each returns a note saying what happened and an undo that puts the character and the shop back.
import type { Copper, Entry, Id, StockLine } from '../model/types'
import { changed, setField } from '../data/edit'
import { get } from '../data/store'
import { currency, formatMoney, mainCoin } from '../rules/rules'
import { formatPurse, type Purse } from '../rules/money'
import { restoreSheet, snapSheet } from '../app/undoNote'
import { editSheet, sheetOf, stackItem } from '../character/sheetData'
import { changeMoney } from './items'
import { buyPriceOf, hasShop, sellPriceOf, shopBudget, stockAfterBuying, wontBuy } from './shopPrices'

export type Trade = { ok: true; note: string; undo: () => void } | { ok: false; why: string }

/** A line of a shop's table (components/items/ShopTable.vue): the item (and, for one this world may not have, its
 * name, kind and card text), what it costs, its own price if it has one, and how many are left. */
export interface ShopRow { item: Id; name?: string; kind?: string; summary?: string; price?: Copper; own?: Copper; stock?: number }

/** A shop's stock as its table's rows. */
export const stockRows = (shop: Entry): ShopRow[] => stockOf(shop).map(l => {
  const it = get(l.item)
  return { item: l.item, name: it?.name, kind: it?.fields.kind as string | undefined, price: buyPriceOf(shop, l, it), own: l.price, stock: l.stock }
})

/** Give a place or an NPC a shop (empty until items are added). */
export const addShop = (e: Entry) => setField(e, 'shop', true)
/** Take a shop off: its stock, prices, what it buys, its budget and its keeper. A Shop or Tavern place keeps
 * `shop: false`, as its kind alone would make it a shop again. */
export function removeShop(e: Entry) {
  const f = e.fields as Record<string, unknown>
  for (const k of ['shop', 'stock', 'markup', 'buys', 'budget', 'shopkeeper']) delete f[k]
  if (hasShop(e)) f.shop = false
  changed(e)
}
/** Change a line of the stock: an empty price or count is no price of its own, or no end. */
export function setStockLine(shop: Entry, i: number, patch: Partial<StockLine>) {
  const next = stockOf(shop).map((l, j) => {
    if (j !== i) return l
    const n: StockLine = { ...l, ...patch }
    if (n.price == null) delete n.price
    if (n.stock == null) delete n.stock
    return n
  })
  setField(shop, 'stock', next)
}
export const removeStockLine = (shop: Entry, i: number) => setField(shop, 'stock', stockOf(shop).filter((_, j) => j !== i))
export const addStockLine = (shop: Entry, item: Id) => setField(shop, 'stock', [...stockOf(shop), { item }])

const stockOf = (shop: Entry) => (shop.fields.stock as StockLine[] | undefined) ?? []
const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))
/** The shop's budget now (copper). */
export const budgetOf = (shop: Entry) => shopBudget(shop, mainCoin())
/** What the shop's stock and budget are now, for the undo. */
const snapShop = (shop: Entry) => ({ stock: copy(shop.fields.stock as StockLine[] | undefined), budget: shop.fields.budget as number | undefined })

/** The coins that went and came back, said after the price ("2 gp, 5 sp back"), or the ones that came in for a sale
 * ("5 sp"); nothing without counted coins. */
function coinsText(pc: Entry, before: ReturnType<typeof snapSheet>): string {
  if (!before?.coins) return ''
  const now = sheetOf(pc), c = currency(), gave: Purse = {}, back: Purse = {}
  for (const x of c.coins) { const d = (before.coins[x.abbr] ?? 0) - (now?.coins?.[x.abbr] ?? 0); if (d > 0) gave[x.abbr] = d; else if (d < 0) back[x.abbr] = -d }
  const parts = [Object.keys(gave).length ? formatPurse(gave, c) : '', Object.keys(back).length ? `${formatPurse(back, c)}${Object.keys(gave).length ? ' back' : ''}` : ''].filter(Boolean)
  return parts.length ? `: ${parts.join(', ')}` : ''
}

/** The undo for both sides: the character's sheet and the shop's stock and budget as they were. */
function undoOf(pc: Entry, shop: Entry, sheet: ReturnType<typeof snapSheet>, was: ReturnType<typeof snapShop>) {
  return () => {
    restoreSheet(pc, sheet)()
    if (was.stock) shop.fields.stock = was.stock
    else delete shop.fields.stock
    if (was.budget != null) shop.fields.budget = was.budget
    else delete shop.fields.budget
    changed(shop)
  }
}

/** Why a character can't buy a line of the stock now, or undefined when they can. */
export function cantBuy(pc: Entry, shop: Entry, i: number): string | undefined {
  const l = stockOf(shop)[i]
  if (!l) return 'Not in the stock any more'
  if (l.stock === 0) return 'Sold out'
  const price = buyPriceOf(shop, l, get(l.item))
  if (price == null) return 'No price'
  const purse = sheetOf(pc)?.money ?? 0
  if (purse < price) return `${pc.name} has ${formatMoney(purse)}`
  return undefined
}

/** A character buys one of a line of the shop's stock (by its place in the stock). */
export function buyFromShop(pc: Entry, shop: Entry, i: number): Trade {
  const why = cantBuy(pc, shop, i)
  if (why) return { ok: false, why }
  const l = stockOf(shop)[i], price = buyPriceOf(shop, l, get(l.item))!
  const sheet = snapSheet(pc), was = snapShop(shop)
  let paid = false
  editSheet(pc, s => { paid = changeMoney(s, -price); if (paid) stackItem(s, l.item, 1) })
  if (!paid) { restoreSheet(pc, sheet)(); return { ok: false, why: `${pc.name} can't pay ${formatMoney(price)} with the coins they have` } }
  if (l.stock != null) l.stock = Math.max(0, l.stock - 1)
  shop.fields.budget = budgetOf(shop) + price
  changed(shop)
  return { ok: true, note: `${pc.name} bought ${get(l.item)?.name ?? 'an item'} for ${formatMoney(price)}${coinsText(pc, sheet)}`, undo: undoOf(pc, shop, sheet, was) }
}

/** Why a character can't sell (one of) an inventory line to the shop, or undefined when they can. */
export function cantSell(pc: Entry, shop: Entry, lineIndex: number): string | undefined {
  const s = sheetOf(pc), l = s?.inventory?.[lineIndex]
  if (!l || !(l.qty > 0)) return 'Not in the inventory any more'
  const item = l.item ? get(l.item) : undefined
  const no = wontBuy(shop, item)
  if (no) return no
  if (l.equipped || l.attuned) return 'Take it off first'
  if (l.id && s!.inventory.some(x => x.inside === l.id)) return 'Empty it first'
  const price = sellPriceOf(shop, item)
  if (price == null) return `${item!.name} is worth nothing to ${shop.name}`
  if (price > budgetOf(shop)) return `${shop.name} can't pay ${formatMoney(price)} right now`
  return undefined
}

/** A character sells one of an inventory line (by its place in the inventory) to the shop. */
export function sellToShop(pc: Entry, shop: Entry, lineIndex: number): Trade {
  const why = cantSell(pc, shop, lineIndex)
  if (why) return { ok: false, why }
  const s = sheetOf(pc)!, item = get(s.inventory[lineIndex].item)!, price = sellPriceOf(shop, item)!
  const sheet = snapSheet(pc), was = snapShop(shop)
  editSheet(pc, x => {
    const l = x.inventory[lineIndex]
    l.qty -= 1
    if (l.qty <= 0) x.inventory.splice(lineIndex, 1)
    changeMoney(x, price)
  })
  shop.fields.stock = stockAfterBuying(stockOf(shop), item.id)
  shop.fields.budget = budgetOf(shop) - price
  changed(shop)
  return { ok: true, note: `${pc.name} sold ${item.name} for ${formatMoney(price)}${coinsText(pc, sheet)}`, undo: undoOf(pc, shop, sheet, was) }
}
