// A character's gear on the sheet: equipping into gear slots (the Ruleset's "Gear slots"; the slots themselves are in
// gearSlots.ts), swapping what's there, holding a versatile weapon in two hands, and the treasury — what the character
// keeps elsewhere, not carried, weighed or worn. Attunement stays as it is: an item that needs it only works attuned,
// and putting it in a slot attunes it too while there's an attunement slot free.
import { anyContainer, holdRefusal, itemFor, needsAttunement, nestedContentsOf } from './itemBasics'
import type { CharacterSheet, InventoryLine } from '../model/types'
import { get } from '../data/store'
import { rule, ruleNumber, type RulesFor } from '../rules/rules'
import { canStack, newLineId, restack, setInUse as rawSetInUse } from '../character/sheetData'
import { isTwoHanded, isVersatile, pickSlot, placeGear, slotsFor, takes, type GearSlot, type PlaceLine } from './gearSlots'

/** Whether the Ruleset limits gear by slot. */
export const slotsOn = (who?: RulesFor) => rule('gearSlots', who) === 'on'
/** Whether gear in slots weighs nothing and takes no inventory slots (the Ruleset's "Worn gear weight"). */
export const wornFree = (who?: RulesFor) => slotsOn(who) && rule('wornWeight', who) === 'free'

/** A line's item fields as the character's preset has them (its grip: an SD longsword isn't Versatile). */
const fieldsOf = (l: InventoryLine, who?: RulesFor) => itemFor(get(l.item), who)?.fields
/** The slots a line's item fits (none: other gear). */
export const fitsOf = (l: InventoryLine | undefined, who?: RulesFor): GearSlot[] => (l ? slotsFor(fieldsOf(l, who)) : [])
const placeLine = (l: InventoryLine, who?: RulesFor): PlaceLine | undefined => {
  if (!l.equipped) return undefined
  const f = fieldsOf(l, who)
  return { slot: l.slot, twoHands: l.twoHands, fits: slotsFor(f), twoHanded: isTwoHanded(f) }
}
/** Where the character's equipped lines sit (by their index in the inventory). */
export const gearPlacement = (s: CharacterSheet | undefined) => placeGear((s?.inventory ?? []).map(l => placeLine(l, s)))
/** Equipped lines that find no free slot (worn but not counted), while gear slots are on. */
export const overflowOf = (s: CharacterSheet | undefined): Set<number> => (slotsOn(s) && s ? new Set(gearPlacement(s).overflow) : new Set())

/** Attune a line that needs it, while there's an attunement slot free; why not, otherwise. */
function attuneIfNeeded(s: CharacterSheet, l: InventoryLine): string {
  const e = get(l.item)
  if (!e || !needsAttunement(e, s) || l.attuned) return ''
  const used = s.inventory.filter(x => x.attuned).length, max = ruleNumber('attunementSlots', s)
  if (used >= max) return `${e.name} is equipped but not attuned: all ${max} attunement slots are taken.`
  l.attuned = true
  return ''
}

/**
 * Equip inventory line `i`: into `target` if it fits there, else the first free slot it fits (while gear slots are
 * on). Whatever is in the way swaps to where the line came from (another slot) or goes back to the pack. An item that
 * needs attunement is attuned too (`attune`). Gives why something didn't happen ("all 3 attunement slots are taken").
 */
export function equipInto(s: CharacterSheet, i: number, target?: GearSlot, attune = true): string {
  const line = s.inventory[i]
  if (!line) return ''
  // put to use, it leaves the container it was in (slot inventory): only the one put to use, not the rest of its stack
  const pl: PlaceLine = { twoHands: line.twoHands, fits: fitsOf(line, s), twoHanded: isTwoHanded(fieldsOf(line, s)) }
  if (!slotsOn(s) || !pl.fits.length) {
    const j = rawSetInUse(s, i, 'equipped', true)
    delete s.inventory[j].inside
    return attune ? attuneIfNeeded(s, s.inventory[j]) : ''
  }
  const place = gearPlacement(s)
  const from = line.equipped ? place.slotOf.get(i) : undefined
  // a versatile weapon held in two hands lets go of one when it moves to the off hand
  if (target === 'off' && pl.twoHands) pl.twoHands = false
  const slot = pickSlot(pl, place.at, target, line.equipped ? i : undefined)!
  const need = takes(pl, slot)
  const occupants = [...new Set(need.map(x => place.at[x]).filter((x): x is number => x != null && x !== i))].map(k => s.inventory[k])
  let me = line
  if (!line.equipped) me = s.inventory[rawSetInUse(s, i, 'equipped', true)]
  delete me.inside
  me.slot = need.length > 1 ? 'main' : slot
  if (!pl.twoHands || me.slot !== 'main') delete me.twoHands
  const back: string[] = []
  for (const o of occupants) {
    // a swap: the one in the way goes where this line was, if it fits there and the line left it free
    const oPl: PlaceLine = { twoHands: o.twoHands, fits: fitsOf(o, s), twoHanded: isTwoHanded(fieldsOf(o, s)) }
    if (from && occupants.length === 1 && oPl.fits.includes(from) && takes(oPl, from).every(x => !need.includes(x))) { o.slot = from; continue }
    delete o.slot; delete o.twoHands
    back.push(lineName(o))
    rawSetInUse(s, s.inventory.indexOf(o), 'equipped', false)
  }
  // what went back to the pack is said (the Equipped card's note, or the sheet's)
  return [back.length ? `${listWords(back)} went back to the pack.` : '', attune ? attuneIfNeeded(s, me) : ''].filter(Boolean).join(' ')
}
const lineName = (l: InventoryLine) => l.label || get(l.item)?.name || l.name || 'Something'
const listWords = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0])

/** Take line `i` off (and end its attunement with `attuned`); back on its stack in the pack. Its new index. */
export function unequip(s: CharacterSheet, i: number, attuned = false): number {
  const l = s.inventory[i]
  if (!l) return i
  delete l.slot; delete l.twoHands
  const j = attuned ? rawSetInUse(s, i, 'attuned', false) : i
  return rawSetInUse(s, j, 'equipped', false)
}

/** A new line's id (sheetData.ts). */
export { newLineId }

/** Move inventory line `i` to just before line `before` (none: to the end), as the slot grid's drag and drop does; the
 * index it lands on. Nothing keeps a line's place, so the order is only the inventory's (and the grid's). */
export function moveLine(s: CharacterSheet, i: number, before?: number): number {
  const l = s.inventory[i]
  if (!l || i === before) return i
  s.inventory.splice(i, 1)
  const at = before == null ? s.inventory.length : before > i ? before - 1 : before
  s.inventory.splice(at, 0, l)
  return at
}

/** The sheet's equip and attune toggles (GearToggles, the Equipped card): equipping goes through the slots. */
export function setInUse(s: CharacterSheet, i: number, key: 'equipped' | 'attuned', on: boolean): string {
  if (key === 'equipped' && on) return equipInto(s, i, undefined, false)
  if (key === 'equipped' && !on) { unequip(s, i); return '' }
  // attuning something worn in a gear slot (gloves, a cloak, armor) wears it there too
  if (key === 'attuned' && on && !s.inventory[i]?.equipped && fitsOf(s.inventory[i], s).length) return equipInto(s, i, undefined, true)
  // attuned: the one attuned leaves its container (equipInto does the same for equipping)
  const j = rawSetInUse(s, i, key, on)
  if (on) delete s.inventory[j]?.inside
  return ''
}

/** Whether a line's weapon can be held in two hands (a Versatile weapon in the main hand). */
export const canTwoHand = (s: CharacterSheet, i: number) => slotsOn(s) && isVersatile(fieldsOf(s.inventory[i], s)) && gearPlacement(s).slotOf.get(i) === 'main'
/** Hold a versatile weapon in two hands (what's in the off hand goes back to the pack), or in one. */
/** Hold a versatile weapon in two hands (what's in the off hand goes back to the pack), or in one; what went back, in
 * words. */
export function setTwoHands(s: CharacterSheet, i: number, on: boolean): string {
  const l = s.inventory[i]
  if (!l) return ''
  if (!on) { delete l.twoHands; return '' }
  const off = gearPlacement(s).at.off
  l.twoHands = true; l.slot = 'main'
  if (off == null || off === i) return ''
  const name = lineName(s.inventory[off])
  unequip(s, off)
  return `${name} went back to the pack.`
}

// ---- the treasury ----
/** Put `qty` of line `l` onto `list`: onto a stack of the same plain item, else on a line of its own. */
function addTo(list: InventoryLine[], l: InventoryLine, qty: number): InventoryLine {
  const copy: InventoryLine = { ...l, qty }
  // moved on its own, it leaves the container it was in (a container itself moves with its contents: toTreasury); a
  // part of a line is a line of its own, never a second copy of a container's id
  delete copy.equipped; delete copy.attuned; delete copy.slot; delete copy.twoHands; delete copy.inside
  if (qty < l.qty) copy.id = newLineId()
  // onto a stack of the same item in the pack (never one inside a container)
  const same = list.find(x => x !== l && canStack(x, copy))
  if (same) { same.qty += qty; return same }
  list.push(copy)
  return copy
}
/** Take `qty` of inventory line `i` onto a line of its own, in the same place; its index (`i` itself when that's all of
 * it, or a container with something in it, which stays whole). */
export function splitLine(s: CharacterSheet, i: number, qty?: number): number {
  const l = s.inventory[i]
  if (!l || qty == null || qty < 1 || qty >= l.qty || staysWhole(s.inventory, l)) return i
  const part: InventoryLine = { ...l, id: newLineId(), qty }
  delete part.equipped; delete part.attuned; delete part.slot; delete part.twoHands
  l.qty -= qty
  s.inventory.splice(i + 1, 0, part)
  return i + 1
}
/** A container with something in it (items or coins) moves as it is, never as a part of a stack. */
export const staysWhole = (list: InventoryLine[], l: InventoryLine) => !!l.money || (anyContainer(l) && nestedContentsOf(list, l).length > 0)
/** `qty` (all, by default) of inventory line `i` into container line `into` (taken off first when it's worn), or back
 * into the pack (no `into`); onto a stack of the same item there. Why it can't go in, or '' when it went (itemBasics
 * holdRefusal: never into itself, no magic container in another). */
export function putInto(s: CharacterSheet, i: number, into: InventoryLine | undefined, qty?: number): string {
  let l = s.inventory[i]
  if (!l) return ''
  const why = into ? holdRefusal(s, into, l) : ''
  if (why) return why
  l = s.inventory[splitLine(s, i, qty)]
  // taken off first: what comes off may land on another line (a stack), which is then the one put in
  if (into && (l.equipped || l.attuned)) { const j = unequip(s, s.inventory.indexOf(l), true); l = s.inventory[j] ?? l }
  if (into) { into.id ??= newLineId(); l.inside = into.id } else delete l.inside
  if (!anyContainer(l)) restack(s, s.inventory.indexOf(l))
  return ''
}
/** Move `qty` (all, by default) of inventory line `i` into the treasury: taken off and out of attunement. */
export function toTreasury(s: CharacterSheet, i: number, qty?: number) {
  const l = s.inventory[i]
  if (!l) return
  // a container (slot inventory) goes as it is, with what's in it (and in the containers in it)
  const inside = anyContainer(l) ? nestedContentsOf(s.inventory, l) : []
  if (inside.length) {
    const moved = [l, ...inside]
    for (const x of moved) { delete x.equipped; delete x.attuned; delete x.slot; delete x.twoHands }
    s.inventory = s.inventory.filter(x => !moved.includes(x))
    ;(s.treasury ??= []).push(...moved)
    return
  }
  const n = Math.min(l.qty, Math.max(1, qty ?? l.qty)) // an empty stack (0) stays empty
  addTo(s.treasury ??= [], l, n)
  if (n >= l.qty) s.inventory.splice(i, 1); else l.qty -= n
}
/** Move `qty` (all, by default) of treasury line `j` into the inventory; the inventory index it lands on. */
export function fromTreasury(s: CharacterSheet, j: number, qty?: number): number {
  const l = s.treasury?.[j]
  if (!l) return -1
  // a container comes back with what's in it
  const inside = l.id && anyContainer(l) ? nestedContentsOf(s.treasury!, l) : []
  if (inside.length) {
    s.treasury = s.treasury!.filter(x => x !== l && !inside.includes(x))
    if (!s.treasury.length) delete s.treasury
    s.inventory.push(l, ...inside)
    return s.inventory.indexOf(l)
  }
  const n = Math.min(l.qty, Math.max(1, qty ?? l.qty)) // an empty stack (0) stays empty
  const to = addTo(s.inventory, l, n)
  if (n >= l.qty) s.treasury!.splice(j, 1); else l.qty -= n
  if (!s.treasury!.length) delete s.treasury
  return s.inventory.indexOf(to)
}
