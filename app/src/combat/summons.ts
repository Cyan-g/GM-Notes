// Spells that call creatures (a spell's `summons`: Summon Fiend's three spirits, Find Familiar's animals, Animate Dead's
// Skeleton and Zombie). Casting one adds the creature to the caster's Companions, and to the fight when the caster is
// in it, acting right after them. A summon's stat block is worked out at the slot's level ("AC 12 + the spell's level",
// the caster's spell attack and save DC); it goes again when its spell ends (concentration) or it drops to 0 HP.
import { watch } from 'vue'
import type { Combatant, Companion, Entry, Feature, Id, Statblock, Summoned } from '../model/types'
import { byType, get, state, touch } from '../data/store'
import { dexMod, newCombatantId, statsOf } from './encounter'
import type { RulesFor } from '../rules/rules'
import { editSheet, sheetOf } from '../character/sheetData'
import { fightPreset, sortByInitiative, tracker } from './tracker'
import { noteUndo } from '../app/undoNote'
import { fromPlayer, isShared } from '../sync/sync'

/** A character whose summons this device keeps: not one shared by the GM (read-only here), nor a player's own at the
 * GM's (their device keeps it; the GM may change only its HP, conditions and inventory). */
const mine = (pc: Entry) => !isShared(pc) && !fromPlayer(pc)

/** The creatures a spell can call, as world entries. */
export const summonsOf = (spell?: Entry) => ((spell?.fields.summons as Id[] | undefined) ?? []).map(id => get(id)).filter((e): e is Entry => !!e)
/** How many it calls at a slot level: the spell's count at its own level and more per level above (Animate Dead: 1, +2);
 * none when it calls a single creature. */
export function summonCount(spell: Entry, level: number): number | undefined {
  const n = Number(spell.fields.summonCount)
  if (!n) return undefined
  return n + Math.max(0, level - Number(spell.fields.level || 0)) * (Number(spell.fields.summonCountUp) || 0)
}

const LEVEL = String.raw`(?:the|this) spell['’]s level`
/** A summon's text at its level, with the caster's numbers: "half this spell's level (round down)" → 3, "1d12 + 3 + the
 * spell's level" → "1d12 + 9", "Bonus equals your spell attack modifier" → "+6", "DC equals your spell save DC" → "DC 14". */
export function summonText(text: string, s: Pick<Summoned, 'level' | 'attack' | 'dc'>): string {
  const L = s.level
  let t = text
    .replace(new RegExp(String.raw`a number of (\w+ )?attacks equal to half ${LEVEL} \(round down\)`, 'g'), (_, what = '') => `${Math.floor(L / 2)} ${what}attack${Math.floor(L / 2) === 1 ? '' : 's'}`)
    .replace(new RegExp(String.raw`half ${LEVEL} \(round down\)`, 'g'), String(Math.floor(L / 2)))
    .replace(new RegExp(String.raw`(?<![d\d])(\d+) (?:\+|plus) ${LEVEL}`, 'g'), (_, n) => String(Number(n) + L))
    .replace(new RegExp(String.raw`(\d+d\d+) (?:\+|plus) ${LEVEL}`, 'g'), (_, d) => `${d} + ${L}`)
    .replace(new RegExp(LEVEL, 'g'), String(L))
  if (s.attack != null) t = t.replace(/Bonus equals your spell attack modifier/g, `${s.attack >= 0 ? '+' : ''}${s.attack}`)
  if (s.dc != null) t = t.replace(/DC equals your spell save DC/g, `DC ${s.dc}`)
  return t
}

/** A creature's stat block under a preset (the caster's, the fight's) as summoned: AC and HP at the slot's level, its
 * text filled in. Without a summon, as it is. */
export function summonStats(e: Entry | undefined, s?: Pick<Summoned, 'level' | 'attack' | 'dc'>, who?: RulesFor): Statblock | undefined {
  const sb = statsOf(e, who)
  if (!sb || !s) return sb
  const up = sb.spellLevel ? Math.max(0, s.level - sb.spellLevel.base) : 0
  const feats = (l?: Feature[]) => l?.map(f => ({ ...f, name: summonText(f.name, s), text: summonText(f.text, s) }))
  return {
    ...sb,
    ac: sb.ac != null ? sb.ac + up * (sb.spellLevel?.ac ?? 0) : sb.ac,
    hp: sb.hp != null ? sb.hp + up * (sb.spellLevel?.hp ?? 0) : sb.hp,
    acNote: sb.acNote && summonText(sb.acNote, s),
    traits: feats(sb.traits), actions: feats(sb.actions), bonusActions: feats(sb.bonusActions), reactions: feats(sb.reactions),
  }
}
/** A combatant's stat block under the fight's rules: a summon's at its level. */
export const combatantStats = (c?: Combatant | null) => summonStats(get(c?.entry), c?.summon, fightPreset())

/** What a cast calls: a creature, and how many. */
export interface SummonPick { creature: Id; n: number }

/**
 * Cast a summoning spell: its creatures join the caster's Companions (numbered when there are several of one), and the
 * fight too when the caster is in it, with the caster's initiative, right after them (a familiar rolls its own). What an
 * earlier casting called goes (the sweep below takes it out of the fight too).
 */
export function summon(pc: Entry, spell: Entry, level: number, picks: SummonPick[], caster: { attack?: number; dc?: number } = {}) {
  const base: Summoned = { spell: spell.id, level, attack: caster.attack, dc: caster.dc, ...(spell.fields.summonOwnTurn ? { ownTurn: true } : {}) }
  const added: Companion[] = []
  // casting it again replaces what it called before (a new steed, the familiar's new form, the spirit of the new casting);
  // a spell that calls a number of them (Animate Dead) adds to them
  const replace = !Number(spell.fields.summonCount)
  editSheet(pc, s => {
    const l = (s.companions ?? []).filter(c => !(replace && c.summon?.spell === spell.id))
    for (const p of picks) {
      const e = get(p.creature)
      for (let i = 0; i < p.n; i++) {
        const c: Companion = { key: Math.random().toString(36).slice(2, 10), creature: p.creature, summon: { ...base } }
        if (p.n > 1 && e) c.name = `${e.name} ${i + 1}`
        l.push(c); added.push(c)
      }
    }
    s.companions = l
  })
  const t = tracker(), me = t.combatants.find(c => c.entry === pc.id && c.isPlayer)
  if (me) {
    for (const c of added) {
      const sb = summonStats(get(c.creature), c.summon, fightPreset())
      t.combatants.push({ id: newCombatantId(), name: c.name || get(c.creature)?.name || 'Summon', entry: c.creature, isPlayer: false, side: 'party', init: c.summon!.ownTurn ? null : me.init,
        initMod: dexMod(sb), hp: sb?.hp, maxHp: sb?.hp, ac: sb?.ac, conditions: [], summon: { ...c.summon!, pc: pc.id, key: c.key } })
    }
    sortByInitiative()
  }
  touch()
  const names = [...new Set(added.map(c => get(c.creature)?.name ?? 'A creature'))].join(', ')
  return `${spell.name}: ${added.length > 1 ? `${added.length} creatures` : names} joined ${pc.name}'s companions${me ? ' and the fight' : ''}`
}

// ---- going again: when its spell ends or it drops to 0 HP ----

/** Why a summon goes, if it does: its concentration spell isn't the one the caster concentrates on, or it's at 0 HP. */
function goneWhy(pc: Entry, c: Companion): string | undefined {
  const s = c.summon
  if (!s || s.kept) return undefined
  const spell = get(s.spell)
  if (spell?.fields.concentration && sheetOf(pc)?.concentrating !== s.spell) return `${spell.name} ended`
  if (c.hp === 0) return 'it dropped to 0 HP'
  return undefined
}

const hasCompanion = (pc: Id, key: string) => { const e = get(pc); return !!e && !!sheetOf(e)?.companions?.some(x => x.key === key) }

/** Remove summons whose spell ended or that dropped to 0 HP, from the Companions and the fight, with an undo that keeps them. */
function sweep() {
  if (state.readOnly || !state.db) return
  const t = state.db.tracker
  // a summon down in the fight is down on the sheet too
  for (const f of t?.combatants ?? []) {
    if (!f.summon || f.summon.kept || f.hp !== 0) continue
    const pc = get(f.summon.pc), c = pc && sheetOf(pc)?.companions?.find(x => x.key === f.summon!.key)
    if (pc && c && c.hp !== 0 && mine(pc)) editSheet(pc, s => { const x = s.companions?.find(y => y.key === f.summon!.key); if (x) x.hp = 0 })
  }
  const gone: { pc: Entry; c: Companion; why: string }[] = []
  for (const pc of byType.value.get('pc') ?? []) {
    if (!mine(pc)) continue
    for (const c of sheetOf(pc)?.companions ?? []) { const why = goneWhy(pc, c); if (why) gone.push({ pc, c, why }) }
  }
  const keys = new Set(gone.map(g => g.c.key))
  // (one kept on purpose still goes once its companion is gone: replaced by a new casting, unlinked)
  const fighters = (t?.combatants ?? []).filter(f => f.summon && (keys.has(f.summon.key) || !hasCompanion(f.summon.pc, f.summon.key)))
  if (!gone.length && !fighters.length) return
  const turnId = t?.combatants[t.turn]?.id
  for (const g of gone) editSheet(g.pc, s => { s.companions = s.companions?.filter(x => x.key !== g.c.key); if (!s.companions?.length) delete s.companions })
  if (t && fighters.length) {
    t.combatants = t.combatants.filter(f => !fighters.includes(f))
    // the turn stays with whoever had it (the next one when it was a summon's)
    const i = turnId ? t.combatants.findIndex(f => f.id === turnId) : -1
    if (t.turn >= 0) t.turn = i >= 0 ? i : Math.min(t.turn, t.combatants.length - 1)
    touch()
  }
  if (!gone.length) return
  const first = gone[0], name = first.c.name || get(first.c.creature)?.name || 'A summon'
  // Undo keeps them: back on the sheet and in the fight, marked kept so they don't go again
  noteUndo(`${gone.length > 1 ? `${gone.length} summons` : name} went: ${first.why}.`, () => {
    for (const g of gone) editSheet(g.pc, s => { (s.companions ??= []).push({ ...g.c, summon: { ...g.c.summon!, kept: true } }) })
    if (t && fighters.length) { t.combatants.push(...fighters.map(f => ({ ...f, hp: f.hp || 1, summon: { ...f.summon!, kept: true } }))); sortByInitiative() }
    touch()
  })
}

/** Watch the characters' summons and the fight (App.vue starts it once). */
export function watchSummons() {
  const sig = () => {
    const parts: string[] = []
    for (const pc of byType.value.get('pc') ?? []) {
      const s = sheetOf(pc)
      for (const c of s?.companions ?? []) if (c.summon) parts.push(`${pc.id}:${c.key}:${s?.concentrating ?? ''}:${c.hp ?? ''}`)
    }
    for (const f of state.db?.tracker?.combatants ?? []) if (f.summon) parts.push(`f:${f.id}:${f.hp ?? ''}`)
    return parts.join('|')
  }
  watch(sig, sweep, { immediate: true })
}
