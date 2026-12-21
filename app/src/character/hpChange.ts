// The arithmetic of a hit point change, one rule for the combat tracker, the character sheet and companions: damage
// takes temporary HP first and stops at 0, healing and setting stop at the maximum, temporary HP don't stack. What the
// change does beyond the numbers (conditions at 0 HP, death saves, asking before healing the dead) stays with the caller.

/** Damage, healing, setting the HP, or temporary HP (the HP box's "-7", "+5", "=20", "t5"). */
export type HpOp = '-' | '+' | '=' | 't'
export interface HpNumbers { hp?: number; maxHp?: number; tempHp?: number }
export interface HpChange {
  hp?: number
  tempHp?: number
  /** The damage left after temporary HP took their share (0 for anything but damage). */
  damage: number
  /** Damage to someone still standing (or whose maximum isn't known): a concentrating creature makes a save. */
  concentrationSave: boolean
}

/** A change of `n` to a creature's hit points. Without a current HP, it's at its maximum. */
export function changeHp({ hp, maxHp, tempHp }: HpNumbers, op: HpOp, n: number): HpChange {
  const now = hp ?? maxHp ?? 0
  const cap = (x: number) => (maxHp != null ? Math.min(maxHp, x) : x)
  if (op === 't') return { hp, tempHp: Math.max(tempHp ?? 0, n) || undefined, damage: 0, concentrationSave: false }
  if (op === '=') return { hp: cap(n), tempHp, damage: 0, concentrationSave: false }
  if (op === '+') return { hp: cap(Math.max(0, now) + n), tempHp, damage: 0, concentrationSave: false }
  const soak = Math.min(tempHp ?? 0, n), damage = n - soak
  const after = Math.max(0, now - damage)
  return { hp: after, tempHp: (tempHp ?? 0) - soak || undefined, damage, concentrationSave: n > 0 && (after > 0 || !maxHp) }
}
