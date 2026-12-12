// A player's side of the board: what the GM shows right now (only while connected to the GM's live session; an older
// board than the one held is ignored), and buying or selling there. Nothing changes here when a trade goes through:
// the GM's app does it on its copy of the character, and the change comes back the way the GM's changes to a character
// always do (sync/playerCharacters.ts). What a shop pays is worked out here only to show it; the GM's app decides.
import { reactive, watch } from 'vue'
import type { Entry, InventoryLine, StockLine } from '../model/types'
import { get, state } from '../data/store'
import { desktop } from '../storage/desktop'
import { live } from '../sync/live'
import { sheetOf } from '../character/sheetData'
import { sellPriceOf, wontBuy } from '../items/shopPrices'
import { formatMoney } from '../rules/rules'
import { readBoard, type BoardLine, type BoardShop, type TradeAnswer } from './protocol'

/** The board as the GM shows it, while connected; `busy`: the trades waiting for the GM's answer (by button key). */
export const playerBoard = reactive({ board: null as BoardShop | null, busy: new Set<string>() })

if (desktop?.live?.onBoard) desktop.live.onBoard(text => {
  const b = readBoard(text)
  if (b === undefined) return
  if (b && playerBoard.board && b.rev < playerBoard.board.rev && b.id === playerBoard.board.id) return
  playerBoard.board = b
})
// not connected: nothing on the board (it comes again on connecting)
watch(() => live.player.state, s => { if (s !== 'connected') playerBoard.board = null })

/** The shop on the board as an entry, for the prices (shopPrices.ts): its stock lines at the GM's prices. */
function shopLike(b: BoardShop): Entry {
  const stock: StockLine[] = b.lines.map(l => ({ item: l.item.id, price: l.price, stock: l.stock }))
  return { id: b.id, type: 'place', name: b.name, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '',
    fields: { shop: true, buys: b.buys, ...(b.markup != null ? { markup: b.markup } : {}), stock } } as Entry
}

/** Why a character can't buy a line now, or undefined when they can. */
export function cantBuyHere(pc: Entry | undefined, l: BoardLine): string | undefined {
  if (!pc) return 'Open your character first'
  if (l.stock === 0) return 'Sold out'
  if (l.price == null) return 'No price: ask the GM'
  const purse = sheetOf(pc)?.money ?? 0
  return purse < l.price ? `${pc.name} has ${formatMoney(purse)}` : undefined
}

/** What the shop on the board pays for one of an inventory line, or why it won't buy it. */
export function sellOffer(pc: Entry, i: number): { price?: number; why?: string } {
  const b = playerBoard.board
  if (!b) return { why: 'Nothing on the board' }
  const s = sheetOf(pc), l: InventoryLine | undefined = s?.inventory?.[i]
  if (!l?.item || !(l.qty > 0)) return { why: 'Not something the shop can buy' }
  const shop = shopLike(b), item = get(l.item)
  const no = wontBuy(shop, item)
  if (no) return { why: no }
  if (l.equipped || l.attuned) return { why: 'Take it off first' }
  if (l.id && s!.inventory.some(x => x.inside === l.id)) return { why: 'Empty it first' }
  const price = sellPriceOf(shop, item)
  if (price == null) return { why: `Worth nothing to ${b.name}` }
  return b.budget != null && price > b.budget ? { why: `${b.name} can't pay ${formatMoney(price)} right now` } : { price }
}

/** Send a trade to the GM's app and say how it went. */
async function trade(key: string, body: Record<string, unknown>): Promise<TradeAnswer> {
  if (!desktop?.live?.trade || !state.worldId) return { error: 'Not connected to the GM.' }
  playerBoard.busy.add(key)
  try {
    const r = await desktop.live.trade(JSON.stringify({ world: state.worldId, rev: playerBoard.board?.rev, ...body }))
    return r.ok && r.note ? { ok: true, note: r.note } : { error: r.error ?? 'No answer from the GM.' }
  } finally { playerBoard.busy.delete(key) }
}
/** Buy one of a line of the shop on the board. */
export const buyHere = (pc: Entry, l: BoardLine) => trade(`buy:${l.at}`, { character: pc.id, action: 'buy', at: l.at, item: l.item.id, price: l.price })
/** Sell one of an inventory line to the shop on the board. */
export function sellHere(pc: Entry, i: number) {
  const l = sheetOf(pc)?.inventory?.[i]
  if (!l?.item) return Promise.resolve<TradeAnswer>({ error: 'Not something the shop can buy' })
  return trade(`sell:${l.id ?? i}`, { character: pc.id, action: 'sell', line: l.id ?? i, item: l.item, price: sellOffer(pc, i).price })
}
