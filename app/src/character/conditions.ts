// A character's conditions (their sheet's `conditions`, shared with the combat tracker) and what they do: a short rule
// for each, the numbers they change where the sheet has them (exhaustion as the ruleset says, advantage and
// disadvantage on saves and skills, speed 0), and hints for the rest (attack rolls, attacks against them).
import type { CharacterSheet, DeathSaveState, Entry } from '../model/types'
import type { GearTotals } from './effects'
import { rule, type RulesFor } from '../rules/rules'
import { get, state } from '../data/store'
import { changed } from '../data/edit'
import { sheetToEdit } from './sheetData'
import { speciesTraits } from './species'
import { watch } from 'vue'
import { ABILITY_KEYS, SKILLS, concentrationDc } from '../model/dnd'
import { conditionDef, isIncapacitating } from '../rules/conditionList'

/** What the 2014 exhaustion levels do, from level 1 up. */
const EXHAUSTION_2014 = ['Disadvantage on ability checks', 'Speed halved', 'Disadvantage on attack rolls and saving throws', 'Hit point maximum halved', 'Speed 0', 'Death']

/** What a character's exhaustion level does, in words, under the active ruleset. */
export function exhaustionText(level: number, who?: RulesFor): string {
  if (!level) return ''
  if (rule('exhaustion', who) === '2014') return EXHAUSTION_2014.slice(0, level).join('; ')
  return level >= 6 ? 'Death' : `−${2 * level} to D20 tests (attack rolls, ability checks, saves), −${5 * level} ft speed`
}

/**
 * Adds what the sheet's conditions do to the totals (effects.ts): exhaustion's penalties, disadvantage on checks and
 * saves, speed 0 or halved, and the attack rolls' advantage or disadvantage (shown with the attacks).
 */
export function applyConditions(s: CharacterSheet, t: GearTotals) {
  const list = s.conditions ?? []
  for (const c of list) {
    const r = conditionDef(c, s)
    if (!r) continue
    if (r.checks === 'dis') for (const { name: sk } of SKILLS) (t.skillAdv[sk] ??= []).push({ mode: 'dis', from: c })
    if (r.saves) for (const a of r.saves.abilities) (t.saveAdv[a] ??= []).push({ mode: r.saves.mode, from: c })
    if (r.speed0) t.speedZero ??= c
    if (r.attack) (t.attackMode ??= []).push({ mode: r.attack, from: c })
  }
  const level = list.includes('Exhaustion') ? Math.max(1, Math.min(6, s.exhaustion ?? 1)) : 0
  if (!level) return
  const from = `Exhaustion ${level}`
  if (rule('exhaustion', s) === '2014') {
    if (level >= 1) for (const { name: sk } of SKILLS) (t.skillAdv[sk] ??= []).push({ mode: 'dis', from })
    if (level >= 2) t.speedHalf ??= from
    if (level >= 3) { for (const a of ABILITY_KEYS) (t.saveAdv[a] ??= []).push({ mode: 'dis', from }); (t.attackMode ??= []).push({ mode: 'dis', from }) }
    if (level >= 4) t.maxHpHalf = from
    if (level >= 5) t.speedZero ??= from
    return
  }
  const p = { label: from, n: -2 * level }
  for (const { name: sk } of SKILLS) (t.skill[sk] ??= []).push(p)
  t.saves.push(p); t.attackAll.push(p); t.spellAttack.push(p); t.initiative.push(p)
  t.speed.push({ label: from, n: -5 * level })
}

// ---- one list with the combat tracker ----
/** Set a character's conditions (and exhaustion level); their combatants in the tracker get the same. */
export function setConditions(pc: Entry, s: CharacterSheet, list: string[], exhaustion?: number) {
  // incapacitated: features that end then are switched off (Rage)
  if (list.some(x => isIncapacitating(x, pc)) && s.species?.on?.length) {
    const ends = new Set(speciesTraits(pc, s).filter(a => a.trait.endsIncapacitated).map(a => a.key))
    s.species.on = s.species.on.filter(k => !ends.has(k))
    if (!s.species.on.length) delete s.species.on
  }
  s.conditions = list.length ? [...list] : undefined
  if (!s.conditions) delete s.conditions
  if (!list.includes('Concentrating')) dropConcentration(s)
  if (exhaustion != null) { if (list.includes('Exhaustion')) s.exhaustion = exhaustion; else delete s.exhaustion }
  for (const c of state.db?.tracker?.combatants ?? []) if (c.entry === pc.id && c.conditions.join() !== list.join()) c.conditions = [...list]
}
/** The tracker changed a character's conditions (a chip, 0 HP, the end of a fight): their sheet gets the same, as setting
 * them on the sheet does it (features that end when incapacitated end, concentration too). Started once by the app. */
export function startConditionSync() {
  watch(() => (state.db?.tracker?.combatants ?? []).filter(c => c.entry && c.isPlayer).map(c => `${c.entry}:${c.conditions.join(',')}`).join('|'), () => {
    for (const c of state.db?.tracker?.combatants ?? []) {
      if (!c.entry || !c.isPlayer) continue
      const pc = get(c.entry)
      if (!pc || (pc.fields.sheet?.conditions ?? []).join() === c.conditions.join() || state.readOnly) continue
      const s = sheetToEdit(pc)
      setConditions(pc, s, [...c.conditions])
      if (!s.conditions?.length) delete s.conditions
      changed(pc)
    }
  })
}

// ---- concentration ----
/** The concentration spell ends: it's no longer switched on either. */
function dropConcentration(s: CharacterSheet) {
  const id = s.concentrating
  if (!id) return
  delete s.concentrating
  if (s.activeSpells?.includes(id)) { s.activeSpells = s.activeSpells.filter(x => x !== id); if (!s.activeSpells.length) delete s.activeSpells }
}
/** Start concentrating on a spell: the one before it ends, and the character has the Concentrating condition. */
export function startConcentration(pc: Entry, s: CharacterSheet, id: string) {
  if (s.concentrating && s.concentrating !== id) dropConcentration(s)
  const list = s.conditions ?? []
  if (!list.includes('Concentrating')) setConditions(pc, s, [...list, 'Concentrating'])
  s.concentrating = id
}
/** Stop concentrating (the spell ends). */
export function endConcentration(pc: Entry, s: CharacterSheet) {
  setConditions(pc, s, (s.conditions ?? []).filter(x => x !== 'Concentrating'))
  dropConcentration(s)
}

// ---- hit points: what dropping to 0 and coming back do ----
/** Death saves as they stand after a change: a third success makes the character Stable, with the boxes empty again. */
export const settleDeathSaves = (d: DeathSaveState): DeathSaveState => (d.ok >= 3 && d.fail < 3 ? { ok: 0, fail: 0, stable: true } : d)
/** Nothing to keep: no boxes ticked and not stable. */
export const noDeathSaves = (d: DeathSaveState | undefined) => !d || (!d.ok && !d.fail && !d.stable)
/** Damage at 0 HP: a failed death save (two from a critical hit), and no longer stable. */
export const deathSaveFromDamage = (d: DeathSaveState | undefined, by = 1): DeathSaveState => ({ ok: d?.ok ?? 0, fail: Math.min(3, (d?.fail ?? 0) + by) })
/** Massive damage: what's left after dropping to 0 HP is at least the maximum: by the rules, the character dies.
 * The words for the note that says so (the GM decides), or nothing. */
export function massiveDamage(name: string, hpBefore: number, damage: number, max: number | undefined): string {
  const left = damage - Math.max(0, hpBefore)
  return max && left > 0 && left >= max ? `Massive damage: ${left} left over at 0 HP is at least ${name}'s maximum of ${max}. By the rules, ${name} dies.` : ''
}
/** The CON save DC to keep concentrating after `damage`, capped at 30 unless the rules (2014) don't cap it. */
export const concentrationSaveDc = (damage: number, who?: RulesFor) => concentrationDc(damage, rule('concentrationCap', who) === '2014' ? Infinity : 30)
/** Dead: three failed death saves. */
export const isDead = (d: DeathSaveState | undefined) => (d?.fail ?? 0) >= 3

/**
 * After a character's HP changed on their sheet: dropping to 0 knocks them unconscious and ends concentration;
 * damage while at 0 is a failed death save; back above 0 they wake up and the death saves end.
 */
export function hpChanged(pc: Entry, s: CharacterSheet, before: number, after: number, damaged: boolean) {
  let list = s.conditions ?? []
  if (after <= 0 && before > 0) {
    if (s.concentrating || list.includes('Concentrating')) { dropConcentration(s); list = list.filter(x => x !== 'Concentrating') }
    if (!list.includes('Unconscious')) list = [...list, 'Unconscious']
    // the dying timer (Shadowdark): dying, for the rounds the player rolls (counted on the tracker)
    if (rule('death', s) === 'timer' && !list.includes('Dying')) list = [...list, 'Dying']
    setConditions(pc, s, list)
  } else if (after <= 0 && damaged) {
    if (rule('death', s) !== 'timer') s.deathSaves = deathSaveFromDamage(s.deathSaves)
  } else if (after > 0) {
    delete s.deathSaves
    if (before <= 0 && list.some(x => x === 'Unconscious' || x === 'Dying')) setConditions(pc, s, list.filter(x => x !== 'Unconscious' && x !== 'Dying'))
  }
}
