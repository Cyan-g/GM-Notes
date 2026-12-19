// The world's conditions and what each one does, kept with the ruleset (Archive → Ruleset → Conditions): each preset
// has its own list (a Shadowdark preset brings its own conditions), stored as JSON in the preset's values; a preset
// without one plays by the standard conditions. Characters, combatants and spells keep a condition's id (its standard
// name, or the name it was made with), so renaming one is one change and everything using it follows.
// A character's conditions are looked up in its own preset (`who`); spells, NPCs and the rest in the world's default.
// The Ruleset page edits one preset's list (`conditionDefs`: the preset it shows).
import { computed } from 'vue'
import { editedPreset, presetFor, presets, rule, setPresetValue, type RulesFor } from './rules'
import { CONDITION_SVG, conditionKey } from '../icons/conditions'
import { ABILITY_KEYS, type Ability } from '../model/dnd'

export interface ConditionDef {
  /** What characters, combatants and spells store. */
  id: string
  /** What it's called (its id unless renamed). */
  name: string
  /** What it does, in a sentence: shown on its chips. */
  text: string
  /** Its picture (icons/conditions.ts); none: the one its name suggests, if any. */
  icon?: string
  /** Its own attack rolls. */
  attack?: 'adv' | 'dis'
  /** Attack rolls against it (for the table: the app rolls nothing). */
  against?: 'adv' | 'dis'
  /** Its ability checks. */
  checks?: 'dis'
  /** Its saving throws: with which abilities, at disadvantage or failed outright. */
  saves?: { abilities: Ability[]; mode: 'dis' | 'fail' }
  /** Speed 0. */
  speed0?: boolean
  /** Counts as incapacitated: concentration ends, and so do features like Rage. */
  incapacitating?: boolean
  /** A long rest ends it (character/rest.ts longRest); Exhaustion instead loses a level, as its rule says. */
  longRest?: boolean
  /** Its colour on chips and in the initiative strip; none: worked out from what it does (toneOf). */
  tone?: ConditionTone
  /** With the tone 'custom': the colour picked (#rrggbb). */
  color?: string
}

/** How a condition reads at a glance: takes turns away (danger, red), hinders (amber), helps (blue), or neither; or a
 * colour of the GM's own (custom, with `color`). */
export type ConditionTone = 'danger' | 'hindered' | 'helpful' | 'plain' | 'custom'
const HEX = /^#[0-9a-f]{6}$/i
export const CONDITION_TONES: { id: ConditionTone; label: string; note: string }[] = [
  { id: 'danger', label: 'Danger', note: 'takes turns away or is deadly (red)' },
  { id: 'hindered', label: 'Hindered', note: 'gets in the way (amber)' },
  { id: 'helpful', label: 'Helpful', note: 'chosen or good to have (blue)' },
  { id: 'plain', label: 'Plain', note: 'neither (the card colour)' },
]
/** The standard conditions that hinder without anything the sheet works out (their text says how). */
const HINDERS = new Set(['Charmed', 'Deafened', 'Exhaustion', 'Frightened'])
/** A condition's tone: its own, else from what it does. */
export function toneOf(d: ConditionDef): ConditionTone {
  if (d.tone) return d.tone
  if (d.incapacitating || d.id === 'Dying') return 'danger'
  if (d.id === 'Concentrating' || d.attack === 'adv' || d.against === 'dis') return 'helpful'
  if (d.attack || d.against || d.checks || d.saves || d.speed0 || HINDERS.has(d.id)) return 'hindered'
  return 'plain'
}

/** The standard conditions: what each does, in a sentence (our own words), and what the sheet does with it. */
const STANDARD_RAW: Partial<ConditionDef>[] = [
  { id: 'Blinded', text: "Can't see; fails checks that need sight. Attack rolls have disadvantage, attacks against it advantage.", attack: 'dis', against: 'adv' },
  { id: 'Charmed', text: "Can't attack the charmer or target it with harmful effects; the charmer has advantage on social checks against it." },
  { id: 'Deafened', text: "Can't hear; fails checks that need hearing." },
  { id: 'Exhaustion', text: 'See the ruleset for what each level does.' },
  { id: 'Frightened', text: "Disadvantage on ability checks and attack rolls while the source is in sight; can't move closer to it.", attack: 'dis', checks: 'dis' },
  { id: 'Grappled', text: 'Speed 0; disadvantage on attacks against anyone but the grappler; the grappler can move it.', speed0: true },
  { id: 'Incapacitated', text: "No actions, bonus actions or reactions; concentration breaks; can't speak; disadvantage on initiative.", incapacitating: true },
  { id: 'Invisible', text: "Can't be seen: advantage on initiative and attack rolls; attacks against it have disadvantage.", attack: 'adv', against: 'dis' },
  { id: 'Paralyzed', text: 'Incapacitated, speed 0; fails STR and DEX saves; attacks against it have advantage, and hits within 5 feet are critical.', speed0: true, saves: { abilities: ['str', 'dex'], mode: 'fail' }, against: 'adv', incapacitating: true },
  { id: 'Petrified', text: 'Turned to stone: incapacitated, speed 0; fails STR and DEX saves; resistance to all damage; immune to poison.', speed0: true, saves: { abilities: ['str', 'dex'], mode: 'fail' }, against: 'adv', incapacitating: true },
  { id: 'Poisoned', text: 'Disadvantage on attack rolls and ability checks.', attack: 'dis', checks: 'dis' },
  { id: 'Prone', text: 'Only crawls (or stands up for half its speed); attack rolls have disadvantage; attacks against it have advantage within 5 feet, disadvantage farther.', attack: 'dis' },
  { id: 'Restrained', text: 'Speed 0; attack rolls and DEX saves have disadvantage; attacks against it have advantage.', speed0: true, attack: 'dis', saves: { abilities: ['dex'], mode: 'dis' }, against: 'adv' },
  { id: 'Stunned', text: 'Incapacitated; fails STR and DEX saves; attacks against it have advantage.', saves: { abilities: ['str', 'dex'], mode: 'fail' }, against: 'adv', incapacitating: true },
  { id: 'Unconscious', text: 'Incapacitated and prone, drops what it holds; fails STR and DEX saves; attacks against it have advantage, hits within 5 feet are critical.', speed0: true, saves: { abilities: ['str', 'dex'], mode: 'fail' }, against: 'adv', incapacitating: true, longRest: true },
  { id: 'Concentrating', text: 'Keeping a spell going: taking damage calls for a CON save (DC 10 or half the damage); incapacitation ends it.', longRest: true },
]

/** Conditions the app itself works with (exhaustion's levels, 0 HP, concentration): renamed and changed, never removed. */
export const FIXED_CONDITIONS = ['Exhaustion', 'Unconscious', 'Concentrating']
/** Only for characters and combatants (it's not something a spell or a creature causes or resists). */
const TRACKER_ONLY = 'Concentrating'

/** A stored list as it can be used: well formed, the fixed conditions always in it. */
function cleanList(raw: unknown, fill = true): ConditionDef[] {
  if (!Array.isArray(raw)) return STANDARD_CONDITIONS
  const seen = new Set<string>(), out: ConditionDef[] = []
  for (const x of raw as Partial<ConditionDef>[]) {
    const id = typeof x?.id === 'string' ? x.id.trim() : ''
    if (!id || seen.has(id)) continue
    seen.add(id)
    const saves = x.saves && Array.isArray(x.saves.abilities) ? { abilities: x.saves.abilities.filter(a => (ABILITY_KEYS as string[]).includes(a)), mode: x.saves.mode === 'fail' ? 'fail' as const : 'dis' as const } : undefined
    out.push({
      id, name: typeof x.name === 'string' && x.name.trim() ? x.name.trim() : id, text: typeof x.text === 'string' ? x.text : '',
      ...(x.icon && CONDITION_SVG[x.icon] ? { icon: x.icon } : {}),
      ...(x.attack === 'adv' || x.attack === 'dis' ? { attack: x.attack } : {}),
      ...(x.against === 'adv' || x.against === 'dis' ? { against: x.against } : {}),
      ...(x.checks === 'dis' ? { checks: 'dis' as const } : {}),
      ...(saves?.abilities.length ? { saves } : {}),
      ...(x.speed0 ? { speed0: true } : {}),
      ...(x.incapacitating ? { incapacitating: true } : {}),
      ...(x.longRest && id !== 'Exhaustion' ? { longRest: true } : {}),
      ...(x.tone && CONDITION_TONES.some(t => t.id === x.tone) ? { tone: x.tone } : {}),
      ...(x.tone === 'custom' && typeof x.color === 'string' && HEX.test(x.color) ? { tone: 'custom' as const, color: x.color.toLowerCase() } : {}),
    })
  }
  if (fill) for (const id of FIXED_CONDITIONS) if (!seen.has(id)) out.push(...cleanList(STANDARD_RAW.filter(c => c.id === id), false))
  return out
}
/** The standard conditions, as a stored list reads (so an unchanged list compares equal). */
export const STANDARD_CONDITIONS: ConditionDef[] = cleanList(STANDARD_RAW)
const STANDARD_JSON = JSON.stringify(STANDARD_CONDITIONS)
/** A preset's conditions. */
export function presetConditions(values: Record<string, string>): ConditionDef[] {
  const raw = values.conditions
  if (raw) { try { return cleanList(JSON.parse(raw)) } catch { /* unreadable: the standard */ } }
  return STANDARD_CONDITIONS
}
/** The conditions of the preset the Ruleset page shows, in order. */
export const conditionDefs = computed(() => presetConditions(editedPreset.value.values))
/** Every preset's conditions by id. */
const byPreset = computed(() => new Map(presets.value.map(p => [p.id, new Map(presetConditions(p.values).map(c => [c.id, c]))])))
const byId = (who?: RulesFor) => byPreset.value.get(presetFor(who).id) ?? new Map<string, ConditionDef>(STANDARD_CONDITIONS.map(c => [c.id, c]))
/** Whether the shown preset's conditions differ from the standard ones. */
export const conditionsChanged = computed(() => !!editedPreset.value.values.conditions && JSON.stringify(conditionDefs.value) !== STANDARD_JSON)
/** Store the shown preset's conditions (the standard ones as no value). */
export function saveConditions(list: ConditionDef[]) {
  const json = JSON.stringify(cleanList(list))
  setPresetValue('conditions', json === STANDARD_JSON ? undefined : json)
}

/** A condition's definition, if the world has it. */
export const conditionDef = (id: string, who?: RulesFor): ConditionDef | undefined => byId(who).get(id)
/** What a condition is called (a condition the world no longer has: its id). */
export const conditionName = (id: string, who?: RulesFor) => byId(who).get(id)?.name ?? id
/** What a condition does, in a sentence. */
export const conditionText = (id: string, who?: RulesFor) => byId(who).get(id)?.text ?? ''
/** Its picture's key (icons/conditions.ts), if it has one. */
export const conditionIcon = (id: string, who?: RulesFor) => { const d = byId(who).get(id); return d?.icon ?? conditionKey(d?.name ?? id) ?? conditionKey(id) }
/** Its tone (chips, the initiative strip); the tracker's Dying, which is no preset's condition, is danger. */
export const conditionTone = (id: string, who?: RulesFor): ConditionTone => { const d = byId(who).get(id); return d ? toneOf(d) : id === 'Dying' ? 'danger' : 'plain' }
/** A custom colour's style for its chips and icon (the `--tone` they're drawn in); none for the other tones. */
export const conditionStyle = (id: string, who?: RulesFor) => { const d = byId(who).get(id); return d?.tone === 'custom' && d.color ? { '--tone': d.color } : undefined }
/** Whether it incapacitates. */
export const isIncapacitating = (id: string, who?: RulesFor) => !!byId(who).get(id)?.incapacitating
/** Whether a long rest ends it. */
export const endsOnLongRest = (id: string, who?: RulesFor) => !!byId(who).get(id)?.longRest
/** The conditions a spell can cause, an effect makes immune to, a creature resists (ids; the default preset's, or
 * `who`'s: a stat block's own preset). */
export const resistableConditionIds = (who?: RulesFor) => [...byId(who).values()].filter(c => c.id !== TRACKER_ONLY).map(c => c.id)
export const conditionIds = computed(() => resistableConditionIds())
/** What a character or combatant can have (ids; a character: its preset's). */
export const trackerConditionIds = computed(() => [...byId().values()].map(c => c.id))
export const conditionIdsFor = (who?: RulesFor) => [...byId(who).values()].map(c => c.id).filter(id => id !== 'Exhaustion' || rule('exhaustion', who) !== 'off')
/** The condition a typed word names (by name or id, any case; in `who`'s preset), for typed and imported text. */
export function conditionNamed(word: string, who?: RulesFor): ConditionDef | undefined {
  const w = word.trim().toLowerCase()
  return [...byId(who).values()].find(c => c.name.toLowerCase() === w || c.id.toLowerCase() === w)
}
/** The condition ids a list of names stands for ("Charmed, Frightened and Poisoned"; typed, imported, the SRD's); a
 * word that names no condition stays as it is, so nothing is lost (a stat block's check offers a fix). */
export function conditionIdsFromText(text: string, who?: RulesFor): string[] {
  const words = text.split(/\s*(?:[,;]|\band\b)\s*/i).map(w => w.trim()).filter(Boolean)
  return [...new Set(words.map(w => conditionNamed(w, who)?.id ?? w))]
}
