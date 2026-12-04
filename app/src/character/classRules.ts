// What the twelve classes of the SRD 5.2.1 (CC BY 4.0) give a new character, for the character creation wizard:
// saving throws, the skills to pick from, armor, weapon and tool proficiencies, cantrips and prepared spells by level,
// the levels with a feat (Ability Score Improvement, or an Epic Boon at 19), and starting equipment or gold instead.
// A class's entry (Archive → Classes) can change any of it ("Class basics"); the hit die and the casting ability come
// from here too, the spell slots from slots.ts. A class that isn't here (homebrew, or one the SRD doesn't have) is
// filled in by hand in the wizard, or on its class entry.
import type { CharacterSheet, ClassBasics, ClassLine, Copper, Entry, Id } from '../model/types'
import { computed } from 'vue'
import { entries, get } from '../data/store'
import { forPreset, presetNames, presets, type RulesFor } from '../rules/rules'
import { CLASS_DIE, classesOf, totalLevel } from '../model/classes'
import { dieSize, type Ability } from '../model/dnd'
import { traitsOf } from '../model/traits'

/** A thing a class's or background's equipment holds, by name (matched to the world's items when it has them).
 * `among`: the items the player picks one of for the line (until picked, nothing goes into the inventory). */
export interface KitLine { name: string; amount?: number; item?: Id; among?: Id[] }
/** One equipment option: items and coins. */
export interface Kit { items: KitLine[]; money: Copper }

export interface ClassRules {
  saves: Ability[]
  /** Pick `count` skills from `from` (empty: any skill). */
  skills: { count: number; from: string[] }
  armor: string[]
  weapons: string[]
  /** Tools by name; `toolChoice` asks the player for that many tools (or instruments) of their own. */
  tools: string[]
  toolChoice?: { count: number; what: string }
  /** Cantrips known and spells prepared, by class level (index 0 is level 1); none for non-casters. */
  cantrips?: number[]
  prepared?: number[]
  /** A wizard's spellbook holds this many spells at level 1, and two more each level. */
  spellbook?: number
  /** Levels that give a feat (an Ability Score Improvement or another); the last is an Epic Boon. */
  featLevels: number[]
  /** Starting equipment: the options (A, B…); the last is gold only. */
  equipment: Kit[]
}

/** The class level its subclass is chosen at. */
export const SUBCLASS_LEVEL = 3
/** The level an Epic Boon is chosen at. */
export const EPIC_BOON_LEVEL = 19

const by = (steps: [number, number][]) => Array.from({ length: 20 }, (_, i) => steps.filter(([at]) => i + 1 >= at).at(-1)![1])
const list = (s: string) => s.split(' ').map(Number)
const gp = (n: number) => n * 100
const kit = (money: number, ...items: (string | [string, number])[]): Kit =>
  ({ items: items.map(x => (typeof x === 'string' ? { name: x } : { name: x[0], amount: x[1] })), money: gp(money) })
const FEATS = [4, 8, 12, 16, 19]
const FULL_PREP = list('4 5 6 7 9 10 11 12 14 15 16 16 17 17 18 18 19 20 21 22')
const HALF_PREP = list('2 3 4 5 6 6 7 7 9 9 10 10 11 11 12 12 14 14 15 15')
const ALL_ARMOR = ['Light', 'Medium', 'Heavy', 'Shield']

export const CLASS_RULES: Record<string, ClassRules> = {
  Barbarian: {
    saves: ['str', 'con'], skills: { count: 2, from: ['Animal Handling', 'Athletics', 'Intimidation', 'Nature', 'Perception', 'Survival'] },
    armor: ['Light', 'Medium', 'Shield'], weapons: ['Simple', 'Martial'], tools: [], featLevels: FEATS,
    equipment: [kit(15, 'Greataxe', ['Handaxe', 4], "Explorer's Pack"), kit(75)],
  },
  Bard: {
    saves: ['dex', 'cha'], skills: { count: 3, from: [] }, armor: ['Light'], weapons: ['Simple'],
    tools: [], toolChoice: { count: 3, what: 'musical instruments' },
    cantrips: by([[1, 2], [4, 3], [10, 4]]), prepared: FULL_PREP, featLevels: FEATS,
    equipment: [kit(19, 'Leather Armor', ['Dagger', 2], 'Musical Instrument (one you chose)', "Entertainer's Pack"), kit(90)],
  },
  Cleric: {
    saves: ['wis', 'cha'], skills: { count: 2, from: ['History', 'Insight', 'Medicine', 'Persuasion', 'Religion'] },
    armor: ['Light', 'Medium', 'Shield'], weapons: ['Simple'], tools: [],
    cantrips: by([[1, 3], [4, 4], [10, 5]]), prepared: FULL_PREP, featLevels: FEATS,
    equipment: [kit(7, 'Chain Shirt', 'Shield', 'Mace', 'Holy Symbol', "Priest's Pack"), kit(110)],
  },
  Druid: {
    saves: ['int', 'wis'], skills: { count: 2, from: ['Arcana', 'Animal Handling', 'Insight', 'Medicine', 'Nature', 'Perception', 'Religion', 'Survival'] },
    armor: ['Light', 'Shield'], weapons: ['Simple'], tools: ['Herbalism Kit'],
    cantrips: by([[1, 2], [4, 3], [10, 4]]), prepared: FULL_PREP, featLevels: FEATS,
    equipment: [kit(9, 'Leather Armor', 'Shield', 'Sickle', 'Quarterstaff', "Explorer's Pack", 'Herbalism Kit'), kit(50)],
  },
  Fighter: {
    saves: ['str', 'con'], skills: { count: 2, from: ['Acrobatics', 'Animal Handling', 'Athletics', 'History', 'Insight', 'Intimidation', 'Persuasion', 'Perception', 'Survival'] },
    armor: ALL_ARMOR, weapons: ['Simple', 'Martial'], tools: [], featLevels: [4, 6, 8, 12, 14, 16, 19],
    equipment: [
      kit(4, 'Chain Mail', 'Greatsword', 'Flail', ['Javelin', 8], "Dungeoneer's Pack"),
      kit(11, 'Studded Leather Armor', 'Scimitar', 'Shortsword', 'Longbow', ['Arrows', 20], 'Quiver', "Dungeoneer's Pack"),
      kit(155),
    ],
  },
  Monk: {
    saves: ['str', 'dex'], skills: { count: 2, from: ['Acrobatics', 'Athletics', 'History', 'Insight', 'Religion', 'Stealth'] },
    // Simple weapons and Martial weapons with the Light property.
    armor: [], weapons: ['Simple', 'Scimitar', 'Shortsword', 'Hand Crossbow'], tools: [], toolChoice: { count: 1, what: "artisan's tools or musical instrument" },
    featLevels: FEATS,
    equipment: [kit(11, 'Spear', ['Dagger', 5], "Artisan's Tools or Musical Instrument (the one you chose)", "Explorer's Pack"), kit(50)],
  },
  Paladin: {
    saves: ['wis', 'cha'], skills: { count: 2, from: ['Athletics', 'Insight', 'Intimidation', 'Medicine', 'Persuasion', 'Religion'] },
    armor: ALL_ARMOR, weapons: ['Simple', 'Martial'], tools: [], prepared: HALF_PREP, featLevels: FEATS,
    equipment: [kit(9, 'Chain Mail', 'Shield', 'Longsword', ['Javelin', 6], 'Holy Symbol', "Priest's Pack"), kit(150)],
  },
  Ranger: {
    saves: ['str', 'dex'], skills: { count: 3, from: ['Animal Handling', 'Athletics', 'Insight', 'Investigation', 'Nature', 'Perception', 'Stealth', 'Survival'] },
    armor: ['Light', 'Medium', 'Shield'], weapons: ['Simple', 'Martial'], tools: [], prepared: HALF_PREP, featLevels: FEATS,
    equipment: [kit(7, 'Studded Leather Armor', 'Scimitar', 'Shortsword', 'Longbow', ['Arrows', 20], 'Quiver', 'Druidic Focus (sprig of mistletoe)', "Explorer's Pack"), kit(150)],
  },
  Rogue: {
    saves: ['dex', 'int'], skills: { count: 4, from: ['Acrobatics', 'Athletics', 'Deception', 'Insight', 'Intimidation', 'Investigation', 'Perception', 'Persuasion', 'Sleight of Hand', 'Stealth'] },
    // Simple weapons and Martial weapons with the Finesse or Light property.
    armor: ['Light'], weapons: ['Simple', 'Hand Crossbow', 'Rapier', 'Scimitar', 'Shortsword', 'Whip'], tools: ["Thieves' Tools"],
    featLevels: [4, 8, 10, 12, 16, 19],
    equipment: [kit(8, 'Leather Armor', ['Dagger', 2], 'Shortsword', 'Shortbow', ['Arrows', 20], 'Quiver', "Thieves' Tools", "Burglar's Pack"), kit(100)],
  },
  Sorcerer: {
    saves: ['con', 'cha'], skills: { count: 2, from: ['Arcana', 'Deception', 'Insight', 'Intimidation', 'Persuasion', 'Religion'] },
    armor: [], weapons: ['Simple'], tools: [],
    cantrips: by([[1, 4], [4, 5], [10, 6]]), prepared: list('2 4 6 7 9 10 11 12 14 15 16 16 17 17 18 18 19 20 21 22'), featLevels: FEATS,
    equipment: [kit(28, 'Spear', ['Dagger', 2], 'Arcane Focus (crystal)', "Dungeoneer's Pack"), kit(50)],
  },
  Warlock: {
    saves: ['wis', 'cha'], skills: { count: 2, from: ['Arcana', 'Deception', 'History', 'Intimidation', 'Investigation', 'Nature', 'Religion'] },
    armor: ['Light'], weapons: ['Simple'], tools: [],
    cantrips: by([[1, 2], [4, 3], [10, 4]]), prepared: list('2 3 4 5 6 7 8 9 10 10 11 11 12 12 13 13 14 14 15 15'), featLevels: FEATS,
    equipment: [kit(15, 'Leather Armor', 'Sickle', ['Dagger', 2], 'Arcane Focus (orb)', 'Book (occult lore)', "Scholar's Pack"), kit(100)],
  },
  Wizard: {
    saves: ['int', 'wis'], skills: { count: 2, from: ['Arcana', 'History', 'Insight', 'Investigation', 'Medicine', 'Nature', 'Religion'] },
    armor: [], weapons: ['Simple'], tools: [],
    cantrips: by([[1, 3], [4, 4], [10, 5]]), prepared: list('4 5 6 7 9 10 11 12 14 15 16 16 17 18 19 21 22 23 24 25'), spellbook: 6, featLevels: FEATS,
    equipment: [kit(5, ['Dagger', 2], 'Quarterstaff', 'Robe', 'Spellbook', "Scholar's Pack"), kit(55)],
  },
}

/** The rules of a class by its class entry's id: the built-in SRD ones its entry starts from ("Built-in rules") with
 * what the entry changes ("Class basics"), or only the entry's for a class without built-in rules (homebrew, another
 * system's); undefined when neither has any. */
export function rulesOf(cls: string | undefined): ClassRules | undefined {
  if (!cls) return undefined
  const key = srdOf(cls)
  const own = ownBasics(cls), base = key ? CLASS_RULES[key] : undefined
  if (!base && !own) return undefined
  const b = base ?? { saves: [], skills: { count: 2, from: [] }, armor: [], weapons: [], tools: [], featLevels: FEATS, equipment: [] }
  if (!own) return b
  return {
    ...b,
    ...(own.saves ? { saves: own.saves } : {}), ...(own.skills ? { skills: own.skills } : {}),
    ...(own.armor ? { armor: own.armor } : {}), ...(own.weapons ? { weapons: own.weapons } : {}), ...(own.tools ? { tools: own.tools } : {}),
    ...(own.cantrips ? { cantrips: own.cantrips } : {}), ...(own.prepared ? { prepared: own.prepared } : {}),
    ...(own.spellbook != null ? { spellbook: own.spellbook || undefined } : {}), ...(own.featLevels ? { featLevels: own.featLevels } : {}),
  }
}

// ---- the class entry, and its own basics (its Edit page) over the built-in ones ----
// Classes are their class entries: characters, subclasses, spells and traits store a class entry's id (data v32).
/** The class entry of a class id, if the world has it. */
export const classEntry = (cls: string | undefined): Entry | undefined => { const e = get(cls); return e?.type === 'class' ? e : undefined }
/** The built-in SRD table a class starts from ("Wizard"), by its entry's "Built-in rules"; none for other classes. */
export const srdOf = (cls: string | undefined): string | undefined => { const k = classEntry(cls)?.fields.srd; return k && CLASS_DIE[k] ? k : undefined }
/** A class's name, by its id (the id itself when the world has no such class). */
export const className = (cls: string | undefined): string => (cls ? classEntry(cls)?.name ?? cls : '')
/** The world's classes, by name: what class pickers offer (the forms: every class). */
export const classOptions = computed(() => entries.value.filter(e => e.type === 'class').map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label)))
/** The classes a character of a preset can take (rules.ts fitsPreset). */
export const classOptionsFor = (who?: RulesFor) => forPreset(classOptions.value, who, o => get(o.id))
/** A class by name, with its preset where the world has more than one ("Wizard (Shadowdark)"), for lists and filters. */
export function classTagName(id: string): string {
  const e = get(id), name = className(id)
  return e?.fields.presets?.length && presets.value.length > 1 ? `${name} (${presetNames(e.fields.presets)})` : name
}
/** The name of the class a class or subclass entry belongs to ("Warlock"). */
export function classLabel(e: Entry): string {
  return e.type === 'class' ? e.name : className(String(e.fields.class ?? ''))
}
/** The hit die a class's built-in rules give it (none for a class without them: it picks its own). */
export const builtInDie = (cls: string | undefined): string | undefined => { const k = srdOf(cls); return k ? CLASS_DIE[k] : undefined }
/** What a class's entry sets in "Class basics" (fields.basics), if anything. */
export function ownBasics(cls: string): ClassBasics | undefined {
  const e = classEntry(cls)
  const b = e?.fields.basics as ClassBasics | undefined
  return b && Object.keys(b).length ? b : undefined
}
/** How each SRD class casts: its slot table and casting ability. */
const CASTER: Record<string, ClassBasics['caster']> = {
  Bard: 'full', Cleric: 'full', Druid: 'full', Sorcerer: 'full', Wizard: 'full', Paladin: 'half', Ranger: 'half', Artificer: 'artificer', Warlock: 'pact',
}
/** Where each SRD class prepares its spells from (2024). */
const SPELL_SOURCE: Record<string, NonNullable<ClassBasics['spellSource']>> = {
  Wizard: 'book', Bard: 'swap', Ranger: 'swap', Sorcerer: 'swap', Warlock: 'swap', Cleric: 'list', Druid: 'list', Paladin: 'list', Artificer: 'list',
}
/** The spellcasting focus each SRD class can use (2024). */
const FOCUS: Record<string, NonNullable<ClassBasics['focus']>> = {
  Bard: 'Instrument', Cleric: 'Holy symbol', Druid: 'Druidic focus', Paladin: 'Holy symbol', Ranger: 'Druidic focus',
  Sorcerer: 'Arcane focus', Warlock: 'Arcane focus', Wizard: 'Arcane focus',
}
const CASTING: Record<string, Ability> = {
  Artificer: 'int', Wizard: 'int', Bard: 'cha', Paladin: 'cha', Sorcerer: 'cha', Warlock: 'cha', Cleric: 'wis', Druid: 'wis', Ranger: 'wis',
}
/** The built-in basics of a class (the SRD's), for the editor's placeholders and as the default. */
const builtInMemo = new Map<string, ClassBasics>()
export function builtInBasics(cls: string): ClassBasics {
  const key = srdOf(cls)
  if (!key) return { hitDie: 'd8', caster: 'none', subclassLevel: SUBCLASS_LEVEL, featLevels: FEATS }
  // the tables don't change: built once per class (basicsOf copies it before adding the class entry's own)
  let b = builtInMemo.get(key)
  if (!b) { b = builtInFor(key); builtInMemo.set(key, b) }
  return b
}
/** The built-in basics of an SRD class by its name in the tables ("Wizard"). */
export function builtInFor(cls: string): ClassBasics {
  const r = CLASS_RULES[cls]
  return {
    hitDie: CLASS_DIE[cls] ?? 'd8', caster: CASTER[cls] ?? 'none', ...(CASTING[cls] ? { casting: CASTING[cls] } : {}),
    ...(SPELL_SOURCE[cls] ? { spellSource: SPELL_SOURCE[cls] } : {}), ...(FOCUS[cls] ? { focus: FOCUS[cls] } : {}),
    subclassLevel: SUBCLASS_LEVEL, featLevels: r?.featLevels ?? FEATS,
    ...(r ? { saves: r.saves, skills: r.skills, armor: r.armor, weapons: r.weapons, tools: r.tools } : {}),
    ...(r?.cantrips ? { cantrips: r.cantrips } : {}), ...(r?.prepared ? { prepared: r.prepared } : {}), ...(r?.spellbook ? { spellbook: r.spellbook } : {}),
    ...(MULTICLASS[cls] ? { multiclass: MULTICLASS[cls] } : {}),
    // the SRD's kits by name (the editor and the wizard match them to the world's items)
    ...(r?.equipment.length ? { equipment: r.equipment.map(k => ({ items: k.items.map(l => ({ name: l.name, ...(l.amount ? { amount: l.amount } : {}) })), money: k.money })) } : {}),
  }
}
/** A class's basics: the entry's where it sets them, else the built-in ones. */
export function basicsOf(cls: string): ClassBasics {
  return { ...builtInBasics(cls), ...(ownBasics(cls) ?? {}) }
}
export const hitDieOf = (cls: string) => basicsOf(cls).hitDie ?? 'd8'
export const subclassLevelOf = (cls: string | undefined) => (cls ? basicsOf(cls).subclassLevel ?? SUBCLASS_LEVEL : SUBCLASS_LEVEL)
export const multiclassOf = (cls: string): Multiclass | undefined => basicsOf(cls).multiclass
export const casterOf = (cls: string) => basicsOf(cls).caster ?? 'none'
/** Whether a class casts by a spellcasting check per spell (Shadowdark), with no slots. */
export const castsByCheck = (cls: string | undefined) => !!cls && casterOf(cls) === 'check'
/** A check caster's spells known at a class level, per tier (index 0 is tier 1; empty without a table). */
export function knownTiersAt(cls: string, level: number): number[] {
  const t = basicsOf(cls).knownByTier
  if (!t?.length) return []
  return [...(t[Math.min(t.length, Math.max(1, level)) - 1] ?? [])].map(n => Number(n) || 0)
}
/** The highest tier a check caster knows spells of at a class level (0: none). */
export const maxTierAt = (cls: string, level: number) => knownTiersAt(cls, level).reduce((m, n, i) => (n > 0 ? i + 1 : m), 0)
export const castingOf = (cls: string): Ability | undefined => basicsOf(cls).casting
/** The spellcasting focus a class can use (Wizard: an arcane focus; Bard: a musical instrument). */
export const focusTypeOf = (cls: string) => basicsOf(cls).focus
/** Where a class prepares its spells from: as its basics say, else a spellbook if it has one, else its class list. */
export const spellSourceOf = (cls: string): NonNullable<ClassBasics['spellSource']> => { const b = basicsOf(cls); return b.caster === 'check' ? 'book' : b.spellSource ?? (b.spellbook ? 'book' : 'list') }
/** A class line's hit die: its own, else its class's. */
export const dieOf = (l: ClassLine) => l.die || hitDieOf(l.class)

/** Hit dice by die size, biggest first: how many the levels give, how many are spent. */
export function hitDicePools(pc: Entry, s: CharacterSheet): { die: string; total: number; spent: number }[] {
  const totals = new Map<string, number>()
  const c = classesOf(pc)
  if (c.length) for (const l of c) totals.set(dieOf(l), (totals.get(dieOf(l)) ?? 0) + (Number(l.level) || 0))
  else totals.set(s.hitDie || 'd8', totalLevel(pc))
  return [...totals].filter(([, n]) => n > 0).sort((a, b) => dieSize(b[0]) - dieSize(a[0]))
    .map(([die, total]) => ({ die, total, spent: Math.min(total, s.hitDiceSpent?.[die] ?? 0) }))
}

/** The levels a subclass of a class is expected to bring features at: where the class's other subclasses do, and the
 * level the class chooses its subclass at. */
export function expectedSubclassLevels(cls: string, except?: string): number[] {
  const other = entries.value.filter(e => e.type === 'subclass' && e.fields.class === cls && e.id !== except)
  return [...new Set([subclassLevelOf(cls), ...other.flatMap(e => traitsOf(e).map(t => t.level ?? 1))])].sort((a, b) => a - b)
}

/**
 * Multiclassing (SRD 5.2.1): the scores a class asks for (13 or more in each, or in one of them with `any`), from the new
 * class and every class the character already has, and the proficiencies a new class brings (fewer than at level 1).
 */
export interface Multiclass {
  primary: Ability[]
  any?: boolean
  armor: string[]
  weapons: string[]
  tools: string[]
  /** Skills to pick: from the class's list (empty: any). */
  skills?: number
  /** Musical instruments to pick. */
  instruments?: number
}
export const MULTICLASS: Record<string, Multiclass> = {
  Barbarian: { primary: ['str'], armor: ['Shield'], weapons: ['Martial'], tools: [] },
  Bard: { primary: ['cha'], armor: ['Light'], weapons: [], tools: [], skills: 1, instruments: 1 },
  Cleric: { primary: ['wis'], armor: ['Light', 'Medium', 'Shield'], weapons: [], tools: [] },
  Druid: { primary: ['wis'], armor: ['Light', 'Shield'], weapons: [], tools: [] },
  Fighter: { primary: ['str', 'dex'], any: true, armor: ['Light', 'Medium', 'Shield'], weapons: ['Martial'], tools: [] },
  Monk: { primary: ['dex', 'wis'], armor: [], weapons: [], tools: [] },
  Paladin: { primary: ['str', 'cha'], armor: ['Light', 'Medium', 'Shield'], weapons: ['Martial'], tools: [] },
  Ranger: { primary: ['dex', 'wis'], armor: ['Light', 'Medium', 'Shield'], weapons: ['Martial'], tools: [], skills: 1 },
  Rogue: { primary: ['dex'], armor: ['Light'], weapons: [], tools: ["Thieves' Tools"], skills: 1 },
  Sorcerer: { primary: ['cha'], armor: [], weapons: [], tools: [] },
  Warlock: { primary: ['cha'], armor: ['Light'], weapons: [], tools: [] },
  Wizard: { primary: ['int'], armor: [], weapons: [], tools: [] },
}
