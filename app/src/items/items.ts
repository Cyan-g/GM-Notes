// Items: what they do while in use (their effects, spells and charges, and when they count), what's carried and its
// weight, where an item is (the characters carrying it, the shops selling it) and what a shop asks for it.
import { currency, presets, restText, rule, type RulesFor, formatMoney } from '../rules/rules'
import { spellId } from '../model/traits'
import { coinCount, purseAdd, purseCount, pursePay, purseTake, purseWorth } from '../rules/money'
import { gearPlacement, overflowOf, wornFree } from './gear'
import type { CharacterSheet, Entry, GearEffect, InventoryLine, ItemSpell, PresetStats, Regain, StockLine } from '../model/types'
import { byType, get } from '../data/store'
import { ord } from '../model/dnd'
import { coinSlots, stackSlots } from './inventorySlots'
import { isShield } from './gearSlots'
import { buyPriceOf, SHOP_TYPES } from './shopPrices'
import { LIGHT_MINUTES } from '../model/schema'
import { containerOf, holdsOf, inMagicContainer, itemFor, needsAttunement, nestedContentsOf, slotInventory } from './itemBasics'
// the small item helpers live in itemBasics.ts (gear.ts needs them without items.ts); kept here for every importer
export { anyContainer, containerOf, contentsOf, holdRefusal, holdsLbOf, holdsOf, inMagicContainer, isContainer, itemFor, needsAttunement, nestedContentsOf, slotInventory } from './itemBasics'

/** A shop's price for a line of its stock: the line's own, else the item's value times the shop's markup (shopPrices.ts). */
export const shopPrice = (shop: Entry, line: StockLine): number | undefined => buyPriceOf(shop, line, get(line.item))

/** The characters carrying an item (by name): how many, and whether one is equipped or attuned. */
export const carriersOf = (item: Entry) => (byType.value.get('pc') ?? []).map(p => {
  const lines = (p.fields.sheet?.inventory ?? []).filter(l => l.item === item.id && l.qty > 0)
  const stored = (p.fields.sheet?.treasury ?? []).filter(l => l.item === item.id).reduce((n, l) => n + (l.qty || 0), 0)
  return { p, qty: lines.reduce((n, l) => n + l.qty, 0), stored, attuned: lines.some(l => l.attuned), equipped: lines.some(l => l.equipped) }
}).filter(x => x.qty || x.stored)

/** The shops selling an item (by name), each with its price and how many are left. */
export const shopsSelling = (item: Entry) => SHOP_TYPES.flatMap(t => byType.value.get(t) ?? []).flatMap(s => {
  const l = ((s.fields.stock as StockLine[] | undefined) ?? []).find(x => x.item === item.id)
  return l ? [{ s, price: shopPrice(s, l), stock: l.stock }] : []
})

// ---- spellcasting focuses ----
/** The kinds of spellcasting focus an item can be (its Focus field); a class uses one of them, or a musical instrument. */
export const FOCUS_TYPES = ['Arcane focus', 'Druidic focus', 'Holy symbol'] as const
export type FocusType = (typeof FOCUS_TYPES)[number] | 'Instrument'
/** The focus types an item is (its Focus field: one or several, a quarterstaff both arcane and druidic), else a
 * musical instrument (a Bard's), else none. Any kind of item can be one, whatever else it is (a shield with an emblem). */
export function focusesOf(item: Entry | undefined): FocusType[] {
  const f = item?.fields.focus, list = Array.isArray(f) ? f : typeof f === 'string' ? [f] : []
  const out = list.filter(x => (FOCUS_TYPES as readonly string[]).includes(x)) as FocusType[]
  return out.length ? out : item?.fields.kind === 'Instrument' ? ['Instrument'] : []
}
/** The focus types an item's Focus field gives, in words for its tags ("Arcane focus, Druidic focus"). */
export const focusText = (item: Entry | undefined) => focusesOf(item).filter(x => x !== 'Instrument').join(', ')
/** A component pouch (its Used as) stands in for materials without a cost, like a focus, for any caster. */
export const isComponentPouch = (item: Entry | undefined) => usedAs(item) === 'Component pouch'
/** A spell's materials have a cost (or are used up): no focus or pouch replaces them. */
export const materialCosts = (material: unknown) => typeof material === 'string' && /\d[\d,]*\+?\s*(gp|sp|cp|pp|ep)\b|\bworth\b|\bconsume/i.test(material)
/** The focuses (and pouches) a character carries that suit the focus types given (their classes'). */
export function focusesCarried(s: CharacterSheet, types: FocusType[]): Entry[] {
  const out: Entry[] = []
  for (const l of s.inventory ?? []) {
    const e = get(l.item)
    if (!e || l.qty <= 0 || out.includes(e)) continue
    if (focusesOf(e).some(f => types.includes(f)) || isComponentPouch(e)) out.push(e)
  }
  return out
}

// ---- what an item is used as (its Used as field): rations, ammunition, a light, a component pouch ----
/** What an item is used as ('' for nothing of the kind). */
export const usedAs = (item: Entry | undefined) => String(item?.fields.usedAs ?? '')
/** An item that's rations: a long rest eats one where the Ruleset says so. */
export const isRations = (item: Entry | undefined) => usedAs(item) === 'Rations'
/** The kind of ammunition an item is (Arrows, Bolts…), if it's ammunition. */
export const ammoKindOf = (item: Entry | undefined) => (usedAs(item) === 'Ammunition' ? String(item!.fields.ammoKind ?? '') : '')
/** How many minutes a light item burns (its own, else an hour); 0 for an item that's no light. */
export const burnMinutesOf = (item: Entry | undefined) => (usedAs(item) === 'Light' ? Number(item!.fields.burnMinutes) || LIGHT_MINUTES : 0)
/** The world's light items (a torch, a lantern), by name: what the Combat page's light timers offer. */
export const lightItems = () => (byType.value.get('item') ?? []).filter(e => usedAs(e) === 'Light').sort((a, b) => a.name.localeCompare(b.name))
/** What it's used as, in words for its card: "Ammunition (arrows)", "Light (burns 60 minutes)". */
export function usedAsText(item: Entry | undefined): string {
  const u = usedAs(item)
  if (u === 'Ammunition') return ammoKindOf(item) ? `Ammunition (${ammoKindOf(item).toLowerCase()})` : u
  if (u === 'Light') return `Light (burns ${burnMinutesOf(item)} minutes)`
  return u
}

// ---- what an item does, and when ----
/** An item's effects. */
export const effectsOf = (e: Entry | undefined): GearEffect[] => (Array.isArray(e?.fields.effects) ? e!.fields.effects! : [])

/** A weapon or armor: worn or wielded, and equipped even if it needs attunement too. */
export const isWeaponOrArmor = (item: Entry) => ['Weapon', 'Armor'].includes(String(item.fields.kind ?? ''))
/**
 * Whether an item can be equipped or attuned at all: a weapon or armor, an item that needs attunement, or one with
 * effects, spells or charges (a ring, boots, a horn). Anything else (a flask, a pearl) counts while carried.
 */
// clothing is worn, as many as one likes, in no gear slot (other gear, like rings: gearSlots slotsFor)
export const isWearable = (item: Entry) => isWeaponOrArmor(item) || ['Spellcasting focus', 'Clothing'].includes(String(item.fields.kind ?? '')) || !!item.fields.attunement
  || !!(effectsOf(item).length || spellsOf(item).length || item.fields.charges)

// ---- armor training by the armor itself (a Shadowdark thief: leather armor and mithral chainmail) ----
/** The world's plain armor (not magical, no base armor of its own), as options beside the armor types. */
export function armorItemOptions(): { id: string; label: string }[] {
  return (byType.value.get('item') ?? []).filter(e => e.fields.kind === 'Armor' && !e.fields.magical && !e.fields.baseArmor && ['Light', 'Medium', 'Heavy', 'Shield'].includes(String(e.fields.armorType ?? '')))
    .map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label))
}
/** An armor training in words: a type ("Light") or an armor's name. */
export const armorTrainingLabel = (x: string) => get(x)?.name ?? x

/** An item's preset numbers in words, for its page ("Shadowdark: AC 13, 2 slots"). */
export function presetStatsText(v: Record<string, PresetStats> | undefined): string {
  // a block with only a description has no numbers to list (the item card shows its text)
  return Object.entries(v ?? {}).filter(([, b]) => Object.keys(b).some(k => k !== 'summary')).map(([id, b]) => {
    const parts = [b.armorClass != null && `AC ${b.armorClass}`, b.armorType, b.stealthDis && 'stealth disadvantage', b.damage, b.range, b.properties && (b.properties.length ? b.properties.join(', ') : 'no properties'),
      b.value != null && formatMoney(b.value), b.weight != null && `${b.weight} lb`, b.perSlot != null ? `${b.perSlot} per slot` : b.slots != null && `${b.slots} slot${b.slots === 1 ? '' : 's'}`].filter(Boolean)
    return `${presets.value.find(p => p.id === id)?.name ?? id}: ${parts.join(', ') || 'as it is'}`
  }).join(' · ')
}
/** When an item's effects and features count: what its "Works while" says, else attuned if it needs attunement,
 * equipped if it can be worn or wielded, else carried (a flask, a pearl). `who`: whose rules (attunement). */
export function worksWhileOf(item: Entry, who?: RulesFor): 'carried' | 'equipped' | 'attuned' {
  const w = item.fields.worksWhile
  if (w === 'attuned' && !needsAttunement({ ...item, fields: { ...item.fields, attunement: true } } as Entry, who)) return 'equipped'
  if (w === 'carried' || w === 'equipped' || w === 'attuned') return w
  if (needsAttunement(item, who)) return 'attuned'
  // a ring, an amulet or a cloak works while worn, and so does clothing (a robe)
  if (['Ring', 'Accessory', 'Clothing'].includes(String(item.fields.kind ?? ''))) return 'equipped'
  return isWearable(item) ? 'equipped' : 'carried'
}
/** Whether an inventory line's item is in use, by when it works (worksWhileOf): carried while there's any left,
 * attuned once attuned, equipped once worn, wielded or attuned. */
export const inUse = (l: InventoryLine, item: Entry | undefined, who?: RulesFor) => {
  if (!item) return false
  const w = worksWhileOf(item, who)
  return w === 'carried' ? l.qty > 0 : w === 'attuned' ? !!l.attuned : !!l.equipped || !!l.attuned
}
/** The items in use, with their place in the inventory. */
export function itemsInUse(s: CharacterSheet | undefined): { l: InventoryLine; i: number; item: Entry }[] {
  // worn but not counted (no free gear slot): its effects don't count either
  const over = overflowOf(s)
  return (s?.inventory ?? []).map((l, i) => ({ l, i, item: get(l.item)! })).filter(x => inUse(x.l, x.item, s) && !over.has(x.i))
}
/** The items whose effects count now. */
export function activeGear(s: CharacterSheet | undefined): { item: Entry; effects: GearEffect[] }[] {
  return itemsInUse(s).map(x => ({ item: x.item, effects: effectsOf(x.item) })).filter(x => x.effects.length)
}

// ---- spells from items, and their charges ----
/** An item's spells. */
export const spellsOf = (e: Entry | undefined): ItemSpell[] => (Array.isArray(e?.fields.spells) ? e!.fields.spells! : [])
/** An item's charges left on one inventory line (full while never spent); undefined for an item without charges. */
export const chargesLeft = (l: InventoryLine, item: Entry | undefined) => {
  const max = Number(item?.fields.charges) || 0
  return max ? Math.max(0, Math.min(max, l.charges ?? max)) : undefined
}
/** How a spell is cast from its item, in a few words: "2 charges", "1/long rest", "at will", "prepared"; plus its level. */
export function howCast(x: ItemSpell): string {
  const how = { charges: `${x.cost ?? 1} charge${(x.cost ?? 1) === 1 ? '' : 's'}`, short: '1/short rest', long: '1/long rest', day: '1/day', atWill: 'at will', prepared: 'prepared' }[x.how] ?? x.how
  return x.level ? `${how}, at ${ord(x.level)} level` : how
}
/** One spell the character can cast from an item in use, with whether it can be cast now. */
/** `k`: the spell's id on its item (spellId); `line`: the inventory line, which `castFromItem` finds again by its id. */
export interface GrantedSpell { i: number; k: string; item: Entry; line: InventoryLine; spell: ItemSpell; ready: boolean; status: string }
export function grantedSpells(s: CharacterSheet | undefined): GrantedSpell[] {
  const out: GrantedSpell[] = []
  for (const { l, i, item } of itemsInUse(s)) {
    spellsOf(item).forEach((x, n) => {
      if (!get(x.spell)) return
      const k = spellId(x, n), left = chargesLeft(l, item)
      let ready = true, status = restText(howCast(x), s)
      if (x.how === 'charges') { ready = (left ?? 0) >= (x.cost ?? 1); status += ` · ${left ?? 0} left` }
      else if (['short', 'long', 'day'].includes(x.how)) { ready = !(l.used ?? []).includes(k); if (!ready) status += ' · used' }
      out.push({ i, k, item, line: l, spell: x, ready, status })
    })
  }
  return out
}
/** The line a granted spell is on now: by its id (positions move), else where it was. */
const lineOf = (s: CharacterSheet, g: { i: number; line?: InventoryLine }) => (g.line?.id ? s.inventory.find(l => l.id === g.line!.id) : undefined) ?? s.inventory[g.i]
/** Cast a spell from an item: spend its charges, or mark its use until the next rest. */
export function castFromItem(s: CharacterSheet, g: { i: number; k: string; line?: InventoryLine }) {
  const l = lineOf(s, g), item = get(l?.item), x = spellsOf(item).find((y, n) => spellId(y, n) === g.k)
  if (!l || !x) return
  if (x.how === 'charges') l.charges = Math.max(0, (chargesLeft(l, item) ?? 0) - (x.cost ?? 1))
  else if (['short', 'long', 'day'].includes(x.how)) l.used = [...new Set([...(l.used ?? []), g.k])]
}
/** Give a per-rest use back by hand. */
export function unuse(s: CharacterSheet, g: { i: number; k: string; line?: InventoryLine }) {
  const l = lineOf(s, g)
  if (!l) return
  l.used = (l.used ?? []).filter(k => k !== g.k)
  if (!l.used.length) delete l.used
}
/** Set an item's charges left (clamped; full clears it). */
export function setCharges(s: CharacterSheet, i: number, n: number) {
  const l = s.inventory[i], max = Number(get(l?.item)?.fields.charges) || 0
  if (!l || !max) return
  const v = Math.max(0, Math.min(max, Math.round(n)))
  if (v === max) delete l.charges; else l.charges = v
}
/** What Dex adds to body armor's AC, by its armor type: all of it (light), up to 2 (medium), nothing (heavy). */
export function dexCap(item: Entry): number | null | undefined {
  const t = item.fields.armorType
  return t === 'Light' ? null : t === 'Medium' ? 2 : t === 'Heavy' ? undefined : null
}
/** Wearing it is wearing armor (or holding a shield): what works only without (Unarmored Movement, Martial Arts,
 * Unarmored Defense's AC) doesn't. Clothing, rings and the rest never are, whatever slot they fill. */
export const countsAsArmor = (item: Entry | undefined) => item?.fields.kind === 'Armor'
/** An armor item's AC in words: "14 + Dex (max 2)", "16", "+2" (a shield); empty without one. */
export function armorClassText(item: Entry): string {
  const n = item.fields.armorClass
  if (typeof n !== 'number') return ''
  if (isShield(item.fields)) return `+${n}`
  const cap = dexCap(item)
  return cap === undefined ? String(n) : `${n} + Dex${cap != null ? ` (max ${cap})` : ''}`
}
/** A written "Regains" read as an amount and a time ("1d6 + 1 at dawn"), when it reads as one. */
export function parseRegain(text: string): Regain | undefined {
  const m = text.trim().match(/^(?:regains?\s+)?(all|\d+(?:d\d+)?(?:\s*[+-]\s*\d+)?)\s*(?:charges?\s*)?(?:daily\s+)?(at dawn|at sunrise|each morning|every morning|daily|on a long rest|after a long rest|on a short rest|after a short rest)?$/i)
  if (!m) return undefined
  const w = (m[2] ?? '').toLowerCase()
  return { amount: m[1].replace(/\s+/g, ''), when: w.includes('long') ? 'long' : w.includes('short') ? 'short' : 'dawn' }
}
/** How an item's charges come back, in words: "1d6 + 1 at dawn" (its Regains), else as written. */
export function regainText(item: Entry | undefined): string {
  const r = item?.fields.regain
  if (r?.amount) return `${r.amount}${r.when ? ' ' + ({ dawn: 'at dawn', long: 'on a long rest', short: 'on a short rest', never: '(never)' } as const)[r.when] : ''}`
  return String(item?.fields.recharge ?? '')
}
/** Charges a rest gives back whose dice the player rolls: which line, the item, the dice. */
export interface RegainRoll { i: number; name: string; dice: string }
/** A ranged weapon's name or kind (Longbow, Hand Crossbow, Sling, Blowgun, Dart, Musket, Pistol, Net). */
export const RANGED_NAME = /bow|crossbow|sling|blowgun|dart|musket|pistol|net/i
/** Whether a weapon shoots (the Ammunition property) or is a ranged kind by name. */
export const isRangedWeapon = (e: Entry) => (e.fields.properties ?? []).some(p => /ammunition/i.test(String(p))) || RANGED_NAME.test(`${e.name} ${e.fields.baseWeapon ?? ''} ${e.fields.subtype ?? ''}`) || /^ranged\b/i.test(String(e.fields.subtype ?? ''))
/** Charges the player rolled after a rest, added to the item's (up to its maximum). */
export function addRolledCharges(s: CharacterSheet, r: RegainRoll, n: number) {
  const l = s.inventory[r.i], item = get(l?.item)
  if (l && item && n > 0) setCharges(s, r.i, (chargesLeft(l, item) ?? 0) + n)
}
/** What a weapon with the Ammunition property shoots, by its kind (a crossbow bolts, a bow arrows): the ammunition
 * items' kind (their Used as). */
const AMMO: [RegExp, string][] = [[/crossbow/i, 'Bolts'], [/bow/i, 'Arrows'], [/sling/i, 'Bullets'], [/blowgun/i, 'Needles'], [/musket|pistol/i, 'Bullets']]
/** The inventory line a weapon's ammunition is on (the first that fits: Arrows for a bow), with how many are left. */
export function ammoFor(s: CharacterSheet | undefined, weapon: Entry | undefined): { i: number; name: string; qty: number } | undefined {
  if (!s || !weapon || !(weapon.fields.properties ?? []).some(p => /ammunition/i.test(String(p)))) return undefined
  const kind = AMMO.find(([w]) => w.test(`${weapon.name} ${weapon.fields.baseWeapon ?? ''} ${weapon.fields.subtype ?? ''}`))
  if (!kind) return undefined
  const i = s.inventory.findIndex(l => ammoKindOf(get(l.item)) === kind[1])
  return i < 0 ? undefined : { i, name: s.inventory[i].label || get(s.inventory[i].item)?.name || s.inventory[i].name || 'Ammunition', qty: s.inventory[i].qty }
}
/**
 * A rest: once-per-rest item spells come back, and charges that come back on it ("at dawn" counts as a long rest).
 * A number or "all" is given back here; dice are returned for the player to roll and type in.
 */
export function restItems(s: CharacterSheet, kind: 'short' | 'long'): RegainRoll[] {
  const rolls: RegainRoll[] = []
  s.inventory.forEach((l, i) => {
    const item = get(l.item)
    if (l.used?.length) {
      l.used = l.used.filter(k => { const how = spellsOf(item).find((y, n) => spellId(y, n) === k)?.how; return kind === 'short' ? how !== 'short' : false })
      if (!l.used.length) delete l.used
    }
    const r = item?.fields.regain, max = Number(item?.fields.charges) || 0
    if (!r?.amount || !max || l.charges == null || l.charges >= max) return
    const now = r.when === 'short' ? true : r.when === 'long' || r.when === 'dawn' ? kind === 'long' : false
    if (!now) return
    const a = r.amount.trim().toLowerCase()
    if (a === 'all') delete l.charges
    else if (/^\d+$/.test(a)) { l.charges = Math.min(max, l.charges + Number(a)); if (l.charges >= max) delete l.charges }
    else rolls.push({ i, name: item!.name, dice: r.amount.trim() })
  })
  return rolls
}

// ---- what's carried ----
/** The inventory lines that count toward weight and inventory slots: all, but what sits in a gear slot while the
 * Ruleset's "Worn gear weight" says it doesn't count (gear.ts). The treasury never counts. */
const counted = (s: CharacterSheet) => {
  const worn = wornFree(s) ? gearPlacement(s).slotOf : undefined
  // with slots, what's in a container fills its slots, not the character's; by weight, what's in an ordinary container
  // (a backpack) still weighs, and only a magic one's contents (a Bag of Holding's) don't
  const slots = slotInventory(s)
  return s.inventory.filter((l, i) => !worn?.has(i) && (slots ? !containerOf(s, l) : !inMagicContainer(s, l)))
}
/** One line's weight, in lb (its stack). */
export const lineWeight = (s: CharacterSheet, l: InventoryLine) => (Number(itemFor(get(l.item), s)?.fields.weight) || 0) * (l.qty || 0)
/** What's in a container weighs, in lb, also what's in the containers in it: what its Holds (lb) is measured against. */
export const containerLoad = (s: CharacterSheet, c: InventoryLine) => nestedContentsOf(s.inventory, c).reduce((n, l) => n + lineWeight(s, l), 0)
/** Total weight carried, in lb. */
export const weightOf = (s: CharacterSheet) => counted(s).reduce((n, l) => n + (Number(itemFor(get(l.item), s)?.fields.weight) || 0) * (l.qty || 0), 0)
  + (rule('coinWeight', s) === 'on' ? coinsCarried(s) / 50 : 0)
/** The inventory slots one of an item takes (the Ruleset's inventory slots): its own number; else an item under a
 * pound takes its weight (20 arrows of 0.05 lb share one slot), an ingredient in the crafting pouch none, and the rest 1. */
export function slotsOfItem(e: Entry | undefined): number {
  // how many share a slot (arrows: 20 to one): each takes its share
  const per = Number(e?.fields.perSlot)
  if (per > 0) return 1 / per
  if (e?.fields.slots != null && Number.isFinite(Number(e.fields.slots))) return Number(e.fields.slots)
  if (e?.fields.kind === 'Ingredient') return 0
  const w = Number(e?.fields.weight)
  return w > 0 && w < 1 ? w : 1
}
/** The slots one inventory line takes, its stack counted on its own (Shadowdark: 21 arrows take 2 slots); a typed
 * container (a mule, a floating disk) none. */
export const lineSlots = (l: InventoryLine, s?: CharacterSheet) => (!l.item && holdsOf(l) > 0 ? 0 : stackSlots(l.qty || 0, slotsOfItem(itemFor(get(l.item), s))))

// ---- containers in a slot inventory: a Bag of Holding's 10 slots, a mule's (helpers: itemBasics.ts) ----
/** The slots the coins take while they count (the Ruleset's Coin weight): 100 a slot, the first 100 free. */
export const coinSlotsOf = (s: CharacterSheet) => (rule('coinWeight', s) === 'on' ? coinSlots(coinsCarried(s)) : 0)
/** How many coins the character carries: the counted ones, else the fewest coins their money makes. */
export const coinsCarried = (s: CharacterSheet) => (s.coins ? purseCount(s.coins, currency()) : coinCount(s.money ?? 0, currency()))
/** Money into or out of the purse (`delta` in base coins): with counted coins, paid the smallest coins first with the
 * change back, or added as the fewest coins. False (and nothing changed) when the counted coins can't pay it. */
export function changeMoney(s: CharacterSheet, delta: number): boolean {
  if (!delta) return true
  if (s.coins) {
    const c = currency(), p = delta > 0 ? purseAdd(s.coins, delta, c) : pursePay(s.coins, -delta, c)
    if (!p) return false
    s.coins = p
    s.money = purseWorth(p, c)
  } else s.money = Math.max(0, (s.money ?? 0) + delta)
  if (!s.money) delete s.money
  return true
}
/** The `n` smallest counted coins out of the purse (into a bag): what they were worth. Without counted coins, the
 * fewest coins' smallest `n` (money.ts coinsWorth). */
export function takeCoins(s: CharacterSheet, n: number, worthOf: (amount: number, n: number) => number): number {
  if (!s.coins) { const w = worthOf(s.money ?? 0, n); s.money = (s.money ?? 0) - w; if (!s.money) delete s.money; return w }
  const c = currency(), t = purseTake(s.coins, n, c)
  s.coins = t.left; s.money = purseWorth(t.left, c)
  if (!s.money) delete s.money
  return t.worth
}
/** The coins in a container: 100 to a slot (none free). */
export const boxCoinSlots = (l: InventoryLine) => Math.ceil(coinCount(l.money ?? 0, currency()) / 100 - 1e-9)
/** The slots a character's gear takes: each line's stack, and the coins. */
export const slotsUsed = (s: CharacterSheet) => counted(s).reduce((n, l) => n + lineSlots(l, s), 0) + coinSlotsOf(s)
