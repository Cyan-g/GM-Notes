<script setup lang="ts">
// The wizard's species step: the species as a list (size, speed and subraces beside each), and beside it the one
// looked at: for the picked one, first what its traits ask the player to choose (a skill, the size), then its
// description and traits. A species with subraces gets a Subrace step after this one (WzSubraceStep).
import { term } from '../../rules/rules'
import { draftRules } from '../../character/wizard'
import Dropdown from '../ui/Dropdown.vue'
import { computed } from 'vue'
import type { Entry } from '../../model/types'
import { mainRace, species, subracesOf, wizard } from '../../character/wizard'
import { speciesSizes, traitsFor } from '../../character/species'
import { get } from '../../data/store'
import { useDraft } from '../../composables/useDraft'
import { inputValue as val } from '../../app/dom'
import WizardPage from '../world/WizardPage.vue'
import WzChooser, { type ChooserItem } from './WzChooser.vue'
import WzTraitChoices from './WzTraitChoices.vue'

const { d, pc } = useDraft()
const main = computed(() => mainRace(d.value.race))
/** A species' line: its size and walking speed, and how many subraces it has. */
function raceLine(x: Entry): string {
  const sp = x.fields.speeds as { walk?: number } | undefined
  return [x.fields.size, sp?.walk != null && `${sp.walk} ft`, subracesOf(x.id).length && `${subracesOf(x.id).length} subrace${subracesOf(x.id).length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')
}
// (on a phone, its first traits as chips in its box)
const items = computed<ChooserItem[]>(() => species().map(x => ({ id: x.id, label: x.name, hint: raceLine(x), chips: traitsFor(x, draftRules()).slice(0, 4).map(t => t.name) })))
/** Another species (its subrace, if one was picked, goes with the old one). */
function pick(id: string) { if (id !== main.value?.id) wizard.d.race = id }
const sizes = computed(() => speciesSizes(pc.value))
/** The species the character has: what's looked at belongs to it. */
const isMine = (id: string) => id === main.value?.id
</script>

<template>
  <WzChooser wide :items="items" :picked="main?.id" :label="term('species', draftRules(), 'Plural')" :need="!main" :intro="`Click ${term('species', draftRules(), 'lower') === 'species' ? 'a species' : `an ${term('species', draftRules(), 'lower')}`.replace(/^an ([^aeiou])/, 'a $1')} on the left to see its size, speed, senses and traits. Clicking takes it.`" @pick="pick">
    <template #detail="{ item }">
      <template v-if="isMine(item.id)">
        <p v-if="subracesOf(main?.id).length" class="small muted">{{ main?.name }} has subraces: the next step picks one.</p>
        <label v-if="sizes.length > 1" class="wz-row small">Size
          <Dropdown :value="d.size && sizes.includes(d.size) ? d.size : sizes[0]" @change="wizard.d.size = val($event)">
            <option v-for="z in sizes" :key="z" :value="z">{{ z }}</option>
          </Dropdown>
        </label>
        <WzTraitChoices which="species" />
      </template>
      <p v-else class="small muted wz-ch-hint-line">Click {{ item.label }} on the left to take it.</p>
      <WizardPage v-if="get(item.id)" :e="get(item.id)!" :title="get(item.id)!.name" />
    </template>
  </WzChooser>
</template>
