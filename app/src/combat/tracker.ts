// The initiative tracker's state is saved with the world, so a fight survives closing the app.
import type { Combatant, Companion, DeathSaveState, Entry, Id, LightSource, Tracker } from '../model/types'
import { byType, db, get, touch } from '../data/store'
import { combatantsFrom, creatureCombatant, encounterPreset, fightNumbers, moraleImmune, partyPreset, playerCombatant, encounterTagPreset } from './encounter'
import { signed } from '../model/dnd'
import { armorClass, focusCheck, initiative, levelOf, maxHpOf, saveBonus } from '../character/sheet'
import { concentrationAdv, deathSaveAdv, gearTotals } from '../character/effects'
import { sheetOf, sheetToEdit } from '../character/sheetData'
import { changed } from '../data/edit'
import { fromPlayer, isShared } from '../sync/sync'
import { presets, profFor, rule, type RulePreset, type RulesFor } from '../rules/rules'
import { noteUndo } from '../app/undoNote'
import { membersOf } from '../world/sessions'
import { concentrationSaveDc, deathSaveFromDamage, hpChanged, isDead, massiveDamage, noDeathSaves, settleDeathSaves } from '../character/conditions'
import { changeHp } from '../character/hpChange'
import { outlastFight, stillDown } from './afterFight'
import { conditionIdsFor, conditionName } from '../rules/conditionList'
import type { MenuNode } from '../app/menu'

export function tracker(): Tracker {
  const d = db()
  if (!d.tracker) d.tracker = { round: 0, turn: -1, combatants: [] }
  return d.tracker
}

const d20 = () => 1 + Math.floor(Math.random() * 20)

// ---- a combatant's numbers: a player character's come from their sheet ----

/** The character whose sheet a combatant's numbers come from. */
const sheetPc = (c: Combatant) => (c.isPlayer && c.entry ? get(c.entry) : undefined)
/** A character whose summons this device keeps: not one shared by the GM (read-only here), nor a player's own at the
 * GM's (their device keeps it; the GM may change only its HP, conditions and inventory). */
export const keepsSummons = (pc: Entry) => !isShared(pc) && !fromPlayer(pc)
/** The companion a summon in the fight is, on a sheet kept here: its HP are the companion's (the Companions tab), one
 * value for both, as a character's are their sheet's. */
function summonCompanion(c: Combatant): { pc: Entry; companion: Companion } | undefined {
  const pc = c.summon ? get(c.summon.pc) : undefined
  const companion = pc && keepsSummons(pc) ? sheetOf(pc)?.companions?.find(x => x.key === c.summon!.key) : undefined
  return pc && companion ? { pc, companion } : undefined
}
/** A party member's advantage on Concentration saves (War Caster) and death saves (Durable), and their CON save, from
 * their sheet. */
export function saveRollNotes(c: Combatant): { conc?: string; death?: string; conSave?: string } {
  const pc = sheetPc(c), s = pc && sheetOf(pc)
  if (!s) return {}
  const t = gearTotals(pc, s)
  return { conc: concentrationAdv(t), death: deathSaveAdv(t), conSave: signed(saveBonus(pc, s, 'con', profFor(levelOf(pc), pc))) }
}

/** Keeping a focus spell after damage by a spellcasting check (Shadowdark), not a CON save: a party member whose classes
 * cast by checks (with the spell's DC and their bonus, from the sheet), or a monster in a fight with short stat blocks. */
export function focusCheckOf(c: Combatant): { dc?: number; bonus?: number } | undefined {
  const pc = sheetPc(c)
  if (pc) return focusCheck(pc)
  return !isParty(c) && rule('statblocks', fightPreset()) === 'short' ? {} : undefined
}

export interface FighterStats {
  hp?: number; maxHp?: number; tempHp?: number; ac?: number; initMod: number
  /** AC and initiative come from the sheet; HP too once the sheet has a max HP (a summon's: its companion's, with the
   * maximum of its block in this fight). */
  acFromSheet: boolean; hpFromSheet: boolean
}
export function fighterStats(c: Combatant): FighterStats {
  const comp = summonCompanion(c)
  if (comp) return { hp: comp.companion.hp ?? c.maxHp, maxHp: c.maxHp, tempHp: comp.companion.tempHp, ac: c.ac, initMod: c.initMod, acFromSheet: false, hpFromSheet: c.maxHp != null }
  const pc = sheetPc(c)
  const s = pc && sheetOf(pc)
  if (!s) return { hp: c.hp, maxHp: c.maxHp, tempHp: c.tempHp, ac: c.ac, initMod: c.initMod, acFromSheet: false, hpFromSheet: false }
  const max = maxHpOf(pc, s)
  const linked = max != null
  // A character shared by the GM (in a player's world) is read-only: the fight keeps its own HP, starting from the
  // sheet's. A player's character at the GM's shares its HP with the player (sharedParts.ts): the sheet's.
  if (isShared(pc) && !fromPlayer(pc)) return { ac: armorClass(pc, s).ac, initMod: initiative(pc, s), acFromSheet: true, hpFromSheet: false, hp: c.hp ?? s.hp ?? max, maxHp: max ?? c.maxHp, tempHp: c.tempHp }
  return {
    ac: armorClass(pc, s).ac, initMod: initiative(pc, s), acFromSheet: true, hpFromSheet: linked,
    hp: linked ? s.hp ?? max : c.hp, maxHp: linked ? max : c.maxHp, tempHp: linked ? s.tempHp : c.tempHp,
  }
}
/**
 * Changes HP (and temporary HP). A linked character's go on their sheet, and the sheet's rule for what that does runs
 * (hpChanged: its conditions reach the tracker through setConditions). Anyone else's go on the combatant (a summon's on
 * its companion), by the same rule: dropping to 0 ends concentration and knocks a party member unconscious (dying, on the dying timer); damage while
 * down is a failed death save; back above 0, they wake and their death saves end.
 */
function setHp(c: Combatant, hp: number | undefined, temp: number | undefined, damaged: boolean) {
  const pc = sheetPc(c)
  const before = fighterStats(c)
  const wasDown = before.hp != null && before.hp <= 0
  const drops = hp != null && hp <= 0 && !wasDown && !!before.maxHp, wakes = wasDown && (hp ?? 0) > 0
  // the fight's own bookkeeping: pending concentration saves and the rounds on the chips that just ended
  if (drops) { delete c.concChecks; if (c.rounds) delete c.rounds.Concentrating }
  if (wakes && c.rounds) delete c.rounds.Dying
  if (c.rounds && !Object.keys(c.rounds).length) delete c.rounds
  if (pc && before.hpFromSheet) {
    const s = sheetToEdit(pc)
    s.hp = hp
    s.tempHp = temp || undefined
    hpChanged(pc, s, before.hp ?? before.maxHp ?? 0, hp ?? before.maxHp ?? 0, damaged)
    changed(pc)
  } else {
    if (drops) {
      c.conditions = c.conditions.filter(x => x !== 'Concentrating')
      if (isParty(c) && !c.conditions.includes('Unconscious')) c.conditions = [...c.conditions, 'Unconscious']
      // the dying timer (Shadowdark): its rounds are the player's roll, typed on the card
      if (isParty(c) && dyingTimer(c) && !c.conditions.includes('Dying')) c.conditions = [...c.conditions, 'Dying']
    }
    if (wakes) c.conditions = c.conditions.filter(x => x !== 'Unconscious' && x !== 'Dying')
    if (damaged && wasDown && isParty(c) && !dyingTimer(c)) addDeathSave(c, false)
    const comp = summonCompanion(c)
    if (comp) {
      // full HP are no number on the companion (the Companions tab's rule)
      const s = sheetToEdit(comp.pc), x = s.companions?.find(y => y.key === comp.companion.key)
      if (x) { x.hp = hp === c.maxHp ? undefined : hp; x.tempHp = temp || undefined }
      changed(comp.pc)
    } else {
      c.hp = hp
      c.tempHp = temp || undefined
    }
    if ((hp ?? 0) > 0) setDeathSaves(c, undefined)
  }
  touch()
}
const isDown = (c: Combatant) => { const s = fighterStats(c); return s.hp != null && s.hp <= 0 && !!s.maxHp }

// ---- the rules a fight goes by ----
/** The characters in a fight. */
const fightPcs = (t: Tracker) => t.combatants.filter(c => c.isPlayer).map(c => get(c.entry)).filter((e): e is Entry => e?.type === 'pc')
/** Where the fight's preset comes from: picked, the encounter's, the party's (all on one preset), or the world's default
 * (no pick, and the party plays more than one). */
export function fightSource(t: Tracker = tracker()): 'pick' | 'encounter' | 'party' | 'default' {
  if (presets.value.some(p => p.id === t.rules)) return 'pick'
  if (encounterTagPreset(get(t.encounter))) return 'encounter'
  return partyPreset(fightPcs(t)) ? 'party' : 'default'
}
/** The preset a fight goes by: the tracker's pick, else the encounter's as encounterPreset decides it, with the party
 * being who's in the fight. Creatures show and count their stat block for that preset. */
export function fightPreset(t: Tracker = tracker()): RulePreset {
  return presets.value.find(p => p.id === t.rules) ?? encounterPreset(get(t.encounter), fightPcs(t))
}
/** Whose rules a combatant's conditions, concentration and dying follow: a character's own preset, else the fight's. */
export function combatantRules(c: Combatant): RulesFor {
  const e = get(c.entry)
  return e?.type === 'pc' ? e : fightPreset()
}
/** Pick the fight's preset (none: as it follows by itself). Creatures not hurt yet take that preset's numbers (a short
 * stat block's under Shadowdark); hurt ones keep theirs. */
export function setFightRules(id: string | undefined) {
  const t = tracker()
  if (id) t.rules = id; else delete t.rules
  const p = fightPreset(t)
  for (const c of t.combatants) {
    const e = get(c.entry), st = fighterStats(c)
    if (c.isPlayer || !e || (st.hp != null && st.hp !== st.maxHp)) continue
    // a summon's at the level it was cast, as when it joined
    const n = fightNumbers(e, p, c.summon)
    if (n.hp != null) { c.hp = n.hp; c.maxHp = n.hp }
    if (n.ac != null) c.ac = n.ac
    if (c.init == null) c.initMod = n.initMod
  }
  touch()
}

// ---- light sources in real time (Shadowdark's torches) ----
const lightId = () => `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
export function addLight(name: string, minutes: number, who?: string) {
  const t = tracker()
  t.lights = [...(t.lights ?? []), { id: lightId(), name: name.trim() || 'Light', minutes, endsAt: Date.now() + minutes * 60_000, ...(who?.trim() ? { who: who.trim() } : {}) }]
  touch()
}
/** Milliseconds left of a light (at `now`). */
export const lightLeft = (l: LightSource, now = Date.now()) => Math.max(0, l.endsAt != null ? l.endsAt - now : l.leftMs ?? 0)
export function pauseLight(id: string) {
  const l = tracker().lights?.find(x => x.id === id)
  if (!l || l.endsAt == null) return
  l.leftMs = lightLeft(l); delete l.endsAt; touch()
}
export function resumeLight(id: string) {
  const l = tracker().lights?.find(x => x.id === id)
  if (!l || l.endsAt != null) return
  l.endsAt = Date.now() + (l.leftMs ?? 0); delete l.leftMs; touch()
}
export function removeLight(id: string) {
  const t = tracker()
  t.lights = (t.lights ?? []).filter(x => x.id !== id)
  if (!t.lights.length) delete t.lights
  touch()
}

export function loadEncounter(id: Id, replace = true) {
  const e = get(id)
  if (!e) return
  const t = tracker()
  t.encounter = id
  if (replace) delete t.rules
  const monsters = combatantsFrom((e.fields.creatures) ?? [], fightPreset(t))
  if (replace) {
    // The encounter's own party if it has one, else whoever is there; those already in the tracker keep their HP and
    // what outlasts a fight, as clearing it does.
    const fresh = (c: Combatant): Combatant => outlastFight(c, fighterStats(c).hp)
    const party = (e.fields.party) ?? []
    const players = party.length
      ? party.map(id => get(id)).filter((p): p is Entry => !!p).map(p => { const had = t.combatants.find(c => c.entry === p.id); return had ? fresh(had) : playerCombatant(p) })
      : t.combatants.filter(c => c.isPlayer).map(fresh)
    t.combatants = [...players, ...monsters]
    t.round = 0
    t.turn = -1
  } else t.combatants.push(...monsters)
  t.encounter = id
  touch()
}

/** The player characters of a campaign, or every PC when there's no campaign. */
export function partyOf(campaign?: Id): Entry[] {
  return campaign ? membersOf(campaign) : byType.value.get('pc') ?? []
}

export function addPlayers(pcs: Entry[]) {
  const t = tracker()
  for (const pc of pcs) if (!t.combatants.some(c => c.entry === pc.id)) t.combatants.push(playerCombatant(pc))
  touch()
}

export function addCombatant(c: Combatant) { tracker().combatants.push(c); touch() }
/** A creature or NPC as an enemy, with its statblock's numbers ("Goblin 2" when there's one already); a character as a player. */
export function addEntryToTracker(id: Id) {
  const e = get(id)
  if (!e) return
  if (e.type === 'pc') { addPlayers([e]); return }
  // the numbers of the fight's preset (a short stat block's under Shadowdark)
  const same = tracker().combatants.filter(c => c.entry === id).length
  addCombatant(creatureCombatant(same ? `${e.name} ${same + 1}` : e.name, id, fightNumbers(e, fightPreset())))
}

// ---- a fighter's conditions: added and removed (its card's chips and menu, its right-click menu) ----
/** A condition's rounds left dropped (no countdown). */
export function dropRounds(c: Combatant, x: string) {
  if (!c.rounds) return
  delete c.rounds[x]
  if (!Object.keys(c.rounds).length) delete c.rounds
}
export function addCondition(c: Combatant, x: string) {
  if (c.conditions.includes(x)) return
  c.conditions = [...c.conditions, x]
  touch()
}
export function removeCondition(c: Combatant, x: string) {
  c.conditions = c.conditions.filter(y => y !== x)
  dropRounds(c, x)
  if (x === 'Concentrating') { delete c.concChecks; delete c.concOn }
  touch()
}
/** A fighter's conditions under its rules, each ticked on or off: its right-click menu's Conditions. */
export function conditionsMenu(c: Combatant): MenuNode {
  const who = combatantRules(c)
  return {
    label: 'Conditions', uiIcon: 'warning', hint: c.conditions.length ? String(c.conditions.length) : undefined,
    children: () => conditionIdsFor(who).map(x => {
      const on = c.conditions.includes(x)
      return { label: conditionName(x, who), checked: on, action: () => (on ? removeCondition(c, x) : addCondition(c, x)) }
    }),
  }
}

export function removeCombatant(id: string) {
  const t = tracker()
  const i = t.combatants.findIndex(c => c.id === id)
  if (i < 0) return
  const [gone] = t.combatants.splice(i, 1)
  const wasActing = t.turn === i
  if (i < t.turn) t.turn--
  if (t.turn >= t.combatants.length) t.turn = t.combatants.length ? 0 : -1
  touch()
  // a stray click at the table: back in its place for a few seconds. The fight may have moved on meanwhile (next turn,
  // cleared): whoever acts now keeps acting, unless it was the removed one's turn and nothing moved since
  const actingAfter = t.combatants[t.turn]?.id
  noteUndo(`${gone.name} left the fight.`, () => {
    const now = tracker()
    if (now.combatants.some(c => c.id === gone.id)) return
    const acting = now.combatants[now.turn]?.id
    const at = Math.min(i, now.combatants.length)
    now.combatants.splice(at, 0, gone)
    if (now.turn < 0) { touch(); return }
    now.turn = wasActing && acting === actingAfter ? at : Math.max(0, now.combatants.findIndex(c => c.id === acting))
    touch()
  })
}
/** Whether a morale check is a thing in this fight (Shadowdark's rules; switching to 5e hides the notes). */
export const moraleOn = () => rule('morale', fightPreset()) === 'on'

/**
 * Roll for everyone without an initiative (monsters by default; players usually say their own), as the Ruleset says:
 * each its own d20 + modifier; monsters of one kind (the same creature entry) sharing a d20, each with its modifier;
 * or each side sharing one roll (a d20 + the side's best modifier), so a side acts together.
 */
export function rollInitiative(includePlayers = false) {
  const how = rule('initiative', fightPreset()), todo = tracker().combatants.filter(c => c.init == null && (includePlayers || !c.isPlayer) && !ownerOf(c))
  if (how === 'side') {
    for (const party of [true, false]) {
      const side = todo.filter(c => isParty(c) === party)
      if (!side.length) continue
      const n = d20() + Math.max(...side.map(c => fighterStats(c).initMod))
      for (const c of side) c.init = n
    }
  } else {
    const shared = new Map<string, number>()
    for (const c of todo) {
      const kind = how === 'kind' && !c.isPlayer && c.entry ? c.entry : undefined
      let roll = kind ? shared.get(kind) : undefined
      if (roll == null) { roll = d20(); if (kind) shared.set(kind, roll) }
      c.init = roll + fighterStats(c).initMod
    }
  }
  // a character's summons share their initiative count
  for (const c of tracker().combatants) { const o = ownerOf(c); if (c.summon && o) c.init = o.init }
  sortByInitiative()
}

/** The character a summon in the fight acts after, when they're in it too (not one that rolls its own: a familiar). */
export const ownerOf = (c: Combatant) => (c.summon && !c.summon.ownTurn ? tracker().combatants.find(x => x.entry === c.summon!.pc && x.isPlayer) : undefined)

export function sortByInitiative() {
  const t = tracker()
  const current = t.combatants[t.turn]?.id
  const mod = new Map(t.combatants.map(c => [c, fighterStats(c).initMod]))
  // a summon sorts as its caster does, right after them, on their count (typed or rolled)
  for (const c of t.combatants) { const o = ownerOf(c); if (o && c.init !== o.init) c.init = o.init }
  const as = new Map(t.combatants.map(c => [c, ownerOf(c) ?? c]))
  const at = new Map(t.combatants.map((c, i) => [c, i]))
  t.combatants.sort((x, y) => {
    const a = as.get(x)!, b = as.get(y)!
    if (a === b) return Number(x !== a) - Number(y !== a) || at.get(x)! - at.get(y)!
    return (b.init ?? -99) - (a.init ?? -99) || mod.get(b)! - mod.get(a)! || Number(b.isPlayer) - Number(a.isPlayer) || at.get(a)! - at.get(b)!
  })
  if (current) t.turn = t.combatants.findIndex(c => c.id === current)
  touch()
}

/** Party and allies stand on the left, enemies on the right. */
export const isParty = (c: Combatant) => (c.side ? c.side === 'party' : c.isPlayer)
/** Fallen enemies are skipped; fallen party members still get their turn (death saves). */
const skipped = (c: Combatant) => !isParty(c) && isDown(c)

/** Conditions with rounds left count down at the end of the combatant's turn, and end at 0. */
function endTurn(c: Combatant) {
  if (!c.rounds) return
  for (const [x, n] of Object.entries(c.rounds)) {
    if (n > 1) c.rounds[x] = n - 1
    // out of time on the dying timer: dead
    // (a stabilized character isn't Dying any more: its leftover rounds just go)
    else if (x === 'Dying') { delete c.rounds[x]; if (c.conditions.includes('Dying')) { c.conditions = [...c.conditions.filter(y => y !== 'Dying'), 'Dead']; noteUndo(`${c.name} ran out of rounds on the dying timer: dead.`) } }
    else { delete c.rounds[x]; c.conditions = c.conditions.filter(y => y !== x); noteUndo(`${c.name}: ${conditionName(x, combatantRules(c))} ended (its rounds ran out).`) }
  }
  if (!Object.keys(c.rounds).length) delete c.rounds
}

export function nextTurn(step = 1) {
  const t = tracker()
  const n = t.combatants.length
  if (!n) return
  if (t.turn < 0) { sortByInitiative(); t.turn = 0; t.round = 1; touch(); return }
  if (step > 0) endTurn(t.combatants[t.turn])
  let turn = t.turn
  for (let k = 0; k < n; k++) {
    turn += step
    if (turn >= n) { turn = 0; t.round++ }
    if (turn < 0) { turn = n - 1; t.round = Math.max(1, t.round - 1) }
    if (!skipped(t.combatants[turn])) break
  }
  t.turn = turn
  // a creature regains its legendary actions at the start of its turn
  if (step > 0) delete t.combatants[turn].legendaryUsed
  touch()
}

/**
 * The HP box's grammar, the same in the tracker and on the sheet: a bare number (or "-7") is damage, "+5" heals, "=20"
 * sets the HP, "t5" gives temporary HP. Undefined for anything else.
 */
export function parseHpInput(input: string): { op: '-' | '+' | '=' | 't'; n: number } | undefined {
  const m = input.trim().toLowerCase().replace(/^[\u2212\u2013]/, '-').match(/^([+\-=t]?)\s*(\d+)$/)
  return m ? { op: (m[1] || '-') as '-' | '+' | '=' | 't', n: Number(m[2]) } : undefined
}

/** Whether an amount would heal a combatant who is dead (three failed death saves): the screen asks the GM first. */
export const healsTheDead = (c: Combatant, input: string) => parseHpInput(input)?.op === '+' && isDead(deathSavesOf(c))
/**
 * "-7" damages, "+5" heals, "=20" sets, "t5" gives temporary HP (parseHpInput), by the HP rule everywhere (changeHp).
 * Damage asks for a concentration save from someone concentrating, and is a failed death save for a party member
 * already at 0. `healDead`: the GM said yes to healing the dead (healsTheDead); without it, healing them changes nothing.
 */
export function applyHp(c: Combatant, input: string, healDead = false) {
  const p = parseHpInput(input)
  if (!p) return false
  const { n, op } = p
  if (op === '-' && !n) return true
  // three failed death saves: dead; healing brings them back only if the GM says so (a revivify)
  if (op === '+' && isDead(deathSavesOf(c)) && !healDead) return true
  const s = fighterStats(c)
  const r = changeHp(s, op, n)
  if (op === '-') {
    // massive damage: said, not done (the GM decides)
    const massive = isParty(c) ? massiveDamage(c.name, s.hp ?? s.maxHp ?? 0, r.damage, s.maxHp) : ''
    if (massive) noteUndo(massive)
    if (r.concentrationSave && c.conditions.includes('Concentrating')) c.concChecks = [...(c.concChecks ?? []), concentrationSaveDc(n, combatantRules(c))]
    // morale (Shadowdark): an enemy at half its HP, or half of its group down
    if (!isParty(c) && rule('morale', fightPreset()) === 'on') moraleAfter(c, s.hp, r.hp ?? 0, s.maxHp)
  }
  setHp(c, r.hp, r.tempHp, r.damage > 0)
  return true
}

/** Stabilized on the dying timer (an ally's check, Shadowdark): no longer dying, still unconscious at 0 HP. */
export function stabilize(c: Combatant) {
  c.conditions = c.conditions.filter(x => x !== 'Dying')
  if (c.rounds) { delete c.rounds.Dying; if (!Object.keys(c.rounds).length) delete c.rounds }
  touch()
}
/** Whether a party combatant goes by the dying timer at 0 HP (its character's preset), not death saves. */
export const dyingTimer = (c: Combatant) => rule('death', combatantRules(c)) === 'timer'
/** After damage to an enemy: a morale check when it drops to half its HP, or when half of its group (the same
 * creature) is down; flagged on the card until dismissed. */
function moraleAfter(c: Combatant, before: number | undefined, after: number, max: number | undefined) {
  if (after <= 0) delete c.morale
  else if (max && before != null && before > max / 2 && after <= max / 2 && !moraleImmune(get(c.entry), fightPreset())) c.morale = true
  if (!c.entry || before == null || before <= 0 || after > 0) return
  const group = tracker().combatants.filter(x => x.entry === c.entry && !isParty(x))
  if (group.length < 2) return
  const down = group.filter(x => x.id === c.id || isDown(x)).length
  if (moraleImmune(get(c.entry), fightPreset())) return
  if (down >= group.length / 2 && down - 1 < group.length / 2) for (const x of group) if (x.id !== c.id && !isDown(x)) x.morale = true
}

/** A death saving throw: three successes and the character is stable, three failures and they die. */
export function addDeathSave(c: Combatant, ok: boolean, by = 1) {
  const d = deathSavesOf(c)
  // a success counts on from where the boxes are; damage ends being stable (deathSaveFromDamage)
  setDeathSaves(c, ok ? { ok: Math.min(3, d.ok + by), fail: d.fail } : deathSaveFromDamage(d, by))
  touch()
}
/** A combatant's death saves: their sheet's for a character whose HP is on it (one set of boxes), else their own. */
export function deathSavesOf(c: Combatant): DeathSaveState {
  const pc = sheetPc(c)
  const own = pc && fighterStats(c).hpFromSheet ? sheetOf(pc)?.deathSaves : c.deathSaves
  return own ?? { ok: 0, fail: 0 }
}
export function setDeathSaves(c: Combatant, d: DeathSaveState | undefined) {
  const pc = sheetPc(c)
  const keep = d && !noDeathSaves(d) ? settleDeathSaves(d) : undefined
  if (pc && fighterStats(c).hpFromSheet) {
    if (!keep && !sheetOf(pc)?.deathSaves) return
    const s = sheetToEdit(pc)
    if (keep) s.deathSaves = keep; else delete s.deathSaves
    changed(pc)
  } else if (keep) c.deathSaves = keep
  else delete c.deathSaves
}

/** End the fight: monsters go. Player characters stay; those without a sheet's HP get their full HP back. */
export function clearTracker(keepPlayers = true) {
  const t = tracker()
  t.combatants = keepPlayers
    ? t.combatants.filter(c => c.isPlayer).map(c => {
      const st = fighterStats(c), after = outlastFight(c, st.hp)
      // HP not on a sheet come back in full, unless they're still down
      return !st.hpFromSheet && !stillDown(c, st.hp) ? { ...after, hp: c.maxHp, tempHp: undefined } : after
    })
    : []
  t.round = 0
  t.turn = -1
  t.encounter = undefined
  touch()
}
