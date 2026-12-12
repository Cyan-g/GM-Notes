<script setup lang="ts">
// ↑ and ↓ for a row of a list that keeps its order: `up` and `down` say whether it can go that way. Sends -1 or 1.
withDefaults(defineProps<{ up: boolean; down: boolean; disabled?: boolean; upTitle?: string; downTitle?: string }>(),
  { upTitle: 'Move up', downTitle: 'Move down' })
const emit = defineEmits<{ move: [by: -1 | 1] }>()
</script>

<template>
  <button type="button" class="link-btn" :disabled="disabled || !up" :title="upTitle" aria-label="Move up" @click="emit('move', -1)"><Ico n="up" /></button>
  <button type="button" class="link-btn" :disabled="disabled || !down" :title="downTitle" aria-label="Move down" @click="emit('move', 1)"><Ico n="down" /></button>
</template>
