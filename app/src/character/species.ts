// What a character's species gives them: the traits of their race and of the races it's a subrace of (a Hill Dwarf
// has the Dwarf's traits and its own). A trait can carry effects like gear (darkvision, resistances, advantage on
// saves, max HP per level…), grant proficiencies and languages, give spells, have uses that come back on a rest,
// and ask the player to choose (skills, a language, or one of several options such as an elven lineage). Traits count
// from their level on. The sheet's totals (effects.ts) add the effects; the picks and spent uses live on the sheet.
// A character's background counts the same way: its skills and tool are a "Proficiencies" trait (several tools: the
// player picks one), then its own features. Any granted skill, tool, language, weapon or armor can be swapped by the
// player for another of the same kind (an overlap with the class's skills, a GM's ruling).
// A character's classes and subclasses count the same way too: their Features, each from a level in that class, with
// uses that can grow by level (Rage), scaling values (Sneak Attack), and picks (Fighting Style, Expertise, Metamagic).
import { forPreset, oneRest, presetFor, profFor, restText, rule, traitFits, type RulesFor } from '../rules/rules'
import type { AbilityBonus, CharacterSheet, Entry, GearEffect, Id, SpeciesState, Speeds, Trait, TraitChoice, TraitGrant, TraitOption, TraitSpell } from '../model/types'
import { computed, isReactive, toRaw, type ComputedRef } from 'vue'
import { classesOf, totalLevel, withoutClass } from '../model/classes'
import { classEntry, classLabel, className } from './classRules'
import { byType, entries, get, listOptions, state } from '../data/store'
import { sheetOf } from './sheetData'
import { ABILITY_KEYS, SKILLS, mod, ord, type Ability } from '../model/dnd'
import { ruleSlots } from '../spells/slots'
import { inUse, isWearable, RANGED_NAME } from '../items/items'
import { entryNamed } from '../entries/lookup'
import { choiceId, grantId, spellId, traitsOf } from '../model/traits'

/** A trait's key on a character: the race it comes from and its id. */
export const traitKey = (race: Entry, t: Trait) => `${race.id}.${t.id}`
/** An entry's traits that count for a character (or preset): those tagged for another preset are left out. */
export const traitsFor = (e: Entry | undefined, who?: RulesFor): Trait[] => traitsOf(e).filter(t => traitFits(t, who))

/**
 * A race and the races it's a subrace of, nearest first: from the entry `id` up its "Subrace of", until an entry
 * that's missing or already passed (a loop in the data). Only races count, unless `anyType` (a "Subrace of" that
 * isn't a race, which the data check reports, is then followed too).
 */
export function raceChain(id: Id | undefined, anyType = false): Entry[] {
  const out: Entry[] = []
  for (let r = get(id); r && (anyType || r.type === 'race') && !out.includes(r); r = get(r.fields.parent as Id | undefined)) out.push(r)
  return out
}
/** Whether a character may be of this race: neither it nor a race it's a subrace of is marked not playable. */
export const isPlayable = (race: Entry) => !raceChain(race.id).some(r => r.fields.notPlayable)
/** The character's race and the races it's a subrace of, the main race first. */
export const lineage = (pc: Entry | undefined): Entry[] => raceChain(pc?.fields.race as Id | undefined).reverse()

/** The character's background, if it has one. */
export const backgroundOf = (pc: Entry | undefined) => { const b = get(pc?.fields.background as Id | undefined); return b?.type === 'background' ? b : undefined }
/**
 * Where a character's traits come from, each with the level that counts for it: the races of its lineage and its
 * background (the character's level), then each class and its subclass (the level in that class).
 */
export function origins(pc: Entry | undefined): { from: Entry; level: number }[] {
  if (!pc) return []
  const total = totalLevel(pc)
  const out = [...lineage(pc), ...(backgroundOf(pc) ? [backgroundOf(pc)!] : [])].map(from => ({ from, level: total }))
  for (const l of classesOf(pc)) {
    const level = Number(l.level) || 0, c = classEntry(l.class), sub = get(l.subclass)
    if (c) out.push({ from: c, level })
    if (sub?.type === 'subclass') out.push({ from: sub, level })
  }
  return out
}
/** Whether an origin is a class or subclass (its traits are class features). */
export const isClassOrigin = (e: Entry) => e.type === 'class' || e.type === 'subclass'

export const stateOf = (s: CharacterSheet | undefined): SpeciesState => s?.species ?? {}

export interface ActiveTrait {
  key: string
  trait: Trait
  /** The race, background, class or subclass it comes from. */
  race: Entry
  /** The level that counts for it: the character's, or the level in its class. */
  level: number
  /** Whether the character has reached the trait's level. */
  active: boolean
  /** The chosen option of an option choice (the first, when several are chosen). */
  option?: TraitOption
  /** Every chosen option. */
  options: TraitOption[]
  /** The picks of a choice. */
  picks: string[]
  /** The ability picked for its spells (its castWith), if any yet. */
  cast?: Ability
  /** A feat's: where it comes from ("origin": the background's or the one picked instead; else the choice's name). */
  via?: string
  /** A repeatable feat taken more than once: which time this is (2, 3…; the first has none). */
  inst?: number
  /** A choice a picked option brings (Agonizing Blast's cantrip): the trait and option it belongs to. Lists show it
   * with that option (subsOf), not as a feature of its own. */
  parent?: { key: string; option: string }
  /** More picks of its choice from other traits' effects (a Human's extra talent: `choicePicks`). */
  extra?: number
}
/** Every trait of the character's species and background, in order (main race first, background last), with what's chosen and whether it counts yet. */
/** A character's traits (species, background, class features, feats, items), kept per character and sheet and worked out
 * again only when something they read changes (a sheet render asked for them a few hundred times). A character or
 * sheet that isn't the store's (the creator's draft) is worked out each time. */
const traitsMemo = new WeakMap<object, WeakMap<object, ComputedRef<ActiveTrait[]>>>()
const NO_SHEET = {}
export function speciesTraits(pc: Entry | undefined, s?: CharacterSheet): ActiveTrait[] {
  if (!pc) return []
  const sheet = s ?? (pc.fields.sheet as CharacterSheet | undefined)
  if (!isReactive(pc) || (sheet && !isReactive(sheet))) return buildTraits(pc, s)
  const byPc = traitsMemo.get(toRaw(pc)) ?? new WeakMap<object, ComputedRef<ActiveTrait[]>>()
  traitsMemo.set(toRaw(pc), byPc)
  const key = sheet ? toRaw(sheet) : NO_SHEET
  let c = byPc.get(key)
  if (!c) { c = computed(() => buildTraits(pc, s)); byPc.set(key, c) }
  return c.value
}
function buildTraits(pc: Entry, s?: CharacterSheet): ActiveTrait[] {
  const sheet = s ?? (pc.fields.sheet as CharacterSheet | undefined), st = stateOf(sheet)
  const lin = lineage(pc), subrace = lin.length > 1 ? lin.at(-1)! : undefined, bg = backgroundOf(pc)
  // a subrace's trait can take the place of its main race's (Wood Elf's speed): that one is left out
  const replaced = new Set(lin.flatMap(r => traitsFor(r, pc).map(t => t.replaces).filter((x): x is string => !!x)))
  const build = ({ from: race, level, via, inst }: { from: Entry; level: number; via?: string; inst?: number }) => traitsFor(race, pc).filter(t => !(lin.includes(race) && replaced.has(t.id))).flatMap(trait => {
    // a repeatable feat's second time (Magic Initiate from the background and from Versatile) keeps its own picks
    const key = inst ? `${race.id}#${inst}.${trait.id}` : traitKey(race, trait)
    // a lineage the subrace stands for (a High Elf has the High Elf lineage) is picked unless the player picked another
    const auto = subrace && race !== subrace && lin.includes(race) && trait.choice?.kind === 'option' ? subraceOption(trait.choice, subrace.name, race.name)
      : race.type === 'feat' && !inst && via === 'origin' && trait.choice?.kind === 'option' && (sheet?.originFeat === undefined || sheet.originFeat === bg?.fields.originFeat) && bg?.fields.originFeat === race.id && bg.fields.originFeatNote
        ? trait.choice.options?.find(o => o.name.toLowerCase() === String(bg.fields.originFeatNote).trim().toLowerCase()) : undefined
    const picks = st.picks?.[key]?.length ? st.picks[key] : auto ? [auto.id] : []
    // a repeatable option picked again is stored as "id#2": a copy of the option carrying that id, so its own choices
    // (Agonizing Blast's second cantrip) and its line are its own
    const options = trait.choice?.kind === 'option' ? pickedOptions(trait.choice, picks) : []
    const cw = trait.castWith, cast = cw ? st.abilities?.[cw.sameAs ? `${inst ? `${race.id}#${inst}` : race.id}.${cw.sameAs}` : key] : undefined
    const a: ActiveTrait = { key, trait, race, level, active: (trait.level ?? 1) <= level, option: options[0], options, picks, ...(cast ? { cast } : {}), ...(via ? { via } : {}), ...(inst ? { inst } : {}) }
    // the choices a picked option brings, each as a trait of its own (picked and listed like any other); an option
    // choice among them brings its own picked options' choices in turn (a talent row's "+2 stat points": which stats)
    const subsFrom = (pkey: string, tid: string, opts: TraitOption[], depth: number): ActiveTrait[] => (depth > 4 ? [] : opts.flatMap(o => (o.choices ?? []).flatMap((choice, n): ActiveTrait[] => {
      const cid = choiceId(choice, n), k = `${pkey}.${o.id}.${cid}`, picks = st.picks?.[k] ?? []
      const subOptions = choice.kind === 'option' ? pickedOptions(choice, picks) : []
      const x: ActiveTrait = {
        key: k, race, level, active: a.active, options: subOptions, option: subOptions[0], picks, parent: { key: pkey, option: o.id }, ...(cast ? { cast } : {}), ...(via ? { via } : {}), ...(inst ? { inst } : {}),
        trait: { id: `${tid}.${o.id}.${cid}`, name: choice.label ? `${o.name}: ${choice.label}` : o.name, level: trait.level, choice, sub: true } as Trait,
      }
      return [x, ...subsFrom(k, `${tid}.${o.id}.${cid}`, subOptions, depth + 1)]
    })))
    return [a, ...subsFrom(key, trait.id, options, 1)]
  })
  const base = origins(pc).flatMap(build)
  // the feats the character has: the background's Origin feat, those on the sheet, and those picked (a Fighting Style)
  const total = totalLevel(pc)
  const all = [...base, ...featsOf(pc, sheet, base).flatMap(f => build({ from: f.e, level: total, via: f.via, inst: f.inst })), ...itemsWithFeatures(sheet).flatMap(i => build({ from: i, level: total }))]
  // more picks of a feature's choice, by its name, from what the active traits and their picked options give
  const more = new Map<string, number>()
  for (const a of all) if (a.active) for (const f of [...(a.trait.effects ?? []), ...a.options.flatMap(o => o.effects ?? [])]) {
    if (f.on === 'choicePicks' && f.text?.trim()) more.set(f.text.trim().toLowerCase(), (more.get(f.text.trim().toLowerCase()) ?? 0) + (Number(f.value) || 1))
  }
  if (more.size) for (const a of all) { const n = a.trait.choice && !a.parent ? more.get(a.trait.name.trim().toLowerCase()) : undefined; if (n) a.extra = n }
  return all
}
/** Whether a feature is used during a rest of this kind: its "Rest screen" setting, else what its text says ("during a
 * short rest", "at the end of the short rest"; not "when you finish a rest", which a Spellcasting feature or uses that
 * come back say too: such a feature gets the setting on its Edit page). */
export function usedOnRest(t: Trait, kind: 'short' | 'long'): boolean {
  if (t.restUse) return t.restUse === 'both' || t.restUse === kind
  return new RegExp(`\\b(during|as part of|at the end of) (an?|the|your) ${kind} rest\\b`, 'i').test(String(t.text ?? ''))
}
/** The character's features for the rest screen: active, used during this kind of rest (Arcane Recovery has its own). */
export const restFeatures = (pc: Entry, s: CharacterSheet | undefined, kind: 'short' | 'long') =>
  speciesTraits(pc, s).filter(a => a.active && !a.parent && !/^arcane recovery$/i.test(a.trait.name.trim()) && usedOnRest(a.trait, kind))
/** An option choice's picked options (a repeatable one picked again, "id#2": a copy carrying that id). */
export function pickedOptions(choice: TraitChoice, picks: string[]): TraitOption[] {
  return picks.map(id => { const base = id.split('#')[0], o = choice.options?.find(x => x.id === base); return o && id !== base ? { ...o, id } : o })
    .filter((o): o is TraitOption => !!o)
}
/** The choices that come with an option picked in a trait (Pact of the Tome's cantrips; Agonizing Blast's cantrip), from
 * the list `speciesTraits` gave, and theirs in turn (a talent row's choice, then its options' own); all of a trait's
 * picked options' when `option` is left out. */
export function subsOf(all: ActiveTrait[], a: ActiveTrait, option?: string): ActiveTrait[] {
  const direct = all.filter(x => x.parent?.key === a.key && (option == null || x.parent.option === option))
  return direct.flatMap(x => [x, ...subsOf(all, x)])
}
/** What a choice that comes with an option is called beside it: its label ("Cantrip"), else what it picks. */
export const subLabel = (x: ActiveTrait) => x.trait.choice?.label || (x.trait.choice ? choiceWords(x.trait.choice, 1) : '')
/** The picks of a choice by name (spells, options, skills…). */
/** (a repeatable option picked again, "dex#2", reads as its option's label) */
export const pickLabels = (x: ActiveTrait) => x.picks.map(id => get(id)?.name ?? choiceCandidates(x.trait.choice!).find(o => o.id === id.split('#')[0])?.label ?? id)
/** Where a feat comes from, in words: "your Origin feat", "your Versatile feat". */
export const featVia = (a: ActiveTrait) => (a.via === 'origin' ? 'your Origin feat' : a.via && a.via !== 'sheet' ? `your ${a.via}` : 'the other one')
/**
 * A repeatable feat's options its other times took (Magic Initiate's Cleric list, taken by the Origin feat): a
 * different one each time, as the rules say. Option id → where it's taken.
 */
export function takenByOthers(all: ActiveTrait[], a: ActiveTrait): Map<string, string> {
  const m = new Map<string, string>()
  if (a.race.type !== 'feat' || !a.race.fields.repeatable || a.trait.choice?.kind !== 'option') return m
  for (const o of all) if (o.key !== a.key && o.race.id === a.race.id && o.trait.id === a.trait.id) for (const p of o.picks) m.set(p, featVia(o))
  return m
}
/** The feats a character has: the background's Origin feat, those on the sheet and those picked in a choice. */
export function featsOfCharacter(pc: Entry): Entry[] {
  const s = pc.fields.sheet as CharacterSheet | undefined
  return featsOf(pc, s, origins(pc).flatMap(o => traitsFor(o.from, pc).map(trait => ({ key: traitKey(o.from, trait), trait, race: o.from, level: o.level, active: (trait.level ?? 1) <= o.level, options: [], picks: stateOf(s).picks?.[traitKey(o.from, trait)] ?? [] } as ActiveTrait)))).map(f => f.e)
}
/** The items whose features count, each once: those in use, and those carried that can't be equipped or attuned. */
function itemsWithFeatures(s: CharacterSheet | undefined): Entry[] {
  const out = new Map<string, Entry>()
  for (const l of s?.inventory ?? []) {
    const item = get(l.item)
    if (item?.type === 'item' && traitsOf(item).length && l.qty > 0 && (inUse(l, item, s) || !isWearable(item))) out.set(item.id, item)
  }
  return [...out.values()]
}
/** Whether a feat makes the character proficient in the saves of the abilities it raises (Resilient). */
export const featGivesSave = (f: Entry | undefined) =>
  !!f && traitsOf(f).some(t => t.effects?.some(x => x.on === 'saveFromIncrease'))
/** A feat's ability increase for this character: Resilient's only to an ability whose save they aren't proficient in. */
export function featBonusFor(f: Entry | undefined, saves: string[]): AbilityBonus | undefined {
  const b = f?.fields.abilityIncrease
  if (!b || !featGivesSave(f)) return b
  const ok = (l?: Ability[]) => (l ?? ABILITY_KEYS).filter(a => !saves.includes(a))
  return { ...b, ...(b.pick ? { pick: b.pick.map(p => ({ ...p, among: ok(p.among) })) } : {}), ...(b.orPick ? { orPick: b.orPick.map(p => ({ ...p, among: ok(p.among) })) } : {}) }
}
/** The feat entry a feature line on the sheet is ("Magic Initiate (Cleric)" is Magic Initiate), if any. */
export const featOfFeature = (f: { name: string }): Entry | undefined => entryNamed('feat', f.name, { qualified: true })
/** The character's Origin feat: the one the sheet names (or none), else the background's. */
export function originFeatOf(pc: Entry | undefined, s?: CharacterSheet): Entry | undefined {
  const sheet = s ?? (pc?.fields.sheet as CharacterSheet | undefined)
  // none with the preset's "No Origin feat"
  if (rule('originFeat', sheet ?? pc) === 'none') return undefined
  const own = sheet?.originFeat
  if (own === null) return undefined
  const f = get(own ?? backgroundOf(pc)?.fields.originFeat)
  return f?.type === 'feat' ? f : undefined
}
/** The character's feats, each once: the Origin feat, the sheet's feature lines that are feats, and picked feats. */
function featsOf(pc: Entry, s: CharacterSheet | undefined, traits: ActiveTrait[]): { e: Entry; via: string; inst?: number }[] {
  // where each comes from: the Origin feat, and the feats picked in a choice (Versatile, a Fighting Style)
  const from: { id?: string; via: string }[] = [
    { id: originFeatOf(pc, s)?.id, via: 'origin' },
    ...traits.filter(a => a.active && a.trait.choice?.kind === 'feat').flatMap(a => a.picks.map(id => ({ id, via: a.trait.name }))),
  ]
  // a feat line on the sheet counts where the sources above don't already (a made character lists its Origin feat too)
  const lines = new Map<string, number>()
  for (const f of s?.features ?? []) { const id = featOfFeature(f)?.id; if (id) lines.set(id, (lines.get(id) ?? 0) + 1) }
  for (const [id, n] of lines) for (let k = from.filter(x => x.id === id).length; k < n; k++) from.push({ id, via: 'sheet' })
  // a feat counts once, unless it's repeatable (Magic Initiate): then each time, with its own picks
  const out: { e: Entry; via: string; inst?: number }[] = [], times = new Map<string, number>()
  for (const x of from) {
    const e = get(x.id)
    if (e?.type !== 'feat') continue
    const n = (times.get(e.id) ?? 0) + 1
    if (n > 1 && !e.fields.repeatable) continue
    times.set(e.id, n)
    out.push({ e, via: x.via, ...(n > 1 ? { inst: n } : {}) })
  }
  return out
}
/**
 * The option of a choice a subrace stands for, if exactly one: "High Elf" is the High Elf lineage, "Black Dragonborn"
 * (of Dragonborn) the "Black dragon (Acid)" ancestry.
 */
export function subraceOption(c: TraitChoice, subrace: string, parent: string): TraitOption | undefined {
  const full = subrace.toLowerCase(), names = [full, full.replace(parent.toLowerCase(), '').trim()].filter(Boolean)
  const own = (c.options ?? []).filter(o => names.some(n => o.name.toLowerCase() === n || o.name.toLowerCase().startsWith(n + ' ')))
  return own.length === 1 ? own[0] : undefined
}
/** A subrace's main races, nearest first (High Elf: Elf), for its "replaces" choice and the "From Elf" sections. */
export function parentRaces(e: Entry): Entry[] {
  const up = raceChain(e.fields.parent as Id | undefined), self = up.findIndex(r => r.id === e.id)
  // a loop back to the race itself ends the list there
  return self < 0 ? up : up.slice(0, self)
}
/** The subrace a member of a race belongs to (its name), or nothing for a member of the race itself. */
export const subraceNameIn = (race: Entry, n: Entry) => (n.fields.race === race.id ? '' : get(n.fields.race)?.name ?? '')
/** Everyone (NPCs and characters) of a race or of one of its subraces at any depth, by subrace, then by name. */
export function raceMembers(race: Entry): Entry[] {
  const ids = new Set<string>([race.id])
  for (let grew = true; grew;) { grew = false; for (const r of byType.value.get('race') ?? []) if (!ids.has(r.id) && !!r.fields.parent && ids.has(r.fields.parent)) { ids.add(r.id); grew = true } }
  return entries.value.filter(n => (n.type === 'npc' || n.type === 'pc') && !!n.fields.race && ids.has(n.fields.race))
    .sort((a, b) => subraceNameIn(race, a).localeCompare(subraceNameIn(race, b)) || a.name.localeCompare(b.name))
}
/** When a class or subclass feature comes: "Warlock Lv 14"; other sources have no level. */
export function levelTag(a: ActiveTrait): string {
  return a.race.type === 'class' || a.race.type === 'subclass' ? `${classLabel(a.race)} Lv ${a.trait.level ?? 1}` : sourceTag(a)
}
/**
 * A trait's source, short, as a tag: the class with the level the feature comes at ("Warlock · Lv 2"), a subclass
 * without its class's name, with the class's level ("The Dusk Prince · Warlock Lv 6"), the race or background, or
 * "feat" for a feat's own feature.
 */
export function sourceTag(a: ActiveTrait): string {
  const lv = a.trait.level ?? 1
  // class features count the class's level; a subclass's count its class's level too ("The Dusk Prince · Warlock Lv 6")
  if (a.race.type === 'class') return `${a.race.name} · Lv ${lv}`
  if (a.race.type === 'subclass') return `${withoutClass(a.race.name, classLabel(a.race)) ?? a.race.name} · ${classLabel(a.race)} Lv ${lv}`
  if (a.race.type === 'feat' && a.trait.name === a.race.name) return 'feat'
  return a.race.name
}
/** An effect that takes its number or dice from the feature's scaling value, with that value filled in. */
export function withScale(f: GearEffect, a: ActiveTrait): GearEffect {
  if (!f.fromScale) return f
  const v = scaleAt(a)
  if (v == null) return { ...f, value: 0, dice: undefined }
  return /d\d/.test(v) ? { ...f, dice: v.replace(/^\+/, '') } : { ...f, value: Number(v.replace(/[^\d-]/g, '')) || 0 }
}
/** Whether a switchable feature (Rage) is on. */
export const isOn = (a: ActiveTrait, s?: CharacterSheet) => !!stateOf(s).on?.includes(a.key)
/** Switch a feature on or off. */
export function toggleOn(s: CharacterSheet, key: string) {
  const st = edit(s), l = new Set(st.on ?? [])
  if (l.has(key)) l.delete(key); else l.add(key)
  st.on = [...l]
  if (!st.on.length) delete st.on
}
const active = (pc: Entry | undefined, s?: CharacterSheet) => speciesTraits(pc, s).filter(a => a.active)

/** The effects that count, each with what it comes from (the trait, or the chosen option). */
export function speciesEffects(pc: Entry | undefined, s?: CharacterSheet): { name: string; effects: GearEffect[] }[] {
  const on = new Set(stateOf(s ?? (pc?.fields.sheet as CharacterSheet | undefined)).on ?? [])
  const all = active(pc, s)
  // `picked` effects go on what the choice with them picked: the spells of an option's "one they have" spell choice
  // (Agonizing Blast's cantrip), a weapon or armor choice's picks (Weapon Mastery's weapon type, a talent's armor)
  type Picked = { spell: string[]; weapon: string[]; armor: string[] }
  const none: Picked = { spell: [], weapon: [], armor: [] }
  const pickedOf = (c: TraitChoice | undefined, picks: string[]): Picked => (!c ? none
    : { spell: c.kind === 'spell' && c.spell?.how === 'known' ? picks : [], weapon: c.kind === 'weapon' ? picks : [], armor: c.kind === 'armor' ? picks : [] })
  const pickedFor = (a: ActiveTrait, o: TraitOption): Picked => (o.choices ?? []).reduce<Picked>((p, c, n) => {
    const q = pickedOf(c, all.find(x => x.key === `${a.key}.${o.id}.${choiceId(c, n)}`)?.picks ?? [])
    return { spell: [...p.spell, ...q.spell], weapon: [...p.weapon, ...q.weapon], armor: [...p.armor, ...q.armor] }
  }, none)
  const resolve = (f: GearEffect, p: Picked): GearEffect[] => {
    if (!f.picked) return [f]
    if (f.on === 'attack' || f.on === 'damage') return p.weapon.length ? [{ ...f, picked: undefined, weapons: p.weapon }] : []
    if (f.on === 'ac') return p.armor.length ? [{ ...f, picked: undefined, armors: p.armor }] : []
    return p.spell.map(spell => ({ ...f, spell, picked: undefined }))
  }
  return all.filter(a => !a.trait.toggle || on.has(a.key)).flatMap(a => [
    { name: a.trait.name, effects: (a.trait.effects ?? []).flatMap(f => resolve(withScale(f, a), pickedOf(a.trait.choice, a.picks))) },
    ...a.options.map(o => ({ name: o.name, effects: (o.effects ?? []).flatMap(f => resolve(f, pickedFor(a, o))) })),
  ]).filter(x => x.effects.length)
}

/** A language's option id for a name ("Common" → its id in the language list), else the name itself. */
function languageId(name: string): string {
  const n = name.trim().toLowerCase()
  return listOptions('language').find(o => o.id.toLowerCase() === n || o.label.toLowerCase() === n)?.id ?? name.trim()
}

/** A granted proficiency's key on a character, for swapping it: the trait's key, the option's id if from one, its place. */
export const grantKey = (a: ActiveTrait, i: number, option?: TraitOption) => `${a.key}${option ? '.' + option.id : ''}.${grantId((option ? option.grants : a.trait.grants)?.[i] ?? {}, i)}`
/**
 * The grants of a trait (and its chosen option) as the character has them: each with its key and, when the player
 * swapped it, the id taken instead.
 */
export function traitGrants(a: ActiveTrait, s?: CharacterSheet): (TraitGrant & { key: string; was?: string; option?: string })[] {
  const swaps = stateOf(s).swaps ?? {}
  const of = (list: TraitGrant[] | undefined, option?: TraitOption) => (list ?? []).map((g, i) => {
    const key = grantKey(a, i, option), id = swaps[key], o = option ? { option: option.name } : {}
    return id && id !== g.id ? { ...g, id, key, was: g.id, ...o } : { ...g, key, ...o }
  })
  return [...of(a.trait.grants), ...a.options.flatMap(o => of(o.grants, o))]
}
/** Swap a granted proficiency for another of its kind (its own id, or '', takes the swap back). */
export function setSwap(s: CharacterSheet, key: string, id: string, original: string) {
  const st = edit(s), all = { ...(st.swaps ?? {}) }
  if (id && id !== original) all[key] = id; else delete all[key]
  st.swaps = all
  if (!Object.keys(all).length) delete st.swaps
}

/** Everything granted: proficiencies, languages (the race's own list too) and the player's picks, with where from. */
export function speciesGrants(pc: Entry | undefined, s?: CharacterSheet): (TraitGrant & { from: string })[] {
  if (!pc) return []
  const out: (TraitGrant & { from: string })[] = []
  for (const race of lineage(pc)) {
    for (const l of (race.fields.languages as string[] | undefined) ?? []) if (l.trim()) out.push({ kind: 'language', id: languageId(l), from: race.name })
  }
  for (const a of active(pc, s)) {
    const from = a.race.type === 'background' ? a.race.name : a.trait.name
    for (const g of traitGrants(a, s)) out.push({ kind: g.kind, id: g.id, from: g.option ?? from })
    const k = a.trait.choice?.kind
    if (k === 'skill' || k === 'language' || k === 'tool') for (const id of a.picks) out.push({ kind: k, id, from })
    if (k === 'skillTool') for (const id of a.picks) out.push({ kind: SKILLS.some(x => x.name === id) ? 'skill' : 'tool', id, from })
  }
  return out
}
/** The skills a species makes the character proficient in. */
export const speciesSkills = (pc: Entry | undefined, s?: CharacterSheet) =>
  new Set(speciesGrants(pc, s).filter(g => g.kind === 'skill').map(g => g.id))
/**
 * The skills a feature gives Expertise in: picked in an Expertise choice, or a skill pick "or Expertise" (Keen Mind,
 * Observant) for a skill the character is proficient in already (on the sheet, or given by something else).
 */
export function speciesExpertise(pc: Entry | undefined, s?: CharacterSheet): Set<string> {
  const act = active(pc, s)
  const out = new Set(act.filter(a => a.trait.choice?.kind === 'expertise').flatMap(a => a.picks))
  const either = act.filter(a => a.trait.choice?.kind === 'skill' && a.trait.choice.orExpertise)
  if (!either.length) return out
  const grants = speciesGrants(pc, s).filter(g => g.kind === 'skill')
  for (const a of either) for (const id of a.picks) {
    if ((s?.skills[id] ?? 0) >= 1 || grants.filter(g => g.id === id).length > 1) out.add(id)
  }
  return out
}

/** The species' speed in feet (the subrace's, else the main race's), if one says. */
export function speciesSpeed(pc: Entry | undefined): number | undefined {
  return speciesSpeeds(pc).walk
}
/** The species' speeds: each one the subrace sets, else the main race's. */
export function speciesSpeeds(pc: Entry | undefined): Speeds {
  const out: Speeds = {}
  for (const r of lineage(pc)) Object.assign(out, Object.fromEntries(Object.entries(r.fields.speeds ?? {}).filter(([, v]) => v != null && v !== '')))
  return out
}
/** The sizes a character of this species may be: the main one first (the subrace's, else the main race's). */
export function speciesSizes(pc: Entry | undefined): string[] {
  for (const r of [...lineage(pc)].reverse()) if (r.fields.size) return [String(r.fields.size), ...((r.fields.otherSizes as string[] | undefined) ?? []).filter(x => x !== r.fields.size)]
  return []
}
/** The character's size: the one the player picked where the species offers a choice, else its main size. */
export function speciesSize(pc: Entry | undefined): string | undefined {
  const all = speciesSizes(pc), picked = pc?.fields.sheet?.size
  return picked && all.includes(picked) ? picked : all[0]
}

// ---- uses ----
/** A count by level: the last step reached, else the base. */
export const byLevel = (steps: [number, number][] | undefined, level: number, base: number) =>
  steps?.length ? steps.filter(([at]) => level >= at).at(-1)?.[1] ?? 0 : base
/** An ability score on a sheet, as the sheet counts it (sheet.ts's `score`, with gear): what a trait's uses count from. */
export type ScoreOf = (pc: Entry | undefined, s: CharacterSheet, a: Ability) => number
/** How many uses a trait has at the level that counts for it; 0 when it has none. `score` gives the ability scores. */
export function usesMax(pc: Entry, a: ActiveTrait, s: CharacterSheet | undefined, score: ScoreOf): number {
  const u = a.trait.uses
  if (!u) return 0
  let n: number
  if (u.count === 'pb') n = profFor(totalLevel(pc), pc)
  else if (u.count === 'level') n = a.level
  else if (typeof u.count === 'string') {
    const sh = s ?? sheetOf(pc)
    n = Math.max(1, sh ? mod(score(pc, sh, u.count as Ability)) : 1)
  } else n = Math.max(0, Number(u.count) || 0)
  n = byLevel(u.steps, a.level, n)
  return n * (u.times ?? 1) + (u.plus ?? 0)
}
export const usesLeft = (pc: Entry, s: CharacterSheet | undefined, a: ActiveTrait, score: ScoreOf) =>
  Math.max(0, usesMax(pc, a, s, score) - (stateOf(s).used?.[a.key] ?? 0))
/** A scaling value at the trait's level ("+2", "3d6"), if it has one. */
export const scaleAt = (a: ActiveTrait) => a.trait.scale?.steps.filter(([at]) => a.level >= at).at(-1)?.[1]
function edit(s: CharacterSheet): SpeciesState { return (s.species ??= {}) }
/** Spend n uses (1, or −1 to give one back). */
export function spendUse(s: CharacterSheet, pc: Entry, a: ActiveTrait, n: number, score: ScoreOf) {
  const st = edit(s), used = { ...(st.used ?? {}) }
  used[a.key] = Math.max(0, Math.min(usesMax(pc, a, s, score), (used[a.key] ?? 0) + n))
  if (!used[a.key]) delete used[a.key]
  st.used = used
}

// ---- what's listed in play ----
/**
 * Whether a trait is listed on the sheet in play: unless set by its `onSheet`, every one but those that only give
 * proficiencies, languages or spells (the sheet lists those where they're used).
 */
export function shownInPlay(a: ActiveTrait): boolean {
  const t = a.trait
  if (t.onSheet) return t.onSheet === 'show'
  // a feature whose numbers the sheet counts is still listed (folded): its conditions ("not in heavy armor",
  // "unless incapacitated") are only read here. Left out: one that only gives proficiencies, languages or spells,
  // which the sheet lists where they're used.
  if (t.uses || t.scale || t.choice || t.toggle) return true
  const effects = [...(t.effects ?? []), ...a.options.flatMap(o => o.effects ?? [])]
  if (effects.length) return true
  return !(t.grants?.length || t.spells?.length || t.spellLists?.length)
}
/** Whether a trait asks the player for anything: a choice, or proficiencies they may swap. */
export const hasChoices = (a: ActiveTrait) => !!a.trait.choice || !!a.trait.castWith?.among?.length || swappableSpells(a).length > 0
  || !!(a.trait.grants?.length || a.options.some(o => o.grants?.length))

// ---- choices ----
/** Set the picks of a trait's choice (an empty list clears it). */
export function setPicks(s: CharacterSheet, key: string, picks: string[]) {
  const st = edit(s), all = { ...(st.picks ?? {}) }
  if (picks.length) all[key] = picks; else delete all[key]
  st.picks = all
}
/** How many a choice takes at the trait's level. */
export const choiceCount = (a: ActiveTrait) => (a.trait.choice ? byLevel(a.trait.choice.steps, a.level, a.trait.choice.count ?? 1) + (a.extra ?? 0) : 0)
/** Whether a trait's choice still waits for the player. */
export const choiceOpen = (a: ActiveTrait) => (!!a.trait.castWith?.among?.length && !a.cast)
  || (!!a.trait.choice && (a.trait.choice.kind === 'option' ? a.options.length : a.picks.length) < choiceCount(a))
/** How many picks a trait still waits for: its choice's open picks, and its casting ability if not picked. */
export const picksLeft = (a: ActiveTrait) => (a.trait.castWith?.among?.length && !a.cast ? 1 : 0)
  + (a.trait.choice ? Math.max(0, choiceCount(a) - (a.trait.choice.kind === 'option' ? a.options.length : a.picks.length)) : 0)
/** Pick the ability a trait's spells are cast with ('' takes the pick back). */
export function setCastAbility(s: CharacterSheet, key: string, ability: Ability | '') {
  const st = edit(s), all = { ...(st.abilities ?? {}) }
  if (ability) all[key] = ability; else delete all[key]
  st.abilities = all
  if (!Object.keys(all).length) delete st.abilities
}

// ---- spells ----
export const HOW_SPECIES: Record<TraitSpell['how'], string> = { atWill: 'at will', short: '1/short rest', long: '1/long rest', prepared: 'always prepared', list: 'on the spell list', book: 'in the spellbook', known: "one they have (the option's effects go on it)" }
/** `source`: what gives the trait (a species, background or feat by name; a class feature by the feature's name). */
export interface SpeciesSpell { key: string; spell: TraitSpell; from: string; source: string; ready: boolean; status: string; level: number }
/** The spells the species gives at the character's level, with whether a once-per-rest one can be cast now. */
export function speciesSpells(pc: Entry | undefined, s?: CharacterSheet): SpeciesSpell[] {
  if (!pc) return []
  const used = stateOf(s ?? (pc.fields.sheet as CharacterSheet | undefined)).spellsUsed ?? []
  const out: SpeciesSpell[] = []
  for (const a of active(pc, s)) {
    const lists: [string, TraitSpell[] | undefined, string][] = [[a.key, a.trait.spells, a.trait.name]]
    for (const o of a.options) lists.push([`${a.key}.${o.id}`, o.spells, o.name])
    const c = a.trait.choice, swaps = stateOf(s ?? (pc.fields.sheet as CharacterSheet | undefined)).swaps ?? {}
    // a "one they have" pick gives nothing: it only says which spell the option's effects go on
    if (c?.kind === 'spell' && c.spell && c.spell.how !== 'known') lists.push([`${a.key}.p`, a.picks.map(spell => ({ spell, how: c.spell!.how, ability: c.spell!.ability, ...(c.spell!.prepared ? { prepared: true } : {}), ...(c.spell!.list ? { list: true } : {}) })), a.trait.name])
    for (const [base, list, from] of lists) {
      (list ?? []).forEach((x, k) => {
        const key = `${base}.${spellId(x, k)}`
        // a swapped spell (the High Elf's cantrip), and the trait's casting ability where the spell names none
        if (x.swap && swaps[key] && get(swaps[key])) x = { ...x, spell: swaps[key] }
        if (!x.ability && a.cast) x = { ...x, ability: a.cast }
        if (!get(x.spell) || (x.from ?? 1) > a.level) return
        const perRest = x.how === 'short' || x.how === 'long'
        const ready = !perRest || !used.includes(key)
        out.push({ key, spell: x, from, source: isClassOrigin(a.race) ? a.trait.name : a.race.name, ready, status: restText(HOW_SPECIES[x.how], pc) + (ready ? '' : ' · used'), level: x.from ?? 1 })
      })
    }
  }
  return out
}
/**
 * The spells of a trait (and its picked options) the player may swap for another (the High Elf's Prestidigitation):
 * each with its key, the spell given, the one taken instead (if swapped) and what it may be swapped for.
 */
export function swappableSpells(a: ActiveTrait, s?: CharacterSheet): { key: string; given: Id; id: Id; from: string; candidates: Entry[] }[] {
  const swaps = stateOf(s).swaps ?? {}
  const lists: [string, TraitSpell[] | undefined, string][] = [[a.key, a.trait.spells, a.trait.name], ...a.options.map(o => [`${a.key}.${o.id}`, o.spells, o.name] as [string, TraitSpell[] | undefined, string])]
  return lists.flatMap(([base, list, from]) => (list ?? []).flatMap((x, k) => {
    if (!x.swap || (x.from ?? 1) > a.level) return []
    const key = `${base}.${spellId(x, k)}`, level = x.swap.level ?? get(x.spell)?.fields.level
    const candidates = spellsMatching({ classes: x.swap.classes, level: level as string | undefined, how: x.how }, s)
    return [{ key, given: x.spell, id: swaps[key] ?? x.spell, from, candidates }]
  }))
}
/**
 * The spells features put on the spell list of a class (`list`: learnable, the Dusk Prince's expanded spells) or into
 * the spellbook for free (`book`: the Hemomancer's), at the level reached in that class; a class of '' takes any.
 */
export function classSpellsFrom(pc: Entry | undefined, how: 'list' | 'book', cls = '', s?: CharacterSheet): { spell: Id; from: string }[] {
  return speciesTraits(pc, s).filter(a => a.active && (!cls || !isClassOrigin(a.race) || a.race.fields.class === cls))
    .flatMap(a => [
      // (a once-per-rest spell that's also on the list counts: the Dusk Prince's Silence)
      ...(a.trait.spells ?? []).filter(x => (x.how === how || (how === 'list' && x.list && (x.how === 'short' || x.how === 'long'))) && (x.from ?? 1) <= a.level && get(x.spell)).map(x => ({ spell: x.spell, from: a.trait.name })),
      // spells the player picked in a spell choice of that kind (a Wizard's Abjuration Savant: free in the spellbook)
      ...(a.trait.choice?.kind === 'spell' && (a.trait.choice.spell?.how === how || (how === 'list' && a.trait.choice.spell?.list)) ? a.picks.filter(id => get(id)).map(spell => ({ spell, from: a.trait.name })) : []),
    ])
}
/**
 * A class's spells for a character: its list (and the lists and spells its features add, Magical Secrets, a
 * subclass's expanded spells) up to `maxLevel`, cantrips apart.
 */
export function classSpellList(pc: Entry, cls: string, maxLevel: number, s?: CharacterSheet): { cantrips: Entry[]; spells: Entry[] } {
  const lists = new Set([cls, ...speciesTraits(pc, s).filter(a => a.active && isClassOrigin(a.race) && a.race.fields.class === cls).flatMap(a => a.trait.spellLists ?? [])])
  const extra = new Set([...classSpellsFrom(pc, 'list', cls, s), ...classSpellsFrom(pc, 'book', cls, s)].map(x => x.spell))
  const ofClass = forPreset(entries.value.filter(e => e.type === 'spell' && ((e.fields.classes ?? []).some(c => lists.has(c)) || extra.has(e.id))), pc)
    .sort((a, b) => a.name.localeCompare(b.name))
  const lvl = (e: Entry) => (e.fields.level === 'Cantrip' ? 0 : Number(e.fields.level) || 0)
  return { cantrips: ofClass.filter(e => lvl(e) === 0), spells: ofClass.filter(e => lvl(e) >= 1 && lvl(e) <= maxLevel) }
}
/** Cast a once-per-rest species spell, or give it back. */
export function useSpeciesSpell(s: CharacterSheet, key: string, back = false) {
  const st = edit(s), l = new Set(st.spellsUsed ?? [])
  if (back) l.delete(key); else l.add(key)
  st.spellsUsed = [...l]
  if (!st.spellsUsed.length) delete st.spellsUsed
}
/** A rest: a short rest gives back the short-rest uses and spells, a long rest everything. */
export function restSpecies(s: CharacterSheet, pc: Entry, kind: 'short' | 'long') {
  const st = s.species
  if (!st) return
  if (kind === 'long') { delete st.used; delete st.spellsUsed; delete st.on; return }
  const traits = speciesTraits(pc, s)
  if (st.used) for (const key of Object.keys(st.used)) {
    const a = traits.find(x => x.key === key), u = a?.trait.uses
    if (u?.recharge === 'short' || (u?.shortFrom && a!.level >= u.shortFrom)) delete st.used[key]
    // A long-rest use that gives some back on a short rest (Rage, Channel Divinity: one).
    else if (u?.shortBack) { st.used[key] = Math.max(0, st.used[key] - u.shortBack); if (!st.used[key]) delete st.used[key] }
  }
  const short = new Set(speciesSpells(pc, s).filter(x => x.spell.how === 'short').map(x => x.key))
  if (st.spellsUsed) st.spellsUsed = st.spellsUsed.filter(k => !short.has(k))
}

/**
 * What using a feature does, in a sentence for the note after spending a use ("Second Wind: … regain HP equal to
 * 1d10 plus your Fighter level"): its first sentence, without Markdown.
 */
export function useReminder(a: ActiveTrait): string {
  const sentences = String(a.trait.text ?? '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]/g) ?? []
  // the sentence with the rule (a roll, what it heals or gives), else the first
  const rule = sentences.find(x => /\d*d\d+|regain|Hit Points|bonus action|advantage|until/i.test(x)) ?? sentences[0] ?? ''
  return `${a.trait.name} used${rule ? `: ${rule.trim()}` : ''}`
}
/** A pool of uses (Lay on Hands: 5 × level HP) rather than a few separate ones: spent with − / ＋. */
export const isPool = (a: ActiveTrait) => (a.trait.uses?.times ?? 1) > 1
/** A trait in a few words, for chips: its uses ("PB/long rest") and spells' timing; "PB/rest" for a character with one
 * kind of rest (Shadowdark). */
export function usesLabel(t: Trait, who?: RulesFor): string {
  const u = t.uses
  if (!u) return ''
  const n = u.steps?.length ? u.steps.map(x => x[1]).join('–') : u.count === 'pb' ? 'PB' : u.count === 'level' ? 'level' : typeof u.count === 'string' ? `${u.count.toUpperCase()} mod` : String(u.count)
  const one = oneRest(who)
  return `${u.times ? `${u.times} × ` : ''}${n}${u.plus ? ` + ${u.plus}` : ''}/${one ? '' : u.recharge + ' '}rest${!one && u.shortBack ? ` (${u.shortBack} back on a short)` : ''}${!one && u.shortFrom ? ` (short rest from level ${u.shortFrom})` : ''}`
}
/** How a feature's spell is had, with what a once-per-rest one also is: "1/long rest, on the spell list". */
export const howText = (x: Pick<TraitSpell, 'how' | 'prepared' | 'list'>) => {
  const perRest = x.how === 'short' || x.how === 'long'
  return `${HOW_SPECIES[x.how]}${perRest && x.list ? ', on the spell list' : perRest && x.prepared ? ', always prepared' : ''}`
}
export const spellLabel = (x: TraitSpell) => `${get(x.spell)?.name ?? '?'} (${howText(x)}${(x.from ?? 1) > 1 ? `, from ${ord(x.from!)} level` : ''})`
/** A new id for a trait or an option. */
export const newTraitId = () => Math.random().toString(36).slice(2, 8)

// ---- what a grant or a choice can be ----
/**
 * A kind of tool or instrument a character can be proficient in (Lyre, Smith's Tools), not one particular item of a
 * kind ("Elmar's Lyre", subtype "Instrument (Lyre)": proficiency in Lyre covers it).
 */
export function isToolKind(e: Entry): boolean {
  if (e.type !== 'item' || (e.fields.kind !== 'Tool' && e.fields.kind !== 'Instrument')) return false
  if (e.fields.toolType) return e.fields.toolType === e.id
  // no Type set: its subtype says ("Instrument (Lyre)")
  const of = String(e.fields.subtype ?? '').match(/\(([^)]+)\)\s*$/)?.[1]
  return !of || of.trim().toLowerCase() === e.name.trim().toLowerCase()
}
/** The kind a tool or instrument is (Elmar's Lyre → Lyre), itself for a kind; undefined: not one, or its kind isn't in the world. */
export function toolKindOf(e: Entry | undefined): Entry | undefined {
  if (!e || e.type !== 'item' || (e.fields.kind !== 'Tool' && e.fields.kind !== 'Instrument')) return undefined
  if (isToolKind(e)) return e
  const t = get(e.fields.toolType)
  if (t && isToolKind(t)) return t
  const of = String(e.fields.subtype ?? '').match(/\(([^)]+)\)\s*$/)?.[1]?.trim().toLowerCase()
  return of ? Object.values(state.db?.entries ?? {}).find(x => isToolKind(x) && x.name.trim().toLowerCase() === of) : undefined
}
/** Where each skill a character is proficient in comes from: what gives it (Acolyte, Human: Skillful), else the sheet. */
export function skillSources(pc: Entry | undefined, s: CharacterSheet | undefined, rest = 'the class or the sheet'): Map<string, string> {
  const m = new Map<string, string>()
  for (const g of speciesGrants(pc, s)) if (g.kind === 'skill' && !m.has(g.id)) m.set(g.id, g.from)
  for (const [k, v] of Object.entries(s?.skills ?? {})) if (v && !m.has(k)) m.set(k, rest)
  return m
}
/** The candidates for a grant or a choice of a kind: id and label. */
export function grantOptions(kind: TraitGrant['kind']): { id: string; label: string }[] {
  switch (kind) {
    case 'skill': return SKILLS.map(x => ({ id: x.name, label: x.name }))
    case 'armor': return listOptions('item.armorType')
    case 'weapon': return [...listOptions('item.weaponCategory'), ...listOptions('item.baseWeapon')]
    case 'language': return listOptions('language')
    // tools, and musical instruments (tools a character can be proficient with too: a Bard's, Musician's)
    case 'tool': return Object.values(state.db?.entries ?? {}).filter(isToolKind)
      .map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label))
  }
}
/** Under a preset with gear of its own (items with a block for it: Shadowdark), whether an item is among it; undefined
 * where the preset has none (5e: every item). */
function presetGear(who?: RulesFor): ((e: Entry) => boolean) | undefined {
  const id = presetFor(who).id
  const has = (e: Entry) => !!(e.fields.presetStats as Record<string, unknown> | undefined)?.[id]
  return entries.value.some(e => e.type === 'item' && has(e)) ? has : undefined
}
/** What a choice can take: its `among` list, else everything of its kind (skills for Expertise, Fighting Style feats…).
 * Weapons and armor: only the preset's own where it has some (no Glaive or 5e armor for a Shadowdark talent). */
export function choiceCandidates(c: TraitChoice, who?: RulesFor): { id: string; label: string }[] {
  let all: { id: string; label: string }[]
  // a table's rows: their roll first ("3–6 · +1 to attacks")
  if (c.kind === 'option') return (c.options ?? []).map(o => ({ id: o.id, label: o.roll ? `${o.roll} · ${o.name}` : o.name }))
  if (c.kind === 'expertise') all = grantOptions('skill')
  else if (c.kind === 'mastery' || c.kind === 'weapon') {
    const gear = presetGear(who)
    const kinds = gear && new Set(entries.value.filter(e => e.type === 'item' && e.fields.kind === 'Weapon' && gear(e)).map(e => String(e.fields.baseWeapon ?? '')))
    all = listOptions('item.baseWeapon').filter(o => !kinds || kinds.has(o.id))
  }
  // a kind of armor: the world's plain (not magical) armor and shields
  else if (c.kind === 'armor') { const gear = presetGear(who); all = entries.value.filter(e => e.type === 'item' && e.fields.kind === 'Armor' && !e.fields.magical && (!gear || gear(e))).map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label)) }
  else if (c.kind === 'skillTool') all = [...grantOptions('skill'), ...grantOptions('tool')]
  else if (c.kind === 'spell') {
    const list = spellsMatching(c.spell, who)
    if (c.spell?.level) all = list.map(e => ({ id: e.id, label: e.name }))
    else {
      // no level set: spells (not cantrips), by level, the ones beyond the character's slots said
      const top = who && 'type' in who && who.type === 'pc' ? highestSlot(who) : undefined
      const lvl = (e: Entry) => Number(e.fields.level) || 0
      all = list.filter(e => e.fields.level !== 'Cantrip').sort((a, b) => lvl(a) - lvl(b) || a.name.localeCompare(b.name))
        .map(e => ({ id: e.id, label: `${e.name} (${ord(lvl(e))})${top != null && lvl(e) > top ? ' · no slot of this level yet' : ''}` }))
    }
  }
  else if (c.kind === 'feat') all = forPreset(Object.values(state.db?.entries ?? {}).filter(e => e.type === 'feat' && (!c.category || e.fields.category === c.category)), who)
    .map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label))
  else all = grantOptions(c.kind)
  // a tool choice's list naming particular items ("Elmar's Lyre") offers their kinds (Lyre), each once
  const among = c.among?.length && (c.kind === 'tool' || c.kind === 'skillTool')
    ? [...new Set(c.among.map(id => { const e = get(id); return e?.type === 'item' ? toolKindOf(e)?.id ?? id : id }))] : c.among
  const list = among?.length ? among.map(id => all.find(o => o.id === id) ?? { id, label: get(id)?.name ?? id }) : all
  return c.kind === 'tool' ? [...list].sort((a, b) => a.label.localeCompare(b.label)) : list
}
/** A character's highest spell slot level (pact slots too); 0 without slots. */
function highestSlot(pc: Entry): number {
  const r = ruleSlots(pc)
  if (!r) return 0
  const i = r.slots.reduce((top, n, k) => (n > 0 ? k + 1 : top), 0)
  return Math.max(i, r.pact?.level ?? 0)
}
/** What a character has, for filtering and marking a choice's options: skills they're proficient in, weapon
 * proficiencies (categories or base weapons), languages. */
export interface HaveNow { skills: string[]; weapons: string[]; languages: string[]; /** Their classes (class ids): a feat for one class only (Blessed Warrior) is offered to it alone. */ classes: string[]
  /** Whose rules: only spells and feats of the character's preset are offered. */
  who?: RulesFor
  /** The spells they have (spellbook and features), for a "one they have" spell choice; unknown: any matching spell. */
  spells?: string[] }
/** Languages only a class teaches (Thieves' Cant, Druidic): never offered by a free language pick. */
export const SECRET_LANGUAGES = ["Thieves' Cant", 'Druidic']
const RANGED_WEAPON = RANGED_NAME
/**
 * The options a choice offers this character: Expertise only in skills they're proficient in; weapon mastery only
 * for weapons that have one, they're proficient with, and melee ones where the choice says (Barbarian); languages
 * they don't speak yet, and no class secret one. What's already picked always stays.
 */
export function choiceOffer(c: TraitChoice, have: HaveNow | undefined, picked: string[], catOf: (w: string) => string | undefined, masteryOf: (w: string) => string | undefined): { id: string; label: string }[] {
  const all = choiceCandidates(c, have?.who)
  if (!have || c.among?.length) return all
  const keep = (o: { id: string }) => picked.includes(o.id)
  if (c.kind === 'expertise') return all.filter(o => keep(o) || have.skills.includes(o.id))
  if (c.kind === 'mastery') return all.filter(o => keep(o) || (!!masteryOf(o.id) && (!c.meleeOnly || !RANGED_WEAPON.test(o.id))
    && (have.weapons.includes(o.id) || have.weapons.includes(catOf(o.id) ?? '-'))))
  if (c.kind === 'language') return all.filter(o => keep(o) || (!have.languages.includes(o.id) && !SECRET_LANGUAGES.includes(o.id)))
  if (c.kind === 'spell' && c.spell?.how === 'known' && have.spells) return all.filter(o => keep(o) || have.spells!.includes(o.id))
  if (c.kind === 'feat') return all.filter(o => { const need = get(o.id)?.fields.requirements?.classes ?? []; return keep(o) || !need.length || need.some(x => have.classes.includes(x)) })
  return all
}
/** Every feature name in the world (classes, subclasses, species, backgrounds, feats, and their options: Fighting Style,
 * Pact of the Blade), for a "has this feature" prerequisite; as list options, the name as its id. */
export const featureNames = (): { id: string; label: string }[] => allFeatureNames.value
const allFeatureNames = computed(() => {
  const names = new Set<string>()
  for (const e of entries.value) {
    if (!['class', 'subclass', 'race', 'background', 'feat'].includes(e.type)) continue
    for (const t of traitsOf(e)) { if (t.name?.trim()) names.add(t.name.trim()); for (const o of t.choice?.options ?? []) if (o.name?.trim()) names.add(o.name.trim()) }
  }
  return [...names].sort((a, b) => a.localeCompare(b)).map(n => ({ id: n, label: n }))
})
/** The world's spells a spell choice can take: of its level, on one of its classes' lists (any, if none), rituals if asked. */
export function spellsMatching(f: TraitChoice['spell'], who?: RulesFor): Entry[] {
  const classes = f?.classes ?? []
  const schools = f?.schools ?? []
  return forPreset(entries.value.filter(e => e.type === 'spell' && (!f?.level || e.fields.level === f.level)
    && (!classes.length || (e.fields.classes ?? []).some(x => classes.includes(x))) && (!f?.ritual || !!e.fields.ritual)
    && (!schools.length || schools.includes(String(e.fields.school ?? '')))
    && (!f?.damaging || (e.fields.rolls ?? []).some(r => r.kind === 'damage'))), who)
    .sort((a, b) => a.name.localeCompare(b.name))
}
/** A spell choice's spells in words: "Wizard cantrip", "level 1 ritual spell", "level 1 Divination or Enchantment spell". */
export function spellChoiceWords(c: TraitChoice, plural: boolean): string {
  const f = c.spell, s = plural ? 's' : ''
  const schools = f?.schools?.length ? `${f.schools.join(' or ')} ` : ''
  const kind = f?.level === 'Cantrip' ? `${schools}cantrip${s}` : `${f?.level ? `level ${f.level} ` : ''}${f?.ritual ? 'ritual ' : ''}${schools}spell${s}`
  const dmg = f?.damaging ? ` that deal${plural ? '' : 's'} damage` : ''
  return `${f?.classes?.length ? f.classes.map(className).join(' or ') + ' ' : ''}${kind}${f?.classes?.length || schools ? '' : ' from any class'}${dmg}`
}
/** What a choice picks, in words: "skill" / "skills", "Wizard cantrip". */
export const choiceWords = (c: TraitChoice, n: number) => (c.kind === 'spell' ? spellChoiceWords(c, n !== 1) : CHOICE_WORDS[c.kind][n === 1 ? 0 : 1])
export const CHOICE_WORDS: Record<TraitChoice['kind'], [string, string]> = {
  skill: ['skill', 'skills'], language: ['language', 'languages'], tool: ['tool', 'tools'], option: ['option', 'options'],
  expertise: ['skill for Expertise', 'skills for Expertise'], feat: ['feat', 'feats'], mastery: ['weapon to master', 'weapons to master'], spell: ['spell', 'spells'], weapon: ['weapon type', 'weapon types'], armor: ['kind of armor', 'kinds of armor'], skillTool: ['skill or tool', 'skills or tools'],
}
/** How a granted thing reads: its option label or item name, else the id as written. */
export const grantLabel = (g: Pick<TraitGrant, 'kind' | 'id'>) => grantOptions(g.kind).find(o => o.id === g.id)?.label ?? g.id
export const GRANT_KINDS: { id: TraitGrant['kind']; label: string; plural: string }[] = [
  { id: 'skill', label: 'Skill', plural: 'skills' }, { id: 'language', label: 'Language', plural: 'languages' },
  { id: 'tool', label: 'Tool', plural: 'tools' }, { id: 'weapon', label: 'Weapon', plural: 'weapons' }, { id: 'armor', label: 'Armor', plural: 'armor' },
]
