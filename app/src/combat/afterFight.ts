// What a party member carries out of a fight, the same whether the tracker is cleared or a new encounter is loaded:
// the conditions that outlast it, and someone still down keeps dying until the table settles it.
import type { Combatant } from '../model/types'

/** Conditions that outlast any fight: exhaustion (a long rest takes it away), death, and concentration (the spell runs
 * on its own clock, not the fight's). */
const LASTING = ['Exhaustion', 'Dead', 'Concentrating']
/** Kept too by someone down (or dead): the Dying chip, unconscious at 0 HP, stable. */
const WHILE_DOWN = ['Dying', 'Unconscious', 'Stable']

/** Dead, or at 0 HP (`hp`: their current HP). */
export const stillDown = (c: Combatant, hp: number | undefined) => c.conditions.includes('Dead') || (hp != null && hp <= 0)

/**
 * A party member as they leave a fight (`hp`: their current HP, from the sheet for a linked character): no initiative,
 * only the lasting conditions, no pending concentration saves; someone down keeps the Dying chip's rounds and their
 * death saves. Their HP is the caller's business (clearing refills it, loading an encounter keeps it).
 */
export function outlastFight(c: Combatant, hp: number | undefined): Combatant {
  const down = stillDown(c, hp)
  const keep = new Set([...LASTING, ...(down ? WHILE_DOWN : [])])
  const rounds = down && c.rounds?.Dying != null ? { Dying: c.rounds.Dying } : undefined
  return { ...c, init: null, conditions: c.conditions.filter(x => keep.has(x)), rounds, concChecks: undefined, deathSaves: down ? c.deathSaves : undefined }
}
