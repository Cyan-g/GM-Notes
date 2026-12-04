<script setup lang="ts">
// How an NPC or organization stands with the party: Friendly, Indifferent or Hostile (the options of the type's
// Attitude list). Clicking the one picked clears it.
import { computed } from 'vue'
import { TYPES } from '../../model/schema'
import { fieldOptions } from '../../data/store'
import SegButtons from '../ui/SegButtons.vue'

const props = defineProps<{ type: 'npc' | 'organization' }>()
const model = defineModel<string>()
const options = computed(() => fieldOptions(TYPES[props.type].fields.find(x => x.key === 'attitude')).map(o => ({ value: o.id, label: o.label, class: 'att-' + o.id.toLowerCase() })))
</script>

<template>
  <SegButtons v-model="model" :options="options" toggle label="Attitude" />
</template>
