<script setup lang="ts">
// One step of the character creator, by its id: the step's own component. The same in the creator's frame on a
// computer and on a phone (CharacterWizard). `open`: what's still open in all the steps, for the summary.
import WzRulesStep from './WzRulesStep.vue'
import WzClassStep from './WzClassStep.vue'
import WzSubclassStep from './WzSubclassStep.vue'
import WzSpeciesStep from './WzSpeciesStep.vue'
import WzSubraceStep from './WzSubraceStep.vue'
import WzBackgroundStep from './WzBackgroundStep.vue'
import WzScoresStep from './WzScoresStep.vue'
import WzProfsStep from './WzProfsStep.vue'
import WzFeaturesStep from './WzFeaturesStep.vue'
import WzFeatsStep from './WzFeatsStep.vue'
import WzHpStep from './WzHpStep.vue'
import WzGearStep from './WzGearStep.vue'
import WzSpellsStep from './WzSpellsStep.vue'
import WzStoryStep from './WzStoryStep.vue'
import WzSummaryStep from './WzSummaryStep.vue'

defineProps<{ id: string; open: string[] }>()
/** The Spells step's name filter, kept by the creator while it's open. */
const filter = defineModel<string>('filter', { default: '' })
</script>

<template>
  <WzRulesStep v-if="id === 'rules'" />
  <WzClassStep v-else-if="id === 'class'" />
  <WzSubclassStep v-else-if="id === 'subclass'" />
  <WzSpeciesStep v-else-if="id === 'species'" />
  <WzSubraceStep v-else-if="id === 'subrace'" />
  <WzBackgroundStep v-else-if="id === 'background'" />
  <WzScoresStep v-else-if="id === 'scores'" />
  <WzProfsStep v-else-if="id === 'profs'" />
  <WzFeaturesStep v-else-if="id === 'features'" />
  <WzFeatsStep v-else-if="id === 'feats'" />
  <WzHpStep v-else-if="id === 'hp'" />
  <WzGearStep v-else-if="id === 'gear'" />
  <WzSpellsStep v-else-if="id === 'spells'" v-model:filter="filter" />
  <WzStoryStep v-else-if="id === 'details'" />
  <WzSummaryStep v-else-if="id === 'summary'" :open="open" />
</template>
