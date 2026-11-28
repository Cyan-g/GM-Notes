<script setup lang="ts">
// A player character's sheet, filled in right here: scores, proficiencies, HP, inventory and features.
// Under it, what they wear and wield (Equipped) sits beside the inventory, half and half.
// Modifiers, saves, skills, AC, attacks and spellcasting are worked out from them.
// On the character's page it's for play: only what changes at the table (HP, hit dice, inspiration, inventory).
// On the Edit page (`build`) it also opens what's set when building the character: classes and their levels
// (multiclassing), max HP, AC, speed, scores, proficiencies, spellcasting and features.
// Hit dice come from the classes, one pool per die size, each spent on its own.
import LinkTextarea from './edit/LinkTextarea.vue'
import Dropdown from './Dropdown.vue'
import { useReadOnly, useReadOnlyShared } from '../composables/useReadOnly'
import AppIcon from './AppIcon.vue'
import ConditionIcon from './ConditionIcon.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { CharacterSheet, ClassLine, DeathSaveState, Entry, Feature, Id, Proficiencies } from '../model/types'
import { byType, get, listOptions, relatedIds, setList, state } from '../store'
import { CLASS_DIE, DICE, classText, classesOf } from '../model/classes'
import { builtInDie, casterOf, castsByCheck, classOptionsFor, dieOf } from '../classRules'
import { changed } from '../edit'
import { hrefEntry, hrefTab } from '../router'
import {
  armorClass, attacks, baseMaxHp, canAttune, canEquip, castingAbility, conHpPart, hitDiceOf, initiative, levelOf, maxHpOf, passivePerception, setMaxHp, profsOf, saveBonus,
  skillBonus, skillLevel, speedOf, baseSpeed, otherSpeeds, longRest, shortRest, restSummary, untrainedText,
} from '../sheet'
import { profsToEdit, sheetOrBlank, sheetToEdit } from '../sheetData'
import { noteUndo, restoreSheet, snapSheet } from '../undoNote'
import { ABILITIES, ABILITY_NAME, SKILLS, concentrationDc, dieSize, mod, profBonus, signed, type Ability } from '../model/dnd'
import { advOf, breakdown, concentrationAdv, deathSaveAdv, gearTotals, scoreBreakdown, scoreWith, sum, type Part } from '../effects'
import { addRolledCharges, armorItemOptions, type RegainRoll } from '../items'
import ProfChips from './ProfChips.vue'
import ItemModal from './ItemModal.vue'
import GearToggles from './GearToggles.vue'
import PcPortrait from './PcPortrait.vue'
import FeatureList from './FeatureList.vue'
import MarkdownView from './MarkdownView.vue'
import EntryLink from './EntryLink.vue'
import UsesCard from './UsesCard.vue'
import { abilitiesBeside, alignmentsFor, distanceBand, forPreset, term, levelCap, longRestHeals, oneRest, profFor, restLengths, rule } from '../rules'
import ActiveSpellsCard from './ActiveSpellsCard.vue'
import ConditionsBar from './ConditionsBar.vue'
import DeathSaves from './DeathSaves.vue'
import LevelUpModal from './LevelUpModal.vue'
import ChoicesModal from './ChoicesModal.vue'
import AddFeatDialog from './AddFeatDialog.vue'
import ShortRestModal from './ShortRestModal.vue'
import SkillGrid from './SkillGrid.vue'
import AbilityCard from './AbilityCard.vue'
import { freeFrame } from '../skillFrames'
import WildShapeCard from './WildShapeCard.vue'
import { isShared } from '../sync'
import { countsXp, xpForNext } from '../sheet'
import { endConcentration, hpChanged, isDead, massiveDamage, noDeathSaves, setConditions, settleDeathSaves } from '../conditions'
import { parseHpInput } from '../tracker'
import { featOfFeature, originFeatOf, picksLeft, speciesEffects, speciesExpertise, speciesGrants, speciesSizes, speciesTraits } from '../species'
import { ui } from '../ui'

const props = defineProps<{ pc: Entry; build?: boolean }>()
/** Nothing changes in a read-only world, nor on a character that's read-only here (a player's, at the DM's). */
const ro = useReadOnly()
/** HP, conditions and the like: changeable on a player's character at the DM's too (sharedParts.ts). */
const roShared = useReadOnlyShared()
/** Build-time parts are locked unless the sheet is being edited. */
const build = computed(() => !!props.build && !ro.value)
const locked = computed(() => !build.value)
/** The stored sheet, or a blank one until the first change stores it. */
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const level = computed(() => levelOf(props.pc))
const prof = computed(() => profFor(level.value, props.pc))
/** What the character's preset leaves out: the proficiency bonus, skills, saving throws. */
const noProf = computed(() => rule('proficiency', props.pc) === 'off')
const noSkills = computed(() => rule('skills', props.pc) === 'none')
const noSaves = computed(() => rule('saves', props.pc) === 'plain')
/** Neither: the abilities are a small card above the attacks (AbilityCard), Initiative joins the strip. */
const beside = computed(() => abilitiesBeside(props.pc))
/** The preset's alignments (none: no alignment on the sheet). */
const alignments = computed(() => alignmentsFor(props.pc))
/** The deity the character worships (a "worships" relation; a Priest's, picked in the creator). */
const deity = computed(() => relatedIds(props.pc.id, 'worships', 'out', { current: true })[0])
/** The walking speed in Shadowdark's distances (close, near, far), where the preset uses them. */
const band = computed(() => (rule('distances', props.pc) === 'bands' ? distanceBand(Number(String(speedOf(s.value) ?? '30').match(/\d+/)?.[0] ?? 30)) : ''))
const ac = computed(() => armorClass(s.value))
const atks = computed(() => attacks(s.value, prof.value))
const cast = computed(() => castingAbility(props.pc, s.value))
/** Every casting class casts by checks (Shadowdark): a spellcasting check instead of a save DC and spell attack. */
const byChecks = computed(() => { const c = classes.value.filter(l => casterOf(l.class) !== 'none'); return c.length > 0 && c.every(l => castsByCheck(l.class)) })
// ---- what the active gear changes (effects.ts): the numbers below include it, a ✦ marks them, hovering says why ----
const gt = computed(() => gearTotals(s.value))
/** Senses, resistances, immunities and feature lines from gear (the species' and features' are listed with them). */
const fromGear = computed(() => {
  const sp = new Set(speciesEffects(props.pc, s.value).map(x => x.name)), mine = (x: { from: string }) => !sp.has(x.from)
  return { senses: gt.value.senses.filter(mine), resistances: gt.value.resistances.filter(mine), immunities: gt.value.immunities.filter(mine), damageImmunities: gt.value.damageImmunities.filter(mine), features: gt.value.features.filter(mine) }
})
/** Choices the character's classes, species and background still wait for. */
/** Picks still to make on the Edit page (invocations left, a lineage, a casting ability…). */
const openChoices = computed(() => speciesTraits(props.pc, s.value).filter(a => a.active).reduce((n, a) => n + picksLeft(a), 0))
/** Building: scroll to the first feature line still waiting for a pick. */
const featuresRef = ref<HTMLElement>()
const toFirstPick = () => featuresRef.value?.querySelector('.sp-pending')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
const scoreOf = (a: Ability) => scoreWith(s.value, a, gt.value)
const scoreTip = (a: Ability) => scoreBreakdown(s.value, a, gt.value)
/** A total's tooltip: what it is without gear, then each item's part. */
const tipOf = (total: number, parts: Part[], fmt = signed) => breakdown(`${fmt(total - sum(parts))} without gear`, parts)
/** Advantage or disadvantage from gear on a skill or a save (they cancel out). */
const skillAdv = (name: string) => advOf(gt.value.skillAdv[name])
const saveAdv = (a: Ability) => advOf(gt.value.saveAdv[a])
const initAdv = computed(() => advOf(gt.value.initiativeAdv))
const saveParts = (a: Ability) => [...gt.value.saves, ...(gt.value.save[a] ?? [])]
const initTotal = computed(() => initiative(s.value))
const maxHp = computed(() => maxHpOf(s.value))
/** What max HP is made of beyond the number set: a CON change since, and gear or features. */
/** Damage the character resists or is immune to right now (Rage, a species, a ring), for the line under Damage / heal. */
const resists = computed(() => {
  const r = [...new Set(gt.value.resistances.map(x => x.type.toLowerCase()))], im = [...new Set((gt.value.damageImmunities ?? []).map(x => String((x as { type?: string }).type ?? x).toLowerCase()))]
  return [r.length && `Resistant to ${r.join(', ')}: halve it`, im.length && `immune to ${im.join(', ')}`].filter(Boolean).join('; ')
})
const hpParts = computed(() => [conHpPart(s.value), ...gt.value.maxHp].filter(p => !!p))
const castMod = computed(() => (cast.value ? mod(scoreOf(cast.value)) : 0))
const spellDC = computed(() => 8 + prof.value + castMod.value + sum(gt.value.spellDC))
const spellAtk = computed(() => prof.value + castMod.value + sum(gt.value.spellAttack))

function edit(fn: (s: CharacterSheet) => void) {
  if (ro.value) return
  fn(sheetToEdit(props.pc))
  changed(props.pc)
}
/** An edit of the shared parts (HP, death saves). */
function editShared(fn: (s: CharacterSheet) => void) {
  if (roShared.value) return
  fn(sheetToEdit(props.pc))
  changed(props.pc)
}
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }
const text = (ev: Event) => (ev.target as HTMLInputElement).value.trim() || undefined
/** What inspiration does under the world's rules (Ruleset), for the star's tooltip. */
const inspirationTip = computed(() => (rule('inspiration', props.pc) === 'classic' ? 'Inspiration: spend it for advantage on one attack roll, saving throw or ability check' : 'Heroic Inspiration: spend it to reroll any one die right after rolling it'))
/** Feet typed as "35" or "35 ft"; nothing typed (or no number) is none. */
const feet = (ev: Event) => { const m = (ev.target as HTMLInputElement).value.match(/\d+/); return m ? Number(m[0]) : undefined }
/** The typed speed as shown: "35 ft". */
const ft = (n: number | undefined) => (n != null ? `${n} ft` : '')
function setLevel(ev: Event) {
  if (locked.value) return
  const v = num(ev)
  if (v == null) delete props.pc.fields.level; else props.pc.fields.level = Math.min(20, Math.max(1, Math.round(v)))
  changed(props.pc)
}

// ---- classes: each with its level, subclass and (for a class without a standard one) hit die ----
const classes = computed(() => classesOf(props.pc))
const classLabel = computed(() => classText(props.pc, id => get(id)?.name))
function setClasses(fn: (l: ClassLine[]) => void) {
  if (locked.value) return
  const l: ClassLine[] = JSON.parse(JSON.stringify(classes.value))
  fn(l)
  if (l.length) { props.pc.fields.classLevels = l; delete props.pc.fields.level } else delete props.pc.fields.classLevels
  changed(props.pc)
}
const classOptions = (cur: string) => classOptionsFor(props.pc).filter(o => o.id === cur || !classes.value.some(l => l.class === o.id))
const subclassesOf = (cls: string) => forPreset((byType.value.get('subclass') ?? []).filter(e => e.fields.class === cls), props.pc)
function addClass() {
  const free = classOptions('')[0]
  if (!free) return
  // The first class takes over a plain level the character had.
  setClasses(l => l.push({ class: free.id, level: l.length ? 1 : Math.min(20, Math.max(1, Number(props.pc.fields.level) || 1)) }))
}
const setClass = (i: number, cls: string) => setClasses(l => { l[i] = { class: cls, level: l[i].level } })
const setClassLevel = (i: number, v: number | undefined) => setClasses(l => { l[i].level = Math.min(20, Math.max(1, Math.round(v ?? 1))) })
const setSubclass = (i: number, id: string) => setClasses(l => { if (id) l[i].subclass = id; else delete l[i].subclass })
const setDie = (i: number, die: string) => setClasses(l => { if (die && die !== builtInDie(l[i].class)) l[i].die = die; else delete l[i].die })
const levelOver = computed(() => classes.value.reduce((n, l) => n + (Number(l.level) || 0), 0) > 20)

// ---- hit dice: one pool per die size ----
const pools = computed(() => hitDiceOf(props.pc, s.value))
function setLeft(die: string, total: number, v: number | undefined) {
  edit(x => {
    const spent = Math.min(total, Math.max(0, total - (v ?? total)))
    const m = { ...(x.hitDiceSpent ?? {}) }
    if (spent) m[die] = spent; else delete m[die]
    if (Object.keys(m).length) x.hitDiceSpent = m; else delete x.hitDiceSpent
  })
}

const toggleSave = (a: Ability) => build.value && edit(x => { x.saves = x.saves.includes(a) ? x.saves.filter(y => y !== a) : [...x.saves, a] })
/**
 * Skill proficiency cycles: none → proficient → expertise → none. A skill the background, species, class or a feat
 * gives can't be taken away here: a click only switches expertise on it.
 */
const cycleSkill = (name: string) => build.value && edit(x => {
  const v = x.skills[name]
  if (grantedSkill(name)) { if (v === 2) delete x.skills[name]; else x.skills[name] = 2; return }
  if (!v) x.skills[name] = 1; else if (v === 1) x.skills[name] = 2; else delete x.skills[name]
})
/** Where a skill the character has anyway comes from (background, species, class, feat), if it does. */
const grantedSkill = (name: string) => given.value.find(g => g.kind === 'skill' && g.id === name)?.from
/** How a skill shows while editing: what's typed, at least proficient when it's granted, expertise from a feature. */
const buildLevel = (name: string) => (speciesExpertise(props.pc, s.value).has(name) ? 2 : Math.max(s.value.skills[name] ?? 0, grantedSkill(name) ? 1 : 0))
const skillTitle = (name: string) => {
  const from = grantedSkill(name)
  if (from) return `Proficient from ${from}: always. Click for expertise${s.value.skills[name] === 2 ? ' (on)' : ''}`
  return 'Click: proficient, expertise, none'
}
const skillsOf = (a: Ability) => SKILLS.filter(sk => sk.ability === a)
// ---- the Origin feat: the background's unless the sheet names another, or none ----
const background = computed(() => get(props.pc.fields.background as Id | undefined))
const bgFeat = computed(() => get(background.value?.fields.originFeat as Id | undefined))
const originFeats = computed(() => (byType.value.get('feat') ?? []).filter(e => e.fields.category === 'Origin Feat' && e.id !== bgFeat.value?.id).sort((a, b) => a.name.localeCompare(b.name)))
const originValue = computed(() => (s.value.originFeat === null ? 'none' : s.value.originFeat ?? ''))
function setOrigin(v: string) {
  const before = originFeatOf(props.pc, s.value)?.id
  edit(x => {
    if (v === '') delete x.originFeat; else x.originFeat = v === 'none' ? null : v
    // a feature line that was the old Origin feat (the wizard writes one) goes with it
    if (before) x.features = x.features.filter(f => featOfFeature(f)?.id !== before)
  })
}
/** Editing: any skill, ○ → ● → ◉ (a given one only switches expertise); playing, or read-only here: none. */
const sheetFrame = computed(() => (build.value && !locked.value ? freeFrame({ cycle: cycleSkill, title: skillTitle }) : undefined))
const skillMark = (name: string) => ({ 1: '●', 2: '◉' } as Record<number, string>)[(build.value ? buildLevel(name) : skillLevel(s.value, name)) ?? 0] ?? '○'

/** Damage or healing typed into the HP box, as in the tracker (parseHpInput): "7" or "-7" damage, "+5" heals, "=20"
 * sets, "t5" temporary HP; temp HP soaks damage first. */
function hit(ev: Event) {
  const input = ev.target as HTMLInputElement
  const p = parseHpInput(input.value)
  input.value = ''
  if (!p || (!p.n && p.op !== '=')) return
  const { op, n } = p
  editShared(x => {
    const before = x.hp ?? maxHp.value ?? 0
    let hp = before
    if (op === 't') { x.tempHp = Math.max(x.tempHp ?? 0, n) || undefined; return }
    if (op === '=') hp = maxHp.value != null ? Math.min(maxHp.value, n) : n
    else if (op === '-') {
      let dmg = n
      const soak = Math.min(x.tempHp ?? 0, dmg)
      if (soak) { x.tempHp = (x.tempHp ?? 0) - soak || undefined; dmg -= soak }
      // massive damage: said, not done (the DM decides)
      const massive = massiveDamage(props.pc.name, hp, dmg, maxHp.value)
      if (massive) noteUndo(massive)
      hp = Math.max(0, hp - dmg)
      // still standing and concentrating: a CON save to keep it
      if ((hp > 0 || !maxHp.value) && x.conditions?.includes('Concentrating')) concDc.value = concentrationDc(n, rule('concentrationCap', props.pc) === '2014' ? Infinity : 30)
    } else {
      // three failed death saves: dead; healing brings them back only if the player or DM says so (a revivify)
      if (isDead(x.deathSaves) && !window.confirm(`${props.pc.name} is dead (three failed death saves). Heal them anyway?`)) return
      hp = maxHp.value != null ? Math.min(maxHp.value, hp + n) : hp + n
    }
    x.hp = hp
    if (maxHp.value) hpChanged(props.pc, x, before, hp, hp < before)
  })
}
/** Typed straight into the current HP box. */
function setHpNow(ev: Event) {
  editShared(x => {
    const before = x.hp ?? maxHp.value ?? 0
    x.hp = num(ev)
    if (maxHp.value) hpChanged(props.pc, x, before, x.hp ?? maxHp.value, (x.hp ?? before) < before)
  })
}
/** The CON save the last damage asks for while concentrating (gone once answered). */
const concDc = ref<number | null>(null)
const concDone = (kept: boolean) => { if (!kept) editShared(x => endConcentration(props.pc, x)); concDc.value = null }
const dying = computed(() => !build.value && !!maxHp.value && (s.value.hp ?? maxHp.value) <= 0)
const setSaves = (d: DeathSaveState) => editShared(x => { if (noDeathSaves(d)) delete x.deathSaves; else x.deathSaves = settleDeathSaves(d) })
// a rest says what it gave back, with Undo (a stray click at the table)
function restNow(kind: 'short' | 'long') {
  if (ro.value) return
  const before = snapSheet(props.pc)
  rolls.value = kind === 'long' ? longRest(props.pc) : shortRest(props.pc)
  const what = restSummary(props.pc, before, kind)
  noteUndo(what, () => { restoreSheet(props.pc, before)(); rolls.value = []; resting.value = '' })
  // a short rest (and a long one that heals no hit points by itself): the panel for spending Hit Dice, with what came back
  restKind.value = kind
  // the rest screen, after any rest: what came back, Hit Dice to spend, the features used now, a ration
  resting.value = what
}
const restKind = ref<'short' | 'long'>('short')
/** The short-rest panel, open with what the rest gave back. */
const resting = ref('')
const rest = () => restNow('long')
const short = () => restNow('short')
/** Item charges a rest gives back by a dice roll: the player rolls and types the number. */
const rolls = ref<RegainRoll[]>([])
function addCharges(r: RegainRoll, v: string | number) {
  if (!rolls.value.includes(r)) return
  const n = Math.max(0, Number(v) || 0)
  if (n) edit(x => addRolledCharges(x, r, n))
  rolls.value = rolls.value.filter(x => x !== r)
}

// ---- items in the attack lines open in a pop-up ----
const shown = ref<number | null>(null)
const shownLine = computed(() => (shown.value != null ? s.value.inventory[shown.value] : undefined))
const showItem = (id: string) => { const i = s.value.inventory.findIndex(l => l.item === id); if (i >= 0) shown.value = i }

// ---- proficiencies: picked from the lists items use, so attacks, armor and the Workbench can check them ----
// editing shows only the typed ones; the species' are added on the sheet itself
const profs = computed(() => profsOf(s.value, build.value))
// Clothing needs no proficiency, so it isn't offered.
const armorTypes = computed(() => listOptions('item.armorType').filter(o => o.id !== 'Clothing'))
const tools = computed(() => (byType.value.get('item') ?? []).filter(e => e.fields.kind === 'Tool').map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label)))
/** A language typed on the sheet that isn't in the list yet is added to it. */
function newLanguage(label: string) {
  const l = listOptions('language')
  if (!l.some(o => o.id === label)) setList('language', [...l, { id: label, label }])
  return label
}
const setProfs = (k: Exclude<keyof Proficiencies, 'other'>, v: string[]) => edit(x => { profsToEdit(x)[k] = v })

// ---- features ----
const addFeature = () => edit(x => { x.features.push({ name: '', text: '' }) })
/** A feat line's text to read: the one written on the sheet, else the feat's own; without the SRD's source line. */
const featText = (f: Feature) => String(f.text?.trim() || featOfFeature(f)?.fields.summary || '').replace(/\s*\*?Source: [^*]*\*?\s*$/i, '').trim()
const castLabel = computed(() => (s.value.spellAbility ? s.value.spellAbility.toUpperCase() : cast.value ? `${cast.value.toUpperCase()} (class)` : 'None'))
/** Experience needed for each level (1…20), the same in 2014 and 2024. */
const xpNext = computed(() => xpForNext(props.pc))
const sizes = computed(() => speciesSizes(props.pc))
const leveling = ref(false)
/** The "to pick" window: the choices still to make, on the sheet. */
const choosing = ref(false)
/** The "＋ Feat" window (Edit page). */
const addingFeat = ref(false)
/** Level up from the Level tile: a character of one's own, below 20, not while editing; with XP, "ready" shows. */
const canLevelUp = computed(() => !ro.value && !build.value && !isShared(props.pc) && classes.value.length > 0 && level.value < levelCap(props.pc))
const levelReady = computed(() => canLevelUp.value && xpNext.value != null && (s.value.xp ?? 0) >= xpNext.value)
// Level up is in the Edit button's menu (EntryHeader): it asks for this character's dialog
watch(() => ui.levelUp, id => { if (id && id === props.pc.id) { leveling.value = true; ui.levelUp = null } }, { immediate: true })
const SKILL_LEVEL: Record<number, string> = { 1: 'Proficient', 2: 'Expertise' }

// ---- building: the hit points the dice give on average (the player may have rolled instead; their call) ----
const avgHp = computed(() => {
  const con = mod(scoreOf('con'))
  const lines = classes.value.length ? classes.value.map(l => ({ die: dieOf(l), n: Number(l.level) || 0 })) : [{ die: s.value.hitDie || 'd8', n: level.value }]
  let total = 0, first = true
  for (const l of lines) for (let k = 0; k < l.n; k++) { total += Math.max(1, (first ? (dieSize(l.die) || 8) : (dieSize(l.die) || 8) / 2 + 1) + con); first = false }
  return total || undefined
})
const avgText = computed(() => {
  const con = mod(scoreOf('con')), first = classes.value[0] ? dieOf(classes.value[0]) : s.value.hitDie || 'd8'
  return `${first} in full at level 1, the average after, ${signed(con)} CON each level`
})
// what the classes, species, background and feats give, shown greyed beside what's typed
const given = computed(() => speciesGrants(props.pc, s.value))
const givenOf = (k: 'armor' | 'weapon' | 'tool' | 'language') => given.value.filter(g => g.kind === k).map(g => ({ id: g.id, from: g.from }))
const otherOpen = ref(false)
// a feature added and left without a name or text goes when the editing ends
onBeforeUnmount(() => {
  if (!build.value) return
  const empty = (f: { name: string; text: string }) => !f.name.trim() && !f.text.trim()
  if (s.value.features?.some(empty)) edit(x => { x.features = x.features.filter(f => !empty(f)) })
})
</script>

<template>
  <div class="char-sheet" :class="{ ro }">
    <!-- building: the classes, each with its level, subclass and hit die -->
    <section v-if="build" class="cs-classes">
      <h4>Classes <span v-if="classes.length" class="muted small">level {{ level }}</span><button class="link-btn" :disabled="!classOptions('').length" @click="addClass">＋ Class</button></h4>
      <p v-if="!classes.length" class="muted small">No class yet: the level below counts on its own.</p>
      <div v-for="(l, i) in classes" :key="i" class="cs-class-row">
        <Dropdown :value="l.class" :aria-label="`Class ${i + 1}`" @change="setClass(i, ($event.target as HTMLSelectElement).value)">
          <option v-for="o in classOptions(l.class)" :key="o.id" :value="o.id">{{ o.label }}</option>
        </Dropdown>
        <label class="small">Level <input type="number" min="1" max="20" :value="l.level" @change="setClassLevel(i, num($event))" /></label>
        <Dropdown :value="l.subclass ?? ''" :aria-label="`Subclass of class ${i + 1}`" :disabled="!subclassesOf(l.class).length && !l.subclass" @change="setSubclass(i, ($event.target as HTMLSelectElement).value)">
          <option value="">{{ subclassesOf(l.class).length ? `${term('subclass', pc)}…` : `No ${term('subclass', pc, 'plural')}` }}</option>
          <option v-for="sc in subclassesOf(l.class)" :key="sc.id" :value="sc.id">{{ sc.name }}</option>
        </Dropdown>
        <Dropdown v-if="!builtInDie(l.class)" :value="dieOf(l)" title="This class's hit die" @change="setDie(i, ($event.target as HTMLSelectElement).value)">
          <option v-for="d in DICE" :key="d" :value="d">{{ d }}</option>
        </Dropdown>
        <span v-else class="muted small" title="The class's hit die">{{ dieOf(l) }}</span>
        <button class="link-btn x" title="Remove this class" @click="setClasses(x => x.splice(i, 1))">✕</button>
      </div>
      <p v-if="levelOver" class="error small">The class levels add up to more than 20; the sheet counts 20.</p>
    </section>
    <div class="cs-top" :class="{ 'with-portrait': !build, 'no-portrait': !build && !pc.image }">
    <PcPortrait v-if="!build" :pc="pc" />
    <div class="cs-top-right">
    <LevelUpModal v-if="leveling" :pc="pc" :s="s" @close="leveling = false" />
    <ChoicesModal v-if="choosing" :pc="pc" :s="s" @close="choosing = false" />
    <AddFeatDialog v-if="addingFeat" :pc="pc" :s="s" @close="addingFeat = false" />
    <ShortRestModal v-if="resting" :pc="pc" :s="s" :summary="resting" :kind="restKind" :rolls="rolls" @charges="addCharges" @close="resting = ''" />
    <!-- the strip at the top: the numbers looked at most -->
    <!-- building: what the sheet works out, in one line; below it, what's set by hand -->
    <div v-if="build" class="cs-build">
      <p class="cs-summary small">
        <span>Level <b>{{ level }}</b></span><span v-if="!noProf">Proficiency <b>{{ signed(prof) }}</b></span><span>AC <b>{{ ac.ac }}</b></span><span>Speed <b>{{ speedOf(s) ?? '30 ft' }}</b><template v-if="band"> ({{ band }})</template></span><span>Initiative <b>{{ signed(initTotal) }}</b></span><span v-if="!noSkills">Passive Perception <b>{{ passivePerception(s, prof) }}</b></span><span v-if="cast && byChecks">Spellcasting check <b>{{ signed(spellAtk) }}</b></span><span v-else-if="cast">Spell save DC <b>{{ spellDC }}</b></span>
      </p>
      <div class="cs-set">
        <label v-if="!classes.length"><span>Level</span><input type="number" min="1" max="20" :value="pc.fields.level ?? ''" placeholder="1" @change="setLevel" /></label>
        <label v-if="!classes.length"><span>Hit die</span><Dropdown :value="s.hitDie || 'd8'" @change="edit(x => x.hitDie = ($event.target as HTMLSelectElement).value)"><option v-for="d in DICE" :key="d" :value="d">{{ d }}</option></Dropdown></label>
        <div class="cs-set-hp">
          <label><span>Max HP</span><input type="number" :value="baseMaxHp(s) ?? ''" :placeholder="avgHp ? String(avgHp) : 'max'" title="Maximum HP" @change="edit(x => setMaxHp(x, num($event)))" /></label>
          <small v-if="avgHp && baseMaxHp(s) !== avgHp" class="muted" :title="avgText">average {{ avgHp }} <button type="button" class="link-btn" @click="edit(x => setMaxHp(x, avgHp))">use it</button></small>
        </div>
        <label><span>AC</span><input type="number" :value="s.acOverride ?? ''" :placeholder="`auto (${ac.ac})`" title="Type an AC to use instead of the worked-out one" @change="edit(x => x.acOverride = num($event))" /></label>
        <label><span>Speed</span><input :value="ft(s.speed)" :placeholder="ft(baseSpeed(s) ?? 30)" @change="edit(x => x.speed = feet($event))" /></label>
        <label v-if="sizes.length > 1" :title="`The ${term('species', pc, 'lower')} lets the player pick its size`"><span>Size</span><Dropdown :value="s.size && sizes.includes(s.size) ? s.size : sizes[0]" @change="edit(x => x.size = ($event.target as HTMLSelectElement).value === sizes[0] ? undefined : ($event.target as HTMLSelectElement).value)"><option v-for="z in sizes" :key="z" :value="z">{{ z }}</option></Dropdown></label>
      </div>
    </div>
    <div v-else class="cs-strip">
      <label v-if="!classes.length" class="cs-stat"><span>Level</span><input type="number" min="1" max="20" :value="pc.fields.level ?? ''" placeholder="1" :disabled="locked" @change="setLevel" /></label>
      <div v-else class="cs-stat" :title="classLabel"><span>Level</span><b v-flash.neutral="level">{{ level }}</b>
        <button v-if="canLevelUp" type="button" class="chip-btn cs-levelup" :class="{ primary: levelReady }" :title="levelReady ? 'Enough XP for the next level' : 'Class, hit points, new features, choices, feat and spells'" @click="leveling = true">Level up</button></div>
      <div v-if="!noProf" class="cs-stat"><span>Proficiency</span><b v-flash="prof">{{ signed(prof) }}</b></div>
      <label v-if="alignments.length || s.title" class="cs-stat cs-title" title="The character's title (Shadowdark: from the class's titles by level and alignment)"><span>Title</span><input :value="s.title ?? ''" :disabled="ro" placeholder="—" @change="edit(x => x.title = ($event.target as HTMLInputElement).value.trim() || undefined)" /></label>
      <label v-if="alignments.length || s.alignment" class="cs-stat" title="The character's alignment"><span>Alignment</span><Dropdown :value="s.alignment ?? ''" :disabled="ro" @change="edit(x => x.alignment = ($event.target as HTMLSelectElement).value || undefined)"><option value="">—</option><option v-for="al in alignments" :key="al" :value="al">{{ al }}</option><option v-if="s.alignment && !alignments.includes(s.alignment)" :value="s.alignment">{{ s.alignment }}</option></Dropdown></label>
      <div v-if="deity && !build" class="cs-stat cs-deity" title="The deity worshipped (a relation: changed on the Edit page)"><span>Deity</span><EntryLink :id="deity" /></div>
      <div class="cs-stat cs-ac tip" :tabindex="ac.untrained.length ? 0 : undefined" :class="{ warn: ac.untrained.length }" :data-tip="ac.from + (ac.untrained.length ? ` — ${untrainedText('armor', pc, ac.untrained)}` : '')"><span>Armor class<template v-if="ac.untrained.length"> <AppIcon ui="warning" /></template></span><b v-flash="ac.ac" :class="{ 'gear-mod': gt.ac.length }">{{ ac.ac }}</b>
        <input v-if="build" class="cs-mini" type="number" :value="s.acOverride ?? ''" placeholder="auto" title="Type an AC to use instead of the worked-out one" @change="edit(x => x.acOverride = num($event))" /></div>
      <label class="cs-stat" :class="{ tip: gt.speed.length }" :data-tip="breakdown(`${ft(baseSpeed(s) ?? 30)} without gear`, gt.speed)"><span :class="{ 'gear-mod': gt.speed.length }">Speed</span><input v-flash="locked ? speedOf(s) : s.speed" :value="(locked ? speedOf(s) : ft(s.speed)) ?? ''" :placeholder="ft(baseSpeed(s) ?? 30)" :disabled="locked" @change="edit(x => x.speed = feet($event))" /><small v-if="band" class="muted">{{ band }}</small><small v-if="otherSpeeds(s)" class="muted cs-speeds">{{ otherSpeeds(s) }}</small></label>
      <div v-if="beside" class="cs-stat tip" :data-tip="tipOf(initTotal, gt.initiative) ?? 'Initiative: DEX modifier plus any bonus'"><span>Initiative<template v-if="initAdv.tip"> <i class="cs-adv tip" :class="initAdv.mode" :data-tip="initAdv.tip">{{ initAdv.mode ?? '±' }}</i></template></span><b v-flash="initTotal" :class="{ 'gear-mod': gt.initiative.length }">{{ signed(initTotal) }}</b></div>
      <label v-if="build && sizes.length > 1" class="cs-stat" :title="`The ${term('species', pc, 'lower')} lets the player pick its size`"><span>Size</span><Dropdown :value="s.size && sizes.includes(s.size) ? s.size : sizes[0]" @change="edit(x => x.size = ($event.target as HTMLSelectElement).value === sizes[0] ? undefined : ($event.target as HTMLSelectElement).value)"><option v-for="z in sizes" :key="z" :value="z">{{ z }}</option></Dropdown></label>
      <label v-if="countsXp(pc)" class="cs-stat cs-xp" :title="xpNext ? `Level ${level + 1} at ${xpNext.toLocaleString()} XP` : 'Highest level'"><span>XP</span><input v-flash="s.xp ?? 0" type="number" min="0" :value="s.xp ?? ''" placeholder="0" :disabled="ro" @change="edit(x => x.xp = num($event) || undefined)" /><small v-if="xpNext" class="muted">/ {{ xpNext.toLocaleString() }}</small></label>
      <label v-if="!build && rule('inspiration', pc) === 'luck'" class="cs-stat cs-luck" title="Luck tokens: spend one to reroll any roll you just made"><span>Luck tokens<small v-if="(s.luck ?? 0) > 1 && rule('luckMax', pc) === 'one'" class="warn-text" title="The Ruleset allows one luck token at a time"> · 1 at a time</small></span><input v-flash="s.luck ?? 0" type="number" min="0" :value="s.luck ?? 0" :disabled="ro" @change="edit(x => x.luck = num($event) || undefined)" /></label>
      <button v-else-if="!build && rule('inspiration', pc) !== 'off'" class="cs-stat cs-insp" :class="{ on: s.inspiration }" :disabled="ro" :title="inspirationTip" @click="edit(x => x.inspiration = !x.inspiration || undefined)"><span>{{ rule('inspiration', pc) === 'heroic' ? 'Heroic Inspiration' : 'Inspiration' }}</span><b><AppIcon ui="star" :class="{ off: !(s.inspiration) }" /></b></button>
    </div>

    <div v-if="!build" class="cs-hp-cards">
    <div class="cs-hp">
      <div class="cs-hp-main">
        <span class="cs-label">{{ build ? 'Maximum hit points' : 'Hit points' }}</span>
        <div class="cs-hp-row">
          <template v-if="!build">
            <input v-flash="s.hp ?? maxHp" class="cs-hp-now" type="number" :value="s.hp ?? maxHp ?? ''" placeholder="now" :disabled="roShared" title="Current HP" @change="setHpNow" />
            <span class="muted">/</span>
          </template>
          <span :class="{ tip: hpParts.length && !build, 'gear-mod': gt.maxHp.length && !build }" :data-tip="build ? undefined : breakdown(`${s.maxHp ?? 0} set`, hpParts)"><input v-flash="build ? baseMaxHp(s) : maxHp" type="number" :value="(build ? baseMaxHp(s) : maxHp) ?? ''" :placeholder="'max'" :disabled="ro || (locked && classes.length > 0)" title="Maximum HP" @change="edit(x => setMaxHp(x, num($event)))" /></span>
          <label v-if="!build" class="cs-hp-temp"><span class="muted small">temp</span>
            <input v-flash="s.tempHp ?? 0" type="number" :value="s.tempHp ?? ''" placeholder="0" :disabled="roShared" title="Temporary HP" @change="editShared(x => x.tempHp = num($event) || undefined)" /></label>
        </div>
        <!-- no class yet: nothing to work max HP out from, so it's typed here (homebrew, other rulesets) until one is picked -->
        <p v-if="!classes.length && !build && !ro" class="muted small cs-noclass">No class yet: pick one on the <a :href="hrefEntry(pc.id, true)">✎ Edit page</a>, or type a max HP here.</p>
        <div v-if="maxHp && !build" class="cs-hp-bar"><i :style="{ width: Math.min(100, Math.round(100 * (s.hp ?? maxHp) / maxHp)) + '%' }" /></div>
      </div>
      <label v-if="!build" class="cs-hp-change"><span class="cs-label">Damage / heal</span><input placeholder="7 dmg · +5 heal" title="A number is damage; or type +5 heal, =20 set, t5 temporary (as in the Combat tracker)" :disabled="roShared" @keydown.enter="hit" @change="hit" />
        <!-- what the sheet knows the character resists or is immune to: said, the player halves it -->
        <small v-if="resists" class="muted cs-resist" :title="resists">{{ resists }}</small></label>
      <p v-if="dying && rule('death', pc) === 'timer' && !s.conditions?.includes('Dead') && s.conditions?.includes('Dying')" class="small warn-note">Dying: for d4 + CON rounds (at least 1) (roll it; the Combat tracker counts them down on the Dying chip). A natural 20 on a d20 on their turn: back with 1 HP. <button type="button" class="chip-btn" :disabled="roShared" @click="editShared(x => { const b = x.hp ?? 0; x.hp = 1; hpChanged(pc, x, b, 1, false) })">Natural 20: 1 HP</button> <button type="button" class="chip-btn" :disabled="roShared" title="An ally's check stabilized them (Shadowdark: DC 15 Intelligence, in reach): no longer dying, unconscious at 0 HP until healed" @click="editShared(x => setConditions(pc, x, (x.conditions ?? []).filter(c => c !== 'Dying')))">Stabilized</button></p>
      <p v-else-if="dying && rule('death', pc) === 'timer' && !s.conditions?.includes('Dead')" class="small muted">Stable: unconscious at 0 HP until healed.</p>
      <DeathSaves v-else-if="dying && rule('death', pc) !== 'timer'" :saves="s.deathSaves ?? { ok: 0, fail: 0 }" :adv="deathSaveAdv(gt)" :ro="roShared" @set="setSaves" @nat20="editShared(x => { const b = x.hp ?? 0; x.hp = 1; hpChanged(pc, x, b, 1, false) })" />
      <div v-if="concDc != null && s.conditions?.includes('Concentrating')" class="cs-conc-check">
        <span>Concentration: <b>CON save DC {{ concDc }}</b> <span class="muted">(CON save {{ signed(saveBonus(s, 'con', prof)) }})</span><template v-if="concentrationAdv(gt)">, {{ concentrationAdv(gt) }}</template></span>
        <button type="button" class="chip-btn" @click="concDone(true)">Kept</button>
        <button type="button" class="chip-btn" @click="concDone(false)">Lost</button>
      </div>
    </div>
    <div class="cs-hp cs-dice">
      <!-- the character's conditions (shared with the combat tracker), with what they do -->
      <ConditionsBar v-if="!build" class="cs-dice-conds" :pc="pc" :s="s" />
      <!-- Hit Dice: not in play with one kind of rest (Shadowdark); the die still counts for levels (build) -->
      <div v-if="build || !oneRest(pc)" class="cs-hitdice">
        <span class="cs-label">Hit dice</span>
        <div v-for="p in pools" :key="p.die" class="cs-hp-row">
          <template v-if="!build">
            <input v-flash="p.total - p.spent" type="number" min="0" :max="p.total" :value="p.total - p.spent" :disabled="ro" :title="`${p.die} left`" @change="setLeft(p.die, p.total, num($event))" />
            <span class="muted">/ {{ p.total }}</span>
          </template>
          <span v-else>{{ p.total }} ×</span>
          <Dropdown v-if="build && !classes.length" class="cs-die" :value="s.hitDie || 'd8'" title="Hit die" @change="edit(x => x.hitDie = ($event.target as HTMLSelectElement).value)">
            <option v-for="d in DICE" :key="d" :value="d">{{ d }}</option>
          </Dropdown>
          <b v-else class="cs-die-label">{{ p.die }}</b>
        </div>
      </div>
      <div v-if="!build" class="cs-rests">
        <button v-if="!oneRest(pc)" class="cs-rest" :disabled="ro" :title="`A short rest (${restLengths(pc).short}): features, pact slots and item spells that recharge on a short rest come back; then spend Hit Dice`" @click="short">Short rest</button>
        <div v-if="rolls.length" class="cs-regain">
          <div v-for="r in rolls" :key="r.i" class="cs-regain-row small">Roll <b>{{ r.dice }}</b> for {{ r.name }}'s charges:
            <input type="number" min="0" class="effect-value" placeholder="?" :aria-label="`${r.name}: charges rolled`" @keydown.enter="addCharges(r, ($event.target as HTMLInputElement).value)" @change="addCharges(r, ($event.target as HTMLInputElement).value)" />
            <button type="button" class="link-btn" title="Skip" @click="rolls = rolls.filter(x => x !== r)">×</button></div>
        </div>
        <button v-if="oneRest(pc)" class="cs-rest" :disabled="ro" :title="`A rest (${restLengths(pc).long}): full HP, no temp HP, lost spells and everything that recharges on a rest back`" @click="rest">Rest</button>
        <button v-else class="cs-rest" :disabled="ro" :title="`A long rest (${restLengths(pc).long}): ${longRestHeals(pc) ? 'full HP' : 'no HP by itself (spend Hit Dice)'}, no temp HP, every spell slot, ${rule('hitDiceLongRest', pc) === 'half' ? 'half your' : 'all'} Hit Dice back, and one level of exhaustion off`" @click="rest">Long rest</button>
      </div>
    </div>
    <!-- in play: the limited uses of features, to tick off without scrolling -->
    <UsesCard v-if="!build" :pc="pc" :s="s" />
    <ActiveSpellsCard v-if="!build" :pc="pc" :s="s" />
    <WildShapeCard v-if="!build" :pc="pc" :s="s" />
    </div>
    <!-- abilities, then attacks, spellcasting and proficiencies, in the same column -->
    <div class="cs-grid">
      <!-- one card per ability: score, modifier, saving throw and the skills that use it (SkillGrid, as everywhere);
           editing, any skill cycles ○ → ● → ◉ (the free frame) -->
      <!-- no skills and no saves (Shadowdark): the abilities are a small card above the attacks; this copy shows only on a
           narrow window, where that side column drops below the sheet -->
      <AbilityCard v-if="beside" class="ab-narrow" :pc="pc" :build="build" />
      <SkillGrid v-else :s="s" :prof="prof" :frame="sheetFrame" :no-skills="noSkills" :no-saves="noSaves" :from="n => grantedSkill(n)" :level-of="n => (build ? buildLevel(n) : skillLevel(s, n))"
                 :bonus-tip="n => (gt.skill[n]?.length ? tipOf(skillBonus(s, n, prof), gt.skill[n] ?? []) : undefined)">
        <template #mod="{ a }"><b v-flash="mod(scoreOf(a))" class="cs-mod" :class="{ 'gear-mod': scoreTip(a), tip: scoreTip(a) }" :data-tip="scoreTip(a)">{{ signed(mod(scoreOf(a))) }}</b></template>
        <template #score="{ a }"><input v-flash="scoreOf(a)" class="cs-score" type="number" min="1" max="30" :value="locked ? scoreOf(a) : s.abilities[a]" :disabled="locked" :title="scoreTip(a) ? undefined : `${ABILITY_NAME[a]} score`" @change="edit(x => x.abilities[a] = num($event) ?? 10)" /></template>
        <template #save="{ a }">
          <button class="cs-skill cs-save" :class="{ on: s.saves.includes(a) }" :disabled="locked" :title="build ? `${ABILITY_NAME[a]} saving throw: click for proficiency` : `${ABILITY_NAME[a]} saving throw`" @click="toggleSave(a)">
            <span class="cs-dot">{{ s.saves.includes(a) ? '●' : '○' }}</span><b v-flash="saveBonus(s, a, prof)" :class="{ 'gear-mod': saveParts(a).length, tip: saveParts(a).length }" :data-tip="tipOf(saveBonus(s, a, prof), saveParts(a))">{{ signed(saveBonus(s, a, prof)) }}</b><span>Saving throw</span><i v-if="saveAdv(a).tip" class="cs-adv tip" :class="saveAdv(a).mode" :data-tip="saveAdv(a).tip">{{ saveAdv(a).mode ?? '±' }}</i>
          </button>
        </template>
        <template #extra="{ name }"><i v-if="skillAdv(name).tip" class="cs-adv tip" :class="skillAdv(name).mode" :data-tip="skillAdv(name).tip">{{ skillAdv(name).mode ?? '±' }}</i></template>
        <!-- what else scales with it, at the bottom: initiative (DEX), passive perception (WIS) -->
        <template #foot="{ a }">
          <div v-if="a === 'dex'" class="cs-foot tip" :data-tip="tipOf(initTotal, gt.initiative) ?? 'Initiative: DEX modifier plus any bonus'"><span>Initiative</span><i v-if="initAdv.tip" class="cs-adv tip" :class="initAdv.mode" :data-tip="initAdv.tip">{{ initAdv.mode ?? '±' }}</i><b v-flash="initTotal" :class="{ 'gear-mod': gt.initiative.length }">{{ signed(initTotal) }}</b></div>
          <div v-else-if="a === 'wis' && !noSkills" class="cs-foot" title="Passive perception: 10 + Perception"><span>Passive perception</span><b v-flash="passivePerception(s, prof)">{{ passivePerception(s, prof) }}</b></div>
        </template>
      </SkillGrid>

      <!-- attacks, spellcasting, proficiencies -->
      <section v-if="build" class="cs-side">
        <template v-if="build">
        <h4>Spellcasting</h4>
        <div class="cs-cast">
          <Dropdown v-if="build" :value="s.spellAbility ?? ''" @change="edit(x => x.spellAbility = (($event.target as HTMLSelectElement).value || undefined) as Ability | undefined)">
            <option value="">{{ cast && !s.spellAbility ? `${ABILITIES.find(a => a.key === cast)?.label ?? cast} (the class's)` : 'None' }}</option>
            <option v-for="a in ABILITIES" :key="a.key" :value="a.key">{{ a.label }}</option>
          </Dropdown>
          <span v-else>{{ castLabel }}</span>
          <template v-if="cast && byChecks"><span title="d20 + this against 10 + the spell's tier">Spellcasting check <b v-flash="spellAtk" :class="{ 'gear-mod tip': gt.spellAttack.length }" :data-tip="tipOf(spellAtk, gt.spellAttack)">{{ signed(spellAtk) }}</b></span></template>
          <template v-else-if="cast"><span>Save DC <b v-flash="spellDC" :class="{ 'gear-mod tip': gt.spellDC.length }" :data-tip="tipOf(spellDC, gt.spellDC, String)">{{ spellDC }}</b></span><span>Attack <b v-flash="spellAtk" :class="{ 'gear-mod tip': gt.spellAttack.length }" :data-tip="tipOf(spellAtk, gt.spellAttack)">{{ signed(spellAtk) }}</b></span></template>
          <a :href="hrefTab(pc.id, 'spellbook')" class="small">Spellbook →</a>
        </div>
        </template>

        <template v-if="build">
        <h4>Proficiencies &amp; languages</h4>
        <div class="cs-profs">
          <ProfChips label="Armor" :values="profs.armor" :given="givenOf('armor')" :toggles="armorTypes" :suggest="armorItemOptions()" placeholder="Add an armor…" :disabled="locked" @change="setProfs('armor', $event)" />
          <ProfChips label="Weapons" :values="profs.weapons" :given="givenOf('weapon')" :toggles="listOptions('item.weaponCategory')" :suggest="listOptions('item.baseWeapon')" placeholder="Add a weapon…" :disabled="locked" @change="setProfs('weapons', $event)" />
          <ProfChips label="Tools" :values="profs.tools" :given="givenOf('tool')" :suggest="tools" placeholder="Add a tool…" :disabled="locked" @change="setProfs('tools', $event)" />
          <ProfChips label="Languages" :values="profs.languages" :given="givenOf('language')" :suggest="listOptions('language')" :create="newLanguage" placeholder="Add a language…" :disabled="locked" @change="setProfs('languages', $event)" />
          <p v-if="given.some(g => g.kind !== 'skill')" class="muted small">Greyed: from the classes, {{ term('species', pc, 'lower') }}, {{ term('background', pc, 'lower') }} and {{ term('feat', pc, 'plural') }} (they come by themselves).</p>
          <textarea v-if="build && (profs.other || otherOpen)" rows="2" :value="profs.other ?? ''" placeholder="Other proficiencies, e.g. vehicles (land)" @change="edit(x => profsToEdit(x).other = text($event))" />
          <button v-else-if="build" type="button" class="link-btn small cs-other-add" @click="otherOpen = true">＋ Other proficiencies</button>
          <p v-else-if="profs.other" class="cs-other">{{ profs.other }}</p>
        </div>
        </template>
      </section>
    </div>
    </div>
    </div>


    <!-- features and traits: in play right below the abilities, the uses on them clicked often -->
    <section ref="featuresRef" class="cs-features">
      <h4>Features &amp; traits <button v-if="build && rule('feats', pc) !== 'none'" class="link-btn" title="A feat of the world, with its ability increases" @click="addingFeat = true">＋ {{ term('feat', pc) }}</button> <button v-if="build" class="link-btn" title="Anything else, typed: a boon, a homebrew feature" @click="addFeature">＋ Other</button>
        <!-- building: the picks still to make are in their features' lines below; this jumps to the first -->
        <button v-if="build && openChoices && !ro" type="button" class="link-btn sp-open small" :title="`${openChoices} pick${openChoices === 1 ? '' : 's'} still to make`" @click="toFirstPick">{{ openChoices }} to pick ↓</button>
        <button v-if="!build && openChoices && !ro" type="button" class="link-btn sp-open small" :title="`${openChoices} pick${openChoices === 1 ? '' : 's'} still to make`" @click="choosing = true">{{ openChoices }} to pick ✎</button></h4>
      <template v-if="build">
        <label v-if="(background || s.originFeat !== undefined) && rule('originFeat', pc) !== 'none'" class="cs-origin"><span>Origin feat</span>
          <Dropdown :value="originValue" @change="setOrigin(($event.target as HTMLSelectElement).value)">
            <option value="">{{ bgFeat ? `${bgFeat.name}${background?.fields.originFeatNote ? ` (${background.fields.originFeatNote})` : ''}: from ${background?.name}` : `none from ${background?.name ?? 'the background'}` }}</option>
            <option v-for="f in originFeats" :key="f.id" :value="f.id">{{ f.name }} instead</option>
            <option value="none">None</option>
          </Dropdown>
          <small class="muted">{{ originValue === '' ? 'The background\'s; pick another if the DM allows it' : originValue === 'none' ? 'No Origin feat' : 'Instead of the background\'s' }}</small>
        </label>
        <div v-for="(f, i) in s.features" :key="i" class="cs-feature" :class="{ 'cs-feature-feat': !!featOfFeature(f) }">
          <!-- a feat of the world (Poisoner): its rules are the feat's, to read here, not to edit; only taken off -->
          <details v-if="featOfFeature(f)" class="sp-fold">
            <summary class="sp-head"><b><EntryLink :id="featOfFeature(f)!.id" :label="f.name" /></b> <span class="feat-tag tag-feat">{{ term('feat', pc, 'lower') }}</span></summary>
            <MarkdownView v-if="featText(f)" class="small sp-text" :source="featText(f)" />
          </details>
          <template v-else>
            <input :value="f.name" placeholder="Name, e.g. Bardic Inspiration (d6)" aria-label="The feature's name" @change="edit(x => x.features[i].name = ($event.target as HTMLInputElement).value)" />
            <LinkTextarea rows="2" :value="f.text" placeholder="What it does" aria-label="What the feature does" @change="edit(x => x.features[i].text = ($event.target as HTMLTextAreaElement).value)" />
          </template>
          <button class="link-btn" :title="featOfFeature(f) ? 'Take this feat off the character' : 'Remove'" @click="edit(x => x.features.splice(i, 1))">✕</button>
        </div>
      </template>
      <!-- everything from the classes, species, background, the sheet and the gear, each with its source (species.ts) -->
      <FeatureList v-else :pc="pc" :s="s" :gear="fromGear" />
      <p v-if="build && !s.features.length" class="muted small"><template v-if="rule('feats', pc) !== 'none'">＋ {{ term('feat', pc) }} adds one of the world's {{ term('feat', pc, 'plural') }};</template> ＋ Other adds anything else, typed: a boon, a homebrew feature.</p>
      <!-- building: the features that come by themselves (classes, species, background, feats), each with its choices -->
      <h5 v-if="build" class="cs-auto-head muted small">From the classes, {{ term('species', pc, 'lower') }}, {{ term('background', pc, 'lower') }} and {{ term('feat', pc, 'plural') }}</h5>
      <FeatureList v-if="build" edit :pc="pc" :s="s" :gear="fromGear" />
    </section>

    <!-- the gear is on the Inventory tab; here its effects count in the numbers, and its charges are in the Uses card -->


    <ItemModal v-if="shownLine?.item" :id="shownLine.item" @close="shown = null">
      <template #actions>
        <span class="muted small">× {{ shownLine.qty }}</span>
        <GearToggles :pc="pc" :i="shown!" />
      </template>
    </ItemModal>
  </div>
</template>
