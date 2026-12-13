<script setup lang="ts">
// A player character's sheet, filled in right here: scores, proficiencies, HP, inventory and features.
// Under it, what they wear and wield (Equipped) sits beside the inventory, half and half.
// Modifiers, saves, skills, AC, attacks and spellcasting are worked out from them.
// On the character's page it's for play: only what changes at the table (HP, hit dice, inspiration, inventory).
// On the Edit page (`build`) it also opens what's set when building the character: classes and their levels
// (multiclassing), max HP, AC, speed, scores, proficiencies, spellcasting and features.
// Hit dice come from the classes, one pool per die size, each spent on its own.
import { stripSource } from '../../model/text'
import LinkTextarea from '../edit/LinkTextarea.vue'
import Dropdown from '../ui/Dropdown.vue'
import { useReadOnly } from '../../composables/useReadOnly'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { CharacterSheet, ClassLine, Entry, Feature, Id } from '../../model/types'
import { byType, get } from '../../data/store'
import { DICE, classesOf } from '../../model/classes'
import { builtInDie, casterOf, castsByCheck, classOptionsFor, dieOf } from '../../character/classRules'
import { changed } from '../../data/edit'
import { armorClass, baseMaxHp, castingAbility, initiative, levelOf, passivePerception, setMaxHp, saveBonus, skillBonus, skillLevel, speedOf, baseSpeed } from '../../character/sheet'
import { sheetOrBlank, sheetToEdit } from '../../character/sheetData'
import { ABILITY_NAME, dieSize, mod, signed, type Ability } from '../../model/dnd'
import { advOf, breakdown, gearTotals, partsDown, scoreBreakdown, scoreWith, sum, type Part } from '../../character/effects'
import PcPortrait from './PcPortrait.vue'
import FeatureList from './FeatureList.vue'
import MarkdownView from '../entry/MarkdownView.vue'
import EntryLink from '../entry/EntryLink.vue'
import UsesCard from './UsesCard.vue'
import { abilitiesBeside, distanceBand, forPreset, term, profFor, rule } from '../../rules/rules'
import ActiveSpellsCard from './ActiveSpellsCard.vue'
import LevelUpModal from './LevelUpModal.vue'
import ChoicesModal from './ChoicesModal.vue'
import AddFeatDialog from './AddFeatDialog.vue'
import HpCard from './HpCard.vue'
import SheetStrip from './SheetStrip.vue'
import HitDiceRests from './HitDiceRests.vue'
import SkillGrid from './SkillGrid.vue'
import AbilityCard from './AbilityCard.vue'
import AttacksCard from './AttacksCard.vue'
import { freeFrame } from '../../character/skillFrames'
import WildShapeCard from './WildShapeCard.vue'
import { featOfFeature, originFeatOf, picksLeft, speciesEffects, speciesExpertise, speciesGrants, speciesSizes, speciesTraits } from '../../character/species'
import { ui } from '../../app/ui'

const props = defineProps<{ pc: Entry; build?: boolean }>()
/** Nothing changes in a read-only world, nor on a character that's read-only here (a player's, at the GM's). */
const ro = useReadOnly()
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
/** The walking speed in Shadowdark's distances (close, near, far), where the preset uses them. */
const band = computed(() => (rule('distances', props.pc) === 'bands' ? distanceBand(Number(String(speedOf(s.value) ?? '30').match(/\d+/)?.[0] ?? 30)) : ''))
const ac = computed(() => armorClass(s.value))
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
const castMod = computed(() => (cast.value ? mod(scoreOf(cast.value)) : 0))
const spellDC = computed(() => 8 + prof.value + castMod.value + sum(gt.value.spellDC))
const spellAtk = computed(() => prof.value + castMod.value + sum(gt.value.spellAttack))

function edit(fn: (s: CharacterSheet) => void) {
  if (ro.value) return
  fn(sheetToEdit(props.pc))
  changed(props.pc)
}
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }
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

// ---- items in the attack lines open in a pop-up ----

// ---- proficiencies: picked from the lists items use, so attacks, armor and the Workbench can check them ----

// ---- features ----
const addFeature = () => edit(x => { x.features.push({ name: '', text: '' }) })
/** A feat line's text to read: the one written on the sheet, else the feat's own; without the SRD's source line. */
const featText = (f: Feature) => stripSource(f.text?.trim() || featOfFeature(f)?.fields.summary || '')
const sizes = computed(() => speciesSizes(props.pc))
const leveling = ref(false)
/** The "to pick" window: the choices still to make, on the sheet. */
const choosing = ref(false)
/** The "＋ Feat" window (Edit page). */
const addingFeat = ref(false)
// Level up is in the Edit button's menu (EntryHeader): it asks for this character's dialog
watch(() => ui.levelUp, id => { if (id && id === props.pc.id) { leveling.value = true; ui.levelUp = null } }, { immediate: true })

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
      <h4>Classes <span v-if="classes.length" class="muted small">level {{ level }}</span><button class="link-btn" :disabled="!classOptions('').length" @click="addClass"><Ico n="plus" /> Class</button></h4>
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
        <button class="link-btn x" title="Remove this class" @click="setClasses(x => x.splice(i, 1))"><Ico n="close" /></button>
      </div>
      <p v-if="levelOver" class="error small">The class levels add up to more than 20; the sheet counts 20.</p>
    </section>
    <!-- the portrait top left, on the Edit page too (it takes a picture dropped, pasted or chosen there) -->
    <div class="cs-top with-portrait" :class="{ 'no-portrait': !pc.image }">
    <PcPortrait :pc="pc" />
    <div class="cs-top-right">
    <LevelUpModal v-if="leveling" :pc="pc" :s="s" @close="leveling = false" />
    <ChoicesModal v-if="choosing" :pc="pc" :s="s" @close="choosing = false" />
    <AddFeatDialog v-if="addingFeat" :pc="pc" :s="s" @close="addingFeat = false" />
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
    <SheetStrip v-else :pc="pc" @levelup="leveling = true" />

    <div v-if="!build" class="cs-hp-cards">
    <!-- hit points, then conditions, Hit Dice and rests (components/sheet) -->
    <HpCard :pc="pc" />
    <HitDiceRests :pc="pc" />
    <!-- in play: the limited uses of features, to tick off without scrolling -->
    <UsesCard :pc="pc" :s="s" />
    <ActiveSpellsCard :pc="pc" :s="s" />
    <WildShapeCard :pc="pc" :s="s" />
    </div>
    <!-- attacks and spellcasting: in the side column, but on a narrow window (where that column drops below the whole
         sheet) this copy shows here, right under HP and the uses (styles: .atk-narrow) -->
    <AttacksCard v-if="!build" class="atk-narrow" :pc="pc" />
    <!-- abilities, then attacks, spellcasting and proficiencies, in the same column; on a phone the abilities move up,
         right under the hit points (styles: sheet.css, "a phone") -->
    <div class="cs-grid">
      <!-- one card per ability: score, modifier, saving throw and the skills that use it (SkillGrid, as everywhere);
           editing, any skill cycles ○ → ● → ◉ (the free frame) -->
      <!-- no skills and no saves (Shadowdark): the abilities are a small card above the attacks; this copy shows only on a
           narrow window, where that side column drops below the sheet -->
      <AbilityCard v-if="beside" class="ab-narrow" :pc="pc" :build="build" />
      <SkillGrid v-else :s="s" :prof="prof" :frame="sheetFrame" :no-skills="noSkills" :no-saves="noSaves" :from="n => grantedSkill(n)" :level-of="n => (build ? buildLevel(n) : skillLevel(s, n))"
                 :bonus-tip="n => (gt.skill[n]?.length ? tipOf(skillBonus(s, n, prof), gt.skill[n] ?? []) : undefined)" :bonus-down="n => partsDown(gt.skill[n])">
        <template #mod="{ a }"><b v-flash="mod(scoreOf(a))" class="cs-mod" :class="{ 'gear-mod': scoreTip(a), 'gear-down': scoreOf(a) < (s.abilities[a] ?? 10), tip: scoreTip(a) }" :data-tip="scoreTip(a)">{{ signed(mod(scoreOf(a))) }}</b></template>
        <template #score="{ a }"><input v-flash="scoreOf(a)" class="cs-score" type="number" min="1" max="30" :value="locked ? scoreOf(a) : s.abilities[a]" :disabled="locked" :title="scoreTip(a) ? undefined : `${ABILITY_NAME[a]} score`" @change="edit(x => x.abilities[a] = num($event) ?? 10)" /></template>
        <template #save="{ a }">
          <button class="cs-skill cs-save" :class="{ on: s.saves.includes(a) }" :disabled="locked" :title="build ? `${ABILITY_NAME[a]} saving throw: click for proficiency` : `${ABILITY_NAME[a]} saving throw`" @click="toggleSave(a)">
            <span class="cs-dot">{{ s.saves.includes(a) ? '●' : '○' }}</span><b v-flash="saveBonus(s, a, prof)" :class="{ 'gear-mod': saveParts(a).length, 'gear-down': partsDown(saveParts(a)), tip: saveParts(a).length }" :data-tip="tipOf(saveBonus(s, a, prof), saveParts(a))">{{ signed(saveBonus(s, a, prof)) }}</b><span class="cs-save-word">Saving throw</span><i v-if="saveAdv(a).tip" class="cs-adv tip" :class="saveAdv(a).mode" :data-tip="saveAdv(a).tip">{{ saveAdv(a).mode ?? '±' }}</i>
          </button>
        </template>
        <template #extra="{ name }"><i v-if="skillAdv(name).tip" class="cs-adv tip" :class="skillAdv(name).mode" :data-tip="skillAdv(name).tip">{{ skillAdv(name).mode ?? '±' }}</i></template>
        <!-- what else scales with it, at the bottom: initiative (DEX), passive perception (WIS) -->
        <template #foot="{ a }">
          <div v-if="a === 'dex'" class="cs-foot tip" :data-tip="tipOf(initTotal, gt.initiative) ?? 'Initiative: DEX modifier plus any bonus'"><span>Initiative</span><i v-if="initAdv.tip" class="cs-adv tip" :class="initAdv.mode" :data-tip="initAdv.tip">{{ initAdv.mode ?? '±' }}</i><b v-flash="initTotal" :class="{ 'gear-mod': gt.initiative.length }">{{ signed(initTotal) }}</b></div>
          <div v-else-if="a === 'wis' && !noSkills" class="cs-foot" title="Passive perception: 10 + Perception"><span>Passive perception</span><b v-flash="passivePerception(s, prof)">{{ passivePerception(s, prof) }}</b></div>
        </template>
      </SkillGrid>

    </div>
    </div>
    </div>


    <!-- features and traits: in play right below the abilities, the uses on them clicked often -->
    <section ref="featuresRef" class="cs-features">
      <h4>Features &amp; traits <button v-if="build && rule('feats', pc) !== 'none'" class="link-btn" title="A feat of the world, with its ability increases" @click="addingFeat = true"><Ico n="plus" /> {{ term('feat', pc) }}</button> <button v-if="build" class="link-btn" title="Anything else, typed: a boon, a homebrew feature" @click="addFeature"><Ico n="plus" /> Other</button>
        <!-- building: the picks still to make are in their features' lines below; this jumps to the first -->
        <button v-if="build && openChoices && !ro" type="button" class="link-btn sp-open small" :title="`${openChoices} pick${openChoices === 1 ? '' : 's'} still to make`" @click="toFirstPick">{{ openChoices }} to pick ↓</button>
        <button v-if="!build && openChoices && !ro" type="button" class="link-btn sp-open small" :title="`${openChoices} pick${openChoices === 1 ? '' : 's'} still to make`" @click="choosing = true">{{ openChoices }} to pick <Ico n="edit" /></button></h4>
      <template v-if="build">
        <label v-if="(background || s.originFeat !== undefined) && rule('originFeat', pc) !== 'none'" class="cs-origin"><span>Origin feat</span>
          <Dropdown :value="originValue" @change="setOrigin(($event.target as HTMLSelectElement).value)">
            <option value="">{{ bgFeat ? `${bgFeat.name}${background?.fields.originFeatNote ? ` (${background.fields.originFeatNote})` : ''}: from ${background?.name}` : `none from ${background?.name ?? 'the background'}` }}</option>
            <option v-for="f in originFeats" :key="f.id" :value="f.id">{{ f.name }} instead</option>
            <option value="none">None</option>
          </Dropdown>
          <small class="muted">{{ originValue === '' ? 'The background\'s; pick another if the GM allows it' : originValue === 'none' ? 'No Origin feat' : 'Instead of the background\'s' }}</small>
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
          <button class="link-btn" :title="featOfFeature(f) ? 'Take this feat off the character' : 'Remove'" @click="edit(x => x.features.splice(i, 1))"><Ico n="close" /></button>
        </div>
      </template>
      <!-- everything from the classes, species, background, the sheet and the gear, each with its source (species.ts) -->
      <FeatureList v-else :pc="pc" :s="s" :gear="fromGear" />
      <p v-if="build && !s.features.length" class="muted small"><template v-if="rule('feats', pc) !== 'none'"><Ico n="plus" /> {{ term('feat', pc) }} adds one of the world's {{ term('feat', pc, 'plural') }};</template> <Ico n="plus" /> Other adds anything else, typed: a boon, a homebrew feature.</p>
      <!-- building: the features that come by themselves (classes, species, background, feats), each with its choices -->
      <h5 v-if="build" class="cs-auto-head muted small">From the classes, {{ term('species', pc, 'lower') }}, {{ term('background', pc, 'lower') }} and {{ term('feat', pc, 'plural') }}</h5>
      <FeatureList v-if="build" edit :pc="pc" :s="s" :gear="fromGear" />
    </section>

    <!-- the gear is on the Inventory tab; here its effects count in the numbers, and its charges are in the Uses card -->


  </div>
</template>
