// What a shop charges and what it pays, worked out from the entries alone (no store, so the tests can use it).
// A shop sells at the item's value × its markup, or at a stock line's own price. A shop that buys (its "Buys" kinds)
// pays the value ÷ the markup, rounded down, and never more than it charges for the same item: with a markup of 1 or
// more, buying and selling back can't make money. Without a valid markup it buys nothing. What it pays comes out of its
// budget, a till that what it sells fills again; a shop without one has 1000 of the main coin.
import type { Entry, StockLine } from '../model/types'

/** The entry types that may have a shop. */
export const SHOP_TYPES = ['place', 'npc'] as const

/** The place kinds that are shops until the GM removes the shop (`shop: false`). */
export const SHOP_PLACE_KINDS = ['Shop', 'Tavern']

/** Whether an entry has a shop: added with "Add a shop" (the `shop` field), a place of kind Shop or Tavern, or from
 * before "Add a shop", a place with stock, prices, a keeper or kinds it buys. */
export function hasShop(e: Entry | undefined): e is Entry {
  if (!e || !(SHOP_TYPES as readonly string[]).includes(e.type)) return false
  const f = e.fields
  if (f.shop === false) return false
  return f.shop === true || (e.type === 'place' && SHOP_PLACE_KINDS.includes(String(f.placeType ?? ''))) || (Array.isArray(f.stock) && f.stock.length > 0) ||
    f.markup != null || !!f.shopkeeper || shopBuys(e).length > 0
}

/** The markup a shop that starts buying gets when it has none. */
export const DEFAULT_MARKUP = 1.5

/** The item kinds a shop buys (none: it doesn't buy). */
export const shopBuys = (shop: Entry): string[] => (Array.isArray(shop.fields.buys) ? (shop.fields.buys as unknown[]).filter((k): k is string => typeof k === 'string') : [])

/** The shop's markup if buying from it can't lose it money (a number, 1 or more), else undefined. */
export function validMarkup(shop: Entry): number | undefined {
  const m = shop.fields.markup
  return typeof m === 'number' && Number.isFinite(m) && m >= 1 ? m : undefined
}

/** The budget of a shop that has none set, in the main coin (gp). */
export const DEFAULT_BUDGET = 1000

/** The money a shop has for buying from the party (copper): its own, else 1000 of the main coin (`mainCoin`: what one
 * is worth in copper). */
export function shopBudget(shop: Entry, mainCoin = 100): number {
  const b = shop.fields.budget
  return typeof b === 'number' && Number.isFinite(b) ? Math.max(0, b) : DEFAULT_BUDGET * mainCoin
}

const valueOf = (item: Entry | undefined) => {
  const v = item?.fields.value
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined
}

/** A shop's price for a line of its stock: the line's own, else the item's value times the markup (×1 without one). */
export function buyPriceOf(shop: Entry, line: StockLine, item: Entry | undefined): number | undefined {
  if (line.price != null) return line.price
  const v = valueOf(item), m = shop.fields.markup
  return v != null ? Math.round(v * (typeof m === 'number' && Number.isFinite(m) ? m : 1)) : undefined
}

/** Why a shop won't buy an item, or undefined when it will. */
export function wontBuy(shop: Entry, item: Entry | undefined): string | undefined {
  if (!item) return 'Not an item this world knows'
  const kinds = shopBuys(shop)
  if (!kinds.length) return `${shop.name} doesn't buy anything`
  if (!kinds.includes(String(item.fields.kind ?? ''))) return `${shop.name} buys only ${kinds.join(', ')}`
  if (validMarkup(shop) == null) return `${shop.name} has no markup of 1 or more yet`
  if (valueOf(item) == null) return `${item.name} has no value`
  return undefined
}

/** What a shop pays for one of an item (in copper), or undefined when it won't buy it or it's worth nothing to it. */
export function sellPriceOf(shop: Entry, item: Entry | undefined): number | undefined {
  if (wontBuy(shop, item)) return undefined
  let p = Math.floor(valueOf(item)! / validMarkup(shop)!)
  const line = ((shop.fields.stock as StockLine[] | undefined) ?? []).find(l => l.item === item!.id)
  const charge = line ? buyPriceOf(shop, line, item) : undefined
  if (charge != null) p = Math.min(p, charge)
  return p > 0 ? p : undefined
}

/** The stock after the shop bought one of an item: one more on its line (a line without a count stays unlimited), or
 * a new line of one, sold at the shop's price. */
export function stockAfterBuying(stock: readonly StockLine[] | undefined, item: string): StockLine[] {
  const out = (stock ?? []).map(l => ({ ...l }))
  const l = out.find(x => x.item === item)
  if (!l) out.push({ item, stock: 1 })
  else if (l.stock != null) l.stock += 1
  return out
}
