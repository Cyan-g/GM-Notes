<script setup lang="ts">
// A fighter's statblock in the tracker: its short one under the fight's rules (Shadowdark, tracker.ts fighterShort),
// else its full one as summoned (at the slot's level), else a line saying it has none.
import { computed } from 'vue'
import type { Combatant, Statblock } from '../../model/types'
import { fighterShort } from '../../combat/tracker'
import { combatantStats } from '../../combat/summons'
import StatblockView from './Statblock.vue'
import ShortStatblockView from './ShortStatblock.vue'

const props = defineProps<{ c: Combatant }>()
const short = computed(() => fighterShort(props.c))
const sb = computed(() => combatantStats(props.c) as Statblock | undefined)
</script>

<template>
  <ShortStatblockView v-if="short" :sb="short.sb" :name="c.name" :preset="short.preset" />
  <StatblockView v-else-if="sb" :sb="sb" :name="c.name" />
  <p v-else class="muted small">No statblock for this one.</p>
</template>
