// Rests on a character's sheet: what a short or long rest gives back, and the note that says so. Split out of sheet.ts.
import { restSlots } from '../spells/slots'
import { totalLevel } from '../model/classes'
import { ORD } from '../model/dnd'
import type { CharacterSheet, Entry, Spellbook } from '../model/types'
import { gearTotals } from './effects'
import { restItems, type RegainRoll } from '../items/items'
import { setConditions } from './conditions'
import { conditionName, endsOnLongRest } from '../rules/conditionList'
import { longRestHeals, oneRest, rule } from '../rules/rules'
import { restSpecies, speciesTraits } from './species'
import { sheetOrBlank, sheetToEdit } from './sheetData'
import { changed } from '../data/edit'
import { hitDiceOf, maxHpOf } from './sheet'

/**
 * What a rest gave back, in a few words for the note after it: "Long rest: HP 12 → 38 · 3 spell slots · Rage ·
 * 2 Hit Dice · Exhaustion 1 → 0". `before` is the stored sheet as it was.
 */
export function restSummary(pc: Entry, before: CharacterSheet | undefined, kind: 'short' | 'long'): string {
  const now = sheetOrBlank(pc), was = (before ?? {}) as Partial<CharacterSheet>
  const out: string[] = []
  const max = maxHpOf(pc, now)
  const hpWas = was.hp ?? max, hpNow = now.hp ?? max
  if (hpWas != null && hpNow != null && hpWas !== hpNow) out.push(`HP ${hpWas} → ${hpNow}`)
  const usedSlots = (b?: Spellbook) => (b?.slots ?? []).reduce((n, x) => n + (x.used || 0), 0) + (b?.pact?.used ?? 0)
  const slots = usedSlots(was.spellbook) - usedSlots(now.spellbook)
  if (slots > 0) out.push(`${slots} spell slot${slots === 1 ? '' : 's'}`)
  // a Warlock's Mystic Arcanum: said by level ("Mystic Arcanum 6th")
  const arcana = (was.spellbook?.arcanaUsed ?? []).filter(l => !now.spellbook?.arcanaUsed?.includes(l)).sort((a, b) => a - b)
  if (arcana.length) out.push(`Mystic Arcanum ${arcana.map(l => ORD[l]).join(', ')}`)
  const usedWas = was.species?.used ?? {}, usedNow = now.species?.used ?? {}
  const traits = speciesTraits(pc, now)
  const back = Object.keys(usedWas).filter(k => (usedNow[k] ?? 0) < usedWas[k]).map(k => traits.find(a => a.key === k)?.trait.name ?? k)
  if (back.length) out.push([...new Set(back)].join(', '))
  const dice = (m?: Record<string, number>) => Object.values(m ?? {}).reduce((n, x) => n + x, 0)
  const hd = dice(was.hitDiceSpent) - dice(now.hitDiceSpent)
  if (hd > 0) out.push(`${hd} Hit ${hd === 1 ? 'Die' : 'Dice'}`)
  const exWas = was.conditions?.includes('Exhaustion') ? was.exhaustion ?? 1 : 0, exNow = now.conditions?.includes('Exhaustion') ? now.exhaustion ?? 1 : 0
  if (exWas !== exNow) out.push(`Exhaustion ${exWas} → ${exNow}`)
  const ended = (was.conditions ?? []).filter(x => x !== 'Exhaustion' && !now.conditions?.includes(x)).map(x => conditionName(x, pc))
  if (ended.length) out.push(`no longer ${ended.join(', ')}`)
  const name = oneRest(pc) ? 'Rest' : kind === 'long' ? 'Long rest' : 'Short rest'
  return out.length ? `${name}: ${out.join(' · ')}` : `${name}: nothing came back`
}

/** A short rest: what recharges on one comes back (features, pact slots, item spells). Hit Dice are the player's to
 * spend and roll; they count them down on the sheet. */
export function shortRest(pc: Entry): RegainRoll[] {
  const s = sheetToEdit(pc)
  restSlots(s.spellbook, 'short')
  const rolls = restItems(s, 'short')
  restSpecies(s, pc, 'short')
  changed(pc)
  return rolls
}

/**
 * A character's long rest: full HP (or, with the Ruleset's slow natural healing, none: Hit Dice are spent instead, and
 * a character at 0 wakes with 1), no temporary HP, every spell slot back, active spells and death saves ended, the
 * conditions a long rest ends gone (Ruleset → Conditions; Unconscious and Concentrating as standard), one level of exhaustion off, and Hit Dice back (all of them, or half the level with at least one, as the ruleset says).
 */
export function longRest(pc: Entry): RegainRoll[] {
  const s = sheetToEdit(pc)
  const max = maxHpOf(pc, s)
  s.hp = longRestHeals(pc) ? max : Math.max(1, s.hp ?? max ?? 1)
  delete s.tempHp
  restSlots(s.spellbook, 'long')
  const rolls = restItems(s, 'long')
  restSpecies(s, pc, 'long')
  delete s.activeSpells
  // the conditions a long rest ends go (concentration with its condition); death saves end too (back up with full HP)
  const ends = (id: string) => id !== 'Exhaustion' && endsOnLongRest(id, pc)
  if (s.conditions?.some(ends) || (s.concentrating && ends('Concentrating'))) setConditions(pc, s, (s.conditions ?? []).filter(x => !ends(x)))
  delete s.deathSaves
  // a long rest takes one level of exhaustion away
  if (s.conditions?.includes('Exhaustion')) {
    const lv = (s.exhaustion ?? 1) - 1
    setConditions(pc, s, lv > 0 ? s.conditions : s.conditions.filter(x => x !== 'Exhaustion'), lv > 0 ? lv : 0)
  }
  // Hit Dice back: all of them (2024) or half the character's level (2014), as the ruleset says
  let back = rule('hitDiceLongRest', pc) === 'half' ? Math.max(1, Math.floor(totalLevel(pc) / 2)) : Infinity
  const m = { ...(s.hitDiceSpent ?? {}) }
  for (const p of hitDiceOf(pc, s)) {
    const n = Math.min(back, p.spent)
    if (n) { m[p.die] = p.spent - n; back -= n }
    if (!m[p.die]) delete m[p.die]
  }
  if (Object.keys(m).length) s.hitDiceSpent = m; else delete s.hitDiceSpent
  // Heroic Inspiration after each long rest (Resourceful)
  if (gearTotals(pc, s).restInspiration && rule('inspiration', pc) !== 'off') s.inspiration = true
  changed(pc)
  return rolls
}
