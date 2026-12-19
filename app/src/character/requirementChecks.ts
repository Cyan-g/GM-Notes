// The checks a Requirements field is edited as (RequirementChecks, on a feat's and an item's Edit page): which there
// are, their labels, whether one holds something, and how a changed set is tidied before it's stored.
import { term } from '../rules/rules'
import type { Requirements } from '../model/types'

/** Requirements with the armor training a feat can ask for (Light, Medium, Heavy, Shield). */
export type Req = Requirements & { armor?: string[] }
export type Score = NonNullable<Requirements['scores']>[number]
export type Check = 'scores' | 'spellcaster' | 'features' | 'classes' | 'races' | 'skills' | 'armor' | 'note'

/** A feat's checks, in the order they're offered (its written prerequisite is its own field). */
export const FEAT_CHECKS: readonly Check[] = ['scores', 'spellcaster', 'features', 'classes', 'races', 'skills', 'armor']
/** An item's: who may use it, with a note for anything else. */
export const ITEM_CHECKS: readonly Check[] = ['classes', 'spellcaster', 'races', 'scores', 'skills', 'note']
/** Every check: a feat's field shown in a form of its own. */
export const ALL_CHECKS: readonly Check[] = [...FEAT_CHECKS, 'note']

export const ARMOR_TRAINING = ['Light', 'Medium', 'Heavy', 'Shield'].map(id => ({ id, label: id }))

/** A check's button and row label, and its tip. */
export function checkLabel(c: Check): { label: string; hint: string } {
  switch (c) {
    case 'scores': return { label: 'Ability scores', hint: 'minimum scores, all or one of them' }
    case 'spellcaster': return { label: 'Spellcasting', hint: 'the character can cast spells' }
    case 'features': return { label: 'A feature', hint: 'a feature the character has, by name (Fighting Style)' }
    case 'classes': return { label: 'A class', hint: 'a class the character has' }
    case 'races': return { label: `A ${term('species', undefined, 'lower')}`, hint: 'a race or subrace' }
    case 'skills': return { label: 'A skill', hint: 'proficiency in a skill' }
    case 'armor': return { label: 'Armor training', hint: 'training with light, medium or heavy armor or shields' }
    case 'note': return { label: 'Something else', hint: 'written down, not checked' }
  }
}

/** Whether a check holds something; `shownScore` leaves out scores set elsewhere (heavy armor's Strength). */
export function checkHas(r: Req, c: Check, shownScore: (s: Score) => boolean = () => true): boolean {
  if (c === 'spellcaster') return !!r.spellcaster
  if (c === 'note') return !!r.note
  if (c === 'scores') return (r.scores ?? []).some(shownScore)
  return !!(r[c] as unknown[] | undefined)?.length
}

/** The set with empty parts left out ("one is enough" only with two scores or more); undefined when nothing's left. */
export function tidyRequirements(r: Req): Req | undefined {
  const n: Req = { ...r }
  for (const k of Object.keys(n) as (keyof Req)[]) {
    const v = n[k]
    if (v == null || v === false || v === '' || (Array.isArray(v) && !v.length)) delete n[k]
  }
  if ((n.scores?.length ?? 0) < 2) delete n.anyScore
  return Object.keys(n).length ? n : undefined
}
