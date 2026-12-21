<script setup lang="ts">
// A player character's sheet, filled in right here: scores, proficiencies, HP, inventory and features.
// Under it, what they wear and wield (Equipped) sits beside the inventory, half and half.
// Modifiers, saves, skills, AC, attacks and spellcasting are worked out from them.
// On the character's page it's for play: only what changes at the table (HP, hit dice, inspiration, inventory).
// On the Edit page (`build`) it also opens what's set when building the character: classes and their levels
// (multiclassing), max HP, AC, speed, scores, proficiencies, spellcasting and features.
// Hit dice come from the classes, one pool per die size, each spent on its own.
// The Edit page's classes (ClassEditor), its bar of worked-out and hand-set numbers (BuildBar) and its features
// typed on the sheet (FeatureEditor) are components of their own.
import { useReadOnly } from '../../composables/useReadOnly'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { CharacterSheet, Entry } from '../../model/types'
import { changed } from '../../data/edit'
import { state } from '../../data/store'
import { inPanel } from '../../app/shell'
import { initiative, levelOf, passivePerception, saveBonus, skillBonus, skillLevel } from '../../character/sheet'
import { sheetOrBlank, sheetToEdit } from '../../character/sheetData'
import { ABILITY_NAME, mod, signed, type Ability } from '../../model/dnd'
import { advOf, breakdown, gearTotals, partsDown, scoreBreakdown, scoreWith, sum, type Part } from '../../character/effects'
import PcPortrait from './PcPortrait.vue'
import FeatureList from './FeatureList.vue'
import ClassEditor from './ClassEditor.vue'
import BuildBar from './BuildBar.vue'
import FeatureEditor from './FeatureEditor.vue'
import UsesCard from './UsesCard.vue'
import { abilitiesBeside, term, profFor, rule } from '../../rules/rules'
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
import { picksLeft, speciesEffects, speciesExpertise, speciesGrants, speciesTraits } from '../../character/species'
import { ui } from '../../app/ui'
import { inputNumberOrNone } from '../../app/dom'

const props = defineProps<{ pc: Entry; build?: boolean }>()
/** Nothing changes in a read-only world, nor on a character that's read-only here (a player's, at the GM's). */
const ro = useReadOnly()
/** A portrait spot: the picture, or a place to drop one (none in a read-only world, so the numbers take the width;
 * never in TaleSpire's narrow panel). */
const portrait = computed(() => !inPanel && (!!props.pc.image || !state.readOnly))
/** Build-time parts are locked unless the sheet is being edited. */
const build = computed(() => !!props.build && !ro.value)
const locked = computed(() => !build.value)
/** The stored sheet, or a blank one until the first change stores it. */
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const level = computed(() => levelOf(props.pc))
const prof = computed(() => profFor(level.value, props.pc))
/** What the character's preset leaves out: skills, saving throws. */
const noSkills = computed(() => rule('skills', props.pc) === 'none')
const noSaves = computed(() => rule('saves', props.pc) === 'plain')
/** Neither: the abilities are a small card above the attacks (AbilityCard), Initiative joins the strip. */
const beside = computed(() => abilitiesBeside(props.pc))
// ---- what the active gear changes (effects.ts): the numbers below include it, a ✦ marks them, hovering says why ----
const gt = computed(() => gearTotals(props.pc, s.value))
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
const initTotal = computed(() => initiative(props.pc, s.value))

function edit(fn: (s: CharacterSheet) => void) {
  if (ro.value) return
  fn(sheetToEdit(props.pc))
  changed(props.pc)
}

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
/** Editing: any skill, ○ → ● → ◉ (a given one only switches expertise); playing, or read-only here: none. */
const sheetFrame = computed(() => (build.value && !locked.value ? freeFrame({ cycle: cycleSkill, title: skillTitle }) : undefined))

// ---- items in the attack lines open in a pop-up ----

// ---- proficiencies: picked from the lists items use, so attacks, armor and the Workbench can check them ----

// ---- features ----
const addFeature = () => edit(x => { x.features.push({ name: '', text: '' }) })
const leveling = ref(false)
/** The "to pick" window: the choices still to make, on the sheet. */
const choosing = ref(false)
/** The "＋ Feat" window (Edit page). */
const addingFeat = ref(false)
// Level up is in the Edit button's menu (EntryHeader): it asks for this character's dialog
watch(() => ui.levelUp, id => { if (id && id === props.pc.id) { leveling.value = true; ui.levelUp = null } }, { immediate: true })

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
    <ClassEditor v-if="build" :pc="pc" />
    <!-- the portrait top left, on the Edit page too (it takes a picture dropped, pasted or chosen there) -->
    <div class="cs-top" :class="{ 'with-portrait': portrait, 'no-portrait': !pc.image }">
    <PcPortrait v-if="portrait" :pc="pc" />
    <div class="cs-top-right">
    <LevelUpModal v-if="leveling" :pc="pc" :s="s" @close="leveling = false" />
    <ChoicesModal v-if="choosing" :pc="pc" :s="s" @close="choosing = false" />
    <AddFeatDialog v-if="addingFeat" :pc="pc" :s="s" @close="addingFeat = false" />
    <!-- the strip at the top: the numbers looked at most -->
    <!-- building: what the sheet works out, in one line; below it, what's set by hand -->
    <BuildBar v-if="build" :pc="pc" :s="s" />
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
      <SkillGrid v-else :pc="pc" :s="s" :prof="prof" :frame="sheetFrame" :no-skills="noSkills" :no-saves="noSaves" :from="n => grantedSkill(n)" :level-of="n => (build ? buildLevel(n) : skillLevel(pc, s, n))"
                 :bonus-tip="n => (gt.skill[n]?.length ? tipOf(skillBonus(pc, s, n, prof), gt.skill[n] ?? []) : undefined)" :bonus-down="n => partsDown(gt.skill[n])">
        <template #mod="{ a }"><b v-flash="mod(scoreOf(a))" class="cs-mod" :class="{ 'gear-mod': scoreTip(a), 'gear-down': scoreOf(a) < (s.abilities[a] ?? 10), tip: scoreTip(a) }" :data-tip="scoreTip(a)">{{ signed(mod(scoreOf(a))) }}</b></template>
        <template #score="{ a }"><input v-flash="scoreOf(a)" class="cs-score" type="number" min="1" max="30" :value="locked ? scoreOf(a) : s.abilities[a]" :disabled="locked" :title="scoreTip(a) ? undefined : `${ABILITY_NAME[a]} score`" @change="edit(x => x.abilities[a] = inputNumberOrNone($event) ?? 10)" /></template>
        <template #save="{ a }">
          <button class="cs-skill cs-save" :class="{ on: s.saves.includes(a) }" :disabled="locked" :title="build ? `${ABILITY_NAME[a]} saving throw: click for proficiency` : `${ABILITY_NAME[a]} saving throw`" @click="toggleSave(a)">
            <span class="cs-dot">{{ s.saves.includes(a) ? '●' : '○' }}</span><b v-flash="saveBonus(pc, s, a, prof)" :class="{ 'gear-mod': saveParts(a).length, 'gear-down': partsDown(saveParts(a)), tip: saveParts(a).length }" :data-tip="tipOf(saveBonus(pc, s, a, prof), saveParts(a))">{{ signed(saveBonus(pc, s, a, prof)) }}</b><span class="cs-save-word">Saving throw</span><i v-if="saveAdv(a).tip" class="cs-adv tip" :class="saveAdv(a).mode" :data-tip="saveAdv(a).tip">{{ saveAdv(a).mode ?? '±' }}</i>
          </button>
        </template>
        <template #extra="{ name }"><i v-if="skillAdv(name).tip" class="cs-adv tip" :class="skillAdv(name).mode" :data-tip="skillAdv(name).tip">{{ skillAdv(name).mode ?? '±' }}</i></template>
        <!-- what else scales with it, at the bottom: initiative (DEX), passive perception (WIS) -->
        <template #foot="{ a }">
          <div v-if="a === 'dex'" class="cs-foot tip" :data-tip="tipOf(initTotal, gt.initiative) ?? 'Initiative: DEX modifier plus any bonus'"><span>Initiative</span><i v-if="initAdv.tip" class="cs-adv tip" :class="initAdv.mode" :data-tip="initAdv.tip">{{ initAdv.mode ?? '±' }}</i><b v-flash="initTotal" :class="{ 'gear-mod': gt.initiative.length }">{{ signed(initTotal) }}</b></div>
          <div v-else-if="a === 'wis' && !noSkills" class="cs-foot" title="Passive perception: 10 + Perception"><span>Passive perception</span><b v-flash="passivePerception(pc, s, prof)">{{ passivePerception(pc, s, prof) }}</b></div>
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
      <FeatureEditor v-if="build" :pc="pc" :s="s" />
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
