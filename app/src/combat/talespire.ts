// The tracker and TaleSpire, in the window (desktop only): the board as the panel in TaleSpire reports it (minis, their
// HP, the initiative order; kept in memory, never saved), each fighter's link to a mini (Combatant.tsMini, saved with
// the tracker; a player character's by character, Tracker.pcMinis, so it holds in every fight), the HP an enemy
// is offered from its mini (a chip on its card: CombatantCard), and the tracker's turn
// following TaleSpire's by itself. The rules are in talespireRules.ts. TaleSpire can't be told anything back: its API
// sets neither HP nor the order.
//
// The panel in TaleSpire (src/panel) runs this too, on its own copy of the board (from what it hears itself): it shows
// the link menu, and a link picked there goes to GM Notes as news ({ kind: 'link' }), which makes it; the panel sees it
// after GM Notes saves. That's the panel's one change to the world.
import { reactive } from 'vue'
import type { MenuNode } from '../app/menu'
import type { Combatant, Id } from '../model/types'
import { get, state, touch } from '../data/store'
import { desktop } from '../storage/desktop'
import { takePanelFight, takePanelSave, type PanelFight } from '../data/panelSave'
import { refreshTalespire, talespire } from '../app/talespire'
import { applyHp, isParty, nextTurn, removeCombatant, tracker } from './tracker'
import { applyNews, emptyBoard, fighterOf, hpOffer, miniLabel, turnSteps, type TsBoard, type TsMini } from './talespireRules'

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

/** Whether TaleSpire's initiative order was heard since GM Notes started. */
let heardOrder = false
/** Listen to the panel's news (once, in the desktop app). */
export function startTalespireNews() {
  const ts = desktop?.talespire
  if (started || !ts) return
  started = true
  // whether a panel is open (its status, kept current from here on)
  void refreshTalespire().catch(() => {})
  ts.onEvent(news => {
    // a player's panel changed their character
    if ((news as { kind?: string })?.kind === 'fight') { const why = takePanelFight(news as PanelFight); if (why) console.warn(`[talespire] the fight from the panel left out: ${why}`); return }
    if ((news as { kind?: string })?.kind === 'save') { const n = news as { entry?: unknown; base?: unknown }; const why = takePanelSave(n.entry, n.base); if (why) console.warn(`[talespire] a change from the panel left out: ${why}`); return }
    // a link picked in the panel
    const n = news as { kind?: string; fighter?: string; mini?: string | null }
    if (n?.kind === 'link') { const c = fighters().find(x => x.id === n.fighter); if (c) linkMini(c, n.mini ? String(n.mini) : null); return }
    // a mini killed in TaleSpire (gone from the board): the enemy linked to it leaves the fight (Undo for a moment)
    if (n?.kind === 'removed') miniGone(String((news as { id?: unknown }).id))
    const before = tsBoard.active
    hearNews(news)
    // (the first order after GM Notes started tells where TaleSpire is: not a turn moving; after it, every move is
    // followed, the one that starts TaleSpire's initiative too)
    if (n?.kind !== 'queue') return
    if (heardOrder && tsBoard.active && tsBoard.active !== before) followTurn(tsBoard.active)
    heardOrder = true
  })
}

const fighters = () => tracker().combatants
/** The player character a fighter is, if any: its mini link is kept by character, for every fight. */
const pcOf = (c: Combatant): Id | undefined => (get(c.entry)?.type === 'pc' ? c.entry : undefined)
/** The mini a fighter is linked to (its id): a player character's from the tracker's party links, anyone else's from the fight. */
export const linkOf = (c: Combatant): string | undefined => { const pc = pcOf(c); return pc ? tracker().pcMinis?.[pc] : c.tsMini }
/** The fighters as the rules see them: each with the mini it is linked to. */
const linkables = () => fighters().map(c => ({ c, id: c.id, name: c.name, tsMini: linkOf(c) }))
/** A mini gone from TaleSpire's board: the enemy linked to it is removed (party characters and allies stay: their
 * mini may only have been moved or swapped). */
function miniGone(id: string) {
  if (state.readOnly || !state.db) return
  const c = fighters().find(x => !isParty(x) && x.tsMini === id)
  if (c) removeCombatant(c.id)
}
/** Whether a fighter's mini is selected in TaleSpire now (linked, or named like exactly one mini). */
export const pickedInTs = (c: Combatant): boolean => tsLive() && tsBoard.selected.some(id => fighterOf(id, tsBoard.minis[id], linkables())?.c === c)
/** The mini a fighter is linked to, if TaleSpire told about it. */
export const miniOf = (c: Combatant): TsMini | undefined => { const id = linkOf(c); return id ? tsBoard.minis[id] : undefined }
/**
 * A fighter's right-click menu (TaleSpire's own menu can't take one): link the mini selected in TaleSpire (each, when
 * several are), or drop its link. Empty when TaleSpire isn't there or the link can't be made here.
 */
export function miniMenu(c: Combatant): MenuNode[] {
  if (!tsLive() || !canLink()) return []
  const linked = linkOf(c), ids = tsBoard.selected.filter(id => tsBoard.minis[id] && id !== linked)
  const holder = (id: string) => fighters().find(o => o !== c && linkOf(o) === id)?.name
  const out: MenuNode[] = ids.map(id => ({
    label: `Link ${tsBoard.minis[id].name || 'the selected mini'}`, uiIcon: 'map',
    hint: holder(id) ? `now ${holder(id)}'s` : 'selected in TaleSpire',
    note: `${miniLabel(tsBoard.minis[id], tsBoard)}: the turn follows TaleSpire's${c.isPlayer ? '' : ", and its HP is offered"}`,
    action: () => linkMini(c, id),
  }))
  if (!ids.length) out.push({ label: linked ? 'Select another mini in TaleSpire to link it' : 'Select its mini in TaleSpire to link it', uiIcon: 'map', disabled: true })
  if (linked) out.push({ label: `Unlink ${tsBoard.minis[linked]?.name || 'its mini'}`, actionIcon: 'close', action: () => linkMini(c, null) })
  return out
}
/** Link a fighter to a mini (or none); a mini is linked to one fighter, and one character, at a time. A player
 * character's link is kept by character, for every fight after. */
export function linkMini(c: Combatant, miniId: string | null) {
  if (sendLink) return sendLink(c.id, miniId)
  if (state.readOnly || !state.db) return
  const t = tracker(), pc = pcOf(c)
  if (miniId) {
    for (const o of t.combatants) if (o.id !== c.id && o.tsMini === miniId) delete o.tsMini
    for (const [id, m] of Object.entries(t.pcMinis ?? {})) if (m === miniId && id !== pc) delete t.pcMinis![id]
  }
  if (pc) {
    delete c.tsMini
    if (miniId) t.pcMinis = { ...t.pcMinis, [pc]: miniId }
    else if (t.pcMinis) delete t.pcMinis[pc]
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
  if (target() < 0) return
  // a fight the tracker hasn't started starts with TaleSpire's turn (round 1, sorted by initiative), then moves to it
  if (t.turn < 0) nextTurn()
  for (let guard = t.combatants.length; guard > 0; guard--) {
    const step = turnSteps(t.turn, target(), t.combatants.length)
    if (!step) return
    const was = t.turn
    nextTurn(Math.sign(step))
    if (t.turn === was) return
  }
}
