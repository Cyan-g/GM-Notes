// The tracker and TaleSpire, in the window (desktop only): the board as the panel in TaleSpire reports it (minis, their
// HP, the initiative order; kept in memory, never saved), each fighter's link to a mini (Combatant.tsMini, saved with
// the tracker), the HP an enemy is offered from its mini (a chip on its card: CombatantCard), and the tracker's turn
// following TaleSpire's by itself. The rules are in talespireRules.ts. TaleSpire can't be told anything back: its API
// sets neither HP nor the order.
import { reactive } from 'vue'
import type { Combatant } from '../model/types'
import { state, touch } from '../data/store'
import { desktop } from '../storage/desktop'
import { refreshTalespire, talespire } from '../app/talespire'
import { applyHp, nextTurn, tracker } from './tracker'
import { applyNews, emptyBoard, fighterOf, hpOffer, miniChoices, miniLabel, turnSteps, type TsBoard, type TsMini } from './talespireRules'

export const tsBoard = reactive<TsBoard>(emptyBoard())
/** A mini's HP the GM set aside (its chip dismissed), by mini: offered again once it changes. */
const ignored = reactive<Record<string, number>>({})
let started = false

/** Whether the tracker shows TaleSpire's parts: a panel is open in TaleSpire and has told about some minis. */
export const tsLive = () => !!talespire.status?.connected && Object.keys(tsBoard.minis).length > 0

/** Listen to the panel's news (once, in the desktop app). */
export function startTalespireNews() {
  const ts = desktop?.talespire
  if (started || !ts) return
  started = true
  // whether a panel is open (its status, kept current from here on)
  void refreshTalespire().catch(() => {})
  ts.onEvent(news => {
    const before = tsBoard.active
    Object.assign(tsBoard, applyNews({ ...tsBoard }, news))
    if (tsBoard.active && tsBoard.active !== before) followTurn(tsBoard.active)
  })
}

const fighters = () => tracker().combatants
/** The mini a fighter is linked to, if TaleSpire told about it. */
export const miniOf = (c: Combatant): TsMini | undefined => (c.tsMini ? tsBoard.minis[c.tsMini] : undefined)
/** The minis for a fighter's link menu. */
export const choicesFor = (c: Combatant) => miniChoices(c, tsBoard, fighters())
/** A mini as its menu shows it (its HP and place in the order tell two goblins apart). */
export const miniText = (m: TsMini) => miniLabel(m, tsBoard)
/** Link a fighter to a mini (or none); a mini is linked to one fighter at a time. */
export function linkMini(c: Combatant, miniId: string | null) {
  if (state.readOnly) return
  for (const o of fighters()) if (o.id !== c.id && miniId && o.tsMini === miniId) delete o.tsMini
  if (miniId) c.tsMini = miniId; else delete c.tsMini
  touch()
}

/** The HP an enemy's chip offers (enemies only: the party's HP is theirs, on their sheets). */
export const hpOfferFor = (c: Combatant, trackerHp: number | undefined, enemy: boolean) =>
  (enemy && c.tsMini ? hpOffer(trackerHp, tsBoard.minis[c.tsMini], ignored[c.tsMini]) : undefined)
/** Take the mini's HP, by the tracker's HP rule (a concentration save, down at 0), and its max if the tracker had none. */
export function takeMiniHp(c: Combatant, offer: { hp: number; max?: number }) {
  if (offer.max && c.maxHp == null) c.maxHp = offer.max
  applyHp(c, `=${offer.hp}`)
}
/** Set this HP aside: no chip until the mini's HP changes again. */
export function ignoreMiniHp(c: Combatant, offer: { hp: number }) { if (c.tsMini) ignored[c.tsMini] = offer.hp }

/**
 * TaleSpire's turn moved to a mini: the tracker's turn goes to its fighter by Next or Previous (so rounds and
 * end-of-turn rules run as usual). A mini that's no fighter's, or a world that can't be changed, leaves it.
 */
export function followTurn(miniId: string) {
  if (state.readOnly || !state.db) return
  const t = tracker()
  const target = () => t.combatants.findIndex(c => c === fighterOf(miniId, tsBoard.minis[miniId], t.combatants))
  if (target() < 0) return
  // (not started: Next starts it, sorted by initiative; then on from there)
  if (t.turn < 0) nextTurn()
  for (let guard = t.combatants.length; guard > 0; guard--) {
    const step = turnSteps(t.turn, target(), t.combatants.length)
    if (!step) return
    const was = t.turn
    nextTurn(Math.sign(step))
    if (t.turn === was) return
  }
}
