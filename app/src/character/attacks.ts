// A character's attacks with their equipped weapons and unarmed strike (to hit, damage, extra damage, mastery), as
// the Attacks card shows them. Split out of sheet.ts.
import type { CharacterSheet, Entry, GearEffect, Id } from '../model/types'
import { MASTERY_OF } from '../model/schema'
import { optionsIn } from '../model/lists'
import { state } from '../data/store'
import { breakdown, gearTotals, scoreWith, sum, type Part } from './effects'
import { countsAsArmor, isRangedWeapon } from '../items/items'
import { isShield } from '../items/gearSlots'
import { slotsOn } from '../items/gear'
import { rule } from '../rules/rules'
import { speciesSize, speciesTraits } from './species'
import { mod, signed, dieSize } from '../model/dnd'
import { categoryOf, equipped, proficientWith } from './sheet'

export interface Attack { id: Id; name: string; toHit: number; damage: string; /** Extra damage (Sneak Attack), a line each. */ extras?: string[]; type?: string; note?: string; untrained?: boolean
  /** What gear adds to hit and to damage, for the tooltip. */
  gear?: string
  /** The weapon's mastery, when the character masters it, with its rule. */
  mastery?: { name: string; rule?: string }
  /** How it's made: an off-hand attack, the unarmed strike's feature. */
  tag?: string
  /** No item to open (the unarmed strike). */
  noItem?: boolean }

/**
 * One attack per equipped weapon: finesse weapons use the better of STR and DEX, ranged ones DEX.
 * The proficiency bonus is only added if the character is proficient with the weapon (or it doesn't say).
 */
export function attacks(pc: Entry | undefined, s: CharacterSheet, prof: number): Attack[] {
  const t = gearTotals(pc, s)
  const str = mod(scoreWith(s, 'str', t)), dex = mod(scoreWith(s, 'dex', t))
  // the base weapons the character masters (Weapon Mastery picks)
  // (none where the preset has no weapon mastery)
  const mastered = new Set(rule('weaponMastery', pc) === 'off' ? [] : speciesTraits(pc, s).filter(a => a.active && a.trait.choice?.kind === 'mastery').flatMap(a => a.picks))
  const masteryOf = (e: Entry) => String(e.fields.mastery ?? MASTERY_OF[String(e.fields.baseWeapon ?? '')] ?? '')
  const ruleOf = (m: string) => optionsIn(state.db?.meta, 'weaponMastery').find(o => o.id === m)?.note
  const propsOf = (e: Entry) => ((e.fields.properties) ?? []).map(p => p.toLowerCase())
  const isRanged = (e: Entry) => propsOf(e).includes('ammunition') || isRangedWeapon(e)
  const plus = (n: number) => (n ? ' ' + signed(n, '−', ' ') : '')
  const weapons = equipped(s).filter(e => e.fields.kind === 'Weapon')
  const meleeOneHand = (e: Entry) => !isRanged(e) && !propsOf(e).includes('two-handed')
  /**
   * Whether a bonus limited to melee, ranged, finesse-or-ranged or Heavy weapons counts for this attack; "one melee
   * weapon in one hand" (Dueling) only while it's the only weapon; "when thrown" never counts here (a line of its own).
   */
  const fits = (when: GearEffect['when'], ranged: boolean, finesse: boolean, e?: Entry) => !when
    || (when === 'melee' && !ranged) || (when === 'ranged' && ranged) || (when === 'finesseOrRanged' && (finesse || ranged))
    || (when === 'heavy' && !!e && propsOf(e).includes('heavy'))
    || (when === 'oneHanded' && !!e && meleeOneHand(e) && weapons.length === 1)
  const nick = weapons.some(x => mastered.has(String(x.fields.baseWeapon)) && masteryOf(x) === 'Nick')
  const shieldOn = equipped(s).some(e => isShield(e.fields))
  // Martial Arts: Monk weapons (Simple melee, Martial melee with Light) use STR or DEX and the Martial Arts die when
  // it's bigger, while no armor or shield is worn and every weapon held is one
  const isMonkWeapon = (e: Entry) => {
    const cat = e.fields.weaponCategory ?? categoryOf(String(e.fields.baseWeapon ?? e.name))
    return !isRanged(e) && (cat === 'Simple' || (cat === 'Martial' && propsOf(e).includes('light')))
  }
  const ma = t.unarmed?.monkWeapons && /d/.test(t.unarmed.dice) && !equipped(s).some(countsAsArmor) && weapons.every(isMonkWeapon) ? t.unarmed : undefined
  function line(e: Entry, offhand = false): Attack {
    const props = propsOf(e), ranged = isRanged(e), finesse = props.includes('finesse')
    const monk = !!ma && isMonkWeapon(e)
    const m = finesse || monk ? Math.max(str, dex) : ranged ? dex : str
    // (a bonus for one weapon type only, Weapon Mastery's, with that type)
    const forWeapon = (p: Part) => !p.weapons || p.weapons.includes(String(e.fields.baseWeapon ?? ''))
    const hitParts = [...(t.attackOf[e.id] ?? []), ...t.attackAll].filter(p => fits(p.when, ranged, finesse, e) && forWeapon(p))
    const allDmg = [...(t.damageOf[e.id] ?? []), ...t.damageAll].filter(forWeapon)
    const dmgParts = allDmg.filter(p => fits(p.when, ranged, finesse, e))
    // a Monk weapon's own die, or the Martial Arts die when that's bigger ("1d6/1d8" for a versatile one, each)
    const ownDice = String(e.fields.damage ?? '').trim()
    const dice = monk ? ownDice.split('/').map(d => (dieSize(ma!.dice) > dieSize(d) ? ma!.dice : d.trim())).join('/') : ownDice
    // The off-hand attack adds no ability modifier (unless it's negative), unless a feature says so (Two-Weapon Fighting).
    const ability = offhand && !t.offhandMod ? Math.min(m, 0) : m
    const dmg = ability + sum(dmgParts)
    const hands = props.includes('versatile') ? [' one-handed', ' two-handed'] : []
    // a versatile weapon held in two hands isn't "in one hand" (Dueling)
    const twoHandDmg = dmg - sum(dmgParts.filter(p => p.when === 'oneHanded'))
    // the off-hand weapon is held in one hand, and so is any weapon with a shield on: a versatile one's one-handed damage only
    let dieList = dice.split('/').slice(0, offhand || shieldOn ? 1 : undefined)
    // with gear slots, a versatile weapon deals the damage of how it's held: in two hands (gear.ts) or one
    const held = slotsOn(s) && dieList.length > 1 ? (s.inventory.some(l => l.item === e.id && l.equipped && l.twoHands) ? 1 : 0) : -1
    if (held >= 0) dieList = [dieList[held]]
    const damage = !dice ? '—' : held >= 0
      ? `${dieList[0].trim()}${plus(held ? twoHandDmg : dmg)}${hands[held]}`
      : dieList.map((d, i) => `${d.trim()}${plus(i === 1 ? twoHandDmg : dmg)}${dieList.length > 1 ? hands[i] ?? '' : ''}`).join(' / ')
    // a bonus only when thrown (Thrown Weapon Fighting): a line of its own
    const thrown = props.includes('thrown') ? allDmg.filter(p => p.when === 'thrown') : []
    const untrained = proficientWith(pc, s, e) === false
    const untrainedFor = proficientWith(pc, s, e) !== true
    // Typed extra damage: "+ 2 necrotic", "+ 1d6 radiant", "+ 3d6 (once per turn)"; the proficient-only kind needs the proficiency.
    const extras = [...(t.extraOf[e.id] ?? []), ...t.extraAll].filter(x => (!x.proficient || !untrainedFor) && fits(x.when, ranged, finesse, e))
    // each on a line of its own under the damage: "+ 3d6 · Sneak Attack (once per turn)"
    // a Small or Tiny creature has disadvantage with Heavy weapons
    const small = props.includes('heavy') && /^(small|tiny)$/i.test(String(s.size ?? speciesSize(pc) ?? ''))
    const extraLines = [
      ...(small ? [`Disadvantage: a Heavy weapon in ${String(s.size ?? speciesSize(pc)).toLowerCase()} hands`] : []),
      ...thrown.map(p => `${signed(p.n)} when thrown · ${p.label}`),
      ...extras.map(x => `+ ${x.dice}${x.type ? ' ' + x.type.toLowerCase() : ''}${x.from ? ` · ${x.from}` : ''}${x.note ? ` (${x.note})` : ''}`),
    ]
    const gear = [breakdown('To hit', hitParts), breakdown('Damage', dmgParts)].filter(Boolean).join('\n') || undefined
    const ms = masteryOf(e)
    const mastery = ms && mastered.has(String(e.fields.baseWeapon ?? '')) ? { name: ms, rule: ruleOf(ms) } : undefined
    return {
      id: e.id, name: e.name, toHit: m + (untrained ? 0 : prof) + sum(hitParts), damage, ...(extraLines.length ? { extras: extraLines } : {}), type: (e.fields.damageType)?.join('/'), note: e.fields.range,
      untrained, gear, ...(mastery ? { mastery } : {}), ...(monk && !offhand ? { tag: ma!.from } : {}), ...(offhand ? { tag: nick ? 'off-hand (Nick)' : 'off-hand, bonus action' } : {}),
    }
  }
  // the same weapon twice (two daggers) is one line; the second one is the off-hand attack below
  const out = weapons.filter((e, i) => weapons.findIndex(x => x.id === e.id && x.name === e.name) === i).map(e => line(e))
  // two Light melee weapons: the second one's extra attack, off-hand; with Dual Wielder, any other one-handed melee weapon
  const light = weapons.filter(e => propsOf(e).includes('light') && !isRanged(e))
  const other = t.offhandAny && light.length ? weapons.find(e => e !== light[0] && meleeOneHand(e)) : undefined
  // two of the same Light weapon (two handaxes on one line) are two weapons
  const pair = light.length === 1 && s.inventory.some(l => l.item === light[0].id && l.equipped && l.qty >= 2)
  if (light.length >= 2) out.push(line(light[1], true))
  else if (pair) out.push(line(light[0], true))
  else if (other) out.push(line(other, true))
  // Polearm Master: the butt end (d4 bludgeoning) of a Quarterstaff, Spear or Heavy Reach weapon, as a bonus action
  if (t.poleStrike) {
    const pole = weapons.find(e => /quarterstaff|spear/i.test(`${e.fields.baseWeapon ?? ''} ${e.name}`) || (propsOf(e).includes('heavy') && propsOf(e).includes('reach')))
    if (pole) out.push({ ...line({ ...pole, fields: { ...pole.fields, damage: '1d4', properties: (pole.fields.properties ?? []).filter(p => !/versatile|thrown|heavy/i.test(p)) } }), type: 'Bludgeoning', tag: `bonus action · ${t.poleStrike}` })
  }
  // the unarmed strike, always there (grapple and shove too): 1 + STR bludgeoning, or a feature's die with STR or DEX
  const u = t.unarmed, um = u?.dex ? Math.max(str, dex) : str
  const uHit = t.attackAll.filter(p => !p.weapons && fits(p.when, false, !!u?.dex)), uDmg = t.damageAll.filter(p => !p.weapons && fits(p.when, false, !!u?.dex))
  // a bigger die with no weapon or shield in hand (Unarmed Fighting)
  const empty = !weapons.length && !equipped(s).some(e => isShield(e.fields))
  const uDice = empty && u?.emptyDice ? u.emptyDice : u?.dice && /d/.test(u.dice) ? u.dice : undefined
  const uFlat = (uDice ? 0 : Number(u?.dice) || 1) + um + sum(uDmg)
  out.push({
    id: '__unarmed', name: 'Unarmed strike', toHit: um + prof + sum(uHit), damage: uDice ? `${uDice}${plus(um + sum(uDmg))}` : String(Math.max(0, uFlat)), type: 'Bludgeoning',
    noItem: true, ...(u ? { tag: u.from } : {}), gear: [breakdown('To hit', uHit), breakdown('Damage', uDmg)].filter(Boolean).join('\n') || undefined,
  })
  return out
}
