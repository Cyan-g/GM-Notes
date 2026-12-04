<script setup lang="ts">
// "GM only" on a list row or a relation: on when players don't know of it.
import ToggleChip from './ToggleChip.vue'
defineProps<{ on: boolean; title?: string; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <ToggleChip class="gm-toggle" :on="on" :title="title" :disabled="disabled" @toggle="emit('toggle')">GM only</ToggleChip>
</template>
