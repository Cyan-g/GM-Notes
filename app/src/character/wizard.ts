// The character creation wizard's draft and what it turns into: a player character with classes, species and
// background, ability scores (standard array, point buy or typed, plus the species', the background's or a custom
// bonus), proficiencies, feats, hit points, equipment, spells, looks and story. Class rules come from classRules.ts
// for the SRD classes; any other class is filled in by hand. Nothing is stored until the draft is made.
import { reactive, shallowRef } from 'vue'
import type {
  Abilities, AbilityBonus, CharacterSheet, ClassLine, Copper, Entry, Equipment, Feature, Id, InventoryLine, SpeciesState, Spellbook,
} from '../model/types'
import { bonusApplied, bonusOpen, type BonusChoice } from './abilityBonus'
import { ABILITY_KEYS, dieSize, mod, type Ability } from '../model/dnd'
import { EPIC_BOON_LEVEL, basicsOf, classEntry, classLabel, hitDieOf, rulesOf, subclassLevelOf, type Kit, type KitLine, castsByCheck, knownTiersAt, maxTierAt } from './classRules'
import { ruleSlots } from '../spells/slots'
import { blankSheet, emptyBook, newLineId, own } from './sheetData'
import { choiceOpen, classSpellList, featGivesSave, isClassOrigin, isPlayable, raceChain, speciesEffects, speciesGrants, speciesSpells, speciesTraits, type HaveNow } from './species'
import { PROFS_TRAIT } from '../model/traits'
import { byType, entries, get, standIns } from '../data/store'
import { deitiesFitting } from '../world/deity'
import { isShield } from '../items/items'
import { currentCampaign } from '../world/sessions'
import { activePreset, bonusSources, conLevels, currency, forPreset, presets, rule, ruleNumber, scoreMethods, term, type RulesFor, isAsiFeat } from '../rules/rules'
import { worths } from '../rules/money'
import { slotsOn } from '../items/gear'
import { dieAverage, dieCounted, hpFirstMode, hpMode, type HpMode } from './hitPoints'
import { addRelation, changed, createEntry } from '../data/edit'
import { itemNamed } from '../entries/lookup'
import { norm } from '../model/text'
import { upgradeEntries } from '../data/migrations'

export type ScoreMethod = 'array' | 'pointbuy' | 'typed'
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8]
/** Point buy: what each score costs (16 and 17 only where the Ruleset lets point buy go past 15). */
export const POINT_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9, 16: 11, 17: 13 }
/** Point buy's points to spend and its highest score, as the Ruleset sets them (27 and 15 standard). */
export const pointBudget = () => ruleNumber('pointBuy', draftRules())
export const pointMax = () => Math.min(17, Math.max(15, Number(rule('pointBuyMax', draftRules())) || 15))

/** A feat taken at a level (an Ability Score Improvement is a feat too), with its ability bonus's picks. */
export interface FeatPick { level: number; feat?: Id; choice: BonusChoice }

export interface Draft {
  cls: string
  level: number
  subclass?: Id
  /** A class without rules (homebrew): its hit die, saves, armor and weapons, and how many skills it picks. */
  die?: string
  ownSaves: Ability[]
  ownArmor: string[]
  ownWeapons: string[]
  ownSkillCount: number
  race?: Id
  /** The size picked, when the species offers more than one. */
  size?: string
  background?: Id
  method: ScoreMethod
  /** The base scores; for the standard array, unassigned scores are undefined. */
  base: Partial<Abilities>
  bonusFrom: 'species' | 'subrace' | 'background' | 'custom'
  /** The steps looked at: one with nothing to choose is only ticked once seen (Equipment's kit A is a default, not a choice). */
  seen?: string[]
  /** The campaigns the character joins (unset: the running one, defaultCampaigns). */
  campaigns?: Id[]
  /** The picks made for each source, so going back to one finds them again. */
  bonusChoices?: Partial<Record<'species' | 'subrace' | 'background', BonusChoice>>
  bonusChoice: BonusChoice
  custom: Partial<Abilities>
  skills: string[]
  /** Tools (Tool item ids or names) the class lets the player choose. */
  tools: string[]
  languages: string[]
  /** The species' and background's choices (species.ts). */
  species: SpeciesState
  feats: FeatPick[]
  /** The Origin feat the player picked instead of the background's (the "Any Origin feat" rule); unset: the background's. */
  originFeat?: Id
  /** Hit points for levels 2 and up: typed rolls; missing ones take the average. */
  hpRolls: (number | null | undefined)[]
  /** Level 1's roll, when the Ruleset has level 1 rolled (null: not typed yet). */
  hpFirst?: number | null
  classKit: number
  bgKit: 'items' | 'money'
  /** The background kit's picks, by line (Wayfarer's gaming set of their choice). */
  kitPicks?: Record<number, Id>
  cantrips: Id[]
  spells: Id[]
  /** A wizard's further spellbook spells (not prepared). */
  book: Id[]
  name: string
  player: string
  looks: Record<'gender' | 'age' | 'hair' | 'eyes' | 'skin' | 'clothing', string>
  story: string
  /** The rule preset the character is made under (its id; rules.ts), fixed once it's made. */
  rules?: string
  /** One of the preset's alignments. */
  alignment?: string
  /** The deity worshipped, for a class that has one (Priest): a "worships" relation once the character is made. */
  deity?: Id
  /** Rolled starting gold (the Ruleset's Starting gear: rolled gold): the 2d6 total typed in; and the Crawling Kit taken. */
  goldRoll?: number | null
  crawlingKit?: boolean
}

/** A preset by its id (the default for one the world doesn't have). */
const presetById = (id: string | undefined) => presets.value.find(p => p.id === id) ?? activePreset.value
/** A new draft; `rulesId`: the preset picked (none: the world's default, whichever it is when the character is made). */
export const newDraft = (rulesId?: string): Draft => ({
  ...(rulesId ? { rules: rulesId } : {}), cls: '', level: 1, ownSaves: [], ownArmor: [], ownWeapons: [], ownSkillCount: 2,
  method: scoreMethods(presetById(rulesId))[0], base: {}, bonusFrom: bonusSources(presetById(rulesId))[0], bonusChoice: { picks: [] }, custom: {},
  skills: [], tools: [], languages: ['Common'], species: {}, feats: [], hpRolls: [], classKit: 0, bgKit: 'items',
  cantrips: [], spells: [], book: [], name: '', player: '',
  looks: { gender: '', age: '', hair: '', eyes: '', skin: '', clothing: '' }, story: '',
})

/** The draft in progress (kept while the app is open, so leaving the wizard and coming back keeps it).
 * `started`: the guide was picked on the start page (an empty draft shows the start page until then). */
export const wizard = reactive<{ d: Draft; step: string; featTab?: string; started?: boolean }>({ d: newDraft(), step: 'class' })
/** The rule preset a draft is made under: every step follows it (the default, until another is picked). */
export const draftRules = (d: Draft = wizard.d) => presetById(d.rules)
/** Whether the player picks the Origin feat (the rule), rather than taking the background's. */
export const pickOrigin = (d: Draft = wizard.d) => rule('originFeat', draftRules(d)) === 'any'
/** The draft's Origin feat: the one picked (the rule allowing it), else the background's; none with "No Origin feat". */
export const originOf = (d: Draft): Id | undefined => rule('originFeat', draftRules(d)) === 'none' ? undefined : (pickOrigin(d) && d.originFeat ? d.originFeat : (get(d.background)?.fields.originFeat as Id | undefined) || undefined)
export function resetWizard() { wizard.d = newDraft(); wizard.step = 'class'; wizard.started = false }
/** Nothing chosen in the draft yet: the creator opens on its start page (the guide, or a blank sheet). */
export const draftEmpty = (d: Draft) => !d.cls && !d.race && !d.background && !d.name.trim()
/** A character with just a name and the running campaign: the rest is filled in on its Edit page. */
export function makeBlankCharacter(name: string): Entry {
  const campaigns = defaultCampaigns()
  return createEntry('pc', name.trim() || 'New character', { level: 1, ...(campaigns.length ? { campaigns } : {}) })
}

// ---------- the parts ----------

export const rules = (d: Draft) => rulesOf(d.cls)
export const dieOfDraft = (d: Draft) => d.die || (d.cls ? hitDieOf(d.cls) : 'd8')

/** Tools the class gives that the species or background gives too (Rogue and Criminal: Thieves' Tools), with where
 * else they come from: the player may pick another tool for each (the 2024 rule), never forced to. */
export function doubledTools(d: Draft): { tool: string; from: string }[] {
  const fixed = new Set((rules(d)?.tools ?? []).map(t => t.trim().toLowerCase()))
  if (!fixed.size) return []
  return speciesGrants(draftPc(d)).filter(g => g.kind === 'tool').map(g => ({ tool: get(g.id)?.name ?? g.id, from: g.from }))
    .filter(x => fixed.has(x.tool.trim().toLowerCase()))
}
/** The tools the player picked that count: the class's choice, and one for each doubled tool (a pick kept from a
 * background picked before doesn't). */
export function pickedTools(d: Draft): string[] {
  const r = rules(d)
  return r ? d.tools.slice(0, (r.toolChoice?.count ?? 0) + doubledTools(d).length) : d.tools
}

/** The draft as a character entry that isn't stored, for the species' choices and the spell slots. */
export function draftPc(d: Draft, sheet?: CharacterSheet): Entry {
  const classLevels: ClassLine[] = d.cls ? [{ class: d.cls, level: d.level, ...(d.subclass ? { subclass: d.subclass } : {}), ...(d.die ? { die: d.die } : {}) }] : []
  const pc = {
    id: '__draft', type: 'pc', name: d.name || 'New character', aliases: [], tags: [], body: '', visibility: 'known',
    fields: { classLevels, ...(d.race ? { race: d.race } : {}), ...(d.background ? { background: d.background } : {}), sheet: sheet ?? { ...blankSheet(), rules: draftRules(d).id, species: d.species, ...originSheet(d) } },
    created: '', updated: '',
  } as unknown as Entry
  own(pc.fields.sheet as CharacterSheet, pc)
  return pc
}

/** The sheet's Origin feat for a draft: set only when the player picks it (else the background's counts). */
const originSheet = (d: Draft) => (pickOrigin(d) ? { originFeat: originOf(d) ?? null } : {})

/** What the draft has so far, for a choice's options: the skills, weapon proficiencies and languages picked or given. */
export function draftHave(d: Draft): HaveNow {
  const r = rules(d), g = speciesGrants(draftPc(d))
  const given = (k: string) => g.filter(x => x.kind === k).map(x => x.id)
  return {
    skills: [...new Set([...d.skills, ...given('skill')])],
    weapons: [...new Set([...(r ? r.weapons : d.ownWeapons), ...given('weapon')])],
    languages: [...new Set([...d.languages, ...given('language')])],
    classes: d.cls ? [d.cls.toLowerCase()] : [],
    // whose rules: the preset picked on the first step, not the world's default
    who: draftRules(d),
  }
}

/**
 * The spells the draft already has, each with where from ("High Elf", "Magic Initiate", "Wizard"): what its species,
 * background, feats and class features give or had picked (but `skip`, the trait whose picks these are), and with
 * `withClass`, the cantrips and spells picked in the Spells step.
 */
export function ownedSpells(d: Draft, opts: { skip?: string; withClass?: boolean } = {}): Map<Id, string[]> {
  const out = new Map<Id, string[]>()
  const add = (id: Id, from: string) => { const l = out.get(id) ?? []; if (!l.includes(from)) out.set(id, [...l, from]) }
  for (const x of speciesSpells(draftPc(d))) if (!opts.skip || !x.key.startsWith(opts.skip + '.')) add(x.spell.spell, x.source)
  if (opts.withClass) for (const id of [...d.cantrips, ...d.spells, ...d.book]) add(id, `${(classEntry(d.cls) && classLabel(classEntry(d.cls)!)) || 'class'} spells`)
  return out
}

/**
 * The ability bonus the draft takes: the background's; the species' with its subrace's added (2014: Mountain Dwarf
 * +2 Con +2 Str); the subrace's alone (else its main race's); or custom (none here).
 */
export function bonusOf(d: Draft): AbilityBonus | undefined {
  if (d.bonusFrom === 'custom') return undefined
  if (d.bonusFrom === 'background') return get(d.background)?.fields.abilityIncrease
  const chain = raceChain(d.race, true)
  if (d.bonusFrom === 'subrace') { for (const r of chain) if (r.fields.abilityIncrease) return r.fields.abilityIncrease; return undefined }
  return addBonuses([...chain].reverse().map(r => r.fields.abilityIncrease).filter((b): b is AbilityBonus => !!b))
}
/** Two increases as one: fixed parts added, picks one after the other (the first one with a choice of picks keeps it). */
export function addBonuses(list: AbilityBonus[]): AbilityBonus | undefined {
  if (list.length < 2) return list[0]
  const fixed: Partial<Abilities> = {}
  for (const b of list) for (const [a, n] of Object.entries(b.fixed ?? {})) fixed[a as keyof Abilities] = (fixed[a as keyof Abilities] ?? 0) + (n ?? 0)
  const pick = list.flatMap(b => b.pick ?? []), orPick = list.find(b => b.orPick?.length)?.orPick
  const max = Math.max(...list.map(b => b.max ?? 20))
  return { ...(Object.keys(fixed).length ? { fixed } : {}), ...(pick.length ? { pick } : {}), ...(orPick ? { orPick } : {}), max, ...(list.some(b => b.note) ? { note: list.map(b => b.note).filter(Boolean).join(' ') } : {}) }
}
/** What the chosen bonus adds. */
export const bonusAdds = (d: Draft): Partial<Abilities> => (d.bonusFrom === 'custom' ? d.custom : bonusApplied(bonusOf(d), d.bonusChoice))

/** The levels this character takes a feat at, with whether it's an Epic Boon. */
export function featLevels(d: Draft): { level: number; boon: boolean }[] {
  // none with the preset's "No feats"
  if (rule('feats', draftRules(d)) === 'none') return []
  const at = rules(d)?.featLevels ?? [4, 8, 12, 16, 19]
  return at.filter(l => l <= d.level).map(level => ({ level, boon: level === EPIC_BOON_LEVEL }))
}

/** The scores: base, plus the chosen bonus, plus the feats' increases, each capped (20, or the bonus's own cap). */
export function finalScores(d: Draft): Abilities {
  const out = {} as Abilities
  const add = bonusAdds(d)
  for (const a of ABILITY_KEYS) out[a] = Math.min(20, (d.base[a] ?? 10) + (add[a] ?? 0))
  // only the feats of levels the draft has (a lowered level or another class leaves picks behind)
  const levels = new Set(featLevels(d).map(x => x.level))
  for (const f of d.feats.filter(x => levels.has(x.level))) {
    const b = get(f.feat)?.fields.abilityIncrease
    if (!b) continue
    const plus = bonusApplied(b, f.choice), cap = b.max ?? 20
    for (const a of ABILITY_KEYS) if (plus[a]) out[a] = Math.max(out[a], Math.min(cap, out[a] + plus[a]!))
  }
  return out
}

export const pointsSpent = (d: Draft) => ABILITY_KEYS.reduce((n, a) => n + (POINT_COST[d.base[a] ?? 8] ?? 0), 0)

/** Hit points: level 1 and each level after as the Ruleset counts them (hitPoints.ts), all with the CON modifier; a
 * roll still missing counts as the average meanwhile. */
export function hpOf(d: Draft): number {
  const die = dieSize(dieOfDraft(d)) || 8, con = mod(finalScores(d).con)
  const who = draftRules(d)
  // the CON modifier: every level, or level 1 only (Shadowdark)
  const later = conLevels(2, who) === 2 ? con : 0
  const level = (mode: HpMode, roll: number | null | undefined, c: number) => Math.max(1, (dieCounted(mode, roll, die) ?? dieAverage(die)) + c)
  let hp = level(hpFirstMode(who), d.hpFirst, con)
  for (let l = 2; l <= d.level; l++) hp += level(hpMode(who), d.hpRolls[l - 2], later)
  return Math.max(1, hp)
}
/** The levels whose roll is still missing ("the roll for level 3"). */
export function hpOpen(d: Draft): string[] {
  const die = dieSize(dieOfDraft(d)) || 8
  return [
    ...(dieCounted(hpFirstMode(draftRules(d)), d.hpFirst, die) == null ? ['the roll for level 1'] : []),
    ...Array.from({ length: Math.max(0, d.level - 1) }, (_, i) => (dieCounted(hpMode(draftRules(d)), d.hpRolls[i], die) == null ? [`the roll for level ${i + 2}`] : [])).flat(),
  ]
}

/** The spells the class can pick: cantrips, and spells up to the highest level its slots reach. */
export function spellChoices(d: Draft): { cantrips: Entry[]; spells: Entry[]; maxLevel: number } {
  const slots = d.cls ? ruleSlots(draftPc(d)) : undefined
  // a check caster (Shadowdark): up to the highest tier its table gives at the level
  const maxLevel = castsByCheck(d.cls) ? maxTierAt(d.cls, d.level) : Math.max(slots?.slots.reduce((m, n, i) => (n ? i + 1 : m), 0) ?? 0, slots?.pact?.level ?? 0)
  // the class's list, with what its features add (Magical Secrets, a subclass's expanded or spellbook spells)
  return { ...(d.cls ? classSpellList(draftPc(d), d.cls, maxLevel) : { cantrips: [], spells: [] }), maxLevel }
}
/** How many cantrips and prepared spells (and spellbook spells) the class has at its level; undefined: no limit known. */
export function spellCounts(d: Draft): { cantrips?: number; prepared?: number; book?: number; tiers?: number[]; anyTier?: number } {
  // a check caster: spells known per tier, and more of any tier it knows (a talent's)
  if (castsByCheck(d.cls)) return { tiers: knownTiersAt(d.cls, d.level), anyTier: speciesEffects(draftPc(d)).flatMap(x => x.effects).filter(f => f.on === 'spellsKnown').reduce((n, f) => n + (Number(f.value) || 0), 0) }
  const r = rules(d)
  if (!r) return {}
  const i = d.level - 1
  // more cantrips a feature gives (Magician, Thaumaturge)
  const more = speciesEffects(draftPc(d)).flatMap(x => x.effects).filter(f => f.on === 'cantrips').reduce((n, f) => n + (Number(f.value) || 0), 0)
  return { cantrips: (r.cantrips?.[i] ?? 0) + more, prepared: r.prepared?.[i] ?? 0, book: r.spellbook ? r.spellbook + 2 * (d.level - 1) : undefined }
}
/** A check caster's spells taken past their tiers' counts: the extra ones of any tier (`n` allowed). */
export function extraKnown(d: Draft): { n: number; used: number } {
  const c = spellCounts(d)
  if (!c.tiers) return { n: 0, used: 0 }
  return { n: c.anyTier ?? 0, used: c.tiers.reduce((u, max, i) => u + Math.max(0, d.spells.filter(id => Number(get(id)?.fields.level) === i + 1).length - max), 0) }
}
export const casts = (d: Draft) => {
  if (castsByCheck(d.cls)) return knownTiersAt(d.cls, d.level).some(n => n > 0)
  const r = rules(d)
  return r ? !!(r.cantrips || r.prepared) : spellChoices(d).spells.length + spellChoices(d).cantrips.length > 0
}

// ---------- equipment ----------

// The SRD's weapons, armor and gear (the seed's items), for kit lines the world has no item for: a world started from
// an older seed, or a player's world that only has what the GM shares. Loaded once, when the wizard needs them.
const srdGear = shallowRef<Map<string, Entry> | null>(null)
let gearLoading: Promise<void> | null = null
export function loadSrdGear(): Promise<void> {
  gearLoading ??= import('../seed/world.json').then(m => {
    const seed = m.default as unknown as { dataVersion: number; entries: Entry[] }
    const items = upgradeEntries(seed.entries.filter(e => e.type === 'item').map(e => JSON.parse(JSON.stringify(e)) as Entry), seed.dataVersion).entries
    srdGear.value = new Map(items.map(e => [norm(e.name), e]))
  })
  return gearLoading
}
/** Whether the SRD's gear has loaded (the gear step says so while it loads). */
export const srdGearReady = () => srdGear.value != null
/** The SRD item a kit line names ("Arrows" finds "Arrow"), if the app has one. */
export const srdItemNamed = (name: string) => srdGear.value?.get(norm(name)) ?? srdGear.value?.get(norm(name).replace(/s$/, ''))
/** A kit line for a pick the player makes ("Musical Instrument (one you chose)"), when the pick wasn't made. */
export const UNCHOSEN = /one you chose|of your choice|chosen above|picked on the Proficiencies step/i
/**
 * Where a kit line's item comes from: the world's item, the SRD's (added to the world when the character is made), a
 * new item with just its name, or nowhere (a pick the player didn't make).
 */
export function kitLineSource(l: KitLine): 'world' | 'srd' | 'new' | 'none' {
  if (l.item) return 'world'
  if (l.among?.length || UNCHOSEN.test(l.name)) return 'none'
  if (itemNamed(l.name)) return 'world'
  return srdItemNamed(l.name) ? 'srd' : 'new'
}
/** The SRD item a kit line names as a stand-in (not stored), for a preview; its id. */
function standIn(name: string): Id | undefined {
  const e = srdItemNamed(name)
  if (!e) return undefined
  const id = `srd-preview:${e.id}`
  if (!standIns.has(id)) standIns.set(id, { ...e, id })
  return id
}
/**
 * What a kit line's pack holds (its item's Contents: an Explorer's Pack's Backpack, Bedroll, 10 Torches…), as kit lines
 * named so the world's items are found, or the SRD's (a pack taken from the SRD names the SRD's items by their ids).
 */
export function packOf(l: KitLine): KitLine[] {
  const e = (l.item ? get(l.item) : undefined) ?? itemNamed(l.name) ?? srdItemNamed(l.name)
  const lines = (e?.fields.contents as Equipment | undefined)?.items ?? []
  return lines.flatMap(x => {
    const name = get(x.item)?.name ?? [...(srdGear.value?.values() ?? [])].find(s => s.id === x.item)?.name ?? x.name
    if (!name) return []
    const id = itemNamed(name)?.id
    return [{ name, ...((x.amount ?? 1) > 1 ? { amount: x.amount } : {}), ...(id ? { item: id } : {}) }]
  })
}
/** Kit lines the world has no item for get one: the SRD's, else a plain item with the line's name; a pack's too. */
function addKitItems(d: Draft) {
  for (const l of kitsOf(d).items.flatMap(l => [l, ...packOf(l)])) {
    const from = kitLineSource(l)
    if (from === 'world' || from === 'none') continue
    const srd = from === 'srd' ? srdItemNamed(l.name)! : undefined
    const e = createEntry('item', srd?.name ?? l.name, srd ? JSON.parse(JSON.stringify(srd.fields)) : { kind: 'Adventuring Gear' })
    // plain starting gear: known to players
    e.visibility = 'known'
    if (srd?.body) e.body = srd.body
    changed(e)
  }
}

/** The background's equipment as a kit. */
export function backgroundKit(d: Draft): Kit | undefined {
  const eq = get(d.background)?.fields.equipment
  if (!eq) return undefined
  // a line for "the one chosen above" (Soldier: a gaming set) is the tool the player picked for the background
  const tool = get(d.species.picks?.[`${d.background}.${PROFS_TRAIT}`]?.[0])?.name
  return { items: (eq.items ?? []).map((l, i) => {
    // a line the player picks an item for: the pick, else the line as it is (left out until picked)
    if (l.among?.length) {
      const pick = d.kitPicks?.[i], e = pick && l.among.includes(pick) ? get(pick) : undefined
      return e ? { name: e.name, item: e.id, amount: l.amount } : { name: l.name || `one of ${l.among.map(id => get(id)?.name ?? id).join(', ')}`, amount: l.amount, among: l.among }
    }
    const chosen = !l.item && /chosen above|of your choice/i.test(l.name ?? '')
    // not picked yet: says where it's picked, not the book's "(the one chosen above)"
    const open = chosen && !tool ? `${(l.name ?? '').replace(/\s*\((the one )?chosen above\)|\s*of your choice/i, '')} (picked on the Proficiencies step)` : undefined
    return { name: (chosen && tool ? tool : open ?? (l.item ? get(l.item)?.name : l.name)) ?? l.name ?? '?', amount: l.amount }
  }), money: eq.money ?? 0 }
}
export const backgroundGold = (d: Draft): Copper | undefined => get(d.background)?.fields.equipment?.instead
/** A class's starting equipment options (its own on the class entry, else the SRD's), each line with its world item. */
export function classKitsOf(cls: string | undefined): Kit[] {
  if (!cls) return []
  return (basicsOf(cls).equipment ?? []).map(k => ({
    money: k.money ?? 0,
    items: (k.items ?? []).map(l => {
      const id = l.item && get(l.item) ? l.item : l.name ? itemNamed(l.name)?.id : undefined
      return { name: (id ? get(id)?.name : l.name) ?? l.name ?? '?', ...(l.amount ? { amount: l.amount } : {}), ...(id ? { item: id } : {}) }
    }),
  }))
}
/** Starting gear as rolled gold (Shadowdark): 2d6 × 5 gp, not the kits. */
export const rolledGold = (d: Draft) => rule('startingGear', draftRules(d)) === 'gold'
/** The world's Crawling Kit (an item by that name), whose page lists what's in it. */
export const crawlingKit = () => itemNamed('Crawling Kit')
/** What a kit item holds, from the table on its page (Item and Quantity columns): "Torch | 2" is two torches. */
export function kitContents(e: Entry | undefined): KitLine[] {
  const rows = (e?.body ?? '').split('\n').filter(l => l.trim().startsWith('|')).map(l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()))
  const head = rows[0]?.map(c => c.toLowerCase()) ?? []
  const name = head.indexOf('item'), qty = head.indexOf('quantity')
  if (name < 0) return []
  return rows.slice(1).filter(r => r[name] && !/^-+$/.test(r[name].replace(/:/g, ''))).map(r => {
    const n = qty >= 0 ? parseInt(r[qty], 10) : NaN
    const it = itemNamed(r[name])
    return { name: it?.name ?? r[name], ...(n > 1 ? { amount: n } : {}), ...(it ? { item: it.id } : {}) }
  })
}
/** A gold piece in copper (the world's currency; 100 as in 5e and Shadowdark). */
const goldPiece = () => { const c = currency(), i = c.coins.findIndex(x => x.abbr === 'gp'); return i < 0 ? 100 : worths(c)[i] }
/** The kits taken: the class's chosen option and the background's items or gold; with rolled gold, that gold (less the
 * Crawling Kit, taken from it) and the kit's contents. */
export function kitsOf(d: Draft): { items: KitLine[]; money: Copper } {
  if (rolledGold(d)) {
    const kit = d.crawlingKit ? crawlingKit() : undefined
    return { items: kitContents(kit), money: Math.max(0, (d.goldRoll ?? 0) * 5 * goldPiece() - (Number(kit?.fields.value) || 0)) }
  }
  const kit = classKitsOf(d.cls)[d.classKit]
  // "Musical Instrument (one you chose)": the instrument or tool the player picked for the class (a Bard's, a Monk's)
  // (an instrument line takes an instrument picked, so a tool picked in place of a doubled one doesn't fill it)
  const chosen = pickedTools(d).map(t => (get(t)?.type === 'item' ? get(t)! : itemNamed(t))).filter((e): e is Entry => !!e)
  const cls = kit && { ...kit, items: kit.items.map(l => {
    if (l.item || !/one you chose|of your choice|chosen above/i.test(l.name)) return l
    const i = /instrument/i.test(l.name) ? chosen.findIndex(e => e.fields.kind === 'Instrument') : 0
    const t = i < 0 ? undefined : chosen.splice(i, 1)[0]
    return t ? { ...l, name: t.name, item: t.id } : l
  }) }
  const bg = d.bgKit === 'items' ? backgroundKit(d) : { items: [], money: backgroundGold(d) ?? 0 }
  return { items: [...(cls?.items ?? []), ...(bg?.items ?? [])], money: (cls?.money ?? 0) + (bg?.money ?? 0) }
}

// ---------- languages ----------

/**
 * The languages a player picks freely. The 2024 rules: Common and two more of their choice. A species that lists its
 * own languages (as older rules do: "Common, Elvish") gives those instead, plus the languages of choice it names
 * ("one extra language"). Languages the species, background or class give (Druidic, Thieves' Cant) are known anyway.
 */
export function languageRule(d: Draft): { picks: number; given: { id: string; from: string }[]; speciesLists: boolean } {
  const pc = draftPc(d)
  const lineage = raceChain(d.race)
  const listed = lineage.flatMap(r => (r.fields.languages as string[] | undefined) ?? [])
  // the languages of the player's choice ("one extra language")
  const extra = lineage.reduce((n, r) => n + (Number(r.fields.languageChoices) || 0), 0)
  const speciesLists = listed.length > 0 || extra > 0
  const given = speciesGrants(pc).filter(g => g.kind === 'language').map(g => ({ id: g.id, from: g.from }))
  return { picks: speciesLists ? extra : 2, given, speciesLists }
}
/** The languages picked freely (Common, a given language or more than the rule allows don't count). */
export const pickedLanguages = (d: Draft) => {
  const given = new Set(languageRule(d).given.map(g => g.id))
  return d.languages.filter(l => l !== 'Common' && !given.has(l))
}

// ---------- what's still open ----------

/** A step: what it still needs (empty: done), and what's chosen there in a few words, for its tab. */
export interface Step { id: string; label: string; open: string[]; chosen?: string }
/** Each step with what it still needs (an empty list: done). */
export function steps(d: Draft): Step[] {
  const r = rules(d), pc = draftPc(d), who = draftRules(d)
  const s: Step[] = []
  const cls = classEntry(d.cls)
  // the rule preset first, once the world has more than one: every other step follows it
  if (presets.value.length > 1) s.push({ id: 'rules', label: 'Rules', open: [], chosen: who.name })
  s.push({ id: 'class', label: 'Class', open: [!d.cls && 'a class'].filter(Boolean) as string[], chosen: d.cls ? `${cls ? classLabel(cls) : d.cls} ${d.level}` : '' })
  // the subclass, once the level reaches it: a step of its own, its details beside the list
  if (d.cls && d.level >= subclassLevelOf(d.cls) && subclassesOf(d.cls).length) s.push({ id: 'subclass', label: term('subclass', who), open: [!d.subclass && subclassesOf(d.cls).length ? 'a subclass' : ''].filter(Boolean) as string[], chosen: get(d.subclass)?.name ?? '' })
  // species, subrace (when the species has them) and background: a step each, with their traits' open choices, and
  // those of the feat they give (the background's Origin feat, Versatile's), set up there as well as in Feats
  type Active = ReturnType<typeof speciesTraits>[number]
  const traits = speciesTraits(pc)
  const kindOf = (a: Active) => (a.race.type !== 'race' ? 'background' : a.race.fields.parent ? 'subrace' : 'species')
  const inFeats = (a: Active) => a.race.type === 'feat' || a.trait.choice?.kind === 'feat'
  /** The step a trait's choice is made in besides Feats: a feat's where it's given (none for one taken at a level, or an
   * Origin feat picked under "Any Origin feat"), a trait's its own. */
  const givenIn = (a: Active): string | undefined => {
    if (a.race.type !== 'feat') return kindOf(a)
    if (a.via === 'origin' || !a.via) return pickOrigin(d) ? undefined : 'background'
    const giver = traits.find(g => g.trait.choice?.kind === 'feat' && g.trait.name === a.via && !isClassOrigin(g.race))
    return giver ? kindOf(giver) : undefined
  }
  const originOpen = (kind: string) => traits.filter(a => !isClassOrigin(a.race) && a.active && choiceOpen(a) && givenIn(a) === kind)
    .map(a => (a.trait.choice?.kind === 'feat' ? `a feat for ${a.trait.name}` : a.trait.name === a.race.name ? a.trait.name : `${a.trait.name} (${a.race.name})`))
  const main = mainRace(d.race), sub = d.race && main && d.race !== main.id ? get(d.race) : undefined
  s.push({ id: 'species', label: term('species', who), open: [!d.race && term('species', who, 'a'), ...originOpen('species')].filter(Boolean) as string[], chosen: main?.name ?? '' })
  if (main && subracesOf(main.id).length) s.push({ id: 'subrace', label: 'Subrace', open: [!sub && 'a subrace', ...originOpen('subrace')].filter(Boolean) as string[], chosen: sub?.name ?? '' })
  s.push({ id: 'background', label: term('background', who), open: [!d.background && backgrounds().length ? term('background', who, 'a') : '', ...originOpen('background')].filter(Boolean) as string[], chosen: get(d.background)?.name ?? '' })
  const unset = ABILITY_KEYS.filter(a => d.base[a] == null).length
  const fin = finalScores(d)
  s.push({ id: 'scores', label: 'Ability scores', open: [
    unset ? `${unset} score${unset === 1 ? '' : 's'}` : '',
    d.method === 'pointbuy' && pointsSpent(d) > pointBudget() ? 'too many points spent' : '',
    d.bonusFrom !== 'custom' && bonusOpen(bonusOf(d), d.bonusChoice) ? 'the bonus\'s picks' : '',
  ].filter(Boolean) as string[], chosen: unset ? '' : ABILITY_KEYS.map(a => fin[a]).join(' ') })
  // (none where the preset has no skills)
  const skillCount = rule('skills', who) === 'none' ? 0 : r ? r.skills.count : d.ownSkillCount
  s.push({ id: 'profs', label: 'Proficiencies', open: [
    d.skills.length < skillCount ? `${skillCount - d.skills.length} skill${skillCount - d.skills.length === 1 ? '' : 's'}` : '',
    r?.toolChoice && d.tools.length < r.toolChoice.count ? `${r.toolChoice.count - d.tools.length} ${r.toolChoice.what}` : '',
    !r && d.cls && d.ownSaves.length < 2 ? 'two saving throws' : '',
    pickedLanguages(d).length < languageRule(d).picks ? `${languageRule(d).picks - pickedLanguages(d).length} language${languageRule(d).picks - pickedLanguages(d).length === 1 ? '' : 's'}` : '',
  ].filter(Boolean) as string[], chosen: d.skills.join(', ') })
  const classFeatures = traits.filter(a => isClassOrigin(a.race) && a.active)
  const featurePicks = classFeatures.filter(a => a.trait.choice).flatMap(a => a.picks.map(id => get(id)?.name ?? a.trait.choice?.options?.find(o => o.id === id.split('#')[0])?.name ?? id))
  if (classFeatures.length) s.push({ id: 'features', label: 'Class features', open: classFeatures.filter(choiceOpen).map(a => a.trait.name), chosen: featurePicks.join(', ') })
  // the Feats step: the Origin feat, the feats a trait gives (Versatile), and a feat at each level that gives one
  const featTraits = traits.filter(a => !isClassOrigin(a.race) && a.active && inFeats(a))
  const origin = originOf(d)
  if (featLevels(d).length || origin || pickOrigin(d) || featTraits.length) s.push({ id: 'feats', label: term('feat', who, 'Plural'), open: [
    pickOrigin(d) && !origin ? 'an Origin feat' : '',
    ...featTraits.filter(choiceOpen).map(a => (a.trait.choice?.kind === 'feat' ? `a feat for ${a.trait.name}` : a.trait.name === a.race.name ? a.trait.name : `${a.trait.name} (${a.race.name})`)),
    ...featLevels(d).flatMap(({ level }) => {
      const f = d.feats.find(x => x.level === level)
      if (!f?.feat) return [`a feat at level ${level}`]
      return bonusOpen(get(f.feat)?.fields.abilityIncrease, f.choice) ? [`the scores of ${get(f.feat)?.name}`] : []
    }),
  ].filter(Boolean), chosen: [get(origin)?.name, ...featTraits.filter(a => a.trait.choice?.kind === 'feat').flatMap(a => a.picks.map(id => get(id)?.name)), ...d.feats.map(f => get(f.feat)?.name)].filter(Boolean).join(', ') })
  // Hit points as the Ruleset counts them: a level (or level 1) to be rolled without its roll typed in is still open.
  // Level 1 alone at its maximum has nothing to choose (the summary shows it).
  if (d.level > 1 || hpFirstMode(who) === 'rolled') s.push({ id: 'hp', label: 'Hit points', open: hpOpen(d), chosen: d.cls ? `${hpOf(d)} HP` : '' })
  if (rolledGold(d)) s.push({ id: 'gear', label: 'Equipment', open: [d.goldRoll == null && 'the starting gold (2d6)'].filter(Boolean) as string[], chosen: [d.goldRoll != null ? `${d.goldRoll * 5} gp` : '', d.crawlingKit ? 'Crawling Kit' : ''].filter(Boolean).join(' · ') })
  else s.push({ id: 'gear', label: 'Equipment', open: [], chosen: [classKitsOf(d.cls).length > 1 ? `kit ${String.fromCharCode(65 + d.classKit)}` : '', backgroundKit(d) || backgroundGold(d) ? (d.bgKit === 'items' ? 'background gear' : 'background gold') : ''].filter(Boolean).join(' · ') })
  if (d.cls && casts(d)) {
    const c = spellCounts(d)
    s.push({ id: 'spells', label: 'Spells', open: [
      c.cantrips != null && d.cantrips.length < c.cantrips ? `${c.cantrips - d.cantrips.length} cantrip${c.cantrips - d.cantrips.length === 1 ? '' : 's'}` : '',
      // prepared spells are optional: they can be prepared later in the Spellbook
      c.book != null && d.spells.length + d.book.length < Math.min(c.book, spellChoices(d).spells.length) ? 'spellbook spells' : '',
      // a check caster: each tier's spells known
      ...(c.tiers ?? []).map((n, i) => { const have = d.spells.filter(id => Number(get(id)?.fields.level) === i + 1).length; return have < n ? `${n - have} tier ${i + 1} spell${n - have === 1 ? '' : 's'}` : '' }),
      (() => { const x = extraKnown(d); return x.used < x.n ? `${x.n - x.used} spell${x.n - x.used === 1 ? '' : 's'} of any tier` : '' })(),
    ].filter(Boolean) as string[], chosen: [d.cantrips.length && `${d.cantrips.length} cantrip${d.cantrips.length === 1 ? '' : 's'}`, d.spells.length && `${d.spells.length} spell${d.spells.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ') })
  }
  s.push({ id: 'details', label: 'Name & story', open: [!d.name.trim() && 'a name', needsDeity(d) && !d.deity && deitiesFor(d).length ? 'a deity' : ''].filter(Boolean) as string[], chosen: [d.name.trim(), get(d.deity)?.name ?? ''].filter(Boolean).join(' · ') })
  s.push({ id: 'summary', label: 'Summary', open: [] })
  return s
}

export const subclassesOf = (cls: string) => forPreset(entries.value.filter(e => e.type === 'subclass' && e.fields.class === cls), draftRules()).sort((a, b) => a.name.localeCompare(b.name))
export const backgrounds = () => forPreset(entries.value.filter(e => e.type === 'background'), draftRules()).sort((a, b) => a.name.localeCompare(b.name))
/** The playable main races (no "Subrace of"), by name. */
/** The main races a draft can take: those of its preset, and those with a subrace of its preset (a Shadowdark elf is a
 * Vahra: the Elf is offered for it, its 5e traits left out). */
export const species = () => {
  const all = entries.value.filter(e => e.type === 'race' && isPlayable(e)), fit = new Set(forPreset(all, draftRules()).map(e => e.id))
  return all.filter(e => !get(e.fields.parent as Id | undefined) && (fit.has(e.id) || all.some(s => s.fields.parent === e.id && fit.has(s.id))))
    .sort((a, b) => a.name.localeCompare(b.name))
}
/** A race's playable subraces, by name. */
export const subracesOf = (id: Id | undefined) => (id ? forPreset(entries.value.filter(e => e.type === 'race' && e.fields.parent === id && isPlayable(e)), draftRules()).sort((a, b) => a.name.localeCompare(b.name)) : [])
/** The main race of a race (itself if it has none). */
export const mainRace = (id: Id | undefined): Entry | undefined => raceChain(id, true).at(-1)

// ---------- making it ----------

/**
 * What a new character wears and holds from the kits: the first body armor, a shield, and the weapons (a two-handed
 * one stays in the pack when there's a shield). The rest stays in the pack.
 */
export function equipStarting(lines: InventoryLine[], who?: RulesFor) {
  const of = (l: InventoryLine) => get(l.item)
  const armor = lines.find(l => { const e = of(l); return e?.fields.kind === 'Armor' && !isShield(e) })
  const shield = lines.find(l => { const e = of(l); return !!e && isShield(e) })
  if (armor) armor.equipped = true
  if (shield) shield.equipped = true
  // with gear slots, the weapons fill the free hands (a two-handed one takes both), the others stay in the pack
  let hands = slotsOn(who) ? (shield ? 1 : 2) : Infinity
  for (const l of lines) {
    const e = of(l)
    if (e?.fields.kind !== 'Weapon') continue
    const both = (e.fields.properties ?? []).some(p => /two-handed/i.test(p))
    if (shield && both) continue
    if ((both ? 2 : 1) > hands) continue
    hands -= both ? 2 : 1
    l.equipped = true
  }
}
/**
 * The campaigns a new character joins unless the player picks others: the running one with the most sessions, else
 * (no campaign marked Running) the one with the most sessions, as the home page shows it.
 */
export function defaultCampaigns(): Id[] {
  const sessions = (id: Id) => (byType.value.get('session') ?? []).filter(x => x.fields.campaign === id).length
  const all = (byType.value.get('campaign') ?? []).filter(c => !['Finished', 'One-shot'].includes(String(c.fields.status ?? ''))).sort((a, b) => sessions(b.id) - sessions(a.id))
  const pick = currentCampaign.value ?? all.find(c => c.fields.status === 'Running') ?? all.find(c => sessions(c.id) > 0)
  return pick ? [pick.id] : []
}

/** The finished sheet (also what checks on the draft read: scores, proficiencies). */
/** The draft as a sheet. `preview`: kit items the world doesn't have yet are the SRD's, as stand-ins (store.ts
 * standIns), so the preview's AC and gear match the sheet that's made. */
export function draftSheet(d: Draft, preview = false): CharacterSheet {
  const r = rules(d), s = blankSheet()
  s.rules = draftRules(d).id
  if (d.alignment) s.alignment = d.alignment
  Object.assign(s, originSheet(d))
  s.abilities = finalScores(d)
  s.saves = r ? [...r.saves] : [...d.ownSaves]
  // Resilient: proficiency in the saves of the abilities the feat raised
  for (const f of d.feats) {
    const e = get(f.feat), b = e?.fields.abilityIncrease
    if (!b || !featGivesSave(e) || !featLevels(d).some(x => x.level === f.level)) continue
    const plus = bonusApplied(b, f.choice)
    for (const a of ABILITY_KEYS) if (plus[a] && !s.saves.includes(a)) s.saves.push(a)
  }
  s.skills = Object.fromEntries(d.skills.map(k => [k, 1 as const]))
  // full HP: no current HP is the maximum (with what species, subclass and gear add on the sheet)
  s.maxHp = hpOf(d)
  if (d.size) s.size = d.size
  // Tools by name become the world's Tool items where it has them, else a line of their own.
  const toolIds: Id[] = [], other: string[] = []
  for (const t of [...(r?.tools ?? []), ...pickedTools(d)]) {
    const id = get(t)?.type === 'item' ? t : itemNamed(t)?.id
    if (id) toolIds.push(id); else other.push(t)
  }
  s.proficiencies = { armor: r ? [...r.armor] : [...d.ownArmor], weapons: r ? [...r.weapons] : [...d.ownWeapons], tools: toolIds, languages: [...d.languages], ...(other.length ? { other: other.join(', ') } : {}) }
  // The world's items (makeCharacter adds the ones it lacks first); a pick that wasn't made is left out. A pack comes
  // unpacked: its container (the pack itself, if it's one, else the Backpack among its contents) holds the rest.
  const kits = kitsOf(d)
  const inventory: InventoryLine[] = []
  const idOf = (l: KitLine) => l.item ?? (l.among ? undefined : itemNamed(l.name)?.id ?? (preview ? standIn(l.name) : undefined))
  const isBox = (id: Id | undefined) => get(id)?.fields.kind === 'Container'
  const add = (id: Id, qty: number, inside?: string) => {
    // a container is a line of its own (its contents point at it); the rest stack where they are
    const same = !isBox(id) && inventory.find(x => x.item === id && x.inside === inside)
    if (same) { same.qty += qty; return same }
    const line: InventoryLine = { id: newLineId(), item: id, qty, ...(inside ? { inside } : {}) }
    inventory.push(line)
    return line
  }
  for (const l of kits.items) {
    const id = idOf(l), qty = l.amount ?? 1, pack = packOf(l)
    if (!pack.length) { if (id) add(id, qty); continue }
    for (let n = 0; n < qty; n++) {
      const own = isBox(id) ? id : undefined
      const box = own ? undefined : pack.find(x => isBox(idOf(x)))
      const boxId = own ?? (box && idOf(box))
      const into = boxId ? add(boxId, 1).id : undefined
      for (const x of pack) { const xid = idOf(x); if (x !== box && xid) add(xid, x.amount ?? 1, into) }
    }
  }
  equipStarting(inventory, draftRules(d))
  s.inventory = inventory
  if (kits.money) s.money = kits.money
  // The Origin feat and the feats taken at their levels.
  const feats: Feature[] = []
  const origin = originOf(d)
  if (pickOrigin(d)) s.originFeat = origin ?? null
  const featLine = (id: Id | undefined, note?: string) => {
    const f = get(id)
    // An Ability Score Improvement is all in the scores; nothing to list.
    if (f && isAsiFeat(f.name)) return
    if (f) feats.push({ name: note ? `${f.name} (${note})` : f.name, text: String(f.fields.summary ?? '').trim() })
  }
  featLine(origin, origin === get(d.background)?.fields.originFeat ? get(d.background)?.fields.originFeatNote : undefined)
  for (const f of [...d.feats].sort((a, b) => a.level - b.level)) if (featLevels(d).some(x => x.level === f.level)) featLine(f.feat)
  s.features = feats
  if (Object.keys(d.species).length) s.species = JSON.parse(JSON.stringify(d.species))
  if (casts(d) || d.cantrips.length || d.spells.length) {
    const book: Spellbook = {
      ...emptyBook(),
      known: [...new Set([...d.cantrips, ...d.spells, ...d.book])], prepared: [...d.spells], always: [...d.cantrips],
    }
    const c = spellCounts(d)
    if (c.prepared) book.preparedMax = c.prepared
    s.spellbook = book
  }
  return s
}

/** Make the character, adding the kit's items the world doesn't have yet; returns it. */
export async function makeCharacter(d: Draft): Promise<Entry> {
  await loadSrdGear()
  addKitItems(d)
  const looks = Object.fromEntries(Object.entries(d.looks).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]))
  const fields: Record<string, unknown> = {
    ...(d.player.trim() ? { player: d.player.trim() } : {}),
    classLevels: d.cls ? draftPc(d).fields.classLevels : undefined,
    ...(d.race ? { race: d.race } : {}),
    ...(d.background ? { background: d.background } : {}),
    ...((d.campaigns ?? defaultCampaigns()).length ? { campaigns: [...(d.campaigns ?? defaultCampaigns())] } : {}),
    ...looks,
    sheet: draftSheet(d),
  }
  if (!fields.classLevels) { delete fields.classLevels; fields.level = d.level }
  const e = createEntry('pc', d.name.trim() || 'New character', fields)
  if (d.story.trim()) { e.body = d.story.trim(); changed(e) }
  if (needsDeity(d) && d.deity && get(d.deity)) addRelation(e.id, d.deity, 'worships')
  return e
}

// ---------- a deity (Shadowdark's Priest) ----------
/** Whether the draft's class worships a deity (its basics say so). */
export const needsDeity = (d: Draft) => !!d.cls && !!basicsOf(d.cls).deity
/** The world's deities a draft can pick: those of its alignment (all of them while none is picked). */
export const deitiesFor = (d: Draft) => deitiesFitting(d.alignment)
