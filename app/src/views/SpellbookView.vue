<script setup lang="ts">
import InTopBar from '../components/ui/InTopBar.vue'
import { android, short } from '../app/shell'
// The caster's spellbook: attack bonus and save DC, spell slots to tick off, and the prepared spells
// with their attack or save worked out.
import ToggleChip from '../components/ui/ToggleChip.vue'
import { useReadOnly } from '../composables/useReadOnly'
import AppIcon from '../components/ui/AppIcon.vue'
import { computed, onUnmounted, ref, watchEffect } from 'vue'
import ModalFrame from '../components/ui/ModalFrame.vue'
import { optionLabel } from '../data/store'
import type { Entry, Id, ItemSpell, Spellbook } from '../model/types'
import { get, playerMode, state, touch } from '../data/store'
import { summon, summonCount, summonsOf, type SummonPick } from '../combat/summons'
import SummonDialog from '../components/spells/SummonDialog.vue'
import { activeSpellbook, currentPc, levelOf as charLevel, score, spellDamageAdd, spellStats } from '../character/sheet'
import { longRest, restSummary, shortRest as sheetShortRest } from '../character/rest'
import ShortRestModal from '../components/sheet/ShortRestModal.vue'
import { noteUndo, restoreSheet, snapSheet } from '../app/undoNote'
import { editSheet, sheetOf, sheetOrBlank } from '../character/sheetData'
import { numberOrNone } from '../app/dom'
import { ORD, mod, signed, spellLevel, type Ability } from '../model/dnd'
import { activeEffectsOf, isActive, rollsLine, toggleActive } from '../spells/spells'
import { endConcentration, startConcentration } from '../character/conditions'
import { addRolledCharges, castFromItem, focusesCarried, grantedSpells, materialCosts, unuse, type FocusType, type GrantedSpell, type RegainRoll } from '../items/items'
import { classSpellList, classSpellsFrom, speciesSpells, speciesTraits, spendUse, usesLeft, usesMax, useSpeciesSpell, type SpeciesSpell } from '../character/species'
import { classesOf } from '../model/classes'
import { basicsOf, casterOf, castsByCheck, className, focusTypeOf, maxTierAt, spellSourceOf } from '../character/classRules'
import { oneRest, restLengths, restText, usesTiers } from '../rules/rules'
import { gearTotals } from '../character/effects'
import { restSlots, setSlotCount, slotFor, slotRows, useSlot, type SlotRow } from '../spells/slots'
import type { Entry as PcEntry } from '../model/types'
import EntryLink from '../components/entry/EntryLink.vue'
import { newEntry, printCards, ui } from '../app/ui'
import EntryPopup from '../components/entry/EntryPopup.vue'
import SlotHelpers from '../components/sheet/SlotHelpers.vue'
import EntryPicker from '../components/edit/EntryPicker.vue'
import FilterBar from '../components/ui/FilterBar.vue'
import ScrollTable from '../components/ui/ScrollTable.vue'
import SpellLink from '../components/spells/SpellLink.vue'
import SpellPickTable from '../components/spells/SpellPickTable.vue'
import CastButtons from '../components/spells/CastButtons.vue'

/** On a character's page (their tab) it's theirs; on its own page, the current character's or the world's. */
const props = defineProps<{ pc?: PcEntry }>()
const owner = computed(() => props.pc ?? currentPc.value)

// The current character's spellbook, or the world's when no character is current.
/** Nothing changes here on a character that's read-only here (a player's at the GM's), nor in a read-only world. */
const ro = useReadOnly()
const book = computed<Spellbook>(() => activeSpellbook(props.pc, !ro.value))
// The caster is the current character: their sheet gives attack and DC. Without one, the numbers are typed in.
const caster = owner
const fromSheet = computed(() => (caster.value ? spellStats(caster.value) : undefined))
const attack = computed(() => fromSheet.value?.attack ?? book.value.attackBonus)
const dc = computed(() => fromSheet.value?.dc ?? book.value.saveDC)
const editSlots = ref(false)
/** The slot rows: worked out from the character's classes (or typed), pact slots, Mystic Arcanum. */
const rows = computed(() => slotRows(book.value, owner.value))
/** A character with classes: the counts are the rules' unless typed in. */
const classesKnown = computed(() => !!owner.value && classesOf(owner.value).length > 0)
const shownSlots = computed(() => rows.value.filter(r => r.kind !== 'arcanum' && (editSlots.value || r.max > 0)))
const arcana = computed(() => rows.value.filter(r => r.kind === 'arcanum'))

// ---- changes ----
function setNum(key: 'attackBonus' | 'saveDC' | 'preparedMax', v: string) {
  const n = numberOrNone(v)
  if (n === undefined || Number.isFinite(n)) { book.value[key] = n; touch() }
}
/** A typed count. With classes it replaces the rules' count (↺ goes back); without, it is the count. */
function setMax(r: SlotRow, v: string) {
  const n = Math.max(0, Math.min(9, Math.floor(Number(v) || 0)))
  if (classesKnown.value && r.kind === 'slot' && r.rule == null && n === r.max) return
  setSlotCount(book.value, r, n)
  touch()
}
function resetMax(r: SlotRow) { setSlotCount(book.value, r, null); touch() }
/** Pip p of a row: filled pips are slots left. Clicking a filled one spends it, an empty one gives it back. */
function pip(r: SlotRow, p: number) {
  useSlot(book.value, r, p < r.max - r.used ? 1 : -1)
  touch()
}
/** A character's rest is the sheet's whole one, with the same rest screen after it (what came back, Hit Dice to spend,
 * the features used during the rest, a ration); the world's book only gets its slots back. */
const resting = ref(''), restKind = ref<'short' | 'long'>('long'), restRolls = ref<RegainRoll[]>([])
function restAs(kind: 'short' | 'long') {
  const pc = owner.value
  if (!pc) { if (kind === 'long') { restSlots(book.value, 'long'); touch() } return }
  const before = snapSheet(pc)
  restRolls.value = kind === 'long' ? longRest(pc) : sheetShortRest(pc)
  const what = restSummary(pc, before, kind)
  noteUndo(what, () => { restoreSheet(pc, before)(); resting.value = '' })
  restKind.value = kind
  resting.value = what
}
const rest = () => restAs('long')
/** Charges the player rolled on the rest screen. */
function restCharges(r: RegainRoll, n: number) {
  if (owner.value && n > 0) editSheet(owner.value, x => addRolledCharges(x, r, n))
  restRolls.value = restRolls.value.filter(x => x !== r)
}
/** Cast a levelled spell: spend a slot of its level (or the lowest higher one left), or the one picked to upcast. */
function cast(e: Entry, slot?: SlotRow) {
  const r = slot ?? slotFor(rows.value, Number(e.fields.level))
  if (!r) return
  summoning(e, r.level, () => {
    useSlot(book.value, r, 1)
    touch()
    begin(e)
    upcastOf.value = null
  })
}
// ---- summoning spells (summons.ts): their creature joins the Companions (and the fight); a choice of several asks first ----
const summonAsk = ref<{ spell: Entry; level: number; run: () => void } | null>(null)
const inFight = computed(() => !!caster.value && !!state.db?.tracker?.combatants.some(c => c.entry === caster.value!.id && c.isPlayer))
/** Cast (`run`), then call its creature; with a choice of creatures or a count, the dialog asks first (Cancel casts nothing). */
function summoning(e: Entry, level: number, run: () => void) {
  const list = summonsOf(e), pc = caster.value
  if (!list.length || !pc || ro.value) { run(); return }
  // (the summon's note keeps the cast's undo: the sheet as it was, slot or use and companions)
  if (list.length === 1 && summonCount(e, level) == null) { const before = snapSheet(pc); run(); noteUndo(summon(pc, e, level, [{ creature: list[0].id, n: 1 }], { attack: attack.value, dc: dc.value }), restoreSheet(pc, before)); return }
  upcastOf.value = null
  summonAsk.value = { spell: e, level, run }
}
function summonPicked(picks: SummonPick[]) {
  const a = summonAsk.value, pc = caster.value
  summonAsk.value = null
  if (!a || !pc) return
  const before = snapSheet(pc)
  a.run()
  noteUndo(summon(pc, a.spell, a.level, picks, { attack: attack.value, dc: dc.value }), restoreSheet(pc, before))
}
/** A cast concentration spell starts concentrating (ending the one before); one with effects is switched on. */
function begin(e: Entry) {
  const pc = caster.value
  if (!pc || !e.fields.concentration && !switchable(e)) return
  const before = sheetOf(pc)?.concentrating
  if (switchable(e)) { if (!on(e)) toggleOn(e) }
  else if (!concentrating(e)) toggleConc(e)
  // concentration moved: said, as it ends the other spell
  if (e.fields.concentration && before && before !== e.id) noteUndo(`${get(before)?.name ?? 'The spell before'} ended: concentration moved to ${e.name}.`)
}
// ---- upcasting: the ▾ beside Cast lists the higher slots that are free, with what the spell does at each ----
const upcastOf = ref<Id | null>(null)
const higher = (e: Entry) => rows.value.filter(r => r.kind !== 'arcanum' && r.used < r.max && r.level > Number(e.fields.level))
  .sort((a, b) => a.level - b.level).filter((r, i, l) => l.findIndex(x => x.level === r.level && x.kind === r.kind) === i)
function rollsAt(e: Entry, level: number) {
  const pc = caster.value, sh = pc ? sheetOf(pc) : undefined, ab = fromSheet.value?.ability
  return rollsLine(e, { level: pc ? charLevel(pc) : undefined, mod: sh && ab ? mod(score(pc, sh, ab)) : undefined, add: spellDamageAdd(pc, sh, e), slot: level })
}
// ---- free casts: a feature's use instead of a slot (Divine Smite once per long rest, Favored Enemy's Hunter's Mark) ----
/** The feature with a use left that casts this spell without a slot; the player picks Free or Cast (a slot, to upcast). */
function freeFor(e: Entry) {
  const pc = owner.value
  if (!pc) return undefined
  const s = sheetOf(pc)
  return speciesTraits(pc, s).find(a => a.active && a.trait.freeCast?.includes(e.id) && usesLeft(pc, s, a, score) > 0)
}
const freeTip = (e: Entry) => { const a = freeFor(e), pc = owner.value; return a && pc ? `Cast without a slot: ${a.trait.name}, ${usesLeft(pc, sheetOf(pc), a, score)} of ${usesMax(pc, a, sheetOf(pc), score)} left` : '' }
function castFree(e: Entry) {
  const pc = owner.value, a = freeFor(e)
  if (!pc || !a) return
  summoning(e, Number(e.fields.level) || 1, () => {
    const before = snapSheet(pc)
    editSheet(pc, x => spendUse(x, pc, a, 1, score))
    begin(e)
    noteUndo(`${e.name} cast free with ${a.trait.name}: ${usesLeft(pc, sheetOf(pc), a, score)} of ${usesMax(pc, a, sheetOf(pc), score)} left`, restoreSheet(pc, before))
  })
}
// ---- rituals: 10 minutes longer, no slot (a prepared ritual spell; a Wizard's from the book, prepared or not) ----
function castRitual(e: Entry) {
  summoning(e, Number(e.fields.level) || 1, () => {
    const pc = owner.value, before = pc ? snapSheet(pc) : undefined
    begin(e)
    upcastOf.value = null
    noteUndo(`${e.name} cast as a ritual: it takes 10 minutes longer and uses no slot`, pc ? restoreSheet(pc, before) : undefined, 6000)
  })
}
const canCast = (e: Entry) => {
  const lvl = Number(e.fields.level)
  return lvl > 0 && !!slotFor(rows.value, lvl)
}
// ---- spells from the items the character uses (items.ts): cast for charges, once per rest, at will, or prepared ----
const allGranted = computed(() => (owner.value ? grantedSpells(sheetOf(owner.value)) : []))
/** Ready without a limit: always prepared (cast with the character's own slots) or at will. */
const unlimited = (how: string) => how === 'prepared' || how === 'atWill'
/** The bottom list: what items give with a limit (charges, once per rest). */
const granted = computed(() => allGranted.value.filter(g => !unlimited(g.spell.how)))
/** Spells from the character's species (species.ts): at will, once per rest, or always prepared. */
// spells on the class list or in the book for free aren't cast from the feature: they're learned or prepared as usual
const allInnate = computed(() => (owner.value ? speciesSpells(owner.value, sheetOf(owner.value)).filter(x => x.spell.how !== 'list' && x.spell.how !== 'book') : []))
/** The bottom list: what species and features give with a limit (once per rest). */
const innate = computed(() => allInnate.value.filter(x => !unlimited(x.spell.how)))
/**
 * Spells a feature or an item keeps ready without a limit, by spell: they're in Prepared spells as always prepared
 * (not counted against the limit), with where they come from; at-will ones are cast without a slot.
 */
const given = computed(() => {
  const m = new Map<Id, { from: string; how: string; ability?: Ability }>()
  // (a once-per-rest spell that's also always prepared, Magic Initiate's: here as prepared, below for its free cast)
  for (const x of allInnate.value) if ((unlimited(x.spell.how) || x.spell.prepared) && !m.has(x.spell.spell)) m.set(x.spell.spell, { from: x.from, how: x.spell.prepared ? 'prepared' : x.spell.how, ability: x.spell.ability })
  for (const g of allGranted.value) if (unlimited(g.spell.how) && !m.has(g.spell.spell)) m.set(g.spell.spell, { from: g.item.name, how: g.spell.how })
  return m
})
/** Given by a feature or item, and not also prepared by hand. */
const onlyGiven = (id: Id) => given.value.has(id) && !book.value.always.includes(id) && !book.value.prepared.includes(id)
/** Spells a feature puts in the spellbook for free (the Hemomancer's): known, with where they come from. */
const freeKnown = computed(() => new Map((owner.value ? classSpellsFrom(owner.value, 'book', '', sheetOf(owner.value)) : []).map(x => [x.spell, x.from])))
/**
 * The species' and features' spells as table rows: a feature's always-prepared spells, when it has more than three
 * (a subclass's list), fold into one row that opens on a click.
 */
const openGroups = ref(new Set<string>())
const toggleGroup = (k: string) => { const s = new Set(openGroups.value); if (s.has(k)) s.delete(k); else s.add(k); openGroups.value = s }
const innateRows = computed(() => {
  const big = new Map<string, SpeciesSpell[]>()
  for (const x of innate.value) if (x.spell.how === 'prepared') big.set(x.from, [...(big.get(x.from) ?? []), x])
  for (const [k, l] of big) if (l.length <= 3) big.delete(k)
  const rows: { key: string; group?: boolean; count?: number; names?: string; x?: SpeciesSpell; cols?: ReturnType<typeof innateCols> }[] = []
  const seen = new Set<string>()
  for (const x of innate.value) {
    const g = x.spell.how === 'prepared' ? big.get(x.from) : undefined
    if (g && !seen.has(x.from)) { seen.add(x.from); rows.push({ key: x.from, group: true, count: g.length, names: g.map(y => get(y.spell.spell)?.name).join(', ') }) }
    if (!g || openGroups.value.has(x.from)) rows.push({ key: x.key, x, cols: innateCols(x) })
  }
  return rows
})
/** A species' or feature's spell's columns. */
const innateCols = (x: SpeciesSpell) => { const e = get(x.spell.spell)!; return { ...spellCols(e, x.spell.ability), range: e.fields.range ?? '' } }
const castInnate = (x: SpeciesSpell, back = false) => {
  if (!owner.value) return
  editSheet(owner.value, s => useSpeciesSpell(s, x.key, back))
  // cast, a concentration spell starts concentrating (Faerie Fire from a Drow's lineage)
  const e = get(x.spell.spell)
  if (!back && e) begin(e)
}
const castItem = (g: GrantedSpell) => {
  if (!owner.value) return
  editSheet(owner.value, s => castFromItem(s, g))
  const e = get(g.spell.spell)
  if (e) begin(e)
}
const giveBack = (g: GrantedSpell) => { if (owner.value) editSheet(owner.value, s => unuse(s, g)) }
const shortRest = () => restAs('short')

// ---- known / prepared ----
function learn(id: Id) { if (!book.value.known.includes(id)) { book.value.known.push(id); touch() } }
/** Take a spell out of the book (and out of the prepared ones), with an Undo. */
function forget(id: Id) {
  const b = book.value
  const was = { known: [...b.known], prepared: [...b.prepared], always: [...b.always] }
  b.known = b.known.filter(x => x !== id); b.prepared = b.prepared.filter(x => x !== id); b.always = b.always.filter(x => x !== id)
  touch()
  noteUndo(`${get(id)?.name ?? 'The spell'} taken out of the spellbook${was.prepared.includes(id) || was.always.includes(id) ? ' (it was prepared)' : ''}`, () => {
    Object.assign(book.value, was)
    touch()
  })
}
const isPrepared = (id: Id) => book.value.prepared.includes(id) || book.value.always.includes(id)
/** Prepare a spell, unless the prepared spells are at the limit (cantrips and always-prepared ones don't count). */
function prepare(id: Id) {
  if (isCantrip(id)) { learn(id); return }
  if (isPrepared(id)) return
  if (atLimit.value && !alwaysIds.value.has(id)) { noteUndo(`${preparedLimit.value} of ${preparedLimit.value} spells prepared: unprepare one first`, undefined, 5000); return }
  learn(id); book.value.prepared.push(id); touch()
}
/** A change to what's prepared, said with Undo (a stray click on ✓ Prepared or the star). */
function noteBook(what: string) {
  const b = book.value, was = { prepared: [...b.prepared], always: [...b.always] }
  return () => noteUndo(what, () => { b.prepared = was.prepared; b.always = was.always; touch() })
}
/** Unprepare a spell (a cantrip stays: it's always ready). */
function unprepare(id: Id) {
  if (isCantrip(id)) return
  const say = noteBook(`${get(id)?.name ?? 'The spell'} unprepared`)
  book.value.prepared = book.value.prepared.filter(x => x !== id); book.value.always = book.value.always.filter(x => x !== id); touch()
  say()
}
/** Always prepared <-> prepared (always-prepared spells don't count against the limit). */
function toggleAlways(id: Id) {
  const b = book.value
  const say = noteBook(`${get(id)?.name ?? 'The spell'} ${b.always.includes(id) ? 'counts as prepared again' : 'is now always prepared (not counted)'}`)
  if (b.always.includes(id)) {
    if (atLimit.value) { noteUndo(`${preparedLimit.value} of ${preparedLimit.value} spells prepared: it can't count as prepared now`, undefined, 5000); return }
    b.always = b.always.filter(x => x !== id); b.prepared.push(id)
  }
  else { b.prepared = b.prepared.filter(x => x !== id); b.always.push(id) }
  touch()
  say()
}

// ---- lists ----
const spells = (ids: Id[]) => ids.map(id => get(id)).filter((e): e is Entry => !!e)
  .sort((a, b) => spellLevel(a) - spellLevel(b) || a.name.localeCompare(b.name))
const knownList = computed(() => spells([...book.value.known, ...[...freeKnown.value.keys()].filter(id => !book.value.known.includes(id))]))
// known cantrips are always ready: in the list, locked (no star or unprepare)
const preparedList = computed(() => spells([...new Set([...book.value.always, ...book.value.prepared, ...given.value.keys(), ...book.value.known.filter(id => isCantrip(id))])]))
/** Always prepared: by hand, or given by a feature or item. */
// cantrips never count as prepared spells, and a spell that's always prepared (a domain or oath spell, even one the
// player had prepared before) doesn't use up a preparation
const isCantrip = (id: Id) => get(id)?.fields.level === 'Cantrip'
const alwaysIds = computed(() => new Set([...book.value.always, ...given.value.keys()].filter(id => !isCantrip(id))))
const alwaysCount = computed(() => alwaysIds.value.size)
/** The prepared spells that count against the limit. */
const preparedCount = computed(() => book.value.prepared.filter(id => !isCantrip(id) && !alwaysIds.value.has(id)).length)
/** The limit: the one typed in, else the classes' (by level). */
const preparedLimit = computed(() => book.value.preparedMax ?? (lines.value.reduce((t, l) => t + (basicsOf(l.class).prepared?.[Math.min(20, l.level) - 1] ?? 0), 0) || undefined))
const atLimit = computed(() => preparedLimit.value != null && preparedCount.value >= preparedLimit.value)
/** What the spell rolls, at the caster's level and with their spellcasting modifier (a trait's spell: its own ability). */
function rolls(e: Entry | undefined, ability?: Ability) {
  if (!e) return ''
  const pc = caster.value, sh = pc ? sheetOf(pc) : undefined
  const ab = ability ?? fromSheet.value?.ability
  // a pact caster's spells are always cast with the pact slots: their numbers at that level
  const pact = !shownSlots.value.some(r => r.kind === 'slot' && r.max > 0) ? rows.value.find(r => r.kind === 'pact')?.level : undefined
  return rollsLine(e, { level: pc ? charLevel(pc) : undefined, mod: sh && ab ? mod(score(pc, sh, ab)) : undefined, add: spellDamageAdd(pc, sh, e), ...(pact && spellLevel(e) > 0 && pact > spellLevel(e) ? { slot: pact } : {}) })
}
/** Spells with effects while active can be switched on for the current character (their sheet counts them). */
const switchable = (e: Entry | undefined) => !!caster.value && activeEffectsOf(e).length > 0
const on = (e: Entry) => isActive(caster.value ? sheetOf(caster.value) : undefined, e.id)
/** Switching a concentration spell on starts concentrating on it (ending the one before); off ends it. */
const toggleOn = (e: Entry) => {
  const pc = caster.value
  if (!pc) return
  editSheet(pc, s => {
    toggleActive(s, e.id)
    if (!e.fields.concentration) return
    if (isActive(s, e.id)) startConcentration(pc, s, e.id)
    else if (s.concentrating === e.id) endConcentration(pc, s)
  })
}
/** Concentration spells without effects (Hold Person, Web): concentrate on them, or stop. */
const concentrating = (e: Entry) => !!caster.value && sheetOf(caster.value)?.concentrating === e.id
const toggleConc = (e: Entry) => {
  const pc = caster.value
  if (pc) editSheet(pc, s => (s.concentrating === e.id ? endConcentration(pc, s) : startConcentration(pc, s, e.id)))
}
/** What the spell asks for, with this caster's numbers filled in. */
function check(e: Entry, ability?: Ability, item?: ItemSpell) {
  const f = e.fields
  // a spell from an item: the item's own DC or attack, else the caster's, else the GM says
  if (item) {
    const save = `${f.savingThrow ? optionLabel('ability', f.savingThrow).slice(0, 3).toUpperCase() + ' ' : ''}save DC`
    if (f.spellType === 'Saving throw') return item.dc != null ? `${save} ${item.dc} (the item's)` : dc.value != null ? `${save} ${dc.value}` : `${save}: ask the GM`
    if (f.spellType === 'Attack') return item.attack != null ? `Spell attack ${signed(item.attack)} (the item's)` : attack.value != null ? `Spell attack ${signed(attack.value)}` : 'Spell attack: ask the GM'
  }
  if (ability && caster.value) {
    // a trait's spell cast with its own ability (a High Elf's cantrip: Intelligence)
    const st = spellStats(caster.value, ability), short = ability.toUpperCase()
    if (st && f.spellType === 'Saving throw') return `${f.savingThrow ? optionLabel('ability', f.savingThrow).slice(0, 3).toUpperCase() + ' ' : ''}save DC ${st.dc} · cast with ${short}`
    if (st && f.spellType === 'Attack') return `Spell attack ${st.attack >= 0 ? '+' : ''}${st.attack} · cast with ${short}`
  }
  if (f.spellType === 'Saving throw') return `${f.savingThrow ? optionLabel('ability', f.savingThrow).slice(0, 3).toUpperCase() + ' ' : ''}save DC ${dc.value ?? '?'}`
  if (f.spellType === 'Attack') return `Spell attack ${attack.value != null ? (attack.value >= 0 ? '+' : '') + attack.value : '?'}`
  return optionLabel('spell.spellType', f.spellType)
}
const alwaysTitle = (id: Id) => (book.value.always.includes(id)
  ? "Always prepared (doesn't count). Click to make it a normal prepared spell"
  : 'Make it always prepared')

// ---- spell pop-up: a plain click on a spell's name opens it (SpellLink) ----
const shown = ref<Id | null>(null)
const shownEntry = computed(() => (shown.value ? get(shown.value) : undefined))
/** The level column's head, and a spell's level in it. */
const levelHead = computed(() => (usesTiers(owner.value) ? 'Tier' : 'Level'))
const levelLabel = (e: Entry) => (!spellLevel(e) ? 'Cantrip' : usesTiers(owner.value) ? `Tier ${spellLevel(e)}` : ORD[spellLevel(e)])
/** A casting time in a word or two ("reaction", "bonus action", "1 minute"); the trigger is on hover. */
const shortCast = (t: unknown) => String(t ?? '').split(',')[0].trim()
/** Whether the Attack / save column shows an attack or save (else the spell's type, dimmed). */
const isCheck = (e: Entry) => e.fields.spellType === 'Attack' || e.fields.spellType === 'Saving throw'

// ---- the tables' rows: each row's values worked out once here, not by every binding while the page renders ----
/** A spell's shared columns: its level, casting time (the whole one on hover), Attack / save and what it rolls. */
const spellCols = (e: Entry, ability?: Ability, item?: ItemSpell) => ({
  level: levelLabel(e), cast: shortCast(e.fields.castingTime), castTitle: String(e.fields.castingTime ?? ''),
  check: check(e, ability, item), rolls: rolls(e, ability),
})
/** Prepared spells, a row each: where it's from, its marks, what it casts with. */
const preparedRows = computed(() => preparedList.value.map(e => {
  const g = given.value.get(e.id), cantrip = isCantrip(e.id), only = onlyGiven(e.id)
  return {
    e, given: g, cantrip, onlyGiven: only, ...spellCols(e, g?.ability),
    title: cantrip ? 'A cantrip: always ready' : only ? `Always prepared: from ${g!.from}` : undefined,
    always: book.value.always.includes(e.id), alwaysTitle: alwaysTitle(e.id),
    sub: [optionLabel('spell.school', e.fields.school), e.fields.range].filter(Boolean).join(' · '),
    isCheck: isCheck(e), crm: [e.fields.concentration && 'C', e.fields.ritual && 'R'].filter(Boolean).join(' '), material: material(e),
    switchable: switchable(e), concentrating: concentrating(e), on: on(e),
    spellLevel: spellLevel(e), canCast: canCast(e), freeTip: freeTip(e), higher: higher(e),
  }
}))
/** The items' spells with a limit, a row each. */
const grantedRows = computed(() => granted.value.map(g => {
  const e = get(g.spell.spell)!
  return { g, key: g.i + '-' + g.k, ...spellCols(e, undefined, g.spell), range: e.fields.range ?? '', left: g.status.match(/(\d+) left/)?.[1] ?? g.status }
}))
/** Known spells' actions, by spell. */
const knownRows = computed(() => new Map(knownShown.value.map(e => {
  const lost = isLost(e.id), locked = isLocked(e.id), prepared = isPrepared(e.id), tier = 10 + spellLevel(e), adv = advSpells.value.has(e.id)
  return [e.id, {
    level: levelLabel(e), isFree: freeKnown.value.has(e.id), free: freeKnown.value.get(e.id), lost, locked, prepared, cantrip: isCantrip(e.id), given: given.value.get(e.id),
    dc: tier, adv, checkTitle: `Spellcasting check: d20 ${fromSheet.value ? (fromSheet.value.attack >= 0 ? '+' : '') + fromSheet.value.attack : ''} against ${tier}${adv ? ', with advantage' : ''}`,
    stateTip: stateTip(e.id),
    prepareTitle: prepared ? 'Prepared. Click to unprepare it' : atLimit.value ? `${preparedLimit.value} of ${preparedLimit.value} prepared: unprepare one first` : 'Prepare it',
    ritual: !byChecks.value && !!e.fields.ritual && !prepared && bookClasses.value.length > 0 && !!caster.value,
  }]
})))
/** Class-list spells' actions, by spell. */
const classRows = computed(() => new Map(classShown.value.map(e => [e.id, { level: levelLabel(e), given: given.value.get(e.id), cantrip: e.fields.level === 'Cantrip', known: isKnownCantrip(e.id), prepared: isPrepared(e.id) }])))

// ---- where the spells come from: each class's list (Cleric, Bard…) or a spellbook (Wizard), as the class says ----
const lines = computed(() => (owner.value ? classesOf(owner.value).filter(l => casterOf(l.class) !== 'none') : []))
// ---- the spellcasting focus: what the classes can use, what's carried, and whether it covers a spell's materials ----
const focusTypes = computed(() => [...new Set(lines.value.map(l => focusTypeOf(l.class)).filter(Boolean))] as FocusType[])
const focusWords = (t: FocusType) => (t === 'Instrument' ? 'musical instrument' : t.toLowerCase())
const focuses = computed(() => { const sh = owner.value ? sheetOf(owner.value) : undefined; return sh && focusTypes.value.length ? focusesCarried(sh, focusTypes.value) : [] })
/** A spell's materials: whether the focus covers them, for its M mark. */
function material(e: Entry): { tip: string; cls: string } | undefined {
  const m = e.fields.material
  if (!m) return undefined
  const what = m === 'yes' ? 'Materials' : `Materials: ${m}`
  if (materialCosts(m)) return { cls: 'cost', tip: `${what}. They have a cost or are used up: a focus doesn't replace them.` }
  if (focuses.value.length) return { cls: 'covered', tip: `${what}. Covered by ${focuses.value.map(x => x.name).join(' or ')}.` }
  return { cls: 'needed', tip: `${what}. ${focusTypes.value.length ? `No ${focusTypes.value.map(focusWords).join(' or ')} or component pouch carried: it needs them.` : 'No class focus here: it needs them.'}` }
}
// ---- a check caster (Shadowdark): no slots; each spell known is cast with a spellcasting check against 10 + its
// tier, and a failed one is lost until a long rest ----
const checkLines = computed(() => lines.value.filter(l => castsByCheck(l.class)))
/** Every casting class of the character casts by checks: the Spellbook shows checks, not slots or preparing. */
const byChecks = computed(() => checkLines.value.length > 0 && checkLines.value.length === lines.value.length)
/** The spells cast with advantage (a talent's pick). */
const advSpells = computed(() => new Set(owner.value ? gearTotals(owner.value, sheetOf(owner.value)).spellAdv.map(x => x.spell) : []))
/** What each natural 1 rolls on: the classes' mishap or penance entries. */
const mishaps = computed(() => [...new Set(checkLines.value.map(l => basicsOf(l.class).mishap).filter((x): x is Id => !!x))])
const isLost = (id: Id) => !!book.value.lost?.includes(id)
const isLocked = (id: Id) => book.value.locked?.[id] != null
/** A natural 1 means a penance (a priest's): a spell locked from Lost says so by itself. */
const penance = computed(() => mishaps.value.some(id => /penance/i.test(get(id)?.name ?? '')))
function setLost(id: Id, on: boolean) {
  const l = (book.value.lost ?? []).filter(x => x !== id)
  if (on) l.push(id)
  if (l.length) book.value.lost = l; else delete book.value.lost
}
/** Lock a spell with why, or unlock it (`why` undefined). */
function setLocked(id: Id, why: string | undefined) {
  const m = { ...(book.value.locked ?? {}) }
  if (why == null) delete m[id]; else m[id] = why.trim()
  if (Object.keys(m).length) book.value.locked = m; else delete book.value.locked
}
/** Ready → Lost (a failed check: back on a rest) → Locked (until something is done: a penance) → Ready. */
function cycleSpell(id: Id) {
  if (isLocked(id)) setLocked(id, undefined)
  else if (isLost(id)) { setLost(id, false); setLocked(id, penance.value ? 'penance' : '') }
  else setLost(id, true)
  touch()
}
const why = (id: Id, v: string) => { setLocked(id, v); touch() }
const stateTip = (id: Id) => isLocked(id)
  ? `Locked${book.value.locked![id] ? ` (${book.value.locked![id]})` : ''}: it can't be cast until that's done; a rest doesn't bring it back. Click when it's done`
  : restText(isLost(id) ? `Lost to a failed check: back after a long rest. Click to lock it instead${penance.value ? ' (a natural 1: penance)' : ''}` : 'Mark it lost: the check failed (back after a long rest)', owner.value)
const listClasses = computed(() => lines.value.filter(l => spellSourceOf(l.class) !== 'book'))
const bookClasses = computed(() => lines.value.filter(l => spellSourceOf(l.class) === 'book'))
/** The spellbook (Known spells) is shown for a Wizard, the world's book, and a character without classes. */
const showBook = computed(() => !owner.value || !classesKnown.value || bookClasses.value.length > 0)
/** The highest spell level the slots reach (a check caster: the highest tier it knows spells of). */
const maxLevel = computed(() => (byChecks.value ? Math.max(0, ...checkLines.value.map(l => maxTierAt(l.class, l.level))) : Math.max(0, ...rows.value.filter(r => r.max > 0).map(r => r.level))))
const classList = computed(() => {
  const pc = owner.value
  if (!pc) return { cantrips: [] as Entry[], spells: [] as Entry[] }
  const all = listClasses.value.map(l => classSpellList(pc, l.class, maxLevel.value, sheetOf(pc)))
  const uniq = (l: Entry[]) => [...new Map(l.map(e => [e.id, e])).values()].sort((a, b) => spellLevel(a) - spellLevel(b) || a.name.localeCompare(b.name))
  return { cantrips: uniq(all.flatMap(x => x.cantrips)), spells: uniq(all.flatMap(x => x.spells)) }
})
const classQ = ref('')
const classShown = computed(() => {
  const q = classQ.value.trim().toLowerCase(), f = (l: Entry[]) => (q ? l.filter(e => e.name.toLowerCase().includes(q)) : l)
  return [...f(classList.value.cantrips), ...f(classList.value.spells)]
})
/** The spells a Wizard can add to the book: their class list up to the slots they have. */
const bookOffer = computed(() => {
  const pc = owner.value, b = bookClasses.value[0]
  if (!pc || !b) return undefined
  const l = classSpellList(pc, b.class, maxLevel.value, sheetOf(pc))
  return [...l.cantrips, ...l.spells].map(e => e.id)
})
const isKnownCantrip = (id: Id) => book.value.known.includes(id)
function learnCantrip(id: Id) {
  const b = book.value
  if (b.known.includes(id)) { b.known = b.known.filter(x => x !== id); b.always = b.always.filter(x => x !== id); b.prepared = b.prepared.filter(x => x !== id) }
  else { b.known.push(id); if (!b.always.includes(id)) b.always.push(id) }
  touch()
}
/** Prepare a class-list spell, or unprepare it (it leaves the list of known spells too: the class list is the source). */
function togglePrepared(id: Id) {
  if (isPrepared(id)) { unprepare(id); if (!bookClasses.value.length) { book.value.known = book.value.known.filter(x => x !== id); touch() } }
  else prepare(id)
}
/** No casting class and no slots (a Drow Rogue): the caster cards are left out; species and feature spells remain. */
const noCasting = computed(() => !!owner.value && classesKnown.value && !lines.value.length && !rows.value.some(r => r.max > 0))
const SOURCE_HINT: Record<string, string> = { list: 'changed after a long rest', swap: 'one swapped when it gains a level' }
/** How the class list's spells change ("Warlock: one swapped when it gains a level"). */
const classHint = computed(() => listClasses.value.map(l => `${className(l.class)}: ${SOURCE_HINT[spellSourceOf(l.class)]}`).join(' · '))
/** The known spells matching the search box. */
const knownQ = ref('')
const knownShown = computed(() => { const q = knownQ.value.trim().toLowerCase(); return q ? knownList.value.filter(e => e.name.toLowerCase().includes(q)) : knownList.value })
/** A known spell is dimmed once it's prepared (or a cantrip), a check caster's once it's lost or locked. */
const knownRow = (e: Entry) => { const r = knownRows.value.get(e.id)!; return { dim: byChecks.value ? r.lost || r.locked : r.prepared || r.cantrip } }
const knownLevel = (e: Entry) => knownRows.value.get(e.id)!.level
/** A class-list spell is marked once it's known (a cantrip) or prepared. */
const classRow = (e: Entry) => { const r = classRows.value.get(e.id)!; return { on: r.cantrip ? r.known : r.prepared } }
const classLevel = (e: Entry) => classRows.value.get(e.id)!.level
const full = computed(() => preparedLimit.value != null && preparedCount.value > preparedLimit.value)
// ---- the class's spell list: a dialog (rarely changed in play), from the header's More menu ----
const classOpen = ref(false)
// ---- the book's spells (a Wizard's, the world's book): a dialog too; a check caster's are on the page ----
const bookOpen = ref(false)
/** Print the book's spells as cards: prepared and known. */
function spellCards() { printCards(`${owner.value?.name ?? 'Spellbook'} spells`, [{ label: 'Prepared', ids: preparedList.value.map(e => e.id) }, { label: 'Known', ids: knownList.value.map(e => e.id) }]) }
// on a character's page the book's own actions go into the header's More menu (EntryHeader); on the world's
// Spellbook page they're buttons in its header
const me = Symbol('spellbook')
watchEffect(() => {
  if (!props.pc) return
  ui.pageActionsBy = me
  ui.pageActions = [
    ...(listClasses.value.length ? [{ label: 'Class spells…', icon: 'spellbook' as const, title: 'The class list: learn cantrips, prepare spells', run: () => { classOpen.value = true } }] : []),
    ...(showBook.value && !byChecks.value ? [{ label: 'Known spells…', icon: 'spellbook' as const, title: 'The spells in the book: add, prepare, remove', run: () => { bookOpen.value = true } }] : []),
    ...(android ? [] : [{ label: 'Spells as cards…', icon: 'cards' as const, title: 'Print these spells as cards (PDF, poker size)', disabled: !knownList.value.length && !preparedList.value.length, run: spellCards }]),
    ...(!playerMode.value ? [{ label: 'New spell', icon: 'spellbook' as const, run: () => newEntry('spell') }] : []),
  ]
})
// the Cast menu closes on a tap elsewhere and on Esc (Back on a phone)
const closeCast = (ev: Event) => {
  if (!upcastOf.value) return
  if (ev instanceof KeyboardEvent) { if (ev.key === 'Escape') { upcastOf.value = null; ev.stopPropagation() } }
  else if (!(ev.target as Element).closest?.('.cast-menu, .cast-wrap')) upcastOf.value = null
}
document.addEventListener('pointerdown', closeCast)
window.addEventListener('keydown', closeCast, true)
onUnmounted(() => { document.removeEventListener('pointerdown', closeCast); window.removeEventListener('keydown', closeCast, true) })
onUnmounted(() => { if (ui.pageActionsBy === me) { ui.pageActions = []; ui.pageActionsBy = null } })
</script>

<template>
  <div class="spellbook">
    <ShortRestModal v-if="resting && owner" :pc="owner" :s="sheetOrBlank(owner)" :summary="resting" :kind="restKind" :rolls="restRolls" @charges="restCharges" @close="resting = ''" />
    <!-- read-only here: every button and field in the book is off at once -->
    <fieldset class="ro-fieldset" :disabled="ro">
    <!-- the world's own Spellbook page only: on a character the header's menu has the buttons (no empty rule here) -->
    <header v-if="!pc" v-stick class="list-head">
      <InTopBar><h1 v-if="!pc"><span class="icon"><AppIcon ui="spellbook" /></span>Spellbook<span v-if="owner" class="head-of">of <EntryLink :id="owner.id" /></span></h1></InTopBar>
      <div v-if="!pc" class="row-btns">
        <button v-if="listClasses.length" title="The class list: learn cantrips, prepare spells" @click="classOpen = true"><AppIcon ui="spellbook" /> Class spells…</button>
        <button v-if="showBook && !byChecks" title="The spells in the book: add, prepare, remove" @click="bookOpen = true"><AppIcon ui="spellbook" /> Known spells…</button>
        <button v-if="owner && !oneRest(owner)" :title="`A short rest (${restLengths(owner).short}): what recharges on one comes back (pact slots, item spells, features); then the rest screen for Hit Dice`" @click="shortRest"><AppIcon ui="shortRest" /> Short rest</button>
        <button :title="owner ? `A long rest (${restLengths(owner).long}), as on the sheet; the rest screen shows what came back` : 'Every spell slot back'" @click="rest"><AppIcon ui="longRest" /> {{ owner ? (oneRest(owner) ? 'Rest' : 'Long rest') : 'Restore spell slots' }}</button>
        <button v-if="!android" title="Print these spells as cards (PDF, poker size)" :disabled="!knownList.length && !preparedList.length" @click="spellCards"><AppIcon ui="cards" /> Cards</button>
        <button v-if="!playerMode" @click="newEntry('spell')"><Ico n="plus" /> New spell</button>
      </div>
    </header>

    <p v-if="!owner && playerMode" class="warn-note small">No character is yours here yet: open your character's page and press <Ico n="starOff" /> Make current, and its spellbook opens here.</p>
    <!-- a character with no casting class and no slots: only what species and features give (below) -->
    <p v-if="noCasting && !preparedList.length && !granted.length && !innate.length" class="muted">{{ owner?.name }} has no spells: none of their classes casts, and nothing they have gives a spell.</p>
    <div class="sbk-columns" :class="{ solo: noCasting || (byChecks && !granted.length && !innate.length), checks: byChecks }">
      <!-- the side column: the numbers, the slots and the book (prepared spells take the wide column beside it) -->
      <div v-if="!noCasting" class="sbk-side">
      <template v-if="!noCasting">
      <section v-if="!byChecks" class="card sbk-slots">
        <h3>Spell slots <button class="link-btn" @click="editSlots = !editSlots">{{ editSlots ? 'Done' : 'Edit' }}</button></h3>
        <div class="slot-cols">
        <div v-for="s in shownSlots" :key="s.key" class="slot-row" :class="{ pact: s.kind === 'pact' }">
          <span class="slot-lvl" :title="s.kind === 'pact' ? 'Warlock pact slots: all of this level, back on a short rest' : undefined"><small v-if="s.kind === 'pact'" class="slot-kind">Pact</small>{{ ORD[s.level] }}</span>
          <span class="pips">
            <button v-for="p in s.max" :key="p" class="pip" :class="{ on: p - 1 < s.max - s.used }"
                    :title="p - 1 < s.max - s.used ? 'Spend this slot' : 'Get this slot back'" @click="pip(s, p - 1)" />
          </span>
          <span v-flash="s.max - s.used" class="slot-left">{{ s.max - s.used }} / {{ s.max }}</span>
          <template v-if="editSlots">
            <input class="slot-max" type="number" min="0" max="9" :value="s.max" :title="classesKnown ? 'Slots of this level: typing a number replaces the one from the class levels' : 'Slots of this level'" @change="setMax(s, ($event.target as HTMLInputElement).value)" />
            <button v-if="s.rule != null" class="link-btn small" :title="`Back to the class levels' ${s.rule}`" @click="resetMax(s)"><Ico n="undo" /> {{ s.rule }}</button>
          </template>
          <span v-else-if="s.rule != null" class="slot-own" :title="`Typed in; the class levels give ${s.rule}`"><Ico n="edit" /></span>
        </div>
        <div v-for="a in arcana" :key="a.key" class="slot-row arcanum">
          <span class="slot-lvl" title="Mystic Arcanum: one casting of a spell of this level per long rest"><small class="slot-kind">Arcanum</small>{{ ORD[a.level] }}</span>
          <span class="pips"><button class="pip" :class="{ on: !a.used }" :title="a.used ? 'Get it back' : 'Use it'" @click="pip(a, 0)" /></span>
          <span v-flash="1 - a.used" class="slot-left">{{ 1 - a.used }} / 1</span>
        </div>
        </div>
        <p v-if="!shownSlots.length && !arcana.length" class="muted small">{{ classesKnown ? 'Their classes give no spell slots.' : 'No slots yet: click Edit to set them.' }}</p>
        <p v-if="focusTypes.length" class="small sbk-focus-line"><span class="muted">Focus</span> <b class="tip" :class="{ muted: !focuses.length }" :data-tip="`${focusTypes.map(focusWords).join(' or ')} (or a component pouch): held instead of a spell's materials that have no cost`">{{ focuses.length ? focuses.map(x => x.name).join(', ') : `no ${focusTypes.map(focusWords).join(' or ')}` }}</b></p>
        <SlotHelpers v-if="owner && !editSlots" :pc="owner" />
      </section>
      </template>
      <!-- the book's spells: a check caster's (Shadowdark) only list, on the page; else a dialog like the class list's
           (the side column is the slots', to stay in view) -->
      <Teleport defer to="#sbk-book-host" :disabled="byChecks">
      <ModalFrame v-if="showBook && (byChecks || bookOpen)" :inline="byChecks" class="sbk-class-modal sbk-book-modal" aria-label="Known spells" title="Known spells" @close="bookOpen = false">
      <!-- a short screen: the count and Find in the dialog's head, the list gets the room -->
      <template v-if="short && !byChecks" #actions>
        <span class="muted small sbk-head-hint">{{ knownList.length }} in the book</span>
        <FilterBar v-model="knownQ" tag="span" class="sbk-find" input-class="sbk-search" placeholder="Find…" label="Find a known spell" :total="knownList.length" :threshold="1" />
      </template>
      <section class="sbk-list" :class="{ card: byChecks }">
        <h3 v-if="!short || byChecks"><template v-if="byChecks">Known spells </template><span class="muted small">{{ knownList.length }}<template v-if="!byChecks"> in the book</template></span>
          <FilterBar v-model="knownQ" tag="span" class="sbk-find" input-class="sbk-search" placeholder="Find…" label="Find a known spell" :total="knownList.length" :threshold="1" />
        </h3>
        <p v-if="byChecks && fromSheet" class="sbk-head-stats sbk-check-line"><span class="muted" title="Cast with">{{ fromSheet.ability.toUpperCase() }}</span><span title="A spellcasting check: d20 + this against 10 + the spell's tier">Check <b v-flash="fromSheet.attack">{{ signed(fromSheet.attack) }}</b></span><span>DC <b>10 + tier</b></span><span v-if="mishaps.length">Natural 1: <template v-for="(id, i) in mishaps" :key="id"><template v-if="i"> · </template><EntryLink :id="id" /></template></span></p>
        <p v-if="byChecks && focusTypes.length" class="small sbk-focus-line"><span class="muted">Focus</span> <b class="tip" :class="{ muted: !focuses.length }" :data-tip="`${focusTypes.map(focusWords).join(' or ')} (or a component pouch): held instead of a spell's materials that have no cost`">{{ focuses.length ? focuses.map(x => x.name).join(', ') : `no ${focusTypes.map(focusWords).join(' or ')}` }}</b></p>
        <ScrollTable v-if="knownList.length" capped class="sbk-scroll">
        <SpellPickTable :spells="knownShown" :level-head="levelHead" :level-of="knownLevel" :row-class="knownRow" :info="knownRows" @open="shown = $event">
          <template #actions="{ e, r: k }">
            <span v-if="k.isFree" class="muted small" :title="`In the spellbook for free, from ${k.free}`">{{ k.free }}</span>
            <template v-if="byChecks">
              <span class="small" :class="{ muted: k.lost || k.locked }" :title="k.checkTitle">DC {{ k.dc }}<template v-if="k.adv"> adv.</template></span>
              <input v-if="k.locked" class="sbk-why" :value="book.locked![e.id]" placeholder="why: penance…" aria-label="Why it's locked" @change="why(e.id, ($event.target as HTMLInputElement).value)" />
              <button class="chip-btn small" :class="{ on: k.lost || k.locked, locked: k.locked }" :title="k.stateTip" @click="cycleSpell(e.id)">{{ k.locked ? 'Locked' : k.lost ? 'Lost' : 'Ready' }}</button>
            </template>
            <span v-else-if="k.cantrip" class="muted small" title="Cantrips are always ready">cantrip</span>
            <span v-else-if="k.given" class="muted small" :title="`Always prepared: from ${k.given.from}`">always</span>
            <ToggleChip v-else class="small" :on="k.prepared" :disabled="!k.prepared && atLimit" :title="k.prepareTitle" @toggle="k.prepared ? unprepare(e.id) : prepare(e.id)">{{ k.prepared ? 'Prepared' : 'Prepare' }}</ToggleChip>
            <!-- Ritual Adept: a Wizard casts a ritual from the book without preparing it -->
            <button v-if="k.ritual" class="chip-btn" title="Cast it as a ritual from the book: 10 minutes longer, no slot, no need to prepare it" @click="castRitual(e)">Ritual</button>
          </template>
          <template #remove="{ e, r: k }"><button v-if="!k.isFree" class="link-btn x" title="Remove from the spellbook" @click="forget(e.id)"><Ico n="close" /></button></template>
        </SpellPickTable>
        <p v-if="!knownShown.length" class="muted small">No known spell matches.</p>
        </ScrollTable>
        <p v-else class="muted small">No spells in the book yet.</p>
        <EntryPicker add dropdown :types="['spell']" :who="owner ?? undefined" :exclude="book.known" :only="bookOffer" :no-create="playerMode" :placeholder="bookOffer ? `Add a ${className(bookClasses[0].class)} spell to the book…` : 'Add a spell to the book…'" @pick="learn" />
      </section>
      </ModalFrame>
      </Teleport>
      </div>

      <!-- the right-hand column: prepared spells, then the spells the character's items grant -->
      <div class="sbk-col">
      <section v-if="!byChecks && (!noCasting || preparedList.length)" class="card sbk-list">
        <h3>Prepared spells <span class="muted small" :class="{ over: full }" title="Cantrips and always-prepared spells don't count">{{ preparedCount }}<template v-if="preparedLimit != null"> / {{ preparedLimit }}</template><template v-if="alwaysCount"> + {{ alwaysCount }} always</template></span>
          <span v-if="fromSheet && !noCasting" class="sbk-head-stats"><span class="muted" title="Cast with (from the character sheet)">{{ fromSheet.ability.toUpperCase() }}</span><span>Attack <b v-flash="fromSheet.attack">{{ signed(fromSheet.attack) }}</b></span><span>Save DC <b v-flash="fromSheet.dc">{{ fromSheet.dc }}</b></span></span>
          <span v-else-if="!noCasting" class="sbk-head-stats" :title="caster ? 'The character sheet has no casting ability yet: the numbers are typed here' : 'No current character: the world’s book, with numbers typed here'"><label>Attack <input type="number" :value="book.attackBonus" aria-label="Spell attack" @change="setNum('attackBonus', ($event.target as HTMLInputElement).value)" /></label><label>Save DC <input type="number" :value="book.saveDC" aria-label="Save DC" @change="setNum('saveDC', ($event.target as HTMLInputElement).value)" /></label></span>
          <!-- the class list, to learn and prepare from (also in the More menu) -->
          <button v-if="listClasses.length && !ro" type="button" class="link-btn" title="The class list: learn cantrips, prepare spells" @click="classOpen = true"><AppIcon ui="spellbook" /> Class spells…</button>
          <button v-if="showBook" type="button" class="link-btn" title="The spells in the book: add, prepare, remove" @click="bookOpen = true"><AppIcon ui="spellbook" /> Known spells…</button></h3>
        <table v-if="preparedList.length" class="grid sbk-t-prep">
          <thead><tr><th>Spell</th><th>{{ levelHead }}</th><th>Casting time</th><th>Duration</th><th>Attack / save</th><th title="Concentration · Ritual · Material components">C/R/M</th><th></th><th></th></tr></thead>
          <tbody>
            <tr v-for="p in preparedRows" :key="p.e.id" :title="p.title">
              <td>
                <span v-if="p.cantrip" class="link-btn always" aria-hidden="true" />
                <button v-else-if="p.onlyGiven" class="link-btn always on" disabled :title="`Always prepared: from ${p.given!.from}`"><AppIcon ui="star" /></button>
                <button v-else class="link-btn always" :class="{ on: p.always }" :title="p.alwaysTitle" @click="toggleAlways(p.e.id)"><AppIcon ui="star" /></button>
                <SpellLink :id="p.e.id" @open="shown = $event" />
                <span v-if="p.given" class="muted small sbk-from" :title="p.given.how === 'atWill' ? 'At will: no slot needed' : 'Always prepared: cast with your own spell slots'"> · {{ p.given.from }}</span>
                <div class="sbk-sub muted small">{{ p.sub }}</div>
              </td>
              <td>{{ p.level }}</td>
              <td :title="p.castTitle">{{ p.cast }}</td>
              <td>{{ p.e.fields.duration ?? '' }}</td>
              <td class="sbk-check" :class="{ 'sbk-type': !p.isCheck }">{{ p.check }}<div v-if="p.rolls" class="sbk-rolls">{{ p.rolls }}</div></td>
              <td class="sbk-crm">{{ p.crm }}<span v-if="p.material" class="sbk-m tip" :class="p.material.cls" :data-tip="p.material.tip">M</span></td>
              <td class="sbk-actions sbk-states">
                <ToggleChip v-if="caster && p.e.fields.concentration && !p.switchable" :on="p.concentrating" :title="p.concentrating ? 'Concentrating on it. Click to end it' : 'Concentrate on it: any other concentration spell ends'" @toggle="toggleConc(p.e)">{{ p.concentrating ? 'Concentrating' : 'Concentrate' }}</ToggleChip>
                <ToggleChip v-if="p.switchable" :on="p.on" :title="p.on ? 'Active: the sheet counts its effects. Click to end it' : 'Switch it on: the sheet counts its effects until you end it or take a long rest'" @toggle="toggleOn(p.e)">{{ p.on ? 'Active' : 'On' }}</ToggleChip>
              </td>
              <!-- casting: a column of its own at the end, so the Cast buttons line up -->
              <td class="sbk-actions">
                <span v-if="p.spellLevel && p.given?.how === 'atWill' && p.onlyGiven" class="muted small" title="Cast without a spell slot">at will</span>
                <span v-else-if="p.spellLevel" class="cast-wrap">
                  <CastButtons :can-cast="p.canCast" :free-tip="p.freeTip" @cast="cast(p.e)" @free="castFree(p.e)"><button v-if="p.higher.length || p.e.fields.ritual" class="chip-btn cast-more" :aria-expanded="upcastOf === p.e.id" :title="p.e.fields.ritual ? 'Cast as a ritual, or with a higher slot' : 'Cast with a higher slot'" @click="upcastOf = upcastOf === p.e.id ? null : p.e.id"><Ico n="caret" /></button></CastButtons>
                  <Teleport to="body" :disabled="!short"><span v-if="upcastOf === p.e.id" class="cast-menu" :class="{ sheet: short }" role="menu">
                    <button v-if="p.e.fields.ritual" type="button" class="menu-row" role="menuitem" @click="castRitual(p.e)">
                      <b>As a ritual</b> <span class="muted small">10 minutes longer, no slot</span>
                    </button>
                    <button v-for="r in p.higher" :key="r.key" type="button" class="menu-row" role="menuitem" @click="cast(p.e, r)">
                      <b>{{ r.kind === 'pact' ? 'Pact ' : '' }}{{ ORD[r.level] }}</b> <span class="muted small">({{ r.max - r.used }} left)</span> <span class="small">{{ rollsAt(p.e, r.level) }}</span>
                    </button>
                  </span></Teleport>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="muted small">{{ showBook ? 'Prepare spells from Known spells… above.' : listClasses.length ? 'Prepare spells from Class spells… above.' : 'No spells prepared.' }}</p>
      </section>
      <section v-if="granted.length || innate.length" class="card sbk-list sbk-items">
        <h3>{{ !innate.length ? 'From items' : !granted.length ? 'From species and features' : 'From items, species and features' }} <span class="muted small">{{ granted.length + innate.length }}</span>

        </h3>
        <table class="grid sbk-t-inn">
          <thead><tr><th>Spell</th><th>{{ levelHead }}</th><th>From</th><th>How</th><th>Casting time</th><th>Range</th><th>Attack / save</th><th></th></tr></thead>
          <tbody>
            <tr v-for="c in grantedRows" :key="c.key" :class="{ dim: !c.g.ready }">
              <td><SpellLink :id="c.g.spell.spell" @open="shown = $event" /></td>
              <td>{{ c.level }}</td>
              <td><EntryLink :id="c.g.item.id" /></td>
              <td><span v-flash="c.left">{{ c.g.status }}</span></td>
              <td>{{ c.cast }}</td>
              <td>{{ c.range }}</td>
              <td class="sbk-check">{{ c.check }}<div v-if="c.rolls" class="sbk-rolls">{{ c.rolls }}</div></td>
              <td class="sbk-actions">
                <template v-if="c.g.spell.how === 'prepared'"><span class="muted small" title="Cast with your own spell slots, from Prepared spells' Cast or the slots above">own slots</span></template>
                <template v-else-if="c.g.spell.how === 'atWill'"><span class="muted small">at will</span></template>
                <button v-else-if="c.g.ready" class="chip-btn" :title="c.g.spell.how === 'charges' ? 'Spend the charges' : 'Mark it used until the rest'" @click="castItem(c.g)">Cast</button>
                <button v-else-if="c.g.spell.how !== 'charges'" class="link-btn small" title="Give this use back" @click="giveBack(c.g)"><Ico n="undo" /></button>
                <span v-else class="muted small">no charges</span>
              </td>
            </tr>
            <template v-for="row in innateRows" :key="row.key">
            <tr v-if="row.group" class="sbk-group">
              <td colspan="8"><button class="link-btn" :aria-expanded="openGroups.has(row.key)" @click="toggleGroup(row.key)"><Ico :n="openGroups.has(row.key) ? 'caret' : 'caretRight'" /> {{ row.key }}</button>
                <span class="muted small"> {{ row.count }} spells, always prepared: {{ row.names }}</span></td>
            </tr>
            <tr v-else-if="row.x" :class="{ dim: !row.x.ready }">
              <td><SpellLink :id="row.x!.spell.spell" @open="shown = $event" /></td>
              <td>{{ row.cols!.level }}</td>
              <td>{{ row.x!.from }}</td>
              <td><span v-flash.neutral="row.x!.ready">{{ row.x!.status }}</span></td>
              <td>{{ row.cols!.cast }}</td>
              <td>{{ row.cols!.range }}</td>
              <td class="sbk-check">{{ row.cols!.check }}<div v-if="row.cols!.rolls" class="sbk-rolls">{{ row.cols!.rolls }}</div></td>
              <td class="sbk-actions">
                <template v-if="row.x!.spell.how === 'prepared'"><span class="muted small" title="Always prepared; cast with your own spell slots">own slots</span></template>
                <template v-else-if="row.x!.spell.how === 'atWill'"><span class="muted small">at will</span></template>
                <button v-else-if="row.x!.ready" class="chip-btn" title="Mark it used until the rest" @click="castInnate(row.x!)">Cast</button>
                <button v-else class="link-btn small" title="Give this use back" @click="castInnate(row.x!, true)"><Ico n="undo" /></button>
              </td>
            </tr>
            </template>
          </tbody>
        </table>
      </section>
      </div>
    </div>

    <!-- the class's spell list, to learn and prepare from: a dialog (More menu → Class spells…), since spells are
         rarely changed during play -->
    <ModalFrame v-if="classOpen && listClasses.length" class="sbk-class-modal" aria-label="Class spells" title="Class spells" @close="classOpen = false">
      <!-- a short screen: how the list changes and Find in the dialog's head, the list gets the room -->
      <template v-if="short" #actions>
        <span class="muted small sbk-head-hint">{{ classHint }}</span>
        <FilterBar v-model="classQ" tag="span" class="sbk-find" input-class="sbk-search" placeholder="Find…" label="Find a spell on the class list" />
      </template>
      <section class="sbk-list sbk-classlist">
        <h3 v-if="!short"><span class="muted small">{{ classHint }}</span>
          <FilterBar v-model="classQ" tag="span" class="sbk-find" input-class="sbk-search" placeholder="Find…" label="Find a spell on the class list" />
        </h3>
        <ScrollTable capped class="sbk-scroll">
        <SpellPickTable :spells="classShown" :level-head="levelHead" :level-of="classLevel" :row-class="classRow" :info="classRows" @open="shown = $event">
          <template #actions="{ e, r: c }">
            <span v-if="c.given" class="muted small" :title="`Always prepared: from ${c.given.from}`">always</span>
            <ToggleChip v-else-if="c.cantrip" :on="c.known" @toggle="learnCantrip(e.id)">{{ c.known ? 'Known' : 'Learn' }}</ToggleChip>
            <ToggleChip v-else :on="c.prepared" :disabled="!c.prepared && atLimit" :title="!c.prepared && atLimit ? `${preparedLimit} of ${preparedLimit} prepared: unprepare one first` : undefined" @toggle="togglePrepared(e.id)">{{ c.prepared ? 'Prepared' : 'Prepare' }}</ToggleChip>
          </template>
        </SpellPickTable>
        <p v-if="!classShown.length" class="muted small">{{ classQ ? 'No spell by that name.' : 'The world has no spells for this class (a spell\'s Classes field lists who can cast it).' }}</p>
        </ScrollTable>
      </section>
    </ModalFrame>
    <div id="sbk-book-host" />
    <SummonDialog v-if="summonAsk" :spell="summonAsk.spell" :level="summonAsk.level" :attack="attack" :dc="dc" :in-fight="inFight" @close="summonAsk = null" @summon="summonPicked" />
    <EntryPopup v-if="shown" :id="shown" page edit @close="shown = null">
      <template #actions>
        <button v-if="!isPrepared(shown)" class="chip-btn" @click="prepare(shown!)">Prepare</button>
        <template v-else>
          <CastButtons v-if="shownEntry && spellLevel(shownEntry)" :can-cast="canCast(shownEntry)" :free-tip="freeTip(shownEntry)" @cast="cast(shownEntry)" @free="castFree(shownEntry)" />
          <button class="chip-btn" @click="unprepare(shown!)">Unprepare</button>
        </template>
      </template>
    </EntryPopup>
    </fieldset>
  </div>
</template>
