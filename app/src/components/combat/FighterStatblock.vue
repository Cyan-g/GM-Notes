<script setup lang="ts">
// A fighter's statblock in the tracker: its block for the fight's rule preset (as summoned: at the slot's level), in
// that preset's style, else a line saying it has none under these rules.
import { computed } from 'vue'
import type { Combatant } from '../../model/types'
import { fightPreset } from '../../combat/tracker'
import { combatantStats } from '../../combat/summons'
import { blockStyle } from '../../combat/statStyle'
import StatblockView from './Statblock.vue'

const props = defineProps<{ c: Combatant }>()
const sb = computed(() => combatantStats(props.c))
const fight = computed(() => fightPreset())
</script>

<template>
  <StatblockView v-if="sb" :sb="sb" :name="c.name" :block-style="blockStyle(fight)" />
  <p v-else class="muted small">No stats for {{ fight.name }}.</p>
</template>
