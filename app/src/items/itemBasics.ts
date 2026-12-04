// An inventory line's item under the character's preset, whether it needs attunement, and containers in a slot
// inventory (what a line holds, what's in it, what may go in it): the small helpers items.ts and gear.ts both use, here
// so the two don't import each other.
import type { CharacterSheet, Entry, InventoryLine } from '../model/types'
import { get } from '../data/store'
import { presetFor, rule, ruleNumber, type RulesFor } from '../rules/rules'

// ---- an item under a character's rule preset ----
/** The item as a character of a preset sees it: its numbers for that preset where it has some (presetStats). */
export function itemFor<E extends Entry | undefined>(e: E, who?: RulesFor): E {
  if (!e || !e.fields.presetStats) return e
  const b = e.fields.presetStats[presetFor(who).id]
  if (!b || !Object.keys(b).length) return e
  const fields = { ...e.fields, ...b }
  // the slots are one way or the other: a preset's own "slots each" or "per slot" replaces the item's either way
  if (b.slots != null && b.perSlot == null) delete fields.perSlot
  if (b.perSlot != null && b.slots == null) delete fields.slots
  return { ...e, fields } as E
}
/** Whether an item needs attunement for a character: it says so, and the character's preset has attunement slots
 * (0: no attunement, such items work while worn). */
export const needsAttunement = (item: Entry | undefined, who?: RulesFor) => !!item?.fields.attunement && ruleNumber('attunementSlots', who) > 0
/** A Container item's field (only that kind has room of its own; another kind's stored Holds is left alone). */
/** `s`: the character, whose rule preset may give the item other room (presetStats); without one, the item's own. */
const room = (id: string, key: 'holds' | 'holdsLb', s?: RulesFor) => { const f = itemFor(get(id), s)?.fields; return f?.kind === 'Container' ? Number(f[key]) || 0 : 0 }
/** The slots a line holds as a container: its Container item's Holds, or a typed line's own. */
export const holdsOf = (l: InventoryLine | undefined, s?: RulesFor) => (!l ? 0 : l.item ? room(l.item, 'holds', s) : Number(l.holds) || 0)
/** The pounds a line holds as a container in a weight inventory: its item's Holds (lb), or a typed line's own. */
export const holdsLbOf = (l: InventoryLine | undefined, s?: RulesFor) => (!l ? 0 : l.item ? room(l.item, 'holdsLb', s) : Number(l.holdsLb) || 0)
/** Whether the character's inventory counts slots (Shadowdark's grid) rather than weight. */
export const slotInventory = (s: CharacterSheet) => rule('carryingCapacity', s) === 'slots'
/** A container under either rule: room in slots or in pounds. */
export const anyContainer = (l: InventoryLine | undefined) => holdsOf(l) > 0 || holdsLbOf(l) > 0
/** A container for this character: with inventory slots, one with room in slots; by weight, either (a Portable Hole's
 * slots and no pound limit: a container without a limit). */
export const isContainer = (s: CharacterSheet, l: InventoryLine | undefined) => (slotInventory(s) ? holdsOf(l, s) > 0 : holdsOf(l, s) > 0 || holdsLbOf(l, s) > 0)
/** The container line a line is in; none in the pack (also when its container is gone or no longer one). */
export function containerOf(s: CharacterSheet, l: InventoryLine): InventoryLine | undefined {
  if (!l.inside) return undefined
  const c = s.inventory.find(x => x.id === l.inside)
  return c && c !== l && isContainer(s, c) ? c : undefined
}
/** In a magic container, or in one inside a magic container (a pouch in a Bag of Holding): its weight doesn't count. */
export function inMagicContainer(s: CharacterSheet, l: InventoryLine): boolean {
  const seen = new Set<InventoryLine>()
  for (let c = containerOf(s, l); c && !seen.has(c); c = containerOf(s, c)) { seen.add(c); if (get(c.item)?.fields.magical) return true }
  return false
}
/** The lines in a container. */
export const contentsOf = (s: CharacterSheet, c: InventoryLine) => (c.id ? s.inventory.filter(l => l.inside === c.id && l !== c) : [])
/** Everything in a container on a list, also what's in the containers in it (a bag on a mule). */
export function nestedContentsOf(list: InventoryLine[], c: InventoryLine): InventoryLine[] {
  const out: InventoryLine[] = []
  const walk = (x: InventoryLine) => {
    if (!x.id) return
    for (const l of list) if (l.inside === x.id && l !== c && !out.includes(l)) { out.push(l); if (anyContainer(l)) walk(l) }
  }
  walk(c)
  return out
}
/** A container line's name, for messages. */
const lineName = (l: InventoryLine) => l.label || get(l.item)?.name || l.name || 'it'
/**
 * Why container line `into` can't take line `l`, or '' when it can. Never itself or a container it's in. A magic
 * container takes no other one (Shadowdark: a Bag of Holding in another, or in a Portable Hole, destroys both); a
 * mule, a cart or a plain chest takes any.
 */
export function holdRefusal(s: CharacterSheet, into: InventoryLine, l: InventoryLine): string {
  for (let c: InventoryLine | undefined = into; c; c = containerOf(s, c)) if (c === l) return `${lineName(l)} can't go inside itself.`
  const magic = (x: InventoryLine) => !!x.item && anyContainer(x) && !!get(x.item)?.fields.magical
  if (magic(into) && magic(l)) return `${lineName(into)} can't hold ${lineName(l)}: one magic container in another destroys both.`
  return ''
}
