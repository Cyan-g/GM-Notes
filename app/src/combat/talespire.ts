// The tracker and TaleSpire, in the window (desktop only): the board as the panel in TaleSpire reports it (minis, their
// HP, the initiative order; kept in memory, never saved), each fighter's link to a mini (Combatant.tsMini, saved with
// the tracker; a player character's on its sheet, CharacterSheet.tsMini, so it holds in every fight), the HP an enemy
// is offered from its mini (a chip on its card: CombatantCard), and the tracker's turn
// following TaleSpire's by itself. The rules are in talespireRules.ts. TaleSpire can't be told anything back: its API
// sets neither HP nor the order.
//
// The panel in TaleSpire (src/panel) runs this too, on its own copy of the board (from what it hears itself): it shows
// the link menu, and a link picked there goes to GM Notes as news ({ kind: 'link' }), which makes it; the panel sees it
// after GM Notes saves. That's the panel's one change to the world.
import { reactive } from 'vue'
import type { CharacterSheet, Combatant, Entry } from '../model/types'
import { get, state, touch } from '../data/store'
import { changed } from '../data/edit'
import { desktop } from '../storage/desktop'
import { refreshTalespire, talespire } from '../app/talespire'
import { applyHp, nextTurn, tracker } from './tracker'
import { applyNews, emptyBoard, fighterOf, hpOffer, miniChoices, miniLabel, turnSteps, type TsBoard, type TsMini } from './talespireRules'

export const tsBoard = reactive<TsBoard>(emptyBoard())
/** A mini's HP the GM set aside (its chip dismissed), by mini: offered again once it changes. */
const ignored = reactive<Record<string, number>>({})
let started = false
/** In the panel: how a picked link goes to GM Notes (null in the window, which makes links itself). */
let sendLink: ((fighter: string, mini: string | null) => void) | null = null

/** Whether the tracker shows TaleSpire's parts: a panel is open in TaleSpire (or this is it) and some minis are known. */
export const tsLive = () => (sendLink ? true : !!talespire.status?.connected) && Object.keys(tsBoard.minis).length > 0
/** Whether fighters can be linked here: in the window when the world can change; in the panel, always (by news). */
export const canLink = () => !!sendLink || !state.readOnly

/** The panel: what it hears from TaleSpire goes onto its board too, and links go to GM Notes this way. */
export function panelBoard(send: (fighter: string, mini: string | null) => void) { sendLink = send }
export function hearNews(news: unknown) { Object.assign(tsBoard, applyNews({ ...tsBoard }, news)) }

/** Listen to the panel's news (once, in the desktop app). */
export function startTalespireNews() {
  const ts = desktop?.talespire
  if (started || !ts) return
  started = true
  // whether a panel is open (its status, kept current from here on)
  void refreshTalespire().catch(() => {})
  ts.onEvent(news => {
    // a link picked in the panel
    const n = news as { kind?: string; fighter?: string; mini?: string | null }
    if (n?.kind === 'link') { const c = fighters().find(x => x.id === n.fighter); if (c) linkMini(c, n.mini ? String(n.mini) : null); return }
    const before = tsBoard.active
    hearNews(news)
    // (the first news after GM Notes or the panel started tells where TaleSpire is: not a turn moving)
    if (before && tsBoard.active && tsBoard.active !== before) followTurn(tsBoard.active)
  })
}

const fighters = () => tracker().combatants
/** The sheet of a player character fighter: where its mini link is kept. */
function sheetOf(c: Combatant): { pc: Entry; sheet: CharacterSheet } | undefined {
  const pc = get(c.entry)
  const sheet = pc?.type === 'pc' ? (pc.fields.sheet as CharacterSheet | undefined) : undefined
  return pc && sheet ? { pc, sheet } : undefined
}
/** The mini a fighter is linked to (its id): a player character's from its sheet, anyone else's from the fight. */
export const linkOf = (c: Combatant): string | undefined => (sheetOf(c) ? sheetOf(c)!.sheet.tsMini : c.tsMini)
/** The fighters as the rules see them: each with the mini it is linked to. */
const linkables = () => fighters().map(c => ({ c, id: c.id, name: c.name, tsMini: linkOf(c) }))
/** The mini a fighter is linked to, if TaleSpire told about it. */
export const miniOf = (c: Combatant): TsMini | undefined => { const id = linkOf(c); return id ? tsBoard.minis[id] : undefined }
/** The minis for a fighter's link menu. */
export const choicesFor = (c: Combatant) => { const all = linkables(); return miniChoices(all.find(x => x.c === c) ?? { ...c, tsMini: linkOf(c) }, tsBoard, all) }
/** A mini as its menu shows it (its HP and place in the order tell two goblins apart). */
export const miniText = (m: TsMini) => miniLabel(m, tsBoard)
/** Link a fighter to a mini (or none); a mini is linked to one fighter, and one character, at a time. A player
 * character's link goes on its sheet, for every fight after. */
export function linkMini(c: Combatant, miniId: string | null) {
  if (sendLink) return sendLink(c.id, miniId)
  if (state.readOnly || !state.db) return
  if (miniId) {
    for (const o of fighters()) if (o.id !== c.id && o.tsMini === miniId) delete o.tsMini
    for (const e of Object.values(state.db.entries)) {
      const sh = e.type === 'pc' ? (e.fields.sheet as CharacterSheet | undefined) : undefined
      if (sh?.tsMini === miniId && e.id !== c.entry) { delete sh.tsMini; changed(e) }
    }
  }
  const own = sheetOf(c)
  if (own) {
    delete c.tsMini
    if (miniId) own.sheet.tsMini = miniId; else delete own.sheet.tsMini
    changed(own.pc)
  } else if (miniId) c.tsMini = miniId
  else delete c.tsMini
  touch()
}

/** The HP an enemy's chip offers (enemies only: the party's HP is theirs, on their sheets). */
export const hpOfferFor = (c: Combatant, trackerHp: number | undefined, enemy: boolean) =>
  (enemy && linkOf(c) ? hpOffer(trackerHp, tsBoard.minis[linkOf(c)!], ignored[linkOf(c)!]) : undefined)
/** Take the mini's HP, by the tracker's HP rule (a concentration save, down at 0), and its max if the tracker had none. */
export function takeMiniHp(c: Combatant, offer: { hp: number; max?: number }) {
  if (offer.max && c.maxHp == null) c.maxHp = offer.max
  applyHp(c, `=${offer.hp}`)
}
/** Set this HP aside: no chip until the mini's HP changes again. */
export function ignoreMiniHp(c: Combatant, offer: { hp: number }) { const id = linkOf(c); if (id) ignored[id] = offer.hp }

/**
 * TaleSpire's turn moved to a mini: the tracker's turn goes to its fighter by Next or Previous (so rounds and
 * end-of-turn rules run as usual). A mini that's no fighter's, or a world that can't be changed, leaves it.
 */
export function followTurn(miniId: string) {
  if (state.readOnly || !state.db) return
  const t = tracker()
  const target = () => t.combatants.findIndex(c => c === fighterOf(miniId, tsBoard.minis[miniId], linkables())?.c)
  // (a fight the tracker hasn't started is the GM's to start)
  if (target() < 0 || t.turn < 0) return
  for (let guard = t.combatants.length; guard > 0; guard--) {
    const step = turnSteps(t.turn, target(), t.combatants.length)
    if (!step) return
    const was = t.turn
    nextTurn(Math.sign(step))
    if (t.turn === was) return
  }
}
