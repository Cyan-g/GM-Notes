<script setup lang="ts">
// What the species' traits (which="species"), the subrace's ("subrace"), the background's ("background") or one feat's
// ("feat": the feat `feat`, taken by `via`) ask the player to choose in the wizard: a skill, a language, a cantrip,
// the ability their spells use, and the proficiencies and spells that may be swapped. Each is the Edit page's
// TraitChoiceBlock, on the draft. A trait's choice of a feat (Versatile) is made here too, the feat it gives set up under
// it (WzGivenFeat); the Feats step shows the same.
import { computed } from 'vue'
import { draftHave, ownedSpells, wizard } from '../../character/wizard'
import type { CharacterSheet } from '../../model/types'
import { get } from '../../data/store'
import { choiceOpen, featVia, hasChoices, isClassOrigin, sourceTag, speciesTraits, subsOf, takenByOthers, type ActiveTrait } from '../../character/species'
import { renderInline } from '../../text/markdown'
import { useDraft } from '../../composables/useDraft'
import { useDraftSheet } from '../../composables/useDraftSheet'
import { skillSources } from '../../character/species'
import TraitChoicePicker from '../sheet/TraitChoicePicker.vue'
import TraitChoiceBlock from '../sheet/TraitChoiceBlock.vue'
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
const choices = computed(() => all.value.filter(a => !isClassOrigin(a.race) && a.active && !a.parent && hasChoices(a)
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
/** A choice block's changes (picks, the ability spells are cast with, swaps) go to the draft's species state, which the
 * character's sheet takes when it's made. */
function editDraft(fn: (s: CharacterSheet) => void) {
  const holder = { species: { ...wizard.d.species } } as CharacterSheet
  fn(holder)
  wizard.d.species = holder.species ?? {}
}
/** The spells the draft has, but those this choice picked itself. */
const owned = (x: ActiveTrait) => (x.trait.choice?.kind === 'spell' ? ownedSpells(d.value, { skip: x.key, withClass: true }) : undefined)
</script>

<template>
  <div v-for="a in choices" :key="a.key" class="wz-choice" :class="{ open: choiceOpen(a) || subs(a).some(choiceOpen), 'wz-todo': choiceOpen(a) || subs(a).some(choiceOpen) }" :data-left="choiceOpen(a) || subs(a).some(choiceOpen) ? 'to pick' : undefined">
    <b>{{ a.trait.name }}</b> <span class="feat-tag" :class="'tag-' + a.race.type">{{ sourceTag(a) }}</span>
    <details v-if="(a.trait.text ?? '').length > 220" class="small wz-rules"><summary>Full text</summary><MarkdownView :source="a.trait.text!" /></details>
    <p v-else-if="a.trait.text" class="small md" v-html="renderInline(a.trait.text)" />
    <TraitChoiceBlock :pc="draftNow.pc.value" :s="draftNow.sheet.value" :a="a" :subs="subs(a)" :edit="editDraft" :have="draftHave(d)" :taken="takenByOthers(all, a)" :owned="owned" :from="(x: string) => sources.get(x)" />
  </div>
  <div v-for="a in featGivers" :key="a.key" class="wz-choice" :class="{ open: choiceOpen(a) || givenOpen(a), 'wz-todo': choiceOpen(a) }" :data-left="choiceOpen(a) || givenOpen(a) ? 'to pick' : undefined">
    <b>{{ a.trait.name }}</b> <span class="feat-tag" :class="'tag-' + a.race.type">{{ sourceTag(a) }}</span>
    <p v-if="a.trait.text" class="small md" v-html="renderInline(a.trait.text)" />
    <TraitChoicePicker :a="a" :pc="draftNow.pc.value" :sheet="draftNow.sheet.value" :prof="draftNow.prof.value" :from="(x: string) => sources.get(x)" :taken="hadFeats(a)" :have="draftHave(d)" @pick="p => setPicks(a, p)" />
    <WzGivenFeat v-if="a.picks[0]" :key="a.picks[0]" :feat="a.picks[0]" :via="a.trait.name" />
  </div>
</template>
