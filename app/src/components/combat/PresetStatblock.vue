<script setup lang="ts">
// An NPC's or creature's stats on its page: its stat block for the world's default rule preset, in that preset's style
// (statStyle.ts), with a switch to the other presets it has a block for. No block for the shown preset shows none, only
// the switch; an entry with no blocks at all shows nothing (a creature's page says so, with a way to add them).
import { computed, ref, watch } from 'vue'
import type { Entry } from '../../model/types'
import { activePreset, presets } from '../../rules/rules'
import { statBlocks } from '../../combat/encounter'
import { blockStyle } from '../../combat/statStyle'
import { hrefEntry } from '../../app/router'
import { playerMode, state } from '../../data/store'
import StatblockView from './Statblock.vue'
import SegButtons from '../ui/SegButtons.vue'

/** `wide`/`noTitle`: a creature's page, where the block is the page and the title its name. */
const props = defineProps<{ e: Entry; wide?: boolean; noTitle?: boolean }>()
const picked = ref<string | null>(null)
watch(() => props.e.id, () => { picked.value = null })
/** The presets it has a block for, in the world's order. */
const withBlocks = computed(() => presets.value.filter(p => Object.keys(statBlocks(props.e)[p.id] ?? {}).length))
const shown = computed(() => presets.value.find(p => p.id === picked.value) ?? activePreset.value)
const sb = computed(() => statBlocks(props.e)[shown.value.id])
/** The switch: when there's another preset's block to see. */
const options = computed(() => (withBlocks.value.some(p => p.id !== shown.value.id) ? withBlocks.value.map(p => ({ value: p.id, label: p.name })) : []))
</script>

<template>
  <div v-if="withBlocks.length" class="preset-stats" :class="{ wide }">
    <SegButtons v-if="options.length" class="ps-switch" :options="options" :model-value="sb ? shown.id : undefined" label="Stats for" @update:model-value="v => (picked = v)" />
    <StatblockView v-if="sb" :sb="sb" :name="e.name" :no-title="noTitle" :block-style="blockStyle(shown)" :class="{ wide }" />
    <p v-else class="muted small">No stats for {{ shown.name }}.</p>
  </div>
  <p v-else-if="e.type === 'creature'" class="muted">No stats yet<template v-if="!state.readOnly && !playerMode"> — <a :href="hrefEntry(e.id) + '/edit'"><Ico n="edit" /> Edit</a> to add a stat block</template>.</p>
</template>
