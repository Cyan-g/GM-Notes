// The stat block style a rule preset uses (its "Stat block style" rule, rules.ts): which of a stat block's fields the
// style has, a block cut down to them, a block copied from another preset's into a style, and the one-line summary.
// Every preset's block has the same shape (model/types.ts Statblock); the style only says what's shown and edited.
// Pure, but for blockStyle (the preset's rule).
import type { Abilities, Statblock } from '../model/types'
import { rule, type RulesFor } from '../rules/rules'
import { ABILITY_KEYS, mod } from '../model/dnd'

/** 5e: everything; short: Shadowdark's (AC, HP, speed, modifiers, alignment, level, traits, attacks, morale). */
export type BlockStyle = '5e' | 'short'
export const blockStyle = (who?: RulesFor): BlockStyle => (rule('statblocks', who) === 'short' ? 'short' : '5e')

/** The fields a Shadowdark block has. */
const SHORT_FIELDS: (keyof Statblock)[] = ['creatureType', 'alignment', 'ac', 'acNote', 'hp', 'speed', 'mods', 'level', 'traits', 'actions', 'noMorale', 'description']
/** The fields only a Shadowdark block has. */
const SHORT_ONLY: (keyof Statblock)[] = ['level', 'noMorale']
/** Whether a style has a field. */
export const styleHas = (style: BlockStyle, k: keyof Statblock) => (style === 'short' ? SHORT_FIELDS.includes(k) : !SHORT_ONLY.includes(k))

const filled = (v: unknown) => v != null && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v as object).length)
/** A block with only what its style has, and nothing empty. */
export function inStyle(sb: Statblock, style: BlockStyle): Statblock {
  return Object.fromEntries(Object.entries(sb).filter(([k, v]) => styleHas(style, k as keyof Statblock) && filled(v))) as Statblock
}

/** A copy of another preset's block for a preset of this style: what the style has, a Shadowdark block's modifiers
 *  worked out from the scores when it has none (scores aren't made up the other way). */
export function copyBlock(from: Statblock, style: BlockStyle): Statblock {
  const out = JSON.parse(JSON.stringify(inStyle(from, style))) as Statblock
  if (style === 'short' && !out.mods && from.abilities) out.mods = Object.fromEntries(ABILITY_KEYS.map(a => [a, mod(from.abilities![a])])) as Partial<Abilities>
  return out
}

/** "CR 5 · AC 15 · HP 52", "Level 3 · AC 13 · HP 14": a block on one line. */
export function blockLine(sb: Statblock | undefined, style: BlockStyle): string {
  if (!sb) return ''
  const head = style === 'short' ? (sb.level != null ? `Level ${sb.level}` : '') : (sb.cr ? `CR ${sb.cr}` : '')
  return [head, sb.ac != null && `AC ${sb.ac}`, sb.hp != null && `HP ${sb.hp}`].filter(Boolean).join(' · ')
}
