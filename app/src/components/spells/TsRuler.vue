<script setup lang="ts">
// A spell's area measured in TaleSpire (only in the TaleSpire panel, combat/talespireMeasure.ts): the button switches
// TaleSpire to the ruler that fits, the player places and drags it there, and what they measured shows here, with the
// fighters whose linked minis are in it, as a hint for whose saves to ask: nothing is decided here.
import { ref } from 'vue'
import type { SpellArea } from '../../model/types'
import { talespireHere } from '../../app/shell'
import { measureArea } from '../../combat/talespireMeasure'
import AppIcon from '../ui/AppIcon.vue'

const props = defineProps<{ area: SpellArea }>()
const status = ref('')
const result = ref('')

async function measure() {
  result.value = ''
  result.value = await measureArea(props.area, s => { status.value = s })
}
</script>

<template>
  <div v-if="talespireHere" class="ts-ruler">
    <button type="button" class="chip-btn" title="Switch TaleSpire to the ruler for this area; place and drag it there" @click="measure"><AppIcon ui="measure" /> Measure in TaleSpire</button>
    <span v-if="status" class="muted small">{{ status }}</span>
    <span v-else-if="result" class="small">{{ result }}</span>
  </div>
</template>
