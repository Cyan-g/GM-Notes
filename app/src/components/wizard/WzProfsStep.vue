<script setup lang="ts">
// The wizard's proficiencies step: what the class gives (or, for a class without rules, its saves, armor, weapons
// and how many skills), what the species and background give, then the skills, tools and languages to pick. The
// skills sit under their abilities with the numbers they come to (as the sheet works them out), and what picking one
// would make it. A tool given twice (Rogue and Criminal: Thieves' Tools) can be traded for another one.
import AbilityPicker from '../ui/AbilityPicker.vue'
import ChipPicker from '../ui/ChipPicker.vue'
import { draftRules } from '../../character/wizard'
import { rule, term } from '../../rules/rules'
import { computed } from 'vue'
import type { Entry } from '../../model/types'
import { languageRule, pickedLanguages, wizard } from '../../character/wizard'
import { ABILITY_NAME, SKILLS } from '../../model/dnd'
import { grantOptions, isToolKind } from '../../character/species'
import { entries, listOptions } from '../../data/store'
import { armorTrainingLabel } from '../../items/items'
import { useDraft } from '../../composables/useDraft'
import { inputNumber as num } from '../../app/dom'
import ProfChips from '../sheet/ProfChips.vue'
import { useDraftSheet } from '../../composables/useDraftSheet'
import SkillGrid from '../sheet/SkillGrid.vue'
import { pickFrame } from '../../character/skillFrames'
import { skillLevel } from '../../character/sheet'
import { signed } from '../../model/dnd'

const { d, r, granted, grantedSkills } = useDraft()
const skillFrom = computed(() => (r.value?.skills.from.length ? r.value.skills.from : SKILLS.map(s => s.name)))
/** No skills where the draft's preset has none. */
const noSkills = computed(() => rule('skills', draftRules(d.value)) === 'none')
const skillCount = computed(() => (noSkills.value ? 0 : r.value ? r.value.skills.count : d.value.ownSkillCount))
function toggleSkill(k: string) {
  const l = d.value.skills
  wizard.d.skills = l.includes(k) ? l.filter(x => x !== k) : l.length < skillCount.value ? [...l, k] : l
}
const { prof, sheet } = useDraftSheet()
const skillsLeft = computed(() => Math.max(0, skillCount.value - d.value.skills.length))
/** Whether a skill can be picked now: on the class's list, not given already, with a pick left. */
/** The class's skill picks: only its list, its count; what the species and background give stays as it is. */
const classFrame = computed(() => pickFrame({
  candidates: skillFrom.value, picked: d.value.skills, count: skillCount.value, prof: prof.value,
  levelOf: n => skillLevel(sheet.value, n), had: n => grantedSkills.value.get(n), toggle: toggleSkill,
}))
const fromOf = (n: string) => grantedSkills.value.get(n) ?? (d.value.skills.includes(n) ? 'the class' : undefined)
/** An artisan's tool kind (Smith's Tools, Calligrapher's Supplies, Cook's Utensils), not Thieves' Tools, a kit or a game set. */
const artisan = (e: { name: string }) => /(supplies|tools|utensils)$/i.test(e.name.trim()) && !/thieves|navigator/i.test(e.name)
/** What the class's tool choice offers, from its words: musical instruments, artisan's tools, or both ("artisan's tools
 * or musical instrument", a Monk's); kinds only (Lyre, not Elmar's Lyre). Words naming neither: every tool and instrument. */
function offers(e: Entry): boolean {
  const what = r.value?.toolChoice?.what ?? '', inst = /instrument/i.test(what), art = /artisan/i.test(what), tool = /tool|kit|supplies/i.test(what)
  if (!inst && !art && !tool) return true
  return (inst && e.fields.kind === 'Instrument') || (art && e.fields.kind === 'Tool' && artisan(e)) || (tool && !art && e.fields.kind === 'Tool')
}
/** Tools the class gives that the species or background gives too (Rogue and Criminal: Thieves' Tools), with where
 * else they come from: the player may pick another tool for each (the 2024 rule), never forced to. */
const doubled = computed(() => {
  const name = (g: { id: string }) => grantOptions('tool').find(o => o.id === g.id)?.label ?? g.id
  const fixed = new Set((r.value?.tools ?? []).map(t => t.trim().toLowerCase()))
  return granted.value.filter(g => g.kind === 'tool' && fixed.has(name(g).trim().toLowerCase())).map(g => ({ tool: name(g), from: g.from }))
})
/** The class's tool picks, and one more for each tool given twice. */
const toolPicks = computed(() => (r.value?.toolChoice?.count ?? 0) + doubled.value.length)
const toolsWhere = (f: (e: Entry) => boolean) => entries.value.filter(e => isToolKind(e) && f(e)).map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label))
const toolItems = computed(() => toolsWhere(offers))
/** What the tool box suggests: the class's kind of tool; any tool when one is picked in place of a doubled one. */
const toolSuggest = computed(() => (doubled.value.length ? toolsWhere(() => true) : toolItems.value))
const languages = computed(() => listOptions('language'))
const langRule = computed(() => languageRule(d.value))
const picked = computed(() => pickedLanguages(d.value))
/** Common, plus the languages picked, no more than the rule allows. */
function setLanguages(v: string[]) {
  const given = new Set(langRule.value.given.map(g => g.id))
  wizard.d.languages = ['Common', ...v.filter(l => l !== 'Common' && !given.has(l)).slice(0, langRule.value.picks)]
}
const armorTypes = computed(() => listOptions('item.armorType'))
const toggleIn = (key: 'ownSaves' | 'ownArmor' | 'ownWeapons', v: string) => {
  const l = wizard.d[key] as string[]
  ;(wizard.d[key] as string[]) = l.includes(v) ? l.filter(x => x !== v) : [...l, v]
}
</script>

<template>
  <template v-if="r">
    <p class="small"><b>From the class:</b> saves {{ r.saves.map(a => ABILITY_NAME[a]).join(' and ') }};
      armor {{ r.armor.map(armorTrainingLabel).join(', ') || 'none' }}; weapons {{ r.weapons.join(', ') }}<template v-if="r.tools.length">; {{ r.tools.join(', ') }}</template>.</p>
  </template>
  <template v-else-if="d.cls">
    <div class="wz-row"><span>Saving throws</span>
      <AbilityPicker :model-value="d.ownSaves" label="Saving throws" @toggle="a => toggleIn('ownSaves', a)" /></div>
    <div class="wz-row"><span>Armor</span>
      <ChipPicker :model-value="d.ownArmor" :options="armorTypes.map(o => ({ value: o.id, label: o.label }))" label="Armor" @toggle="v => toggleIn('ownArmor', v)" /></div>
    <div class="wz-row"><span>Weapons</span>
      <ChipPicker :model-value="d.ownWeapons" :options="listOptions('item.weaponCategory').map(w => ({ value: w.id, label: w.label }))" label="Weapons" @toggle="v => toggleIn('ownWeapons', v)" /></div>
    <div class="wz-row"><label>Skills to pick <input type="number" min="0" max="8" class="wz-small" :value="d.ownSkillCount" @change="wizard.d.ownSkillCount = num($event)" /></label></div>
  </template>
  <p v-if="granted.length" class="small"><b>From the {{ term('species', draftRules(), 'lower') }} and {{ term('background', draftRules(), 'lower') }}:</b>{{ ' ' }}<template v-for="(g, i) in granted" :key="i"><template v-if="i">, </template>{{ grantOptions(g.kind).find(o => o.id === g.id)?.label ?? g.id }} <span class="muted">({{ g.from }})</span></template></p>
  <template v-if="!noSkills">
  <h3>Skills <span class="muted small">{{ d.skills.length }} of {{ skillCount }} picked</span></h3>
  <p class="small muted">○ not proficient · ● proficient · ◉ expertise. Proficiency adds {{ signed(prof) }} to the ability's modifier. Pick {{ skillCount }} from the class's list (the ones you can click, with → what proficiency makes them).</p>
  <!-- the skills as the sheet shows them, under their abilities: ○ ● ◉ and the numbers they come to -->
  <SkillGrid pick-list :s="sheet" :prof="prof" :frame="classFrame" :from="fromOf" :class="{ 'wz-todo': skillsLeft > 0 }" :data-left="skillsLeft ? `${skillsLeft} left` : undefined" />
  </template>
  <template v-if="r && toolPicks">
    <h3><template v-if="r.toolChoice">{{ r.toolChoice.count }} {{ r.toolChoice.what }}</template><template v-else>Tools</template> <span class="muted small">{{ d.tools.length }} of {{ toolPicks }}</span></h3>
    <p v-for="x in doubled" :key="x.tool" class="small muted">Already proficient with {{ x.tool }} from the class and {{ x.from }}: pick another tool instead (2024 rules).</p>
    <ProfChips :class="{ 'wz-todo': d.tools.length < (r.toolChoice?.count ?? 0) }" :values="d.tools" :suggest="toolSuggest" :create="(x: string) => x" placeholder="Add one, or type a name…" @change="v => wizard.d.tools = v.slice(0, toolPicks)" />
  </template>
  <h3>Languages <span v-if="langRule.picks" class="muted small">{{ langRule.speciesLists ? '' : 'Common and ' }}{{ picked.length }} of {{ langRule.picks }} to pick</span></h3>
  <p v-if="langRule.given.length" class="small"><span class="muted">Known from the {{ term('species', draftRules(), 'lower') }}, {{ term('background', draftRules(), 'lower') }} and class:</span> {{ langRule.given.map(g => `${listOptions('language').find(o => o.id === g.id)?.label ?? g.id} (${g.from})`).join(', ') }}</p>
  <ProfChips v-if="langRule.picks" :class="{ 'wz-todo': picked.length < langRule.picks }" :values="picked" :suggest="languages.filter(o => o.id !== 'Common' && !langRule.given.some(g => g.id === o.id))" :create="(x: string) => x"
             :placeholder="picked.length < langRule.picks ? 'Add a language…' : 'Remove one to pick another'" @change="setLanguages" />
  <p v-else class="muted small">{{ langRule.speciesLists ? `The ${term('species', draftRules(), 'lower')} says which languages it speaks, with none of the player's choice.` : 'No languages to pick.' }}</p>
</template>
