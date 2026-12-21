<script setup lang="ts">
// An NPC's or creature's 5e-style stat block for one rule preset (fields.stats[presetId], StatsCard), edited in the
// block itself: laid out as read mode prints it (Statblock.vue, the same .statblock look), each value an input where
// its text is. Lines and sections with nothing in them aren't drawn; an "Add" row brings them in (useParts), and a
// line's × takes it out again. Worked-out numbers (modifiers, XP, the hit dice's average, passive Perception, a save's
// bonus) are hints, never inputs. The free-text parts of the stored statblock ("30 ft., fly 30 ft. (hover)",
// "perception +5") are read into inputs and written back the same way. Styles: styles/app/inplace.css.
import SuggestInput from '../ui/SuggestInput.vue'
import LinkTextarea from './LinkTextarea.vue'
import Dropdown from '../ui/Dropdown.vue'
import { computed, ref } from 'vue'
import { useParts } from '../../composables/useParts'
import { fieldOptions, listOptions } from '../../data/store'
import { presets } from '../../rules/rules'
import { creatureTypeOptions, typeIdOf, typeLine, typeParts } from '../../combat/creatureType'
import type { Abilities, Entry, Feature, Statblock } from '../../model/types'
import { TYPES, isEmpty } from '../../model/schema'
import { statBlocks, xpFor } from '../../combat/encounter'
import { putBlock } from '../../combat/blockEdit'
import TokenField from './TokenField.vue'
import EntryPicker from './EntryPicker.vue'
import EntryLink from '../entry/EntryLink.vue'
import SegButtons from '../ui/SegButtons.vue'
import MoveButtons from '../ui/MoveButtons.vue'
import { attackText, statProblems } from '../../combat/creatures'
import { ABILITY_KEYS, ABILITY_NAME, ALIGNMENTS, SENSE_TYPES, SPEED_TYPES, SKILLS as SKILL_LIST, crProf, mod, signed, type Ability } from '../../model/dnd'
import type { StatAttack } from '../../model/types'
import { inputValue as val, numberOrNone, inputNumberOrNone, bonusOrNone } from '../../app/dom'

const props = defineProps<{ entry: Entry; presetId: string }>()
const sb = computed<Statblock>(() => statBlocks(props.entry)[props.presetId] ?? {})
/** The block's preset: whose conditions it names. */
const rules = computed(() => presets.value.find(p => p.id === props.presetId))

/** A spell summon's level numbers: without the spell's level there is nothing to count from. */
function setLevel(k: 'base' | 'ac' | 'hp', v: number | undefined) {
  const next = { ...(sb.value.spellLevel ?? { base: 0 }), [k]: v }
  if (!next.ac) delete next.ac
  if (!next.hp) delete next.hp
  set('spellLevel', next.base ? next : undefined)
}
function set<K extends keyof Statblock>(key: K, v: Statblock[K] | undefined) {
  const next: Statblock = { ...sb.value }
  if (isEmpty(v)) delete next[key]
  else next[key] = v
  putBlock(props.entry, props.presetId, next)
}

// ---- identity: size, type (+ tags in brackets), alignment ----
/** The world's sizes (the Lists page); a statblock keeps the word. */
const SIZES = computed(() => listOptions('size').map(o => o.label))
const sizeIs = (s: string) => (sb.value.size ?? '').toLowerCase() === s.toLowerCase()
/** The type list's option and the tags typed after it (combat/creatureType.ts stores and reads them). */
const TYPE_OPTIONS = computed(() => creatureTypeOptions())
const typeValue = computed(() => typeIdOf(sb.value.creatureType))
const typeTags = computed(() => typeParts(sb.value.creatureType).tags)
const setType = (base: string, tags: string) => set('creatureType', typeLine(base, tags))
const CREATURE_ALIGNMENTS = [...ALIGNMENTS, 'any alignment']

// ---- challenge ----
const CRS = ['0', '1/8', '1/4', '1/2', ...Array.from({ length: 30 }, (_, i) => String(i + 1))]
const prof = computed(() => crProf(sb.value.cr))

// ---- abilities ----
const modOf = (k: Ability) => mod(sb.value.abilities?.[k] ?? 10)
/** "+2", "-1": with a plain hyphen, since the statblock text is read back as numbers. */
const signedText = (n: number) => signed(n, '-')
function setAbility(k: Ability, raw: string) {
  const a: Abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...(sb.value.abilities ?? {}) }
  a[k] = raw === '' ? 10 : Number(raw)
  set('abilities', a)
}

// ---- hit points: the average of the hit dice, one click away ----
const hitDiceAvg = computed(() => {
  const m = (sb.value.hitDice ?? '').replace(/\s/g, '').match(/^(\d+)d(\d+)([+-]\d+)?$/i)
  return m ? Math.floor((Number(m[1]) * (Number(m[2]) + 1)) / 2) + Number(m[3] ?? 0) : undefined
})

// ---- "name +N" lists: skills and saving throws ----
const SKILLS: Record<string, Ability> = Object.fromEntries(SKILL_LIST.map(s => [s.name, s.ability]))
type Bonus = { name: string; n: number | null }
const parseBonuses = (s?: string): Bonus[] => (s ?? '').split(',').map(t => t.trim()).filter(Boolean).map(t => {
  const m = t.match(/^(.*?)\s*([+-]\s*\d+)$/)
  return m ? { name: m[1], n: Number(m[2].replace(/\s/g, '')) } : { name: t, n: null }
})
const writeBonuses = (list: Bonus[]) => list.filter(b => b.name.trim()).map(b => (b.n == null ? b.name.trim() : `${b.name.trim()} ${signedText(b.n)}`)).join(', ') || undefined
const skills = computed(() => parseBonuses(sb.value.skills))
const skillOn = (s: string) => skills.value.find(b => b.name.toLowerCase() === s.toLowerCase())
/** The skills it has, in the list's order. */
const skillsOn = computed(() => Object.keys(SKILLS).filter(s => skillOn(s)))
/** A bonus as the block prints it ("+6"); typed back with or without its sign. */
const bonusText = (n: number | null | undefined) => (n == null ? '' : signedText(n))
const skillSuggest = (s: string) => modOf(SKILLS[s]) + prof.value
/** A skill typed or picked in the box: added when it's one of the skills (any case), and the box empties. */
function addSkill(ev: Event) {
  const el = ev.target as HTMLInputElement, name = Object.keys(SKILLS).find(k => k.toLowerCase() === el.value.trim().toLowerCase())
  if (name && !skillOn(name)) { toggleSkill(name); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })) }
}
function toggleSkill(s: string) {
  set('skills', writeBonuses(skillOn(s) ? skills.value.filter(b => b.name.toLowerCase() !== s.toLowerCase()) : [...skills.value, { name: s, n: skillSuggest(s) }]))
}
/** A bonus typed: emptied, it's none; not a number, the box shows the old one again. */
function typedBonus(ev: Event, old: number | null | undefined) {
  const n = bonusOrNone(val(ev))
  if (n === undefined) (ev.target as HTMLInputElement).value = bonusText(old)
  return n
}
function setSkillBonus(s: string, ev: Event) { const n = typedBonus(ev, skillOn(s)?.n); if (n !== undefined) set('skills', writeBonuses(skills.value.map(b => (b.name.toLowerCase() === s.toLowerCase() ? { ...b, n } : b)))) }

const saves = computed(() => parseBonuses(sb.value.saves))
const saveOf = (k: Ability) => saves.value.find(b => b.name.toLowerCase().startsWith(k))
function toggleSave(k: Ability) {
  const label = k[0].toUpperCase() + k.slice(1)
  const next = saveOf(k) ? saves.value.filter(b => b !== saveOf(k)) : [...saves.value, { name: label, n: modOf(k) + prof.value }]
  next.sort((a, b) => ABILITY_KEYS.findIndex(x => a.name.toLowerCase().startsWith(x)) - ABILITY_KEYS.findIndex(x => b.name.toLowerCase().startsWith(x)))
  set('saves', writeBonuses(next))
}
function setSaveBonus(k: Ability, ev: Event) { const n = typedBonus(ev, saveOf(k)?.n); if (n !== undefined) set('saves', writeBonuses(saves.value.map(b => (b === saveOf(k) ? { ...b, n } : b)))) }

// ---- distances: speed and senses ("30 ft., fly 30 ft. (hover)", "darkvision 60 ft., passive Perception 15") ----
type Dist = { n?: number; note?: string }
function parseDistances(s: string | undefined, modes: string[], plain?: string) {
  const out: Record<string, Dist> = {}
  const rest: string[] = []
  let passive: number | undefined
  for (const raw of (s ?? '').split(',').map(t => t.trim()).filter(Boolean)) {
    const p = raw.match(/^passive\s+perception\s*(\d+)/i)
    if (p) { passive = Number(p[1]); continue }
    const m = raw.match(/^([a-z]+)?\s*(\d+)\s*ft\.?\s*([a-z]+)?\s*(.*)$/i)
    const mode = m && (m[1] ?? m[3] ?? plain)?.toLowerCase().replace(/^flying$/, 'fly')
    if (m && mode && modes.includes(mode) && !out[mode]) {
      const note = (m[1] ? [m[3], m[4]] : [m[4]]).filter(Boolean).join(' ').trim()
      out[mode] = { n: Number(m[2]), note: note || undefined }
    } else rest.push(raw)
  }
  return { out, rest, passive }
}
function writeDistances(out: Record<string, Dist>, modes: string[], plain: string | undefined, rest: string[], passive?: number) {
  const parts = modes.filter(k => out[k]?.n != null).map(k => `${k === plain ? '' : k + ' '}${out[k].n} ft.${out[k].note ? ' ' + out[k].note : ''}`)
  if (passive != null) parts.push(`passive Perception ${passive}`)
  return [...parts, ...rest].join(', ') || undefined
}
const SPEEDS = [...SPEED_TYPES]
const speed = computed(() => parseDistances(sb.value.speed, SPEEDS, 'walk'))
function setSpeed(mode: string, patch: Dist) {
  const p = speed.value
  const cur = { ...(p.out[mode] ?? {}), ...patch }
  const out = { ...p.out, [mode]: cur }
  if (cur.n == null) delete out[mode]
  set('speed', writeDistances(out, SPEEDS, 'walk', p.rest))
}
const hover = computed(() => /hover/i.test(speed.value.out.fly?.note ?? ''))
function toggleHover() {
  const note = speed.value.out.fly?.note ?? ''
  setSpeed('fly', { note: hover.value ? note.replace(/\(?hover\)?/i, '').trim() || undefined : [note, '(hover)'].filter(Boolean).join(' ') })
}

const SENSES = [...SENSE_TYPES]
const senses = computed(() => parseDistances(sb.value.senses, SENSES))
function setSense(mode: string, raw: string) {
  const p = senses.value
  const out = { ...p.out }
  const n = numberOrNone(raw)
  if (n == null) delete out[mode]; else out[mode] = { ...(out[mode] ?? {}), n }
  set('senses', writeDistances(out, SENSES, undefined, p.rest, p.passive))
}
function setPassive(raw: string) { const p = senses.value; set('senses', writeDistances(p.out, SENSES, undefined, p.rest, numberOrNone(raw))) }
const passiveSuggest = computed(() => 10 + (skillOn('Perception')?.n ?? modOf('wis')))
function setRest(which: 'speed' | 'senses', v?: string) {
  const extra = (v ?? '').split(',').map(t => t.trim()).filter(Boolean)
  if (which === 'speed') set('speed', writeDistances(speed.value.out, SPEEDS, 'walk', extra))
  else set('senses', writeDistances(senses.value.out, SENSES, undefined, extra, senses.value.passive))
}

/** Speed and sense modes drawn: those with a number, and those just added (empty yet); walk always. */
const openModes = ref(new Set<string>())
const speedShown = computed(() => SPEEDS.filter(m => m === 'walk' || speed.value.out[m] || openModes.value.has('speed:' + m)))
const speedAddable = computed(() => SPEEDS.filter(m => !speedShown.value.includes(m)))
const sensesShown = computed(() => SENSES.filter(m => senses.value.out[m] || openModes.value.has('sense:' + m)))
const sensesAddable = computed(() => SENSES.filter(m => !sensesShown.value.includes(m)))
const openMode = (k: string) => { openModes.value = new Set([...openModes.value, k]) }
function dropMode(k: string) {
  const s = new Set(openModes.value); s.delete(k); openModes.value = s
  const [kind, m] = k.split(':')
  if (kind === 'speed') setSpeed(m, { n: undefined }); else setSense(m, '')
}

// ---- the lines under the abilities, drawn when they have something or were just added ----
type LineKey = 'skills' | 'vulnerabilities' | 'resistances' | 'immunities' | 'conditionImmunities' | 'senses' | 'languages' | 'summon'
const LINE_LABEL: Record<LineKey, string> = { skills: 'skills', vulnerabilities: 'vulnerabilities', resistances: 'resistances', immunities: 'immunities', conditionImmunities: 'condition immunities', senses: 'senses', languages: 'languages', summon: 'summoned by a spell' }
const LINE_KEYS = Object.keys(LINE_LABEL) as LineKey[]
const lineField = (k: LineKey): keyof Statblock => (k === 'summon' ? 'spellLevel' : k)
const lines = useParts(LINE_KEYS, k => !isEmpty(sb.value[lineField(k)]), { onClose: k => set(lineField(k), undefined) })
const lineOn = (k: LineKey) => lines.shown.value.includes(k)

// ---- damage and conditions ----
/** The world's damage types and languages (the Lists page), as words; languages with the statblock's usual extras. */
const DAMAGE = computed(() => fieldOptions(TYPES.item.fields.find(x => x.key === 'damageType')).map(o => o.label))
const LANGS = computed(() => [...listOptions('language').map(o => o.label), 'telepathy 60 ft.', "understands Common but can't speak"])
const NONMAGICAL = 'bludgeoning, piercing, and slashing from nonmagical attacks'
/** The lines edited as chips. Condition immunities are stored as condition ids and edited by name, under the block's
 * preset (a word that names none stays as typed). */
type TokenKey = 'vulnerabilities' | 'resistances' | 'immunities' | 'conditionImmunities'
const TOKEN_LINES = computed<[TokenKey, string, string[]][]>(() => [
  ['vulnerabilities', 'Damage Vulnerabilities', DAMAGE.value], ['resistances', 'Damage Resistances', [...DAMAGE.value, NONMAGICAL]],
  ['immunities', 'Damage Immunities', [...DAMAGE.value, NONMAGICAL]], ['conditionImmunities', 'Condition Immunities', resistableConditionIds(rules.value).map(x => conditionName(x, rules.value))],
])
const tokenText = (k: TokenKey) => (k === 'conditionImmunities' ? (sb.value.conditionImmunities ?? []).map(x => conditionName(x, rules.value)).join(', ') || undefined : sb.value[k])
function setTokens(k: TokenKey, v: string | undefined) {
  if (k === 'conditionImmunities') set(k, v ? conditionIdsFromText(v, rules.value) : undefined)
  else set(k, v)
}

// ---- features: traits, actions, … a section each, as the block prints them (Spellcasting after the actions) ----
type FeatKey = 'traits' | 'actions' | 'bonusActions' | 'reactions' | 'legendary' | 'lair'
const FEATS: [FeatKey, string, string][] = [['traits', 'Traits', 'trait'], ['actions', 'Actions', 'action'], ['bonusActions', 'Bonus Actions', 'bonus action'], ['reactions', 'Reactions', 'reaction'], ['legendary', 'Legendary Actions', 'legendary action'], ['lair', 'Lair Actions', 'lair action']]
const feats = (k: FeatKey) => (sb.value[k] as Feature[] | undefined) ?? []
function setFeat(k: FeatKey, i: number, patch: Partial<Feature>) { set(k, feats(k).map((f, j) => (j === i ? { ...f, ...patch } : f))) }
function addFeat(k: FeatKey) { set(k, [...feats(k), { name: '', text: '' }]) }
function removeFeat(k: FeatKey, i: number) { set(k, feats(k).filter((_, j) => j !== i)) }
function moveFeat(k: FeatKey, i: number, d: number) {
  const list = [...feats(k)]
  const j = i + d
  if (j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j], list[i]]
  set(k, list)
}
/** The sections drawn (those with something in them) and the ones the "Add a section" row offers. */
/** What's drawn, in the block's order: the sections with something in them, and Spellcasting after the actions. */
const drawn = computed<[FeatKey | 'spellcasting', string, string][]>(() => FEATS.flatMap(x => [
  ...(feats(x[0]).length ? [x] : []),
  ...(x[0] === 'actions' && sc.value ? [['spellcasting', 'Spellcasting', 'list'] as [FeatKey | 'spellcasting', string, string]] : []),
]))
const sectionsAddable = computed(() => FEATS.filter(([k]) => !feats(k).length))
const ATTACK = 'Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.'

// ---- an action that's an attack: its line written from these ----
const ATTACK_TABS: FeatKey[] = ['actions', 'bonusActions', 'reactions', 'legendary', 'lair']
function toggleAttack(k: FeatKey, i: number) {
  const f = feats(k)[i]
  if (f.attack) { setFeat(k, i, { attack: undefined, text: attackText(sb.value, f.attack) }); return }
  const a: StatAttack = { kind: 'melee', ability: modOf('dex') > modOf('str') ? 'dex' : 'str', reach: 5, dice: '1d6', type: 'Slashing' }
  setFeat(k, i, { attack: a, text: attackText(sb.value, a) })
}
function setAttack(k: FeatKey, i: number, p: Partial<StatAttack>) {
  const a = { ...feats(k)[i].attack!, ...p } as StatAttack
  for (const x of ['plus', 'extra', 'range', 'bonus'] as const) if (!a[x]) delete a[x]
  setFeat(k, i, { attack: a, text: attackText(sb.value, a) })
}
const DMG_TYPES = DAMAGE

const ATTACK_KINDS = [{ value: 'melee' as const, label: 'Melee' }, { value: 'ranged' as const, label: 'Ranged' }, { value: 'both' as const, label: 'Melee or ranged' }]

// ---- what imported text left behind ----
const problems = computed(() => statProblems(sb.value, rules.value))
function fixProblem(apply: (x: Statblock) => Statblock) {
  putBlock(props.entry, props.presetId, apply({ ...sb.value }))
}

// ---- spellcasting: the ability and the spells by how often ----
const SC_LABELS = ['At Will', '1/Day Each', '2/Day Each', '3/Day Each', 'Cantrips', '1st level', '2nd level', '3rd level']
const sc = computed(() => sb.value.spellcasting)
function setSc(p: Partial<NonNullable<Statblock['spellcasting']>> | null) {
  if (p === null) return set('spellcasting', undefined)
  set('spellcasting', { ability: 'cha', lists: [{ label: 'At Will', spells: [] }], ...(sc.value ?? {}), ...p })
}
function setList(i: number, p: Partial<{ label: string; spells: string[] }>) { setSc({ lists: sc.value!.lists.map((l, k) => (k === i ? { ...l, ...p } : l)) }) }
const addList = () => setSc({ lists: [...(sc.value?.lists ?? []), { label: '1/Day Each', spells: [] }] })
const removeList = (i: number) => setSc({ lists: sc.value!.lists.filter((_, k) => k !== i) })
import { conditionIdsFromText, conditionName, resistableConditionIds } from '../../rules/conditionList'
</script>

<template>
  <div class="creature-form">
    <!-- what imported text left behind, each with a fix -->
    <section v-if="problems.length" class="card cf-card lu-warn cf-problems">
      <b class="small">Check these</b>
      <div v-for="p in problems" :key="p.key" class="cf-problem small">{{ p.text }} <button type="button" class="chip-btn" @click="fixProblem(p.apply)">{{ p.fix }}</button></div>
    </section>

    <div class="statblock sb-edit">
      <!-- size, type (tags), alignment: the block's italic first line -->
      <div class="sb-sub">
        <Dropdown compact class="ip-dd" :value="SIZES.find(sizeIs) ?? sb.size ?? ''" aria-label="Size" @change="set('size', val($event) || undefined)">
          <option value="">size…</option>
          <option v-for="s in SIZES" :key="s" :value="s">{{ s }}</option>
          <option v-if="sb.size && !SIZES.some(sizeIs)" :value="sb.size">{{ sb.size }}</option>
        </Dropdown>
        <Dropdown compact class="ip-dd" :value="typeValue" aria-label="Type" @change="setType(val($event), typeTags)">
          <option value="">type…</option>
          <option v-for="o in TYPE_OPTIONS" :key="o.id" :value="o.id">{{ o.label }}</option>
          <option v-if="typeValue && !TYPE_OPTIONS.some(o => o.id === typeValue)" :value="typeValue">{{ typeValue }}</option>
        </Dropdown>
        (<input class="ip-in" :value="typeTags" placeholder="tags" aria-label="Type tags, in brackets" @change="setType(typeValue, val($event))" />),
        <SuggestInput class="ip-in" :value="sb.alignment ?? ''" :options="CREATURE_ALIGNMENTS" placeholder="alignment" aria-label="Alignment" @change="set('alignment', val($event).trim() || undefined)" />
      </div>
      <hr />

      <!-- toughness and movement -->
      <div class="sb-line"><b>Armor Class</b> <input type="number" min="0" class="ip-in ip-num" :value="sb.ac ?? ''" placeholder="—" aria-label="Armor class" @change="set('ac', inputNumberOrNone($event))" />
        (<input class="ip-in" :value="sb.acNote ?? ''" placeholder="natural armor" aria-label="What the armor class is from" @change="set('acNote', val($event).trim() || undefined)" />)</div>
      <div class="sb-line"><b>Hit Points</b> <input type="number" min="0" class="ip-in ip-num" :value="sb.hp ?? ''" placeholder="—" aria-label="Hit points" @change="set('hp', inputNumberOrNone($event))" />
        (<input class="ip-in" :value="sb.hitDice ?? ''" placeholder="4d8 + 4" aria-label="Hit dice" @change="set('hitDice', val($event).trim() || undefined)" />)
        <button v-if="hitDiceAvg != null && hitDiceAvg !== sb.hp" type="button" class="link-btn small" title="Use the average of the hit dice" @click="set('hp', hitDiceAvg)">= {{ hitDiceAvg }}</button></div>
      <div class="sb-line"><b>Speed</b>
        <template v-for="(m, i) in speedShown" :key="m">{{ i ? ', ' : ' ' }}<span class="ip-part">{{ m === 'walk' ? '' : m + ' ' }}<input type="number" step="5" min="0" class="ip-in ip-num" :value="speed.out[m]?.n ?? ''" :placeholder="m === 'walk' ? '30' : '—'" :aria-label="`${m} speed in feet`" @change="setSpeed(m, { n: inputNumberOrNone($event) })" /> ft.<label v-if="m === 'fly' && speed.out.fly" class="ip-check"><input type="checkbox" :checked="hover" @change="toggleHover" /> hover</label><button v-if="m !== 'walk'" type="button" class="ip-x" :title="`No ${m} speed`" @click="dropMode('speed:' + m)"><Ico n="close" /></button></span></template>
        <TokenField v-if="speed.rest.length" class="ip-tokens" :model-value="speed.rest.join(', ')" placeholder="Other…" @update:model-value="v => setRest('speed', v)" />
      </div>
      <p v-if="speedAddable.length" class="ip-add">Add: <template v-for="(m, i) in speedAddable" :key="m">{{ i ? ' · ' : '' }}<button type="button" class="link-btn" @click="openMode('speed:' + m)">{{ m }}</button></template></p>
      <hr />

      <!-- abilities: score, its modifier, and the saving throw it's proficient in -->
      <div class="sb-abilities ip-abilities">
        <div v-for="a in ABILITY_KEYS" :key="a" :title="ABILITY_NAME[a]">
          <b>{{ a.toUpperCase() }}</b>
          <span><input type="number" min="1" max="30" class="ip-in ip-num" :value="sb.abilities?.[a] ?? ''" placeholder="10" :aria-label="ABILITY_NAME[a]" @change="setAbility(a, val($event))" /> <span class="ip-hint">({{ signedText(modOf(a)) }})</span></span>
          <span class="ip-save">
            <button type="button" class="cf-save" :class="{ on: !!saveOf(a) }" :title="saveOf(a) ? 'Proficient in this saving throw (click to remove)' : 'Add a saving throw proficiency'" @click="toggleSave(a)">save</button>
            <input v-if="saveOf(a)" inputmode="numeric" class="ip-in ip-num" :value="bonusText(saveOf(a)!.n)" :aria-label="`${ABILITY_NAME[a]} saving throw bonus`" @change="setSaveBonus(a, $event)" />
          </span>
        </div>
      </div>
      <hr />

      <!-- the lines: drawn when they have something (or were just added), in the block's order -->
      <div v-if="lineOn('skills')" class="sb-line"><b>Skills</b>{{ ' ' }}
        <template v-for="(s, i) in skillsOn" :key="s">{{ i ? ', ' : '' }}<span class="ip-part" :title="`${s} (${SKILLS[s].toUpperCase()})`">{{ s }} <input inputmode="numeric" class="ip-in ip-num" :value="bonusText(skillOn(s)!.n)" :placeholder="signedText(skillSuggest(s))" :aria-label="`${s} bonus`" @change="setSkillBonus(s, $event)" /><button type="button" class="ip-x" :title="`Remove ${s}`" @click="toggleSkill(s)"><Ico n="close" /></button></span></template>{{ skillsOn.length ? ', ' : '' }}
        <SuggestInput class="ip-in" :options="Object.keys(SKILLS).filter(s => !skillOn(s))" placeholder="skill…" aria-label="Add a skill" @change="addSkill" />
        <button type="button" class="ip-x ip-line-x" title="Remove the skills" @click="lines.close('skills')"><Ico n="close" /></button></div>
      <template v-for="[k, label, opts] in TOKEN_LINES" :key="k">
        <div v-if="lineOn(k)" class="sb-line ip-token-line"><b>{{ label }}</b>
          <TokenField class="ip-tokens" :model-value="tokenText(k)" :suggestions="opts" placeholder="add…" @update:model-value="v => setTokens(k, v)" />
          <button type="button" class="ip-x ip-line-x" :title="`Remove the ${label.toLowerCase()}`" @click="lines.close(k)"><Ico n="close" /></button></div>
      </template>
      <div v-if="lineOn('senses')" class="sb-line"><b>Senses</b>{{ ' ' }}
        <template v-for="m in sensesShown" :key="m"><span class="ip-part">{{ m }} <input type="number" step="5" min="0" class="ip-in ip-num" :value="senses.out[m]?.n ?? ''" placeholder="—" :aria-label="`${m} in feet`" @change="setSense(m, val($event))" /> ft.<button type="button" class="ip-x" :title="`No ${m}`" @click="dropMode('sense:' + m)"><Ico n="close" /></button></span>, </template>
        <span class="ip-part">passive Perception <input type="number" class="ip-in ip-num" :value="senses.passive ?? ''" :placeholder="String(passiveSuggest)" aria-label="Passive Perception" @change="setPassive(val($event))" /></span>
        <button v-if="senses.passive !== passiveSuggest" type="button" class="link-btn small" title="10 + Perception" @click="setPassive(String(passiveSuggest))">= {{ passiveSuggest }}</button>
        <TokenField v-if="senses.rest.length" class="ip-tokens" :model-value="senses.rest.join(', ')" placeholder="Other…" @update:model-value="v => setRest('senses', v)" />
        <button type="button" class="ip-x ip-line-x" title="Remove the senses" @click="lines.close('senses')"><Ico n="close" /></button>
        <span v-if="sensesAddable.length" class="ip-add ip-add-inline">add <template v-for="(m, i) in sensesAddable" :key="m">{{ i ? ' · ' : '' }}<button type="button" class="link-btn" @click="openMode('sense:' + m)">{{ m }}</button></template></span></div>
      <div v-if="lineOn('languages')" class="sb-line ip-token-line"><b>Languages</b>
        <TokenField class="ip-tokens" :model-value="sb.languages" :suggestions="LANGS" placeholder="add…" @update:model-value="v => set('languages', v)" />
        <button type="button" class="ip-x ip-line-x" title="Remove the languages" @click="lines.close('languages')"><Ico n="close" /></button></div>
      <div class="sb-line"><b>Challenge</b>
        <Dropdown compact class="ip-dd" :value="sb.cr ?? ''" aria-label="Challenge" @change="set('cr', val($event) || undefined)">
          <option value="">—</option>
          <option v-for="c in CRS" :key="c" :value="c">{{ c }}</option>
          <option v-if="sb.cr && !CRS.includes(sb.cr)" :value="sb.cr">{{ sb.cr }}</option>
        </Dropdown>
        <span class="ip-hint">{{ xpFor(sb.cr) != null ? xpFor(sb.cr)!.toLocaleString() + ' XP · ' : '' }}proficiency {{ signedText(prof) }}</span></div>
      <!-- a spell's summon (summons.ts): AC and HP above are at the spell's own level; each slot level above adds these.
           Its text's "the spell's level", "your spell attack modifier" and "your spell save DC" are filled in when it's cast. -->
      <div v-if="lineOn('summon')" class="sb-line" title="For a spell's spirit (Summon Fiend's): AC and HP above are at the spell's own level"><b>Summoned</b>
        by a level <input type="number" min="1" max="9" class="ip-in ip-num" :value="sb.spellLevel?.base ?? ''" placeholder="—" aria-label="The spell's level" @change="setLevel('base', inputNumberOrNone($event))" /> spell; each level above:
        +<input type="number" min="0" class="ip-in ip-num" :value="sb.spellLevel?.ac ?? ''" placeholder="0" aria-label="AC per level above" @change="setLevel('ac', inputNumberOrNone($event))" /> AC,
        +<input type="number" min="0" class="ip-in ip-num" :value="sb.spellLevel?.hp ?? ''" placeholder="0" aria-label="HP per level above" @change="setLevel('hp', inputNumberOrNone($event))" /> HP
        <button type="button" class="ip-x ip-line-x" title="Not a spell's summon" @click="lines.close('summon')"><Ico n="close" /></button></div>
      <p v-if="lines.addable.value.length" class="ip-add">Add: <template v-for="(k, i) in lines.addable.value" :key="k">{{ i ? ' · ' : '' }}<button type="button" class="link-btn" @click="lines.open(k)">{{ LINE_LABEL[k] }}</button></template></p>

      <!-- what it can do: a section each, as the block prints them -->
      <template v-for="[key, title, one] in drawn" :key="key">
        <h4>{{ title }}</h4>
        <!-- spellcasting: the ability, the DC and attack worked out, the spells by how often -->
        <template v-if="key === 'spellcasting' && sc">
          <div class="ip-row small">
            <label>with <Dropdown compact :value="sc.ability" @change="setSc({ ability: val($event) as any })"><option v-for="a in ABILITY_KEYS" :key="a" :value="a">{{ ABILITY_NAME[a] }}</option></Dropdown></label>
            <span class="ip-hint">save DC {{ 8 + prof + modOf(sc.ability) }}, {{ signedText(prof + modOf(sc.ability)) }} to hit</span>
            <label class="ip-check"><input type="checkbox" :checked="!!sc.noMaterial" @change="setSc({ noMaterial: ($event.target as HTMLInputElement).checked || undefined })" /> no Material components</label>
            <button type="button" class="link-btn small" title="Remove its spellcasting" @click="setSc(null)">remove</button>
          </div>
          <div v-for="(l, i) in sc.lists" :key="i" class="cf-row cf-splist">
            <SuggestInput class="ip-in cf-sclabel" :value="l.label" :options="SC_LABELS" aria-label="How often" @change="setList(i, { label: val($event).trim() || 'At Will' })" />
            <span v-for="id in l.spells" :key="id" class="chip"><EntryLink :id="id" /><button type="button" class="link-btn" title="Remove" @click="setList(i, { spells: l.spells.filter(x => x !== id) })"><Ico n="close" /></button></span>
            <EntryPicker add :types="['spell']" :exclude="l.spells" placeholder="+ spell…" @pick="id => setList(i, { spells: [...l.spells, id] })" />
            <button type="button" class="ip-x" title="Remove this list" @click="removeList(i)"><Ico n="close" /></button>
          </div>
          <p class="ip-add"><button type="button" class="link-btn" @click="addList"><Ico n="plus" /> list of spells</button></p>
        </template>
        <template v-else-if="key !== 'spellcasting'">
        <template v-for="k in [key as FeatKey]" :key="k">
        <div v-if="k === 'legendary'" class="ip-row small">
          <label>Uses per round <input type="number" min="0" class="ip-in ip-num" :value="sb.legendaryUses ?? ''" placeholder="3" @change="set('legendaryUses', inputNumberOrNone($event))" /></label>
          <label>in its lair <input type="number" min="0" class="ip-in ip-num" :value="sb.legendaryLair ?? ''" placeholder="—" @change="set('legendaryLair', inputNumberOrNone($event))" /></label>
          <label title="Legendary Resistance: fails a save, succeeds instead">Legendary Resistance /day <input type="number" min="0" class="ip-in ip-num" :value="sb.legendaryResistance ?? ''" placeholder="—" @change="set('legendaryResistance', inputNumberOrNone($event))" /></label>
          <label>in its lair <input type="number" min="0" class="ip-in ip-num" :value="sb.legendaryResistanceLair ?? ''" placeholder="—" @change="set('legendaryResistanceLair', inputNumberOrNone($event))" /></label>
        </div>
        <p v-if="k === 'lair'" class="sb-feat sb-intro ip-hint">On initiative count 20 (losing ties) it takes one of these.</p>
        <div v-for="(f, i) in feats(k)" :key="k + i" class="sb-feat ip-feat">
          <div class="ip-feat-head">
            <input class="ip-in ip-feat-name" :value="f.name" placeholder="Name" :aria-label="`The ${one}'s name`" @change="setFeat(k, i, { name: val($event) })" />
            <span class="ip-tools">
              <button v-if="ATTACK_TABS.includes(k)" type="button" class="link-btn small" :class="{ on: !!f.attack }" :title="f.attack ? 'Back to free text (keeps the line as written now)' : 'Write the attack line from its ability, dice and the proficiency bonus'" @click="toggleAttack(k, i)"><Ico n="attack" /> attack</button>
              <MoveButtons :up="i > 0" :down="i < feats(k).length - 1" @move="by => moveFeat(k, i, by)" />
              <button type="button" class="ip-x" :title="`Remove this ${one}`" @click="removeFeat(k, i)"><Ico n="close" /></button>
            </span>
          </div>
          <template v-if="f.attack">
            <div class="cf-attack small">
              <SegButtons :model-value="f.attack.kind" :options="ATTACK_KINDS" label="Attack" @update:model-value="x => setAttack(k, i, { kind: x })" />
              <label>with <Dropdown compact :value="f.attack.ability" @change="setAttack(k, i, { ability: val($event) as StatAttack['ability'] })"><option v-for="a in ABILITY_KEYS" :key="a" :value="a">{{ ABILITY_NAME[a] }}</option></Dropdown> <span class="muted">({{ signedText(modOf(f.attack.ability)) }})</span></label>
              <label v-if="f.attack.kind !== 'ranged'">reach <input type="number" min="5" step="5" class="ip-in ip-num" :value="f.attack.reach ?? 5" @change="setAttack(k, i, { reach: inputNumberOrNone($event) ?? 5 })" /> ft</label>
              <label v-if="f.attack.kind !== 'melee'">range <input class="ip-in" :value="f.attack.range ?? ''" placeholder="30/120" @change="setAttack(k, i, { range: val($event).trim() })" /> ft</label>
              <label>damage <input class="ip-in" :value="f.attack.dice" placeholder="1d6" @change="setAttack(k, i, { dice: val($event).trim() || '1d6' })" /></label>
              <Dropdown compact :value="f.attack.type" aria-label="Damage type" @change="setAttack(k, i, { type: val($event) })"><option v-for="t in DMG_TYPES" :key="t" :value="t">{{ t }}</option></Dropdown>
              <label title="A magic weapon's bonus to hit and damage">bonus <input type="number" class="ip-in ip-num" :value="f.attack.bonus ?? ''" placeholder="0" @change="setAttack(k, i, { bonus: inputNumberOrNone($event) })" /></label>
              <input class="ip-in ip-wide" :value="f.attack.plus ?? ''" placeholder="plus… e.g. 7 (2d6) Fire damage" aria-label="Extra damage" @change="setAttack(k, i, { plus: val($event).trim() })" />
              <input class="ip-in ip-wide" :value="f.attack.extra ?? ''" placeholder="and then… e.g. If the target is Large or smaller, it has the Prone condition." aria-label="What else a hit does" @change="setAttack(k, i, { extra: val($event).trim() })" />
            </div>
            <p class="ip-hint cf-attack-line">{{ attackText(sb, f.attack) }}</p>
          </template>
          <LinkTextarea v-else grow class="ip-text" :value="f.text" rows="1" :placeholder="k === 'actions' ? ATTACK : 'What it does'" :aria-label="`What the ${one} does`" @change="setFeat(k, i, { text: val($event) })" />
        </div>
        <p class="ip-add"><button type="button" class="link-btn" @click="addFeat(k)"><Ico n="plus" /> {{ one }}</button></p>
        </template>
        </template>
      </template>
      <p class="ip-add ip-add-sections">Add a section: <template v-for="([k, title], i) in sectionsAddable" :key="k">{{ i ? ' · ' : '' }}<button type="button" class="link-btn" @click="addFeat(k)">{{ title }}</button></template><template v-if="!sc">{{ sectionsAddable.length ? ' · ' : '' }}<button type="button" class="link-btn" @click="setSc({})">Spellcasting</button></template></p>
    </div>
  </div>
</template>
