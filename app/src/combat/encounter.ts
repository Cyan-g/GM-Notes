// Encounter maths: XP by challenge rating, and turning encounter lines into tracker combatants.
import type { Combatant, EncounterLine, Entry, Id, Statblock, Summoned } from '../model/types'
import { presetFor, type RulesFor } from '../rules/rules'
import { get, listOptions } from '../data/store'
import { trackerStats } from '../character/sheet'
import { sheetOf } from '../character/sheetData'
import { mod } from '../model/dnd'
import { entryNamed } from '../entries/lookup'

const XP: Record<string, number> = {
  '0': 10, '1/8': 25, '1/4': 50, '1/2': 100, '1': 200, '2': 450, '3': 700, '4': 1100, '5': 1800, '6': 2300, '7': 2900,
  '8': 3900, '9': 5000, '10': 5900, '11': 7200, '12': 8400, '13': 10000, '14': 11500, '15': 13000, '16': 15000,
  '17': 18000, '18': 20000, '19': 22000, '20': 25000, '21': 33000, '22': 41000, '23': 50000, '24': 62000, '25': 75000,
  '26': 90000, '27': 105000, '28': 120000, '29': 135000, '30': 155000,
}
export const xpFor = (cr?: string) => (cr ? XP[cr.trim()] : undefined)
/** An NPC's or creature's stat blocks, by rule preset id. */
export const statBlocks = (e?: Entry): Record<string, Statblock> => (e?.fields.stats ?? {}) as Record<string, Statblock>
/** An NPC's or creature's stat block under a preset (whose rules: the active preset's by default); none when it has no
 * block for that preset, whatever it has for others. */
export function statsOf(e?: Entry, who?: RulesFor): Statblock | undefined {
  const b = statBlocks(e)[presetFor(who).id]
  return b && Object.keys(b).length ? b : undefined
}
/** A block's type as the world's creature type list has it ("humanoid (goblinoid)" → "Humanoid"). */
export function creatureTypeOf(e?: Entry, who?: RulesFor): string | undefined {
  const t = (statsOf(e, who)?.creatureType ?? '').replace(/\s*\(.*\)\s*$/, '').trim()
  if (!t) return undefined
  const o = listOptions('creature.creatureType').find(x => x.id.toLowerCase() === t.toLowerCase() || x.label.toLowerCase() === t.toLowerCase())
  return o?.label ?? t[0].toUpperCase() + t.slice(1)
}
/** A block's Dexterity modifier: the one written (Shadowdark), else the score's. */
export const dexMod = (sb?: Statblock) => sb?.mods?.dex ?? mod(sb?.abilities?.dex)
/** A creature that never checks morale under a preset (Shadowdark's undead, constructs: "Immune to morale checks"):
 * its block there says so, by the switch or a trait. */
export function moraleImmune(e: Entry | undefined, who?: RulesFor): boolean {
  const b = statsOf(e, who)
  return !!b && (!!b.noMorale || (b.traits ?? []).some(t => /immune to morale/i.test(`${t.name} ${t.text}`)))
}
export interface FightNumbers { hp?: number; ac?: number; initMod: number; cr?: string }
/** What a fight needs of a creature under a preset: its block's numbers there; a summon's AC and HP at the level it was
 * cast (its block's `spellLevel`: so much more per level above the spell's own). The one place these are worked out. */
export function fightNumbers(e: Entry | undefined, who?: RulesFor, summon?: Pick<Summoned, 'level'>): FightNumbers {
  const sb = statsOf(e, who)
  const up = summon && sb?.spellLevel ? Math.max(0, summon.level - sb.spellLevel.base) : 0
  const plus = (n: number | undefined, per = 0) => (n != null ? n + up * per : n)
  return { hp: plus(sb?.hp, sb?.spellLevel?.hp), ac: plus(sb?.ac, sb?.spellLevel?.ac), initMod: dexMod(sb), cr: sb?.cr }
}
let seq = 0
export const newCombatantId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`

/** A creature joining a fight with its numbers (fightNumbers), at full HP, not yet rolled. */
export const creatureCombatant = (name: string, entry: Id | undefined, n: FightNumbers, more: Partial<Combatant> = {}): Combatant =>
  ({ id: newCombatantId(), name, entry, isPlayer: false, init: null, initMod: n.initMod, hp: n.hp, maxHp: n.hp, ac: n.ac, conditions: [], ...more })

/** The creature a line typed by name stands for: the world's creature with exactly that name (a "Mummy" line). */
export const creatureByName = (l: EncounterLine) => (!l.creature && l.name ? entryNamed('creature', l.name) : undefined)

export function lineInfo(l: EncounterLine, who?: RulesFor) {
  const e = get(l.creature) ?? creatureByName(l)
  // the numbers under the fight's preset (a short stat block's under Shadowdark)
  const n = fightNumbers(e, who)
  return {
    name: e?.name ?? l.name ?? '?',
    entry: e,
    hp: l.hp ?? n.hp,
    ac: l.ac ?? n.ac,
    initMod: l.init ?? n.initMod,
    cr: n.cr,
    xp: xpFor(n.cr),
  }
}

/** One combatant per creature: "Mummy 1", "Mummy 2", … */
export function combatantsFrom(lines: EncounterLine[], who?: RulesFor): Combatant[] {
  const out: Combatant[] = []
  for (const l of lines) {
    const info = lineInfo(l, who)
    for (let i = 1; i <= Math.max(1, l.count); i++) {
      out.push(creatureCombatant(l.count > 1 ? `${info.name} ${i}` : info.name, info.entry?.id, info))
    }
  }
  return out
}

// ---- difficulty (2024): the XP budget per character, by level ----
const BUDGET: [number, number, number][] = [
  [50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100], [600, 1000, 1400], [750, 1300, 1700],
  [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100], [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400],
  [2900, 4900, 6200], [3300, 5400, 7800], [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000],
]
/**
 * How hard an encounter's XP is for a party (2024): the party's Low, Moderate and High budgets (each character's by
 * level, added up) and where the XP falls.
 */
export function difficulty(xp: number, levels: number[]): { label: string; low: number; moderate: number; high: number } | undefined {
  if (!levels.length) return undefined
  const sum = (k: 0 | 1 | 2) => levels.reduce((n, l) => n + BUDGET[Math.min(20, Math.max(1, l)) - 1][k], 0)
  const low = sum(0), moderate = sum(1), high = sum(2)
  const label = xp <= low ? (xp < low / 2 ? 'Trivial' : 'Low') : xp <= moderate ? 'Moderate' : xp <= high ? 'High' : 'Beyond High'
  return { label, low, moderate, high }
}

export function playerCombatant(pc: Entry): Combatant {
  // From the character sheet (a character without one starts with nothing filled in).
  const t = trackerStats(pc)
  return { id: newCombatantId(), name: pc.name, entry: pc.id, isPlayer: true, init: null, initMod: t?.initMod ?? 0, hp: t?.hp, maxHp: t?.maxHp, ac: t?.ac, conditions: [...(sheetOf(pc)?.conditions ?? [])] }
}
