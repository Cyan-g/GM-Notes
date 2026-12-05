// The GM's side of the board: what the GM shows the table during a live session (a shop for now), sent to every
// connected player (board/protocol.ts) and sent again whenever it changes; and the players' buys and sells at it,
// done here on the GM's copy of their character (items/shop.ts) and answered. The change to the character goes back
// to the player's app the way every GM change to a player's character does (sync/playerCharacters.ts).
// What's on the board is kept in this world's settings on this computer (meta.board, never synced or published), so
// it's still up after a restart; it reaches players only while the GM hosts.
import { computed, reactive, watch } from 'vue'
import type { Entry, Id, InventoryLine, StockLine } from '../model/types'
import { db, get, state, touch } from '../data/store'
import { stripSecrets } from '../model/text'
import { desktop } from '../storage/desktop'
import { live } from '../sync/live'
import { shareCharactersSoon } from '../sync/playerCharacters'
import { noteUndo, undoNote } from '../app/undoNote'
import { editSheet, sheetOf } from '../character/sheetData'
import { buyFromShop, sellToShop } from '../items/shop'
import { buyPriceOf, sellPriceOf, shopBuys, validMarkup } from '../items/shopPrices'
import { readTrade, type Board, type BoardShop, type TradeAnswer, type TradeRequest } from './protocol'

const isShop = (e: Entry | undefined): e is Entry => e?.type === 'place' && ['Shop', 'Tavern'].includes(String(e.fields.placeType ?? ''))

/** The shop on the board, if the board shows one that's still a shop. */
export const boardShop = computed(() => { const b = state.db?.meta.board; return b?.kind === 'shop' && isShop(get(b.id)) ? get(b.id)! : undefined })
/** Whether this shop is the one on the board. */
export const onBoard = (shop: Entry) => boardShop.value?.id === shop.id

/** Show a shop on the board (what was there goes). */
export function showOnBoard(shop: Entry) {
  db().meta.board = { kind: 'shop', id: shop.id }
  touch()
}
/** Take the board down. */
export function clearBoard() {
  delete db().meta.board
  touch()
}

/** Counts up with every board sent: a player's app keeps only the newest (from the clock, so a restart counts on). */
let rev = Date.now()

/** A shop as players see it on the board: only the items they may know of (GM-only ones stay off). */
export function boardOf(shop: Entry): BoardShop {
  const lines: BoardShop['lines'] = []
  ;((shop.fields.stock as StockLine[] | undefined) ?? []).forEach((l, at) => {
    const it = get(l.item)
    if (!it || it.visibility !== 'known') return
    const f = it.fields
    lines.push({
      at, price: buyPriceOf(shop, l, it), stock: l.stock,
      item: { id: it.id, name: it.name, kind: f.kind as string | undefined, value: f.value as number | undefined, weight: f.weight as number | undefined,
        summary: f.summary ? stripSecrets(String(f.summary)).trim() || undefined : undefined },
    })
  })
  const keeper = get(shop.fields.shopkeeper as Id | undefined)
  return {
    kind: 'shop', id: shop.id, name: shop.name, ...(keeper?.visibility === 'known' ? { keeper: keeper.name } : {}), lines,
    buys: validMarkup(shop) ? shopBuys(shop) : [], ...(validMarkup(shop) ? { markup: validMarkup(shop) } : {}), rev: 0,
  }
}
/** The board as it is now (without its rev), to tell when it changed. */
const current = computed<Board | null>(() => (boardShop.value ? boardOf(boardShop.value) : null))

// ---- sending: on every change (once edits pause a moment), and to players when hosting starts ----
let timer: number | undefined
let lastSent = ''
async function send() {
  if (!desktop?.live?.setBoard || !live.host.hosting || state.db?.follow) return
  const b = current.value
  const key = JSON.stringify(b)
  if (key === lastSent) return
  const r = await desktop.live.setBoard(b ? JSON.stringify({ ...b, rev: ++rev }) : null)
  if (r.ok) lastSent = key
}
watch([current, () => live.host.hosting], ([, hosting], [, was]) => {
  if (hosting && !was) lastSent = ''
  clearTimeout(timer)
  timer = window.setTimeout(send, 300)
}, { deep: true })

// ---- trades: a player's buy or sell, done on the GM's copy of their character ----

/** This session's sales at the board, newest first (gone when the app closes). Only the newest has an `undo`: it puts
 * the character and the stock back as they were, which would undo the later sales too. */
export const boardSales = reactive<{ at: string; note: string; undo?: () => void }[]>([])
/** Undo the newest sale at the board, from the note or the sales list. */
export function undoSale() {
  const s = boardSales[0]
  if (!s?.undo) return
  s.undo()
  s.undo = undefined
  boardSales.unshift({ at: new Date().toISOString(), note: `Undone: ${s.note}` })
  shareCharactersSoon()
}

/** The GM's copy of a player's character, for a trade from that player's world (only characters linked to it). */
function characterFor(t: TradeRequest): Entry | undefined {
  const p = db().meta.fromPlayers?.[t.world]
  const c = p?.characters[t.character]
  const pc = c && !c.gone ? get(c.id) : undefined
  return pc?.type === 'pc' ? pc : undefined
}

/** Do a trade, or say why not. */
export function doTrade(t: TradeRequest): TradeAnswer {
  if (state.readOnly) return { error: "The GM's world can't be changed right now." }
  const shop = boardShop.value
  if (!shop) return { error: 'The board is empty.' }
  const pc = characterFor(t)
  if (!pc) return { error: "This character isn't at the GM's table: link it to the campaign first." }
  if (t.action === 'buy') {
    const l = (shop.fields.stock as StockLine[] | undefined)?.[t.at]
    // the board the player saw was older: the shop changed under it
    if (!l || l.item !== t.item || get(l.item)?.visibility !== 'known') return { error: 'The shop changed: look again.' }
    if (t.price != null && buyPriceOf(shop, l, get(l.item)) !== t.price) return { error: 'The price changed: look again.' }
    const r = buyFromShop(pc, shop, t.at)
    if (!r.ok) return { error: r.why }
    nameNewLines(pc, l.item)
    return done(r.note, r.undo)
  }
  // a sale: the line by its id (its place, from an app without line ids), holding the item named
  const p = db().meta.fromPlayers![t.world]
  const item = p.entries[t.item] ?? t.item
  const inv = sheetOf(pc)?.inventory ?? []
  const i = typeof t.line === 'number' ? t.line : inv.findIndex(x => x.id === t.line)
  if (!inv[i] || inv[i].item !== item) return { error: 'That item has moved in the inventory: look again.' }
  if (t.price != null && sellPriceOf(shop, get(item)) !== t.price) return { error: `${shop.name} pays a different price now: look again.` }
  const r = sellToShop(pc, shop, i)
  if (!r.ok) return { error: r.why }
  return done(r.note, r.undo)
}
/** The undo note the board showed last: a sale's note replaces only that one or none, never one of the GM's own. */
let noteN = -1
/** A done trade: kept in this session's sales (with Undo), noted for the GM, sent back to the player soon. */
function done(note: string, undo: () => void): TradeAnswer {
  for (const s of boardSales) s.undo = undefined
  boardSales.unshift({ at: new Date().toISOString(), note, undo })
  if (!undoNote.text || undoNote.n === noteN) { noteUndo(note, undoSale); noteN = undoNote.n }
  shareCharactersSoon()
  return { ok: true, note }
}
/** A new line for an item the player's world may not have yet carries its name, shown until the entry arrives. */
function nameNewLines(pc: Entry, item: Id) {
  const name = get(item)?.name
  if (!name || !(sheetOf(pc)?.inventory ?? []).some((l: InventoryLine) => l.item === item && !l.name)) return
  editSheet(pc, s => { for (const l of s.inventory) if (l.item === item && !l.name) l.name = name })
}

if (desktop?.live?.onTrade) desktop.live.onTrade(raw => {
  const t = readTrade(raw)
  const id = (raw as { id?: unknown } | null)?.id
  if (typeof id !== 'number') return
  let answer: TradeAnswer
  try { answer = t ? doTrade(t) : { error: 'Not a trade.' } } catch (e) { console.error('A trade at the board', e); answer = { error: 'Something went wrong at the GM\'s app.' } }
  void desktop!.live.answerTrade(id, answer)
})
