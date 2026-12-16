<script setup lang="ts">
// The wizard's summary: the character as it will be made, what's still open in the other steps, and the button
// that makes it (asking first while something is open).
import { ask } from '../../app/ask'
import { busy, isBusy } from '../../app/busy'
import { oneRest, profFor, rule, term, formatMoney } from '../../rules/rules'
import { hpFirstMode, hpMode } from '../../character/hitPoints'
import { draftRules } from '../../character/wizard'
import { computed } from 'vue'
import { casts, defaultCampaigns, dieOfDraft, draftPc, draftSheet, featLevels, hpOf, makeCharacter, originOf, resetWizard, wizard } from '../../character/wizard'
import { grantLabel, speciesGrants, speciesSpells, speciesTraits } from '../../character/species'
import { MASTERY_OF } from '../../model/schema'
import { SKILLS } from '../../model/dnd'
import { ABILITY_SHORT, mod, signed } from '../../model/dnd'
import { armorClass, initiative, passivePerception, setCurrent, skillLevel, speedOf, speedWhy } from '../../character/sheet'
import { get, listOptions, playerMode } from '../../data/store'
import { go, hrefEntry } from '../../app/router'
import { useDraft } from '../../composables/useDraft'
import SkillGrid from '../sheet/SkillGrid.vue'
import { useDraftSheet } from '../../composables/useDraftSheet'

// ---- the character as it will be: its sheet, worked out ----
const preview = computed(() => draftSheet(d.value, true))
const previewPc = computed(() => draftPc(d.value, preview.value))
const prof = computed(() => profFor(d.value.level, draftRules(d.value)))
const worn = computed(() => preview.value.inventory.filter(l => l.equipped).map(l => get(l.item)?.name).filter(Boolean).join(', '))
/** Every language known: picked, and given by the species, background or class (Thieves' Cant). */
const languages = computed(() => {
  const names = listOptions('language'), given = speciesGrants(previewPc.value).filter(g => g.kind === 'language').map(g => g.id)
  return [...new Set([...(preview.value.proficiencies?.languages ?? []), ...given])].map(id => names.find(o => o.id === id)?.label ?? id).join(', ')
})
const tools = computed(() => [...new Set([...(preview.value.proficiencies?.tools ?? []).map(id => get(id)?.name ?? id), ...(preview.value.proficiencies?.other ? [preview.value.proficiencies.other] : []),
  ...speciesGrants(previewPc.value).filter(g => g.kind === 'tool').map(grantLabel)])].join(', '))
const expertise = computed(() => SKILLS.filter(x => skillLevel(previewPc.value, preview.value, x.name) === 2).map(x => x.name).join(', '))
const traits = computed(() => speciesTraits(previewPc.value, preview.value).filter(a => a.active))
const masteries = computed(() => traits.value.filter(a => a.trait.choice?.kind === 'mastery').flatMap(a => a.picks).map(w => `${w}${MASTERY_OF[w] ? ` (${MASTERY_OF[w]})` : ''}`).join(', '))
/** Feats from feature choices (a Fighting Style feat, Versatile's Origin feat). */
const choiceFeats = computed(() => traits.value.filter(a => a.trait.choice?.kind === 'feat').flatMap(a => a.picks).map(id => get(id)?.name).filter(Boolean) as string[])
const featuresSpells = computed(() => [...new Set(speciesSpells(previewPc.value, preview.value).map(x => get(x.spell.spell)?.name).filter(Boolean))].join(', '))
const campaignNames = computed(() => (d.value.campaigns ?? defaultCampaigns()).map(id => get(id)?.name ?? id).join(', '))

/** What the steps still need, all of them. */
const props = defineProps<{ open: string[] }>()
const { d, r, classes, scores, grantedSkills, taken } = useDraft()
const draftNow = useDraftSheet()
/** How the hit points are worked out (there's no hit points step at level 1). */
const LATER: Record<string, string> = { choice: 'a roll or the average', average: 'the average', rolled: 'a roll', max: "the die's maximum" }
const hpHow = computed(() => {
  const who = draftRules(d.value), con = signed(mod(scores.value.con)), die = dieOfDraft(d.value)
  const first = hpFirstMode(who) === 'rolled' ? `a ${die} roll` : `the ${die}'s maximum`
  if (d.value.level === 1) return `${first}, CON ${con}`
  return `${first} at level 1, then ${LATER[hpMode(who)]} each level, CON ${con} ${rule('hpCon', who) === 'first' ? 'at level 1' : 'each level'}`
})

async function create() {
  const n = props.open.length
  if (n && !(await ask({ title: 'Make the character anyway?', text: `${n} thing${n === 1 ? ' is' : 's are'} still open. What's open can be picked later on the sheet (its Edit page, or "to pick").`, yes: 'Make the character', no: 'Keep choosing' }))) return
  const e = await busy('make-character', 'Making the character', () => makeCharacter(wizard.d))
  if (!e) return
  // a player's new character is theirs to play; a GM's (a pre-gen) leaves the current character as it is
  if (playerMode.value) setCurrent(e.id)
  resetWizard()
  go(hrefEntry(e.id))
}
</script>

<template>
  <p class="wz-sum-head"><b>{{ d.name || 'Unnamed' }}</b>, level {{ d.level }} {{ classes.find(c => c.id === d.cls)?.label ?? 'no class' }}<template v-if="d.subclass"> ({{ get(d.subclass)?.name }})</template>
    <template v-if="d.race"> · {{ get(d.race)?.name }}</template><template v-if="d.background"> · {{ get(d.background)?.name }}</template></p>
  <!-- the scores, saves and skills as the sheet will show them -->
  <SkillGrid :pc="draftNow.pc.value" :s="draftNow.sheet.value" :prof="draftNow.prof.value" :no-skills="draftNow.lacks.value.skills" :no-saves="draftNow.lacks.value.saves" class="wz-sum-cards" />
  <p class="small"><b>HP</b> {{ hpOf(d) }} <span class="muted">({{ hpHow }})</span> <template v-if="!oneRest(draftRules(d))"> · <b>Hit dice</b> {{ d.level }}{{ dieOfDraft(d) }}</template><template v-if="!draftNow.lacks.value.saves"> · <b>Saves</b> {{ (r ? r.saves : d.ownSaves).map(a => ABILITY_SHORT[a]).join(', ') || '—' }}</template><template v-if="d.alignment"> · <b>Alignment</b> {{ d.alignment }}</template></p>
  <p class="small"><b>AC</b> {{ armorClass(previewPc, preview).ac }} · <b>Speed</b> {{ speedOf(previewPc, preview) ?? '30 ft' }}<template v-if="speedWhy(previewPc, preview).length"> ({{ speedWhy(previewPc, preview).join(', ') }})</template> · <b>Initiative</b> {{ signed(initiative(previewPc, preview)) }}<template v-if="!draftNow.lacks.value.skills"> · <b>Passive Perception</b> {{ passivePerception(previewPc, preview, prof) }}</template></p>
  <p v-if="!draftNow.lacks.value.skills" class="small"><b>Skills</b> {{ [...d.skills, ...grantedSkills.keys()].sort().join(', ') || '—' }}<template v-if="expertise"> · <b>Expertise</b> {{ expertise }}</template></p>
  <p class="small"><b>Languages</b> {{ languages || '—' }}<template v-if="tools"> · <b>Tools</b> {{ tools }}</template></p>
  <p class="small"><b>{{ term('feat', draftRules(d), 'Plural') }}</b> {{ [get(originOf(d))?.name, ...choiceFeats, ...d.feats.filter(f => featLevels(d).some(x => x.level === f.level)).map(f => get(f.feat)?.name)].filter(Boolean).join(', ') || '—' }}<template v-if="masteries"> · <b>Weapon mastery</b> {{ masteries }}</template></p>
  <p class="small"><b>Equipment</b> {{ taken.items.map(l => (l.amount ? l.amount + ' × ' : '') + l.name).join(', ') || '—' }}<template v-if="taken.money">; {{ formatMoney(taken.money) }}</template></p>
  <p v-if="worn" class="small"><b>Worn and held</b> {{ worn }} <span class="muted">(the rest goes in the pack)</span></p>
  <p v-if="casts(d)" class="small"><b>Spells</b> {{ [...d.cantrips, ...d.spells].map(id => get(id)?.name).join(', ') || '—' }}<template v-if="d.book.length"> · <b>In the spellbook only</b> {{ d.book.map(id => get(id)?.name).join(', ') }}</template></p>
  <p v-if="featuresSpells" class="small"><b>From {{ term('species', draftRules(d), 'lower') }} and features</b> {{ featuresSpells }}</p>
  <p class="small"><b>Campaign</b> {{ campaignNames || 'none' }}</p>
  <p v-if="open.length" class="wz-open small">Still open: {{ open.join(', ') }}</p>
  <button type="button" class="primary wz-make" :class="{ 'is-busy': isBusy('make-character') }" :disabled="isBusy('make-character')" @click="create">{{ isBusy('make-character') ? 'Making the character…' : 'Make the character' }}</button>
</template>
