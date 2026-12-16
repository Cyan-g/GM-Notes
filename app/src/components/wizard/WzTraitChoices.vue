<script setup lang="ts">
// What the species' traits (which="species"), the subrace's ("subrace"), the background's ("background") or one feat's
// ("feat": the feat `feat`, taken by `via`) ask the player to choose in the wizard: a skill, a language, a cantrip,
// the ability their spells use. A trait's choice of a feat (Versatile) is made here too, the feat it gives set up under
// it (WzGivenFeat); the Feats step shows the same.
import Dropdown from '../ui/Dropdown.vue'
import { computed } from 'vue'
import { draftHave, ownedSpells, wizard } from '../../character/wizard'
import { ABILITY_NAME } from '../../model/dnd'
import { get } from '../../data/store'
import { choiceOpen, featVia, isClassOrigin, setCastAbility, sourceTag, speciesTraits, subLabel, subsOf, takenByOthers, type ActiveTrait } from '../../character/species'
import { renderInline } from '../../text/markdown'
import { useDraft } from '../../composables/useDraft'
import { useDraftSheet } from '../../composables/useDraftSheet'
import { skillSources } from '../../character/species'
import { inputValue as val } from '../../app/dom'
import TraitChoicePicker from '../sheet/TraitChoicePicker.vue'
import MarkdownView from '../entry/MarkdownView.vue'
import WzGivenFeat from './WzGivenFeat.vue'

const props = defineProps<{ which: 'species' | 'subrace' | 'background' | 'feat'; feat?: string; via?: string }>()
const { d, pc } = useDraft()
// the skill grid of a skill choice: the character as the sheet will be, and where its skills come from
const draftNow = useDraftSheet()
const sources = computed(() => skillSources(draftNow.pc.value, draftNow.sheet.value, get(draftNow.d.value.cls)?.name ?? 'the class'))
const all = computed(() => speciesTraits(pc.value))
const kindOf = (a: ActiveTrait) => (a.race.type !== 'race' ? 'background' : a.race.fields.parent ? 'subrace' : 'species')
const inFeats = (a: ActiveTrait) => a.race.type === 'feat' || a.trait.choice?.kind === 'feat'
/** The choices a trait's picked options bring, made under that option. */
const subs = (a: ActiveTrait) => subsOf(all.value, a)
const optionName = (a: ActiveTrait, x: ActiveTrait) => a.options.find(o => o.id === x.parent?.option)?.name ?? ''
const choices = computed(() => all.value.filter(a => !isClassOrigin(a.race) && a.active && !a.parent && (a.trait.choice || a.trait.castWith?.among?.length)
  && (props.which === 'feat' ? a.race.type === 'feat' && a.race.id === props.feat && (a.via ?? 'origin') === (props.via ?? 'origin') : !inFeats(a) && kindOf(a) === props.which)))
/** This step's traits that give a feat (Versatile): the feat picked here, then set up under it. */
const featGivers = computed(() => props.which === 'feat' ? [] : all.value.filter(a => !isClassOrigin(a.race) && a.active && a.trait.choice?.kind === 'feat' && kindOf(a) === props.which))
/** The feats the character has otherwise that can't be taken twice: not offered for a trait's feat (Versatile). */
const hadFeats = (a: ActiveTrait) => new Map(all.value.filter(x => x.race.type === 'feat' && x.via !== a.trait.name && !x.race.fields.repeatable).map(x => [x.race.id, featVia(x)]))
/** Whether the feat a trait gave still asks something. */
const givenOpen = (a: ActiveTrait) => !!a.picks[0] && all.value.some(x => x.race.type === 'feat' && x.race.id === a.picks[0] && x.via === a.trait.name && x.active && choiceOpen(x))
function setPicks(a: ActiveTrait, picks: string[]) {
  const all = { ...(wizard.d.species.picks ?? {}) }
  if (picks.filter(Boolean).length) all[a.key] = picks.filter(Boolean); else delete all[a.key]
  wizard.d.species = { ...wizard.d.species, picks: all }
}
/** Pick the ability a trait's spells are cast with (Elven Lineage: Int, Wis or Cha). */
const setCast = (a: ActiveTrait, ab: string) => { const holder = { species: { ...wizard.d.species } } as Parameters<typeof setCastAbility>[0]; setCastAbility(holder, a.key, ab as Parameters<typeof setCastAbility>[2]); wizard.d.species = holder.species! }
</script>

<template>
  <div v-for="a in choices" :key="a.key" class="wz-choice" :class="{ open: choiceOpen(a) || subs(a).some(choiceOpen), 'wz-todo': choiceOpen(a) || subs(a).some(choiceOpen) }" :data-left="choiceOpen(a) || subs(a).some(choiceOpen) ? 'to pick' : undefined">
    <b>{{ a.trait.name }}</b> <span class="feat-tag" :class="'tag-' + a.race.type">{{ sourceTag(a) }}</span>
    <details v-if="(a.trait.text ?? '').length > 220" class="small wz-rules"><summary>Full text</summary><MarkdownView :source="a.trait.text!" /></details>
    <p v-else-if="a.trait.text" class="small md" v-html="renderInline(a.trait.text)" />
    <TraitChoicePicker v-if="a.trait.choice" :a="a" :pc="draftNow.pc.value" :sheet="draftNow.sheet.value" :prof="draftNow.prof.value" :from="(x: string) => sources.get(x)" :taken="takenByOthers(all, a)" :have="draftHave(d)" :owned="a.trait.choice.kind === 'spell' ? ownedSpells(d, { skip: a.key, withClass: true }) : undefined" @pick="p => setPicks(a, p)" />
    <div v-for="x in subs(a)" :key="x.key" class="sp-sub" :class="{ 'sp-pending': choiceOpen(x) }">
      <div class="sp-sub-head small"><b>{{ optionName(a, x) }}</b> <span class="muted">· {{ subLabel(x) }}</span></div>
      <TraitChoicePicker :a="x" :pc="draftNow.pc.value" :sheet="draftNow.sheet.value" :prof="draftNow.prof.value" :from="(n: string) => sources.get(n)" :have="draftHave(d)" :owned="x.trait.choice?.kind === 'spell' ? ownedSpells(d, { skip: x.key, withClass: true }) : undefined" @pick="p => setPicks(x, p)" />
    </div>
    <label v-if="a.trait.castWith?.among?.length" class="small wz-cast">Casts its spells with
      <Dropdown :value="a.cast ?? ''" @change="setCast(a, val($event))">
        <option value="">Choose…</option>
        <option v-for="ab in a.trait.castWith.among" :key="ab" :value="ab">{{ ABILITY_NAME[ab] }}</option>
      </Dropdown>
    </label>
  </div>
  <div v-for="a in featGivers" :key="a.key" class="wz-choice" :class="{ open: choiceOpen(a) || givenOpen(a), 'wz-todo': choiceOpen(a) }" :data-left="choiceOpen(a) || givenOpen(a) ? 'to pick' : undefined">
    <b>{{ a.trait.name }}</b> <span class="feat-tag" :class="'tag-' + a.race.type">{{ sourceTag(a) }}</span>
    <p v-if="a.trait.text" class="small md" v-html="renderInline(a.trait.text)" />
    <TraitChoicePicker :a="a" :pc="draftNow.pc.value" :sheet="draftNow.sheet.value" :prof="draftNow.prof.value" :from="(x: string) => sources.get(x)" :taken="hadFeats(a)" :have="draftHave(d)" @pick="p => setPicks(a, p)" />
    <WzGivenFeat v-if="a.picks[0]" :key="a.picks[0]" :feat="a.picks[0]" :via="a.trait.name" />
  </div>
</template>
