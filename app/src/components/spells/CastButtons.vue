<script setup lang="ts">
// Cast and Free joined as one button: Cast spends a slot of the spell's level (or the next free higher one), Free a
// feature's use instead (Divine Smite once per long rest), shown when one is left. The slot goes between them (the ▾
// for a higher slot or a ritual).
defineProps<{
  canCast: boolean
  /** What casting it free uses and how many are left; empty: no free cast. */
  freeTip?: string
}>()
const emit = defineEmits<{ cast: []; free: [] }>()
</script>

<template>
  <span class="cast-split"><button class="chip-btn" :disabled="!canCast" :title="canCast ? 'Spend a slot of this level (or the next free higher one)' : 'No slot left for this level'" @click="emit('cast')">Cast</button><slot /><button v-if="freeTip" class="chip-btn" :title="freeTip" @click="emit('free')">Free</button></span>
</template>
