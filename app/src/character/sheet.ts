// A player character's sheet: the numbers worked out from what's stored on the PC entry (sheetData.ts) with the 5e
// rules: modifiers, proficiency bonus, saves, skills, armor class, attacks and spellcasting; and what's done with it
// (the current character, the Workbench, equipping and dragging inventory lines, rests).
import { computed } from 'vue'
import { classesOf, totalLevel } from '../model/classes'
import type { CharacterSheet, Entry, Id, InventoryLine, Proficiencies, Spellbook, SpellRoll } from '../model/types'
import { MARTIAL_WEAPONS, SIMPLE_WEAPONS } from '../model/schema'
import { db, get, listOptions, state, touch } from '../data/store'
import { advOf, gearTotals, scoreWith, sum, type Part } from './effects'
import { dexCap, isWearable, isWeaponOrArmor, itemFor, needsAttunement } from '../items/items'
import { isShield, slotsFor } from '../items/gearSlots'
import { overflowOf } from '../items/gear'
import { unmet } from './requirements'
import { conLevels, levelCap, profFor, rule, type RulesFor } from '../rules/rules'
import { castsByCheck, hitDicePools, lineCasting } from './classRules'
import { speciesExpertise, speciesGrants, speciesSkills, speciesSpeed, speciesSpeeds, speciesSpells, toolKindOf, type HaveNow } from './species'
import { blankProfs, emptyBook, onSheetEdit, sheetOf, sheetOrBlank, sheetToEdit } from './sheetData'
import { SKILLS, mod, signed, type Ability } from '../model/dnd'

/**
 * A character's Hit Dice by die: their classes' (hitDicePools), plus what their features and gear add (Hemomancy:
 * the Constitution modifier), counted to the biggest die.
 */
export function hitDiceOf(pc: Entry, s: CharacterSheet): { die: string; total: number; spent: number }[] {
  const pools = hitDicePools(pc, s)
  const extra = gearTotals(pc, s).hitDice.reduce((t, x) => t + x.n + (x.ability ? Math.max(1, mod(score(pc, s, x.ability))) : 0), 0)
  if (extra > 0 && pools.length) {
    const p = pools[0]
    p.total += extra
    p.spent = Math.min(p.total, s.hitDiceSpent?.[p.die] ?? 0)
  }
  return pools
}

// ---------- proficiencies ----------

/**
 * A sheet's proficiencies for reading, with empty lists for anything never filled in, plus what the character's
 * species grants (not with `typedOnly`, for editing the typed ones).
 */
export function profsOf(pc: Entry | undefined, s?: CharacterSheet, typedOnly = false): Proficiencies {
  const p: Proficiencies = { ...blankProfs(), ...s?.proficiencies }
  if (typedOnly) return p
  const LIST = { armor: 'armor', weapon: 'weapons', tool: 'tools', language: 'languages' } as const
  for (const g of speciesGrants(pc, s)) {
    if (g.kind === 'skill') continue
    const k = LIST[g.kind]
    if (!p[k].includes(g.id)) p[k] = [...p[k], g.id]
  }
  return p
}
/** Proficiency in a skill: 0, 1 (proficient: typed, or from the species or a feature) or 2 (expertise: typed, or picked in a feature). */
export const skillLevel = (pc: Entry | undefined, s: CharacterSheet, name: string): number =>
  speciesExpertise(pc, s).has(name) ? 2 : Math.max(s.skills[name] ?? 0, speciesSkills(pc, s).has(name) ? 1 : 0)

/** The category of a standard weapon ("Light Crossbow" → Simple), if it is one. */
export function categoryOf(weapon: string): 'Simple' | 'Martial' | undefined {
  if (SIMPLE_WEAPONS.includes(weapon)) return 'Simple'
  if (MARTIAL_WEAPONS.includes(weapon)) return 'Martial'
  return undefined
}

/**
 * Whether a character is proficient with an item: a weapon by its category or its base weapon, armor by its type or
 * by the armor itself (or the plain armor it's made from),
 * a Tool item by being that tool. Undefined when the item needs no proficiency or doesn't say which it needs.
 */
export function proficientWith(pc: Entry | undefined, s: CharacterSheet | undefined, e: Entry): boolean | undefined {
  const p = profsOf(pc, s)
  if (e.fields.kind === 'Weapon') {
    const base = e.fields.baseWeapon
    const cat = e.fields.weaponCategory ?? (base ? categoryOf(base) : undefined)
    if (!cat) return base && p.weapons.includes(base) ? true : undefined
    return p.weapons.includes(cat) || (!!base && p.weapons.includes(base))
  }
  if (e.fields.kind === 'Armor') {
    // training in this armor itself, or in the plain armor it's made from (Shadowdark's thief: only leather and mithral)
    const base = e.fields.baseArmor as string | undefined
    if (p.armor.includes(e.id) || (base && p.armor.includes(base))) return true
    const t = e.fields.armorType
    return !t ? undefined : p.armor.includes(t)
  }
  if (e.fields.kind === 'Tool' || e.fields.kind === 'Instrument') {
    if (p.tools.includes(e.id)) return true
    // one particular item of a kind ("Elmar's Lyre", of Type Lyre): proficiency in the kind covers it
    const kind = toolKindOf(e)
    if (kind && kind.id !== e.id && (p.tools.includes(kind.id) || p.tools.some(t => (get(t)?.name ?? t).trim().toLowerCase() === kind.name.trim().toLowerCase()))) return true
    return e.fields.kind === 'Tool' ? false : undefined
  }
  return undefined
}

// ---------- the current character ----------

/** The character the Spellbook, the Workbench and the Character menu are about. */
export const currentPc = computed(() => { const e = get(state.db?.meta.currentCharacter); return e?.type === 'pc' ? e : undefined })
export function setCurrent(id: Id | undefined) {
  const m = db().meta
  if (id) m.currentCharacter = id; else delete m.currentCharacter
  touch()
}

/**
 * The spellbook in use: the given character's, else the current character's, else the world's. One that doesn't exist
 * yet is made in place, so changes to it stay; only to read (`edit` false), or in a world that can't be changed, an
 * empty one comes back and nothing is written.
 */
export function activeSpellbook(of?: Entry, edit = true): Spellbook {
  const pc = of ?? currentPc.value
  const make = edit && !state.readOnly
  if (pc) {
    const s = pc.fields.sheet
    if (s?.spellbook) return s.spellbook
    return make ? (sheetToEdit(pc).spellbook = emptyBook()) : emptyBook()
  }
  const d = db()
  return d.spellbook ?? (make ? (d.spellbook = emptyBook()) : emptyBook())
}

export const levelOf = (pc: Entry) => totalLevel(pc)

/** An ability score with the active gear (set by a belt, raised by a tome…). */
export const score = (pc: Entry | undefined, s: CharacterSheet, a: Ability) => scoreWith(s, a, gearTotals(pc, s))
export const saveBonus = (pc: Entry | undefined, s: CharacterSheet, a: Ability, prof: number) => {
  const t = gearTotals(pc, s)
  return mod(scoreWith(s, a, t)) + (s.saves.includes(a) ? prof : 0) + sum(t.saves) + sum(t.save[a])
}
export const skillBonus = (pc: Entry | undefined, s: CharacterSheet, name: string, prof: number) => {
  const sk = SKILLS.find(x => x.name === name)!
  const t = gearTotals(pc, s), level = skillLevel(pc, s, name)
  // without proficiency, half the bonus (rounded down) with Jack of All Trades
  return mod(scoreWith(s, sk.ability, t)) + (level ? level * prof : t.halfProf ? Math.floor(prof / 2) : 0) + sum(t.skill[name])
}
/** Initiative: DEX (with gear), the sheet's own bonus and any gear. */
export const initiative = (pc: Entry | undefined, s: CharacterSheet) => { const t = gearTotals(pc, s); return mod(scoreWith(s, 'dex', t)) + (s.initBonus ?? 0) + sum(t.initiative) }
/** The CON modifier now, with gear and features: what max HP follows. */
export const conModOf = (pc: Entry | undefined, s: CharacterSheet) => mod(scoreWith(s, 'con', gearTotals(pc, s)))
/** What a change of CON since max HP was set adds (or takes): the modifier's difference × the character's level. */
export function conHpPart(pc: Entry | undefined, s: CharacterSheet): Part | undefined {
  if (s.maxHp == null || s.hpCon == null) return undefined
  const d = conModOf(pc, s) - s.hpCon
  if (!d) return undefined
  const level = conLevels(pc ? Math.max(1, totalLevel(pc)) : 1, pc)
  return { label: `${d > 0 ? "higher" : "lower"} CON since it was set (${signed(d)} × ${level === 1 ? 'level 1' : `level ${level}`})`, n: d * level }
}
/** Maximum HP without gear: the one set, following CON. */
export const baseMaxHp = (pc: Entry | undefined, s: CharacterSheet) => (s.maxHp == null ? undefined : s.maxHp + (conHpPart(pc, s)?.n ?? 0))
/** Maximum HP with gear (a Belt of Dwarvenkind-style +n); undefined while none is set. */
export const maxHpOf = (pc: Entry | undefined, s: CharacterSheet) => {
  const base = baseMaxHp(pc, s)
  if (base == null) return undefined
  const t = gearTotals(pc, s), n = base + sum(t.maxHp)
  return t.maxHpHalf ? Math.floor(n / 2) : n // 2014 exhaustion, level 4
}
/** Set max HP (typed, or the average): it's made with the CON there is now. */
export function setMaxHp(pc: Entry | undefined, s: CharacterSheet, n: number | undefined) {
  s.maxHp = n
  if (n == null) delete s.hpCon; else s.hpCon = conModOf(pc, s)
}
// Before a sheet changes, note the CON its max HP was made with, so a change of CON from now on is followed.
onSheetEdit((pc, s) => { if (s.maxHp != null && s.hpCon == null) s.hpCon = conModOf(pc, s) })
/** A speed with what changes Speed: gear and features (+10 ft), exhaustion, encumbrance, and conditions that halve it or
 *  stop the character. Every speed changes alike (walking, swimming, flying…). */
function changedSpeed(base: number, t: ReturnType<typeof gearTotals>): number {
  if (t.speedZero) return 0
  const n = Math.max(0, base + sum(t.speed))
  return t.speedHalf ? Math.floor(n / 2) : n
}
/** The species' other speeds, in words: "swim 30 ft, fly 30 ft (hover)", changed like the walking speed. */
export function otherSpeeds(pc: Entry | undefined, s: CharacterSheet): string {
  const sp = speciesSpeeds(pc), t = gearTotals(pc, s)
  // a feat's speed equal to the walking one (Athlete's climb), where the species gives less
  const walk = baseSpeed(pc, s) ?? 30
  const given: Partial<Record<string, number>> = {}
  for (const x of t.speedTypes) given[x.type] = walk
  return (['swim', 'fly', 'climb', 'burrow'] as const).filter(k => sp[k] || given[k])
    .map(k => `${k} ${changedSpeed(Math.max(sp[k] ?? 0, given[k] ?? 0), t)} ft${k === 'fly' && sp.hover ? ' (hover)' : ''}`).join(', ')
}
/** The walking speed before gear, in feet: typed on the sheet, else the species', else nothing (30 is assumed). */
export function baseSpeed(pc: Entry | undefined, s: CharacterSheet): number | undefined {
  return s.speed ?? (speciesSpeed(pc) || undefined)
}
/** Speed with gear, in words ("30 ft"): the base speed plus any bonus, stopped or halved by conditions. */
export function speedOf(pc: Entry | undefined, s: CharacterSheet): string | undefined {
  const t = gearTotals(pc, s), add = sum(t.speed), base = baseSpeed(pc, s)
  // a condition (Grappled, Restrained…) or exhaustion stops the character, or halves their speed
  if (!t.speedZero && !add && !t.speedHalf) return base != null ? `${base} ft` : undefined
  return `${changedSpeed(base ?? 30, t)} ft`
}
/** Why the speed isn't the species' own: "Chain Mail (needs STR 13) −10 ft", "Encumbered −10 ft" (the creator's summary
 * says it beside the number). */
export function speedWhy(pc: Entry | undefined, s: CharacterSheet): string[] {
  const t = gearTotals(pc, s)
  const out = t.speed.filter(x => x.n).map(x => `${x.label} ${x.n > 0 ? '+' : '−'}${Math.abs(x.n)} ft`)
  if (t.speedHalf) out.push('halved')
  if (t.speedZero) out.push('a condition stops them')
  return out
}
/** What a character has now, for a choice's options (species.ts choiceOffer). */
export function haveNow(pc: Entry | undefined, s: CharacterSheet): HaveNow {
  const p = profsOf(pc, s)
  // the spells they have, for a "one they have" spell choice: the spellbook's and what features give
  const spells = [...(s.spellbook?.known ?? []), ...(pc ? speciesSpells(pc, s).map(x => x.spell.spell) : [])]
  return { skills: SKILLS.filter(x => skillLevel(pc, s, x.name) > 0).map(x => x.name), weapons: p.weapons, languages: p.languages, classes: pc ? classesOf(pc).map(l => l.class) : [], spells, who: s }
}
/**
 * What features add to a spell's damage rolls (Agonizing Blast to Eldritch Blast, Elemental Affinity to fire spells)
 * and to its healing at a slot level (Disciple of Life: 2 + the spell's level, for spells of level 1 and up): for
 * `rollText`'s `add`.
 */
export function spellDamageAdd(pc: Entry | undefined, s: CharacterSheet | undefined, e: Entry): ((r: SpellRoll, slot: number) => number) | undefined {
  if (!s) return undefined
  const t = gearTotals(pc, s)
  if (!t.spellDamage.length && !t.spellHealing.length) return undefined
  return (r, slot) => r.kind === 'healing' ? (slot > 0 ? t.spellHealing.reduce((n, x) => n + x.n + (x.slotLevel ? slot : 0), 0) : 0) : r.kind !== 'damage' ? 0 : t.spellDamage
    .filter(x => (!x.spell || x.spell === e.id) && (!x.type || x.type.toLowerCase() === (r.type ?? '').toLowerCase()))
    .reduce((n, x) => n + x.n + (x.ability ? mod(scoreWith(s, x.ability, t)) : 0), 0)
}
/** A passive score: 10 + the skill, +5 with advantage on its checks, −5 with disadvantage. */
export function passiveOf(pc: Entry | undefined, s: CharacterSheet, skill: string, prof: number) {
  const m = advOf(gearTotals(pc, s).skillAdv[skill]).mode
  return 10 + skillBonus(pc, s, skill, prof) + (m === 'adv' ? 5 : m === 'dis' ? -5 : 0)
}
export const passivePerception = (pc: Entry | undefined, s: CharacterSheet, prof: number) => passiveOf(pc, s, 'Perception', prof)

/** A character at a glance, for the GM's party overview: AC, max HP, the passives, spell save DC, languages. No
 * passives without skills, and no save DC for a caster by checks (Shadowdark). */
export function partyLine(pc: Entry) {
  const s = sheetOrBlank(pc), prof = profFor(levelOf(pc), pc)
  const skills = rule('skills', pc) !== 'none'
  const langs = profsOf(pc, s).languages, names = listOptions('language')
  return {
    ac: armorClass(pc, s).ac,
    maxHp: maxHpOf(pc, s),
    perception: skills ? passiveOf(pc, s, 'Perception', prof) : undefined,
    insight: skills ? passiveOf(pc, s, 'Insight', prof) : undefined,
    investigation: skills ? passiveOf(pc, s, 'Investigation', prof) : undefined,
    spellDc: castsByChecks(pc) ? undefined : spellStats(pc)?.dc,
    languages: langs.map(id => names.find(o => o.id === id)?.label ?? id),
  }
}

/** The ability a character casts with: picked on the sheet, else the one their class uses. */
export function castingAbility(pc: Entry, s: CharacterSheet): Ability | undefined {
  if (s.spellAbility) return s.spellAbility
  // The highest level class that casts.
  const lines = [...classesOf(pc)].sort((a, b) => (Number(b.level) || 0) - (Number(a.level) || 0))
  for (const l of lines) {
    // the class's, or its subclass's for a class that casts through it (Eldritch Knight, Arcane Trickster: INT)
    const a = lineCasting(l).casting
    if (a) return a
  }
  return undefined
}

/** Every class of a character that casts does so by checks (Shadowdark): a spellcasting check instead of a save DC
 * and spell attack. A multiclass with one class casting the usual way keeps its save DC. */
export function castsByChecks(pc: Entry): boolean {
  const casters = classesOf(pc).filter(l => lineCasting(l).caster !== 'none')
  return casters.length > 0 && casters.every(l => castsByCheck(l.class))
}

/** A caster's spell attack (by checks: the spellcasting check's bonus) and save DC, with their casting ability's
 * modifier: with the ability their class casts with, or `ability` (a trait's spell); undefined without one. Scores
 * not filled in count as 10, as everywhere on the sheet. The one place these are worked out. */
export function spellStats(pc: Entry, ability?: Ability): { attack: number; dc: number; ability: Ability; mod: number } | undefined {
  const s = sheetOrBlank(pc)
  const a = ability ?? castingAbility(pc, s)
  if (!a) return undefined
  const t = gearTotals(pc, s)
  const p = profFor(levelOf(pc), pc), m = mod(scoreWith(s, a, t))
  return { attack: p + m + sum(t.spellAttack), dc: 8 + p + m + sum(t.spellDC), ability: a, mod: m }
}

/**
 * Keeping a focus spell after taking damage, for a character whose casting classes all cast by checks (Shadowdark): a
 * spellcasting check against the spell's DC, 10 + its tier (`dc` unknown without the spell), with the check's bonus.
 * Undefined for any other caster: a Constitution save then.
 */
export function focusCheck(pc: Entry): { dc?: number; bonus?: number } | undefined {
  if (!castsByChecks(pc)) return undefined
  const spell = get(sheetOf(pc)?.concentrating)
  const tier = spell?.type === 'spell' ? (spell.fields.level === 'Cantrip' ? 0 : Number(spell.fields.level) || undefined) : undefined
  return { dc: tier != null ? 10 + tier : undefined, bonus: spellStats(pc)?.attack }
}
/** A focus check in words: "spellcasting check DC 12", or against the spell's DC when it isn't known. */
export const focusCheckText = (f: { dc?: number }) => (f.dc != null ? `spellcasting check DC ${f.dc}` : "spellcasting check against the spell's DC (10 + its tier)")

// ---------- what the inventory adds up to ----------

// (with the name the character gave their copy: "Grandfather's Blade" on the Attacks card)
// with gear slots, what finds no free slot (a third weapon, a shield beside a greatsword) is worn but doesn't count
export const equipped = (s: CharacterSheet) => {
  const over = overflowOf(s)
  return s.inventory.filter((l, i) => l.equipped && !over.has(i))
    .map(l => { const e = itemFor(get(l.item), s); return e && l.label ? { ...e, name: l.label } : e }).filter((e): e is Entry => !!e)
}

/**
 * Armor class from what's worn: body armor (its AC plus Dex as its armor type allows) and shields (what they add), plus the AC effects of the
 * active gear (a +1 shield, a Ring of Protection). Without body armor it's 10 + DEX. A number typed on the sheet wins.
 */
/** What being untrained with a weapon or armor does, in words: 5e's, or plainly "not trained" where there's no
 * proficiency bonus (Shadowdark). */
export function untrainedText(kind: 'weapon' | 'armor', who?: RulesFor, names?: string[]): string {
  if (rule('proficiency', who) === 'off') return `Not trained ${kind === 'weapon' ? 'with' : 'in'} ${names?.length ? names.join(', ') : `this ${kind}`}`
  return `Not proficient${names?.length ? ` with ${names.join(', ')}` : ''}: ${kind === 'weapon' ? 'no proficiency bonus to hit' : 'disadvantage on STR and DEX rolls, no spellcasting'}`
}
export function armorClass(pc: Entry | undefined, s: CharacterSheet): { ac: number; from: string; untrained: string[] } {
  // Armor worn without its proficiency (disadvantage on STR and DEX rolls, no spellcasting).
  const untrained = equipped(s).filter(e => e.fields.kind === 'Armor' && proficientWith(pc, s, e) === false).map(e => e.name)
  if (s.acOverride != null) return { ac: s.acOverride, from: 'typed on the sheet', untrained }
  const t = gearTotals(pc, s)
  const m = (a: Ability) => mod(scoreWith(s, a, t))
  const dex = m('dex')
  let base = 10 + dex, from = 'unarmored', extra = 0, armored = false, shield = false
  const parts: string[] = []
  // a shield without training adds nothing (2024 ruleset), not even its magic
  const shieldOff = new Set<string>()
  for (const e of equipped(s)) {
    const n = e.fields.armorClass
    if (e.fields.kind !== 'Armor') continue
    // a shield is one however its AC is given (a number, or an AC effect like the world's Roundshield)
    if (isShield(e.fields)) {
      shield = true
      if (proficientWith(pc, s, e) === false && rule('untrainedShield', s) !== '2014') { shieldOff.add(get(e.id)?.name ?? e.name); parts.push(`${e.name}: no AC without shield training`); continue }
      if (typeof n === 'number') { extra += n; parts.push(`+${n} ${e.name}`) }
      continue
    }
    if (typeof n !== 'number') continue
    let cap = dexCap(e)
    // Medium Armor Master: a higher cap in medium armor with DEX 16+
    if (cap === 2 && t.mediumArmorDex && scoreWith(s, 'dex', t) >= 16 && t.mediumArmorDex.n > cap) { cap = t.mediumArmorDex.n; parts.push(`Dex up to +${cap} (${t.mediumArmorDex.from})`) }
    base = n + (cap === undefined ? 0 : cap === null ? dex : Math.min(dex, cap))
    from = `${base} ${e.name}`
    armored = true
  }
  // Without armor, the best AC formula a feature or spell gives (Unarmored Defense, Mage Armor, natural armor).
  if (!armored) {
    for (const f of t.acBase) {
      if (f.noShield && shield) continue
      const v = f.n + f.abilities.reduce((n, a) => n + m(a), 0)
      if (v > base) { base = v; from = `${v} ${f.label} (${[f.n, ...f.abilities.map(a => a.toUpperCase())].join(' + ')})` }
    }
  }
  if (from === 'unarmored') from = `${base} unarmored (10 + DEX)`
  // (an AC bonus for one armor only, a talent's, while that armor or shield is worn)
  const worn = new Set(equipped(s).flatMap(e => [e.id, ...(e.fields.baseArmor ? [String(e.fields.baseArmor)] : [])]))
  for (const p of t.ac) {
    if (p.armors && !p.armors.some(id => worn.has(id))) continue
    if (p.when === 'armored' && !armored) continue
    if (p.when === 'unarmored' && (armored || shield)) continue
    if (shieldOff.has(p.label)) continue
    extra += p.n; parts.push(`${signed(p.n)} ${p.label}`)
  }
  if (s.acBonus) parts.push(`${signed(s.acBonus)} typed bonus`)
  let ac = base + extra + (s.acBonus ?? 0)
  // A lowest AC (Barkskin) when the rest comes to less.
  for (const p of t.acMin) if (p.n > ac) { ac = p.n; parts.push(`at least ${p.n} from ${p.label}`) }
  return { ac, from: [from, ...parts].join(' · '), untrained }
}

/** The XP a character needs for the next level by its preset (none: milestones, or the highest level): the 5e table's
 * total, or the level × 10 of a count that starts over (Shadowdark). */
export function xpForNext(pc: Entry): number | undefined {
  const how = rule('experience', pc), lv = levelOf(pc)
  // at the highest level there's no next one
  if (lv >= levelCap(pc)) return undefined
  if (how === 'level10') return lv * 10
  return how === 'xp' ? XP_AT[lv] : undefined
}
/** Whether a character's preset counts XP at all. */
export const countsXp = (pc: Entry) => ['xp', 'level10'].includes(rule('experience', pc))
/** The XP that reaches each next level (index: the level now); 2024 rules. */
export const XP_AT = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000]

/** What the initiative tracker takes from a PC: AC, HP and the DEX for initiative. */
export function trackerStats(pc: Entry) {
  const s = sheetOf(pc)
  if (!s) return undefined
  return { ac: armorClass(pc, s).ac, hp: s.hp ?? maxHpOf(pc, s), maxHp: maxHpOf(pc, s), initMod: initiative(pc, s) }
}

// ---------- inventory: what can be done with a line, and dragging lines around ----------

/** Weapons, armor, spellcasting focuses (held) and whatever is worn in a gear slot (gloves, a cloak) can be equipped,
 * and anything else used for its effects, spells or charges (a ring, a horn) unless it needs attunement (it's attuned
 * instead). */
export const canEquip = (l: InventoryLine, who?: RulesFor) => {
  const e = get(l.item)
  return !!e && isWearable(e) && (isWeaponOrArmor(e) || e.fields.kind === 'Spellcasting focus' || slotsFor(itemFor(e, who)?.fields).length > 0 || !needsAttunement(e, who))
}
/** Attunement: only items marked "Requires attunement" (and anything already attuned, so it can be taken off); none
 * where the character's preset has no attunement. */
export const canAttune = (l: InventoryLine, who?: RulesFor) => !!l.attuned || needsAttunement(get(l.item), who)

/**
 * Why a character can't equip (or attune, for an item that needs attunement) an inventory line's item now, from
 * the item's requirements; undefined when they can, or when it's the other toggle (which isn't checked).
 */
export function blockedFor(pc: Entry, l: InventoryLine, key: 'equipped' | 'attuned'): string | undefined {
  const e = get(l.item), s = sheetOf(pc)
  if (!e || !s) return undefined
  if (key !== (needsAttunement(e, pc) ? 'attuned' : 'equipped')) return undefined
  const why = unmet(pc, s, e, a => score(pc, s, a as Ability), !!castingAbility(pc, s))
  return why.length ? `${e.name} ${why.join(', ')}` : undefined
}

