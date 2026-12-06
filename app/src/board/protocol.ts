// What travels between the GM's app and the players' apps for the board, in a live session (electron/live.cjs): the
// board itself (GM → every player, a `board` event) and a buy or sell at it (player → GM, POST /trade, answered once
// the GM's app has done it or said why not). Plain data, read with care on the receiving side: a board from an older or
// newer app may have parts this one doesn't know.
import type { Copper, Id } from '../model/types'
import type { ShopRow } from '../items/shop'

/** An item as the board shows it: enough for its row and card, even before the player's world has the entry. */
export interface BoardItem {
  id: Id
  name: string
  kind?: string
  /** Its value (copper), for the card. */
  value?: number
  weight?: number
  /** Its card text, without the GM's secrets. */
  summary?: string
}

/** A line of a shop's stock on the board, at its place in the shop's stock (`at`), so a buy names the right line. */
export interface BoardLine { at: number; item: BoardItem; price?: Copper; stock?: number }

/** A shop on the board: its stock without the GM-only items, what it buys, and at what share. */
export interface BoardShop {
  kind: 'shop'
  /** The shop's entry. */
  id: Id
  name: string
  keeper?: string
  lines: BoardLine[]
  /** The item kinds it buys (none: it doesn't). */
  buys: string[]
  /** Its markup, when it buys (what it pays is the value ÷ this, never more than it charges). */
  markup?: number
  /** The money it has for buying (copper), when it buys: Sell is off for what it can't pay. Not shown to players. */
  budget?: Copper
  /** Counts up with every change, so an app keeps only the newest. */
  rev: number
}

/** A shop on the board as its table's rows (components/items/ShopTable.vue), in the order of its lines. */
export const boardRows = (b: BoardShop): ShopRow[] => b.lines.map(l => ({ item: l.item.id, name: l.item.name, kind: l.item.kind, summary: l.item.summary, price: l.price, stock: l.stock }))

/** What the board can show. Only shops so far; more kinds join this union. */
export type Board = BoardShop

/** A player's buy or sell at the board. `world`: the player's world ID; `character`: the character's ID there;
 * `price`: what the player saw it cost or pay (a trade at another price is turned down). */
export type TradeRequest = { world: string; character: Id; rev?: number; price?: Copper } & (
  | { action: 'buy'; /** The stock line, by its place in the shop's stock. */ at: number; item: Id }
  | { action: 'sell'; /** The inventory line, by its id (or its place without one). */ line: string | number; item: Id }
)

/** How a trade went. */
export type TradeAnswer = { ok: true; note: string } | { error: string }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** A board read from the GM's JSON text: what it shows, null when it was taken down, undefined when it can't be read
 * (or is a kind this app doesn't know yet). */
export function readBoard(text: string): Board | null | undefined {
  let x: unknown
  try { x = JSON.parse(text) } catch { return undefined }
  if (x === null) return null
  if (!isObj(x) || x.kind !== 'shop' || !str(x.id) || !Array.isArray(x.lines)) return undefined
  const lines: BoardLine[] = []
  for (const l of x.lines) {
    if (!isObj(l) || !isObj(l.item) || num(l.at) == null || !str(l.item.id)) continue
    const it = l.item
    lines.push({ at: num(l.at)!, price: num(l.price), stock: num(l.stock),
      item: { id: str(it.id)!, name: str(it.name) ?? '?', kind: str(it.kind), value: num(it.value), weight: num(it.weight), summary: str(it.summary) } })
  }
  return { kind: 'shop', id: str(x.id)!, name: str(x.name) ?? '', keeper: str(x.keeper), lines,
    buys: Array.isArray(x.buys) ? x.buys.filter((k): k is string => typeof k === 'string') : [], markup: num(x.markup), budget: num(x.budget), rev: num(x.rev) ?? 0 }
}

/** A trade read from a player's request, or undefined when it isn't one. */
export function readTrade(x: unknown): (TradeRequest & { id: number }) | undefined {
  if (!isObj(x) || num(x.id) == null || !str(x.world) || !str(x.character) || !str(x.item)) return undefined
  const base = { id: num(x.id)!, world: str(x.world)!, character: str(x.character)!, item: str(x.item)!, rev: num(x.rev), price: num(x.price) }
  if (x.action === 'buy' && num(x.at) != null) return { ...base, action: 'buy', at: num(x.at)! }
  if (x.action === 'sell' && (str(x.line) != null || num(x.line) != null)) return { ...base, action: 'sell', line: (str(x.line) ?? num(x.line))! }
  return undefined
}
