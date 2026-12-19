// Bringing data saved by an earlier version of the app up to date, one step per data version (store.ts runs them when
// a world is opened or started from the seed). The steps are frozen: each must keep converting old data exactly as it
// did when it was written, so a step is changed only to fix it, never to follow a later change elsewhere in the app.
import type { ClassLine, Database, Entry, Feature, GearEffect, Id, Regain, Speeds, Statblock, Trait } from '../model/types'
import { SCHEMA, MARTIAL_WEAPONS, SIMPLE_WEAPONS, byKey } from '../model/schema'
import { listKeyOf, optionsIn, type ListOption } from '../model/lists'
import { cleanBonus, parseAbilityBonus } from '../character/abilityBonus'
import { CLASS_DIE, classFinder, parseClassText } from '../model/classes'
import { slug } from '../model/text'
import { STANDARD_CURRENCY, withoutCoin } from '../rules/money'

/** The newest data version this build understands (the last step in upgrade()). Newer data opens read-only. */
export const DATA_VERSION = 44
/** The oldest data version this build can still open; older data is refused instead of guessed at. */
export const OLDEST_VERSION = 20

/** An SRD monster's stat block by name (srd.ts srdLookupFor): step 42 writes the stats of creatures that named one. */
export type SrdLookup = (name: string) => Statblock | undefined

/**
 * Bring older saved data up to date. Returns true if anything changed (it's then saved). `srd`: needed when the data
 * is older than 42 and a creature names an SRD monster (the step throws without it rather than lose the stats).
 * Everything before data version 20 was converted and those steps removed.
 * Adding one? Write it as `if ((d.version ?? 1) < 22) { …; d.version = 22; changed = true }`, raise DATA_VERSION
 * to match, and lower OLDEST_VERSION only if the step can handle older data.
 */
export function upgrade(d: Database, srd?: SrdLookup): boolean {
  let changed = false
  if ((d.version ?? 1) < 21) { upgradeTo21(d); d.version = 21; changed = true }
  if ((d.version ?? 1) < 22) { upgradeTo22(d); d.version = 22; changed = true }
  if ((d.version ?? 1) < 23) { upgradeTo23(d); d.version = 23; changed = true }
  if ((d.version ?? 1) < 24) { upgradeTo24(d); d.version = 24; changed = true }
  if ((d.version ?? 1) < 25) { upgradeTo25(d); d.version = 25; changed = true }
  if ((d.version ?? 1) < 26) { upgradeTo26(d); d.version = 26; changed = true }
  if ((d.version ?? 1) < 27) { upgradeTo27(d); d.version = 27; changed = true }
  // 28: backgrounds, a new entry type; nothing to convert, but an older app mustn't edit a world that has them.
  if ((d.version ?? 1) < 28) { d.version = 28; changed = true }
  // 29: classes, a new entry type with features (and subclasses got features); nothing to convert.
  if ((d.version ?? 1) < 29) { d.version = 29; changed = true }
  if ((d.version ?? 1) < 30) { upgradeTo30(d); d.version = 30; changed = true }
  if ((d.version ?? 1) < 31) { upgradeTo31(d); d.version = 31; changed = true }
  if ((d.version ?? 1) < 32) { upgradeTo32(d); d.version = 32; changed = true }
  if ((d.version ?? 1) < 33) { upgradeTo33(d); d.version = 33; changed = true }
  if ((d.version ?? 1) < 34) { upgradeTo34(d); d.version = 34; changed = true }
  if ((d.version ?? 1) < 35) { upgradeTo35(d); d.version = 35; changed = true }
  if ((d.version ?? 1) < 36) { upgradeTo36(d); d.version = 36; changed = true }
  if ((d.version ?? 1) < 37) { upgradeTo37(d); d.version = 37; changed = true }
  if ((d.version ?? 1) < 38) { upgradeTo38(d); d.version = 38; changed = true }
  if ((d.version ?? 1) < 39) { upgradeTo39(d); d.version = 39; changed = true }
  if ((d.version ?? 1) < 40) { upgradeTo40(d); d.version = 40; changed = true }
  if ((d.version ?? 1) < 41) { upgradeTo41(d); d.version = 41; changed = true }
  if ((d.version ?? 1) < 42) { upgradeTo42(d, srd); d.version = 42; changed = true }
  if ((d.version ?? 1) < 43) { upgradeTo43(d); d.version = 43; changed = true }
  if ((d.version ?? 1) < 44) { upgradeTo44(d); d.version = 44; changed = true }
  return changed
}

/** The class names the SRD's built-in tables know (classRules.ts), as they were at data version 32. */
const SRD_CLASSES_32 = ['Artificer', 'Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard']

/**
 * 32: classes are linked by their class entry's id, not by a name of the "class" list, so two classes of the same
 * name (a 5e Wizard and another system's) can't be mixed up and renaming one breaks nothing.
 * - Every class a character's class lines, a subclass, a spell's class lists, a trait's spell lists and spell
 *   choices, or a requirement names becomes the id of the class entry for it. A class with no entry gets one, its id
 *   made from its name alone, so every copy of a world (the GM's, a player's, another device) makes the same one.
 * - A class entry's list pick becomes "srd": the built-in SRD table it uses (only for the SRD's own classes).
 * - The "class" list goes.
 * Rule presets (rules.ts):
 * - Each character with a sheet plays by the world's active preset, stored on its sheet (`rules`).
 * - The preset every world starts with, "Standard", is called "5e".
 * - The currency is the world's: the active preset's (or its "Electrum pieces: off") goes to meta.currency, and the
 *   presets lose theirs.
 */
function upgradeTo32(d: Database) {
  upgradeRulesTo32(d)
  // the world's class list, or its starting options (the SRD's names) when never changed
  const list = d.meta.lists?.class ?? SRD_CLASSES_32.map(id => ({ id, label: id }))
  const low = (s: string) => s.trim().toLowerCase()
  // a class entry by every name it goes by: its list pick, that option's label, its own name (first id wins)
  const byName = new Map<string, Id>()
  const known = (name: string, id: Id) => { if (name.trim() && !byName.has(low(name))) byName.set(low(name), id) }
  const classes = Object.values(d.entries).filter(e => e.type === 'class').sort((a, b) => a.id.localeCompare(b.id))
  for (const e of classes) {
    const pick = typeof e.fields.class === 'string' ? e.fields.class : ''
    known(pick, e.id)
    const o = list.find(x => low(x.id) === low(pick))
    if (o) known(o.label, e.id)
  }
  for (const e of classes) known(e.name, e.id)
  const idOf = (name: unknown): Id | undefined => {
    if (typeof name !== 'string' || !name.trim()) return undefined
    const hit = byName.get(low(name))
    if (hit) return hit
    const o = list.find(x => low(x.id) === low(name) || low(x.label) === low(name))
    const fromOption = o && (byName.get(low(o.id)) ?? byName.get(low(o.label)))
    if (fromOption) { known(name, fromOption); return fromOption }
    // no entry for it: one made from the name, the same in every copy of the world
    const label = o?.label ?? name.trim(), pick = o?.id ?? name.trim()
    const base = slug(label)
    let id = d.entries[base] ? `class-${base}` : base
    for (let n = 2; d.entries[id]; n++) id = `class-${base}-${n}`
    const now = new Date().toISOString()
    d.entries[id] = { id, type: 'class', name: label, aliases: [], tags: [], fields: { class: pick }, body: '', visibility: 'known', created: now, updated: now }
    for (const n of [name, pick, label]) known(n, id)
    return id
  }
  const ids = (v: unknown): string[] | undefined => (Array.isArray(v) ? [...new Set(v.map(x => idOf(x) ?? String(x)))] : undefined)
  type Walk = { spells?: { swap?: { classes?: string[] } }[]; choice?: WalkChoice; spellLists?: string[]; choices?: WalkChoice[] }
  type WalkChoice = { spell?: { classes?: string[] }; options?: Walk[] }
  const choice = (c: WalkChoice | undefined) => {
    if (!c || typeof c !== 'object') return
    if (c.spell?.classes) c.spell.classes = ids(c.spell.classes)
    for (const o of Array.isArray(c.options) ? c.options : []) trait(o)
  }
  const trait = (t: Walk | undefined) => {
    if (!t || typeof t !== 'object') return
    if (t.spellLists) t.spellLists = ids(t.spellLists)
    for (const s of Array.isArray(t.spells) ? t.spells : []) if (s?.swap?.classes) s.swap.classes = ids(s.swap.classes)
    choice(t.choice)
    for (const c of Array.isArray(t.choices) ? t.choices : []) choice(c)
  }
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown> & { classLevels?: { class: unknown }[]; requirements?: { classes?: string[] } }
    if (Array.isArray(f.classLevels)) for (const l of f.classLevels) if (l && typeof l === 'object') l.class = idOf(l.class) ?? l.class
    if (e.type === 'subclass' && f.class != null) { const id = idOf(f.class); if (id) f.class = id; else delete f.class }
    if (e.type === 'spell' && Array.isArray(f.classes)) f.classes = ids(f.classes)
    if (f.requirements && typeof f.requirements === 'object' && Array.isArray(f.requirements.classes)) f.requirements.classes = ids(f.requirements.classes)
    if (Array.isArray(f.speciesTraits)) for (const t of f.speciesTraits) trait(t as Walk)
  }
  // a class entry's list pick → the built-in table it uses (after the walk: idOf reads the picks)
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'class') continue
    const f = e.fields as Record<string, unknown>
    const pick = typeof f.class === 'string' ? f.class : ''
    const srd = SRD_CLASSES_32.find(c => low(c) === low(pick))
    if (srd) f.srd = srd
    delete f.class
  }
  if (d.meta.lists?.class) { const { class: _gone, ...rest } = d.meta.lists; d.meta.lists = rest }
}

/**
 * 33: ids where things were addressed by their place.
 * - Choices that come with an option, grants and spells of traits get ids: their place's label ("c0", "g1" as `key`,
 *   "s2"), which is what a player's picks, swaps and spent uses were stored under, so nothing picked moves; parts
 *   added later get ids of their own, and editing an entry no longer shifts a player's picks onto another part.
 * - An item's spells get ids the same way ("s0"), and a line's spent uses (their places) become those ids.
 * - Every inventory and treasury line gets an id (only containers had one).
 * - The Ruleset's old "Ability increase" switch becomes the background and species switches it stood for.
 */
function upgradeTo33(d: Database) {
  for (const p of d.meta.rules?.presets ?? []) {
    const old = p.values.abilityIncrease
    if (old == null) continue
    if (old === 'species' && p.values.bonusBackground == null) p.values.bonusBackground = 'off'
    if (old === 'background' && p.values.bonusSpecies == null) p.values.bonusSpecies = 'off'
    delete p.values.abilityIncrease
  }
  type Part = { id?: string; key?: string }
  type Opt = { grants?: Part[]; spells?: Part[]; choices?: (Part & { options?: Opt[] })[]; choice?: { options?: Opt[] } }
  const option = (o: Opt | undefined, depth = 0) => {
    if (!o || typeof o !== 'object' || depth > 6) return
    if (Array.isArray(o.grants)) o.grants.forEach((g, i) => { if (g && typeof g === 'object') g.key ??= `g${i}` })
    if (Array.isArray(o.spells)) o.spells.forEach((x, k) => { if (x && typeof x === 'object') x.id ??= `s${k}` })
    if (Array.isArray(o.choices)) o.choices.forEach((c, n) => { if (c && typeof c === 'object') { c.id ??= `c${n}`; for (const x of c.options ?? []) option(x, depth + 1) } })
    for (const x of o.choice?.options ?? []) option(x, depth + 1)
  }
  const lineId = () => Math.random().toString(36).slice(2, 9)
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown>
    if (Array.isArray(f.speciesTraits)) for (const t of f.speciesTraits) option(t as Opt)
    if (e.type === 'item' && Array.isArray(f.spells)) (f.spells as Part[]).forEach((x, k) => { if (x && typeof x === 'object') x.id ??= `s${k}` })
    const s = f.sheet as { inventory?: { id?: string; used?: (number | string)[] }[]; treasury?: { id?: string; used?: (number | string)[] }[] } | undefined
    if (e.type !== 'pc' || !s || typeof s !== 'object') continue
    for (const l of [...(Array.isArray(s.inventory) ? s.inventory : []), ...(Array.isArray(s.treasury) ? s.treasury : [])]) {
      if (!l || typeof l !== 'object') continue
      l.id ??= lineId()
      if (Array.isArray(l.used)) l.used = l.used.map(k => (typeof k === 'number' ? `s${k}` : k))
    }
  }
}

/**
 * 34: containers are an item kind of their own ("Container"), and only it has room (Holds in slots or pounds). Every
 * item with a Holds of either kind (a Bag of Holding, a backpack) becomes a Container.
 */
function upgradeTo34(d: Database) {
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown>
    if (e.type === 'item' && (Number(f.holds) > 0 || Number(f.holdsLb) > 0)) f.kind = 'Container'
  }
}

/**
 * 35: a spellcasting focus is an item kind of its own ("Spellcasting focus", held in a hand), and only what can be held
 * or worn (a weapon, armor, a ring, an accessory, a tome) can be a focus besides it. An item of another kind with a
 * focus (an orb or a wand as Other or Adventuring Gear) becomes a Spellcasting focus.
 */
function upgradeTo35(d: Database) {
  const keep = ['Weapon', 'Armor', 'Ring', 'Accessory', 'Tome', 'Spellcasting focus']
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown>
    const focus = Array.isArray(f.focus) ? f.focus.length > 0 : typeof f.focus === 'string' && f.focus !== ''
    if (e.type === 'item' && focus && !keep.includes(String(f.kind ?? ''))) f.kind = 'Spellcasting focus'
  }
}

/**
 * 36: values an item's kind doesn't use are removed (a crafting Effect left on an item that became a Spellcasting
 * focus in 35, damage on a ring), also from its presets' own values, as changing the kind in the editor now does. Only
 * for the app's own kinds: an item with no kind or a world's own kind keeps everything. The fields each kind uses, as at
 * this data version.
 */
const GEAR_36 = ['Weapon', 'Armor', 'Tool', 'Tome', 'Ring', 'Accessory', 'Instrument', 'Adventuring Gear', 'Container', 'Spellcasting focus', 'Flask', 'Other']
const KINDS_36: Record<string, string[]> = {
  spell: ['Scroll'], toolType: ['Tool', 'Instrument'], focus: ['Weapon', 'Armor', 'Ring', 'Accessory', 'Tome', 'Spellcasting focus'],
  holds: ['Container'], holdsLb: ['Container'],
  ...Object.fromEntries(['weaponCategory', 'baseWeapon', 'damage', 'damageType', 'range', 'properties', 'mastery'].map(k => [k, ['Weapon']])),
  traits: ['Ingredient'], category: ['Ingredient'],
  ...Object.fromEntries(['armorType', 'baseArmor', 'armorClass', 'slot', 'stealthDis'].map(k => [k, ['Armor']])),
  ...Object.fromEntries(['requirements', 'effects', 'charges', 'recharge', 'regain', 'worksWhile', 'spells', 'speciesTraits'].map(k => [k, GEAR_36])),
  craftingType: ['Potion', 'Poison', 'Scroll', 'Other'], recipe: ['Potion', 'Poison', 'Scroll', 'Other'], effect: ['Potion', 'Poison', 'Other'],
}
const ITEM_KINDS_36 = [...new Set([...GEAR_36, 'Potion', 'Poison', 'Ingredient', 'Scroll'])]
function upgradeTo36(d: Database) {
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'item') continue
    const f = e.fields as Record<string, unknown>, kind = String(f.kind ?? '')
    if (!ITEM_KINDS_36.includes(kind)) continue
    const unused = (k: string) => (!!KINDS_36[k] && !KINDS_36[k].includes(kind)) || (k === 'focus' && kind === 'Armor' && f.armorType !== 'Shield')
    for (const k of Object.keys(f)) if (unused(k)) delete f[k]
    const blocks = f.presetStats as Record<string, Record<string, unknown>> | undefined
    if (!blocks || typeof blocks !== 'object') continue
    for (const [id, b] of Object.entries(blocks)) {
      if (!b || typeof b !== 'object') continue
      for (const k of Object.keys(b)) if (unused(k)) delete b[k]
      if (!Object.keys(b).length) delete blocks[id]
    }
    if (!Object.keys(blocks).length) delete f.presetStats
  }
}

/**
 * 37: clothing is an item kind ("Clothing": worn, no training, never armor) and no longer an armor type. Armor of the
 * type Clothing (a hat, boots, a cloak, traveler's clothes) becomes Clothing, keeping where it's worn (a body piece is
 * then worn under the armor). An AC number it had (10 + all of DEX, as clothing's AC counted) becomes the same AC
 * formula as an effect, which armor worn over it replaces. Its armor-only fields go, also from its presets' own; the
 * world's armor type list loses Clothing.
 */
function upgradeTo37(d: Database) {
  const ARMOR_ONLY = ['armorType', 'baseArmor', 'armorClass', 'stealthDis', 'focus']
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown>
    if (e.type !== 'item' || f.kind !== 'Armor' || f.armorType !== 'Clothing') continue
    f.kind = 'Clothing'
    if (typeof f.armorClass === 'number') f.effects = [...(Array.isArray(f.effects) ? f.effects : []), { on: 'acBase', value: f.armorClass, abilities: ['dex'] }]
    for (const k of ARMOR_ONLY) delete f[k]
    const blocks = f.presetStats as Record<string, Record<string, unknown>> | undefined
    if (blocks && typeof blocks === 'object') {
      for (const [id, b] of Object.entries(blocks)) { if (!b || typeof b !== 'object') continue; for (const k of ARMOR_ONLY) delete b[k]; if (!Object.keys(b).length) delete blocks[id] }
      if (!Object.keys(blocks).length) delete f.presetStats
    }
  }
  const lists = d.meta.lists as Record<string, { id: string }[]> | undefined
  if (Array.isArray(lists?.['item.armorType'])) lists!['item.armorType'] = lists!['item.armorType'].filter(o => o.id !== 'Clothing')
}

/**
 * 38: an item's inventory slots are whole numbers: the slots one takes, or how many share one (`perSlot`). A share of a
 * slot (0.05: twenty arrows to one) becomes how many share it (20); a part over one (1.5) rounds up. Also in its
 * presets' own values.
 */
function upgradeTo38(d: Database) {
  const fix = (o: Record<string, unknown>) => {
    const n = Number(o.slots)
    if (o.slots == null || !Number.isFinite(n) || Number.isInteger(n)) return
    if (n > 0 && n < 1) { o.perSlot = Math.max(2, Math.round(1 / n)); delete o.slots } else o.slots = Math.max(0, Math.ceil(n))
  }
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'item') continue
    const f = e.fields as Record<string, unknown>
    fix(f)
    for (const b of Object.values((f.presetStats ?? {}) as Record<string, Record<string, unknown>>)) if (b && typeof b === 'object') fix(b)
  }
}

/**
 * 39: an item kind has its subtypes (Lists → Item · Kind), which an item's Subtype field offers.
 * - An ingredient's Ingredient type (the field goes) becomes its subtype; Ingredient's subtypes are that list's.
 * - Subtypes that only repeat other fields lose that part: "Melee (Rapier)" with Rapier as its base weapon is "Melee",
 *   "Heavy Armor (Chest)" on heavy chest armor and "Shield" on a shield go, "Clothing (Cloak)" is "Cloak", "Clothing"
 *   goes, "Instrument (Lyre)" goes when the item has its Type (toolType).
 * - Each kind's subtypes are then the ones its items have.
 */
function upgradeTo39(d: Database) {
  const low = (v: unknown) => String(v ?? '').trim().toLowerCase()
  const cats = (d.meta.lists?.['item.category'] ?? ['Plant', 'Mineral', 'Body Part', 'Fluid', 'Other'].map(id => ({ id, label: id }))) as ListOption[]
  const used = new Map<string, Set<string>>()
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'item') continue
    const f = e.fields as Record<string, unknown>
    const sub = String(f.subtype ?? '').trim()
    let next: string | undefined = sub || undefined
    if (f.kind === 'Ingredient' && f.category != null && !sub) {
      next = cats.find(o => o.id === f.category)?.label ?? String(f.category)
      delete f.category
    } else if (f.kind === 'Ingredient' && f.category != null && low(f.category) === low(sub)) delete f.category
    let m: RegExpMatchArray | null
    if (f.kind === 'Weapon' && (m = sub.match(/^(melee|ranged)\s*\((.+)\)$/i)) && low(f.baseWeapon) === low(m[2])) next = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()
    if (f.kind === 'Armor' && (m = sub.match(/^(light|medium|heavy)\s+armor(?:\s*\((.+)\))?$/i)) && low(f.armorType) === low(m[1]) && (!m[2] || low(f.slot) === low(m[2]))) next = undefined
    if (f.kind === 'Armor' && /^shields?$/i.test(sub) && low(f.armorType) === 'shield') next = undefined
    if (f.kind === 'Clothing' && (m = sub.match(/^clothing(?:\s*\((.+)\))?$/i))) next = m[1]?.trim() || undefined
    if (['Instrument', 'Tool'].includes(String(f.kind)) && /^(instrument|tool)s?\s*\(.+\)$/i.test(sub) && f.toolType) next = undefined
    if (next) f.subtype = next
    else delete f.subtype
    if (next && typeof f.kind === 'string') used.set(f.kind, (used.get(f.kind) ?? new Set()).add(next))
  }
  const kinds = optionsIn(d.meta, 'item.kind').map(o => ({ ...o }))
  // Ingredient's starting subtypes are the Ingredient type list's starting options: the world's own list stands for them
  const stored = !!d.meta.lists?.['item.kind']
  let added = false
  for (const o of kinds) {
    const all: string[] = []
    for (const s of [...(stored ? o.subtypes ?? [] : []), ...(o.id === 'Ingredient' ? cats.map(c => c.label) : []), ...[...(used.get(o.id) ?? [])].sort((a, b) => a.localeCompare(b))])
      if (!all.some(h => low(h) === low(s))) all.push(s)
    if (all.length !== (o.subtypes ?? []).length) { o.subtypes = all; added = true }
  }
  const lists: Record<string, ListOption[]> = { ...d.meta.lists }
  if (added) lists['item.kind'] = kinds
  delete lists['item.category']
  d.meta.lists = lists
}

/**
 * 41: a pack lists what it holds (Contents), read from its "Contains: Backpack, Bedroll, 2 flasks of Oil…" description
 * (the world's items where it has them by name, else just the name). A pack a character holds is unpacked: the
 * Backpack among its contents takes its place, with the rest inside it (a container already held keeps what's in it).
 */
function upgradeTo41(d: Database) {
  const items = Object.values(d.entries).filter(e => e.type === 'item')
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const byName = new Map(items.map(e => [key(e.name), e]))
  const named = (n: string) => byName.get(key(n)) ?? byName.get(key(n).replace(/es$/, '')) ?? byName.get(key(n).replace(/s$/, ''))
  type Line = { item?: Id; name?: string; amount?: number }
  for (const e of items) {
    const f = e.fields as Record<string, unknown>
    const m = /^\s*contains:\s*(.+?)\.?\s*$/is.exec(String(f.summary ?? ''))
    if (f.contents || !m) continue
    const lines: Line[] = m[1].split(/,\s*(?:and\s+)?|\s+and\s+/).flatMap(part => {
      const x = /^(\d+)\s+(?:(?:flasks?|days?|sheets?|pieces?|pints?|bottles?|sticks?|vials?|feet|ft\.?)\s+of\s+)?(.+)$/i.exec(part.trim())
      const name = (x ? x[2] : part).trim(), amount = x ? Number(x[1]) : 1, it = named(name)
      return name ? [{ ...(it ? { item: it.id } : { name }), ...(amount > 1 ? { amount } : {}) }] : []
    })
    if (lines.length) f.contents = { items: lines }
  }
  const lineId = () => Math.random().toString(36).slice(2, 9)
  type Inv = { id?: string; item?: Id; name?: string; qty: number; inside?: string }
  for (const e of Object.values(d.entries)) {
    const s = (e.fields as Record<string, unknown>).sheet as { inventory?: Inv[] } | undefined
    if (e.type !== 'pc' || !s || !Array.isArray(s.inventory)) continue
    const out: Inv[] = []
    for (const l of s.inventory) {
      const isBox = (x: Line) => !!x.item && d.entries[x.item]?.fields.kind === 'Container'
      const pack = ((l?.item ? d.entries[l.item]?.fields.contents : undefined) as { items?: Line[] } | undefined)?.items
      if (!pack?.length || isBox(l)) { out.push(l); continue }
      for (let n = 0; n < Math.max(1, l.qty || 1); n++) {
        // the Backpack among it takes the pack's place
        const box = pack.find(isBox)
        const into: Inv | undefined = box ? { id: lineId(), item: box.item, qty: 1, ...(l.inside ? { inside: l.inside } : {}) } : undefined
        if (into) out.push(into)
        for (const x of pack) if (x !== box) out.push({ id: lineId(), ...(x.item ? { item: x.item } : { name: x.name ?? '?' }), qty: x.amount ?? 1, ...(into ? { inside: into.id } : l.inside ? { inside: l.inside } : {}) })
      }
    }
    s.inventory = out
  }
}

/** 44: one mechanism per job (review/2026-12-19 duplicate paths.md, tier B), in parts. */
function upgradeTo44(d: Database) {
  upgradeTo44Creatures(d)
  upgradeTo44Classes(d)
  upgradeTo44Items(d)
}

// ---

/** The standard conditions' ids at data version 44 (what a preset without its own list plays by). */
const STANDARD_CONDITIONS_44 = ['Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious', 'Concentrating']

/**
 * 44, creatures and NPCs: one stored form for each thing in their stat blocks (fields.stats, by preset id).
 * - Morale immunity is the `noMorale` switch alone: a block with a trait saying "immune to morale" gets it on, and a
 *   trait that says nothing more ("Immune to morale checks") goes, as the block prints the switch as that trait.
 * - Condition immunities are condition ids: the text is split on commas, semicolons and "and", and each word matched
 *   (by name or id, any case) against the block's preset's conditions (its `conditions` value), else the standard
 *   ones; a word that names none is kept as typed, so nothing is lost.
 * - The creature type is the type list's option id (matched by id or label, any case), its tags in brackets after it
 *   as typed ("humanoid (goblinoid)" → "Humanoid (goblinoid)"); a type the list doesn't have keeps its words.
 * Kept apart from the other parts of 44 so each can change on its own.
 */
function upgradeTo44Creatures(d: Database) {
  const MORALE = /immune to morale/i
  const presets = d.meta.rules?.presets ?? []
  /** A preset's conditions as [id, name] pairs (its own list, else the standard one). */
  const conditionsOf = (presetId: string): [string, string][] => {
    const raw = presets.find(p => p.id === presetId)?.values?.conditions
    if (raw) {
      try {
        const l = JSON.parse(raw) as unknown
        if (Array.isArray(l)) {
          const out = l.filter(x => x && typeof x.id === 'string' && x.id.trim()).map(x => [x.id.trim(), typeof x.name === 'string' && x.name.trim() ? x.name.trim() : x.id.trim()] as [string, string])
          if (out.length) return out
        }
      } catch { /* unreadable: the standard ones */ }
    }
    return STANDARD_CONDITIONS_44.map(id => [id, id])
  }
  const types = optionsIn(d.meta, 'creature.creatureType')
  const typeOf = (raw: string): string | undefined => {
    const m = raw.match(/^\s*([^(]*?)\s*(?:\((.*)\))?\s*$/)
    const base = (m?.[1] ?? raw).trim(), tags = (m?.[2] ?? '').trim()
    const id = types.find(o => o.id.toLowerCase() === base.toLowerCase() || o.label.toLowerCase() === base.toLowerCase())?.id ?? base
    return id ? (tags ? `${id} (${tags})` : id) : undefined
  }
  for (const e of Object.values(d.entries)) {
    const stats = (e.fields as Record<string, unknown>).stats
    if (!stats || typeof stats !== 'object') continue
    for (const [presetId, b] of Object.entries(stats as Record<string, Statblock>)) {
      if (!b || typeof b !== 'object') continue
      // morale: the switch
      const traits = Array.isArray(b.traits) ? b.traits : []
      if (traits.some(t => MORALE.test(`${t?.name ?? ''} ${t?.text ?? ''}`))) {
        b.noMorale = true
        const rest = traits.filter(t => !/^\s*immune to morale( checks)?\.?\s*$/i.test(`${t?.name ?? ''} ${t?.text ?? ''}`.trim()))
        if (rest.length) b.traits = rest; else delete b.traits
      }
      // condition immunities: ids
      const ci = b.conditionImmunities as unknown
      if (typeof ci === 'string') {
        const conds = conditionsOf(presetId)
        const words = ci.split(/\s*(?:[,;]|\band\b)\s*/i).map(w => w.trim()).filter(Boolean)
        const ids = [...new Set(words.map(w => conds.find(([id, name]) => id.toLowerCase() === w.toLowerCase() || name.toLowerCase() === w.toLowerCase())?.[0] ?? w))]
        if (ids.length) b.conditionImmunities = ids; else delete b.conditionImmunities
      }
      // the type: the list's option id
      if (typeof b.creatureType === 'string') {
        const t = typeOf(b.creatureType)
        if (t) b.creatureType = t; else delete b.creatureType
      }
    }
  }
}

// ---

/**
 * 44, classes, subclasses and feats: a subclass that brings spellcasting to a class without it was known by its name
 * (an Eldritch Knight or Arcane Trickster of the SRD's Fighter or Rogue); it says so in its basics now, as a class does:
 * a third caster with INT. A feat's armor or shield training ("Heavy Armor Training") was read from its written
 * prerequisite; it is in its checked requirements now (`armor`: Light, Medium, Heavy, Shield), the text kept as
 * written. (Class basics need nothing: `toolChoice` is new there.)
 * Kept apart from the other parts of 44 so each can change on its own.
 */
function upgradeTo44Classes(d: Database) {
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown>
    if (e.type === 'subclass') {
      const cls = d.entries[String(f.class ?? '')]
      const srd = cls?.type === 'class' ? cls.fields.srd : undefined
      const b = f.basics as { caster?: string } | undefined
      if ((srd === 'Fighter' || srd === 'Rogue') && /eldritch knight|arcane trickster/i.test(e.name) && !b?.caster) f.basics = { ...(b ?? {}), caster: 'third', casting: 'int' }
    } else if (e.type === 'feat') {
      const need = [...String(f.prerequisite ?? '').matchAll(/\b(Light|Medium|Heavy) Armor Training|\bShield Training/gi)]
        .map(m => (m[1] ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : 'Shield'))
      if (!need.length) continue
      const r = (f.requirements ?? {}) as { armor?: string[] }
      f.requirements = { ...r, armor: [...new Set([...(r.armor ?? []), ...need])] }
    }
  }
}

// ---

/**
 * 44, items and fields. (1) What an item is used as is its Used as field, no longer read from its name: an item the
 * name rules of before matched gets it once, unless it has one: a component pouch; rations; a torch, lantern or candle
 * as a light (burning the hour the light timers gave each); ammunition with its kind, from what a weapon looked for in
 * the names (bolts, arrows, bullets or sling stones, needles) before any "of" (not a Wand of Lightning Bolts), kept to words of their own and to items that can be
 * ammunition (not armor, a ring, a scroll…, nor a weapon that shoots). (2) Empty is one rule (model/schema.ts isEmpty):
 * a stored field empty by it goes (null, '', NaN, [], an object of empty values); `false` stays. An item's presetStats
 * is left as it is: an empty properties list in it means "none under this preset".
 * Kept apart from the other parts of 44 so each can change on its own.
 */
function upgradeTo44Items(d: Database) {
  // isEmpty as of 44 (a frozen copy)
  const empty = (v: unknown): boolean => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v))
    || (Array.isArray(v) ? !v.length : typeof v === 'object' && Object.values(v as object).every(empty))
  const NOT_AMMO = ['Armor', 'Ring', 'Accessory', 'Clothing', 'Container', 'Tool', 'Instrument', 'Potion', 'Poison', 'Ingredient', 'Scroll', 'Tome', 'Spellcasting focus', 'Flask']
  const ammoKind = (full: string, f: Record<string, unknown>): string | undefined => {
    // what the item is, before any "of": a Wand of Lightning Bolts is a wand, an Arrow of Slaying an arrow
    const name = full.split(/\s+of\s+/i)[0]
    if (NOT_AMMO.includes(String(f.kind ?? '')) || (Array.isArray(f.properties) && f.properties.some(p => /ammunition/i.test(String(p))))) return undefined
    if (/\bbolts?\b/i.test(name)) return 'Bolts'
    if (/\barrows?\b/i.test(name)) return 'Arrows'
    if (/\bbullets?\b/i.test(name) || (/\bstones?\b/i.test(name) && (/sling/i.test(name) || /ammunition/i.test(String(f.subtype ?? ''))))) return 'Bullets'
    if (/\bneedles?\b/i.test(name)) return 'Needles'
    return undefined
  }
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown>
    if (e.type === 'item' && f.usedAs == null) {
      const name = String(e.name ?? ''), kind = ammoKind(name, f)
      if (/component pouch/i.test(name)) f.usedAs = 'Component pouch'
      else if (/\bration/i.test(name)) f.usedAs = 'Rations'
      else if (/torch|lantern|candle/i.test(name)) f.usedAs = 'Light'
      else if (kind) { f.usedAs = 'Ammunition'; f.ammoKind = kind }
    }
    for (const [k, v] of Object.entries(f)) if (k !== 'presetStats' && empty(v)) delete f[k]
  }
}

// ---

/**
 * 43: every way of adding an item unpacks a pack (items/packs.ts), so a pack a character got whole since 41 (bought,
 * given, added on the sheet) is unpacked like 41 did: per pack, the Backpack among its contents takes its place with
 * the rest inside it (none among them: the rest takes its place). A container that is a pack keeps what's in it. A
 * content line whose item is gone becomes a line of its name, or is left out without one. Also: a class entry
 * carried its own name in `fields.class` (only a subclass uses that field, for its class); it goes.
 */
function upgradeTo43(d: Database) {
  for (const e of Object.values(d.entries)) if (e.type === 'class') delete (e.fields as Record<string, unknown>).class
  type Part = { item?: Id; name?: string; amount?: number }
  type Inv = { id?: string; item?: Id; name?: string; qty: number; inside?: string }
  const lineId = () => Math.random().toString(36).slice(2, 9)
  const isBox = (id: Id | undefined) => !!id && d.entries[id]?.fields.kind === 'Container'
  for (const e of Object.values(d.entries)) {
    const s = (e.fields as Record<string, unknown>).sheet as { inventory?: Inv[] } | undefined
    if (e.type !== 'pc' || !s || !Array.isArray(s.inventory)) continue
    const out: Inv[] = []
    for (const l of s.inventory) {
      const parts = ((l?.item ? d.entries[l.item]?.fields.contents : undefined) as { items?: Part[] } | undefined)?.items
        ?.flatMap((x): Part[] => (x.item && d.entries[x.item] ? [{ item: x.item, amount: x.amount }] : x.name ? [{ name: x.name, amount: x.amount }] : []))
      if (!parts?.length || isBox(l.item)) { out.push(l); continue }
      for (let n = 0; n < Math.max(1, l.qty || 1); n++) {
        const box = parts.find(x => isBox(x.item))
        const into: Inv | undefined = box ? { id: lineId(), item: box.item, qty: 1, ...(l.inside ? { inside: l.inside } : {}) } : undefined
        if (into) out.push(into)
        const place = into?.id ?? l.inside
        for (const x of parts) if (x !== box) out.push({ id: lineId(), ...(x.item ? { item: x.item } : { name: x.name }), qty: x.amount ?? 1, ...(place ? { inside: place } : {}) })
      }
    }
    s.inventory = out
  }
}

/**
 * 40: a condition says whether a long rest ends it (Ruleset → Conditions). A preset's own conditions from before keep
 * what a long rest did then: Unconscious and Concentrating end.
 */
function upgradeTo40(d: Database) {
  for (const p of d.meta.rules?.presets ?? []) {
    const raw = p.values?.conditions
    if (typeof raw !== 'string') continue
    let list: unknown
    try { list = JSON.parse(raw) } catch { continue }
    if (!Array.isArray(list)) continue
    for (const c of list as { id?: unknown; longRest?: boolean }[]) if (c && (c.id === 'Unconscious' || c.id === 'Concentrating')) c.longRest = true
    p.values.conditions = JSON.stringify(list)
  }
}

/** The rule presets' part of step 32 (also for a publish from before it: sync.ts). */
export function upgradeRulesTo32(d: Database) {
  const r = d.meta.rules
  const active = r?.presets.find(p => p.id === r.active) ?? r?.presets[0]
  for (const e of Object.values(d.entries)) {
    if (e.type === 'pc' && e.fields.sheet && typeof e.fields.sheet === 'object' && !e.fields.sheet.rules) e.fields.sheet.rules = active?.id ?? 'standard'
  }
  if (!r) return
  for (const p of r.presets) if (p.id === 'standard' && p.name === 'Standard') p.name = '5e'
  const v = active?.values ?? {}
  const json = v.currency ?? (v.electrum === 'off' ? JSON.stringify(withoutCoin(STANDARD_CURRENCY, STANDARD_CURRENCY.coins.findIndex(x => x.abbr === 'ep'))) : undefined)
  if (json && !d.meta.currency) d.meta.currency = json
  for (const p of r.presets) { delete p.values.currency; delete p.values.electrum }
}

/**
 * Entries from a file or a publish made at an older data version, upgraded like a world: the steps run on them with
 * the file's lists (some steps add options or entries). Returns the entries (with any the steps made) and the lists.
 * `world`: the class entries of the world they come into (copies are used), so a class the file names but doesn't
 * carry is linked to the world's (32) instead of getting an entry of its own. `srd`: as for upgrade().
 */
export function upgradeEntries(entries: Entry[], version: number, lists?: Record<string, ListOption[]>, world: Entry[] = [], srd?: SrdLookup): { entries: Entry[]; lists?: Record<string, ListOption[]> } {
  if (version >= DATA_VERSION) return { entries, lists }
  const mine = new Set(entries.map(e => e.id))
  const context = world.filter(e => e.type === 'class' && !mine.has(e.id)).map(e => JSON.parse(JSON.stringify(e)) as Entry)
  const d = { version, meta: { lists }, entries: Object.fromEntries([...context, ...entries].map(e => [e.id, e])), relations: [] } as unknown as Database
  upgrade(d, srd)
  const borrowed = new Set(context.map(e => e.id))
  return { entries: Object.values(d.entries).filter(e => !borrowed.has(e.id)), lists: d.meta.lists }
}

/** "2 claw +3 (1d6) and 1 bite +2 (1d4)" (a Shadowdark block's attacks, as of 41): one action per attack, split at
 * "and" and commas outside brackets ("or", ", or" keep alternatives together), each named by what comes before its
 * bonus. */
export function splitAttacks42(text: string): Feature[] {
  const parts: string[] = []
  let depth = 0, cur = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '(' || c === '[') depth++
    else if ((c === ')' || c === ']') && depth) depth--
    if (!depth) {
      const and = text.slice(i).match(/^\s+and\s+/i)
      if ((c === ',' && !/^,\s*or\s/i.test(text.slice(i))) || and) { parts.push(cur); cur = ''; if (and) i += and[0].length - 1; continue }
    }
    cur += c
  }
  parts.push(cur)
  return parts.map(p => p.trim()).filter(Boolean).map(p => {
    const m = p.match(/^(.*?)\s+([+-]\d[\s\S]*)$/)
    return m ? { name: m[1], text: m[2] } : { name: p, text: '' }
  })
}

/**
 * 42: an NPC's or creature's stats are one full stat block per rule preset (fields.stats, by preset id), all in the
 * same shape; no block for a preset means no stats under it.
 * - The 5e block (fields.statblock) is written out in full, its SRD monster's (srd) or world creature's (base) stats
 *   under its own, and goes to the "standard" preset (else the first preset with 5e stat blocks). An SRD name that
 *   isn't found is said in its description.
 * - Each short block (fields.shortStats, by preset id) goes to its preset: movement is its speed, the attacks are
 *   actions (splitAttacks42); the rest keeps its name (ac, acNote, hp, mods, alignment, level, traits, noMorale,
 *   description).
 * - A creature's type (fields.creatureType) goes into its blocks that have none (lowercase in a 5e block); a creature
 *   with a type and no stats gets a block with only the type.
 */
function upgradeTo42(d: Database, srd?: SrdLookup) {
  type Old = Statblock & { srd?: string; base?: Id }
  const presets = d.meta.rules?.presets ?? [{ id: 'standard', name: '5e', values: {} }]
  const short = new Set(presets.filter(p => p.values?.statblocks === 'short').map(p => p.id))
  const target = (presets.find(p => p.id === 'standard' && !short.has(p.id)) ?? presets.find(p => !short.has(p.id)))?.id ?? 'standard'
  const filled = (v: unknown) => v != null && v !== '' && !(Array.isArray(v) && !v.length)
  const own = (sb: Old) => Object.fromEntries(Object.entries(sb).filter(([k, v]) => k !== 'srd' && k !== 'base' && filled(v))) as Statblock
  const resolve = (e: Entry | undefined, depth: number): Statblock | undefined => {
    const sb = (e?.fields as Record<string, unknown> | undefined)?.statblock as Old | undefined
    if (!sb || typeof sb !== 'object') return undefined
    const base = sb.base && depth < 5 ? resolve(d.entries[sb.base], depth + 1) : undefined
    if (base) return { ...base, ...own(sb) }
    if (!sb.srd) return own(sb)
    if (!srd) throw new Error("the SRD monsters weren't loaded")
    const found = srd(sb.srd)
    if (found) return { ...found, ...own(sb) }
    return { description: `Its stats were to come from the SRD monster “${sb.srd}”, which wasn't found.`, ...own(sb) }
  }
  // every 5e block first, from the data as it was (a creature's base may be converted before it)
  const full = new Map<Id, Statblock>()
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'npc' && e.type !== 'creature') continue
    const sb = resolve(e, 0)
    if (sb && Object.keys(sb).length) full.set(e.id, JSON.parse(JSON.stringify(sb)) as Statblock)
  }
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'npc' && e.type !== 'creature') continue
    const f = e.fields as Record<string, unknown>
    const stats: Record<string, Statblock> = {}
    const shorts = (f.shortStats && typeof f.shortStats === 'object' ? f.shortStats : {}) as Record<string, Record<string, unknown>>
    for (const [id, b] of Object.entries(shorts)) {
      if (!b || typeof b !== 'object') continue
      const { movement, attacks, ...rest } = b
      const out = Object.fromEntries(Object.entries(rest).filter(([, v]) => filled(v))) as Statblock
      if (typeof movement === 'string' && movement.trim()) out.speed = movement.trim()
      if (typeof attacks === 'string' && attacks.trim()) out.actions = splitAttacks42(attacks)
      if (Object.keys(out).length) stats[id] = out
    }
    const five = full.get(e.id)
    if (five) stats[stats[target] ? '5e' : target] = five
    const type = typeof f.creatureType === 'string' ? f.creatureType.trim() : ''
    if (type && e.type === 'creature') {
      if (!Object.keys(stats).length) stats[target] = {}
      for (const [id, b] of Object.entries(stats)) if (!b.creatureType) b.creatureType = short.has(id) ? type : type.toLowerCase()
    }
    delete f.statblock
    delete f.shortStats
    if (e.type === 'creature') delete f.creatureType
    if (Object.keys(stats).length) f.stats = stats
  }
}

/**
 * 31: numbers and list picks instead of text the app had to read.
 * - Armor's AC is a number; its armor type says what Dex adds (light: all, medium: up to 2, heavy: none; a shield's
 *   number is what it adds). "14 + Dex (max 2)" → 14 (medium), "+2" → 2 (shield). Text that doesn't read as an AC goes
 *   to the item's description.
 * - An item's written "Regains" that reads as an amount and a time ("1d6 + 1 at dawn") becomes the structured one.
 * - The speed typed on a character sheet is a number of feet.
 * - A race's languages are options of the language list; "one extra language" became the number of languages of
 *   the player's choice.
 */
function upgradeTo31(d: Database) {
  const lists: Record<string, ListOption[]> = { ...d.meta.lists }
  const language = (name: string): string => {
    const l = (lists.language ??= optionsIn(d.meta, 'language').map(o => ({ ...o })))
    const n = name.trim()
    const o = l.find(x => x.id.toLowerCase() === n.toLowerCase() || x.label.toLowerCase() === n.toLowerCase())
    if (o) return o.id
    l.push({ id: n, label: n })
    return n
  }
  const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4 }
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown>
    if (e.type === 'item' && typeof f.armorClass === 'string') {
      const text = f.armorClass.trim(), low = text.toLowerCase()
      const plus = low.match(/^\+\s*(\d+)$/)
      const body = low.match(/^(\d+)\s*(\+\s*dex(?:terity)?(?:\s*(?:modifier\s*)?\(\s*max\.?\s*(\d+)\s*\))?)?$/)
      if (plus) { f.armorClass = Number(plus[1]); f.armorType ??= 'Shield' }
      else if (body) { f.armorClass = Number(body[1]); f.armorType ??= body[2] ? (body[3] ? 'Medium' : 'Light') : 'Heavy' }
      else {
        delete f.armorClass
        if (text) f.summary = [String(f.summary ?? '').trim(), `Armor class: ${text}`].filter(Boolean).join('\n\n')
      }
    }
    if (e.type === 'item' && typeof f.recharge === 'string' && !f.regain) {
      const m = f.recharge.trim().match(/^(?:regains?\s+)?(all|\d+(?:d\d+)?(?:\s*[+-]\s*\d+)?)\s*(?:charges?\s*)?(?:daily\s+)?(at dawn|at sunrise|each morning|every morning|daily|on a long rest|after a long rest|on a short rest|after a short rest)?$/i)
      if (m) {
        const w = (m[2] ?? '').toLowerCase()
        f.regain = { amount: m[1].replace(/\s+/g, ''), when: w.includes('long') ? 'long' : w.includes('short') ? 'short' : 'dawn' } satisfies Regain
        delete f.recharge
      }
    }
    const sheet = f.sheet as { speed?: unknown } | undefined
    if (sheet && typeof sheet.speed === 'string') {
      const n = sheet.speed.match(/\d+/)
      if (n) sheet.speed = Number(n[0]); else delete sheet.speed
    }
    if (e.type === 'race' && Array.isArray(f.languages)) {
      let choices = 0
      const ids: string[] = []
      for (const l of f.languages as unknown[]) {
        if (typeof l !== 'string' || !l.trim()) continue
        const c = l.trim().toLowerCase().match(/^(one|two|three|four|\d+)\s+(?:extra\s+|more\s+|other\s+|additional\s+)?languages?\b/)
        if (c) choices += WORDS[c[1]] ?? Number(c[1])
        else { const id = language(l); if (!ids.includes(id)) ids.push(id) }
      }
      if (ids.length) f.languages = ids; else delete f.languages
      if (choices) f.languageChoices = choices
    }
  }
  if (Object.keys(lists).length) d.meta.lists = lists
}

/**
 * 30: a race's speed became numbers ("30 ft" → walk 30; "30 ft, swim 30 ft" → walk 30, swim 30). Text that isn't a
 * speed is kept as the speeds' note. A size written as "Medium or Small" became the main size and the other sizes.
 */
export function speedsFromText(text: string): Speeds {
  const out: Speeds = {}
  let rest = text
  for (const k of ['swim', 'fly', 'climb', 'burrow'] as const) {
    const m = rest.match(new RegExp(`${k}(?:ing)?(?: speed)?\\s*(?:of\\s*)?(\\d+)\\s*(?:ft|feet)?\\.?`, 'i'))
    if (m) { out[k] = Number(m[1]); rest = rest.replace(m[0], '') }
  }
  if (/hover/i.test(rest)) { out.hover = true; rest = rest.replace(/\(?hover\)?/i, '') }
  const w = rest.match(/(\d+)\s*(?:ft|feet)?\.?/i)
  if (w) { out.walk = Number(w[1]); rest = rest.replace(w[0], '') }
  const note = rest.replace(/^[\s,;.]+|[\s,;.]+$/g, '').trim()
  if (note) out.note = note
  return out
}
function upgradeTo30(d: Database) {
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'race') continue
    const f = e.fields as Record<string, unknown>
    if (typeof f.speed === 'string' && f.speed.trim()) f.speeds = speedsFromText(f.speed)
    delete f.speed
    if (typeof f.size === 'string' && / or /i.test(f.size)) {
      const [main, ...rest] = f.size.split(/\s*(?:,|\bor\b)\s*/i).map(x => x.trim()).filter(Boolean)
      f.size = main
      if (rest.length) f.otherSizes = rest
    }
  }
}

/**
 * 27: a race's and a feat's ability score increase (text, "+2 Str, +1 Cha") became data (abilityBonus.ts): fixed
 * bonuses, picks, a cap. What can't be read is kept as its note.
 */
function upgradeTo27(d: Database) {
  for (const e of Object.values(d.entries)) {
    const f = e.fields as Record<string, unknown>
    if ((e.type !== 'race' && e.type !== 'feat') || typeof f.abilityIncrease !== 'string') continue
    const b = parseAbilityBonus(f.abilityIncrease)
    const c = b && cleanBonus(b)
    if (c) f.abilityIncrease = c; else delete f.abilityIncrease
  }
}

/**
 * 26: a race's trait lines (plain text) became species traits (species.ts) with what they do. Each line becomes a
 * trait, "Name: text" split at the colon; a sense with its range ("Darkvision 60 ft") and resistance to a damage
 * type get their effect filled in. Everything else stays text for the GM to add effects to.
 */
function upgradeTo26(d: Database) {
  const DAMAGE = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder']
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'race') continue
    const f = e.fields as Record<string, unknown>
    const lines = Array.isArray(f.traits) ? (f.traits as unknown[]).map(x => String(x).trim()).filter(Boolean) : []
    delete f.traits
    if (!lines.length || Array.isArray(f.speciesTraits)) continue
    f.speciesTraits = lines.map((line, i): Trait => {
      const m = line.match(/^([^:]{1,60}):\s*([\s\S]+)$/)
      const t: Trait = { id: `t${i + 1}`, name: (m ? m[1] : line).trim() }
      if (m) t.text = m[2].trim()
      const effects: GearEffect[] = []
      const sense = line.match(/\b(darkvision|blindsight|tremorsense|truesight)\b\D{0,15}(\d+)\s*(?:ft|feet|')/i)
      if (sense) effects.push({ on: 'sense', sense: cap(sense[1]), value: Number(sense[2]) })
      for (const r of line.matchAll(/resistan(?:ce|t)\s+(?:to\s+)?(\w+)(?:\s+damage)?/gi)) {
        const type = DAMAGE.find(x => x.toLowerCase() === r[1].toLowerCase())
        if (type && !effects.some(x => x.on === 'resistance' && x.type === type)) effects.push({ on: 'resistance', type })
      }
      if (effects.length) t.effects = effects
      return t
    })
  }
}

/**
 * 25: items' Bonus text became effects (effects.ts). A weapon's "+1" is +1 to hit and +1 damage; armor's "+1" or
 * "+2 AC" is AC; anything else is kept as a feature line.
 */
function upgradeTo25(d: Database) {
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'item') continue
    const f = e.fields as Record<string, unknown>
    const text = typeof f.bonus === 'string' ? f.bonus.trim() : ''
    delete f.bonus
    if (!text) continue
    const effects: GearEffect[] = Array.isArray(f.effects) ? [...(f.effects as GearEffect[])] : []
    const plain = text.match(/^\+\s*(\d+)$/), ac = text.match(/^\+\s*(\d+)\s*ac$/i)
    if (ac || (plain && f.kind === 'Armor')) effects.push({ on: 'ac', value: Number((ac ?? plain)![1]) })
    else if (plain && f.kind === 'Weapon') effects.push({ on: 'attack', value: Number(plain[1]) }, { on: 'damage', value: Number(plain[1]) })
    else effects.push({ on: 'feature', text })
    f.effects = effects
  }
}

/**
 * 24: weapon and ingredient properties became two managed lists (Archive → Lists).
 * - An ingredient's properties move to its own field ("traits", still shown as Properties).
 * - Each list gets every value in use that it doesn't have yet (a value matching an option but for upper/lower
 *   case is changed to that option).
 */
function upgradeTo24(d: Database) {
  const lists = { ...(d.meta.lists ?? {}) }
  const take = (key: string, values: string[][]) => {
    const list = (lists[key] ?? optionsIn(d.meta, key)).map(o => ({ ...o }))
    const fixed = new Map<string, string>()
    for (const v of values.flat()) {
      if (typeof v !== 'string' || !v.trim()) continue
      const same = list.find(o => o.id === v || o.label.toLowerCase() === v.trim().toLowerCase())
      if (same) { fixed.set(v, same.id); continue }
      list.push({ id: v.trim(), label: v.trim() })
      fixed.set(v, v.trim())
    }
    lists[key] = list
    return (vs: string[]) => [...new Set(vs.map(v => fixed.get(v) ?? v))]
  }
  const items = Object.values(d.entries).filter(e => e.type === 'item')
  const props = (e: Entry) => (Array.isArray((e.fields as Record<string, unknown>).properties) ? (e.fields as Record<string, unknown>).properties as string[] : [])
  for (const e of items) {
    const f = e.fields as Record<string, unknown>
    if (f.kind === 'Ingredient' && props(e).length) { f.traits = props(e); delete f.properties }
  }
  const weapon = take('weaponProperty', items.filter(e => e.fields.kind !== 'Ingredient').map(props))
  const ingredient = take('ingredientProperty', items.map(e => (e.fields as Record<string, unknown>).traits as string[] ?? []))
  for (const e of items) {
    const f = e.fields as Record<string, unknown>
    if (props(e).length) f.properties = weapon(props(e))
    if (Array.isArray(f.traits)) f.traits = ingredient(f.traits as string[])
  }
  d.meta.lists = lists
}

/**
 * 23: characters have classes with levels (multiclassing) instead of a class text, and hit dice spent per die.
 * - "Warlock/Fighter" becomes the class list's Warlock and Fighter (a name the list doesn't have is added to it).
 *   One class takes the old level; several start at level 1 each. Without a class, the plain level stays.
 * - The spent hit dice count for the old hit die, or the main class's.
 */
function upgradeTo23(d: Database) {
  const finder = classFinder(d.meta)
  const before = finder.list.length
  for (const e of Object.values(d.entries)) {
    if (e.type !== 'pc') continue
    const f = e.fields as Record<string, unknown>
    if (typeof f.class === 'string' && f.class.trim() && !Array.isArray(f.classLevels)) {
      f.classLevels = parseClassText(f.class, f.level, finder.find)
      delete f.level
    }
    delete f.class
    const s = f.sheet as (Record<string, unknown> & { hitDie?: string }) | undefined
    if (s && 'hitDiceUsed' in s) {
      const used = Number(s.hitDiceUsed) || 0
      const main = Array.isArray(f.classLevels) ? (f.classLevels as ClassLine[])[0] : undefined
      // The main class's hit die as the app had it then: data from before version 29 has no class entries to change it.
      if (used > 0) s.hitDiceSpent = { [s.hitDie || (main ? main.die || (CLASS_DIE[main.class] ?? 'd8') : 'd8')]: used }
      delete s.hitDiceUsed
    }
  }
  if (finder.list.length > before) d.meta.lists = { ...(d.meta.lists ?? {}), class: finder.list }
}

/** The tools of version 21 (a Tool item's "tool" field, a recipe's "Crafted with"). */
const TOOLS_21 = [
  "Alchemist's Supplies", "Brewer's Supplies", "Calligrapher's Supplies", "Carpenter's Tools", "Cartographer's Tools",
  "Cobbler's Tools", "Cook's Utensils", "Glassblower's Tools", "Jeweler's Tools", "Leatherworker's Tools", "Mason's Tools",
  "Painter's Supplies", "Potter's Tools", "Smith's Tools", "Tinker's Tools", "Weaver's Tools", "Woodcarver's Tools",
  'Disguise Kit', 'Forgery Kit', 'Gaming Set', 'Herbalism Kit', 'Musical Instrument', "Navigator's Tools", "Poisoner's Kit",
  "Thieves' Tools", 'Vehicles (Land)', 'Vehicles (Water)',
]

/**
 * 22: dropdowns became managed lists, used by reference, and tools became items.
 * - A recipe's "Crafted with" and a character's (or the world Workbench's) tools point to Tool items; a tool with
 *   no item yet gets one. The items' own "tool" field goes.
 * - Weapons get their base weapon from the subtype ("Melee (Rapier)").
 * - Any value in the data that isn't a list's starting option is added to that list, so every value is one.
 */
function upgradeTo22(d: Database) {
  const low = (v: string) => v.toLowerCase().trim()
  const items = () => Object.values(d.entries).filter(e => e.type === 'item')
  const toolItem = (name: string): Id => {
    const found = items().find(e => e.fields.kind === 'Tool' && (low(String((e.fields as Record<string, unknown>).tool ?? '')) === low(name) || low(e.name) === low(name)))
    if (found) return found.id
    const id = uniqueId(d, name)
    const now = new Date().toISOString()
    d.entries[id] = { id, type: 'item', name, aliases: [], tags: [], fields: { kind: 'Tool' }, body: '', visibility: 'known', created: now, updated: now }
    return id
  }
  for (const e of items()) {
    const f = e.fields as Record<string, unknown>
    if (typeof f.craftingType === 'string' && !d.entries[f.craftingType]) {
      if (f.craftingType === 'Other') delete f.craftingType
      else f.craftingType = toolItem(f.craftingType)
    }
    if (e.fields.kind === 'Weapon' && !e.fields.baseWeapon) {
      const sub = String(e.fields.subtype ?? '')
      const base = sub.match(/\(([^)]+)\)/)?.[1].trim()
      if (base) e.fields.baseWeapon = [...SIMPLE_WEAPONS, ...MARTIAL_WEAPONS].find(w => low(w) === low(base)) ?? base
    }
  }
  const toIds = (tools: string[]) => [...new Set(tools.map(t => (d.entries[t] ? t : toolItem(t))))]
  for (const e of Object.values(d.entries)) {
    const p = e.type === 'pc' ? e.fields.sheet?.proficiencies : undefined
    if (p?.tools?.length) p.tools = toIds(p.tools)
  }
  if (d.crafting?.tools.length) d.crafting.tools = toIds(d.crafting.tools)
  for (const e of items()) delete (e.fields as Record<string, unknown>).tool
  // Every value used becomes an option of its list.
  const lists: Record<string, ListOption[]> = { ...d.meta.lists }
  const add = (key: string, v: unknown) => {
    if (typeof v !== 'string' || !v) return
    const l = (lists[key] ??= optionsIn(d.meta, key).map(o => ({ ...o })))
    if (!l.some(o => o.id === v)) l.push({ id: v, label: v })
  }
  for (const e of Object.values(d.entries)) {
    for (const f of SCHEMA.find(t => t.type === e.type)?.fields ?? []) {
      const key = listKeyOf(f)
      if (!key) continue
      const v = byKey(e.fields)[f.key]
      for (const x of Array.isArray(v) ? v : [v]) if (x != null && !optionsIn(d.meta, key).some(o => o.id === x)) add(key, x)
    }
    const p = e.type === 'pc' ? e.fields.sheet?.proficiencies : undefined
    for (const l of p?.languages ?? []) if (!optionsIn(d.meta, 'language').some(o => o.id === l)) add('language', l)
  }
  if (Object.keys(lists).length) d.meta.lists = lists
}
/** An id for a new entry made from a name: its slug, with a number if taken. The app's slug (model/text.ts, as
 * data/edit.ts newId): "Mariner's" is "mariners" (until data version 44 this made its own, "mariner-s"). */
function uniqueId(d: Database, name: string) {
  const base = slug(name)
  let id = base
  for (let n = 2; d.entries[id]; n++) id = `${base}-${n}`
  return id
}

/**
 * 21: proficiencies became lists the items match. Items get what they were only written in their subtype
 * (a weapon's Simple/Martial, an armor's Light/Medium/Heavy/Shield/Clothing) and kits become Tool items;
 * a sheet's proficiency text moves to "other", and its Workbench tools become its tool proficiencies.
 */
function upgradeTo21(d: Database) {
  const low = (v: string) => v.toLowerCase().trim()
  const named = (list: readonly string[], v: string) => list.find(x => low(x) === low(v))
  const TOOL_NAMES: Record<string, string> = { 'alchemy kit': "Alchemist's Supplies", "alchemist's kit": "Alchemist's Supplies", "thieves tools": "Thieves' Tools" }
  for (const e of Object.values(d.entries)) {
    const f = e.fields
    if (e.type === 'item') {
      const sub = String(f.subtype ?? '')
      if (f.kind === 'Weapon' && !f.weaponCategory) {
        const base = sub.match(/\(([^)]+)\)/)?.[1] ?? sub
        f.weaponCategory = named(SIMPLE_WEAPONS, base) ? 'Simple' : named(MARTIAL_WEAPONS, base) ? 'Martial' : undefined
        if (!f.weaponCategory) delete f.weaponCategory
      }
      if (f.kind === 'Armor' && !f.armorType) {
        const t = sub.match(/^\s*(light|medium|heavy)\s+armor/i)?.[1] ?? (/^\s*shield/i.test(sub) ? 'Shield' : /^\s*clothing/i.test(sub) ? 'Clothing' : undefined)
        if (t) f.armorType = t[0].toUpperCase() + t.slice(1).toLowerCase()
      }
      if (['Other', 'Adventuring Gear'].includes(String(f.kind ?? '')) && !f.recipe?.length) {
        const tool = named(TOOLS_21, e.name) ?? TOOL_NAMES[low(e.name)]
        if (tool) { f.kind = 'Tool'; (f as Record<string, unknown>).tool = tool }
      }
    }
    if (e.type === 'pc' && f.sheet) {
      const s = f.sheet as unknown as Record<string, unknown> & { crafting?: { tools?: string[]; known: Id[] } }
      const old = s.proficiencies
      const p = { armor: [] as string[], weapons: [] as string[], tools: [] as string[], languages: [] as string[], ...(typeof old === 'object' && old ? old : {}) } as { armor: string[]; weapons: string[]; tools: string[]; languages: string[]; other?: string }
      if (typeof old === 'string' && old.trim()) p.other = old
      for (const t of s.crafting?.tools ?? []) if (!p.tools.includes(t)) p.tools.push(t)
      if (s.crafting) delete s.crafting.tools
      if (old != null || p.tools.length) s.proficiencies = p
    }
  }
}
