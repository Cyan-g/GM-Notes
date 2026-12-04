<script setup lang="ts">
// An on/off toggle with a name: a mark at its start, filled when on and empty when off, and its label. Each decorative
// style draws the mark its own way (styles/app/ui.css and the style files): Plain a dot, Illuminated a lozenge, Runecarved a gem,
// Wax & Ribbon a seal with the ribbon running out from under it. Short picks of several (STR DEX…, V S M) stay
// .chip-toggle pills.
defineProps<{ on: boolean; disabled?: boolean; title?: string }>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <button type="button" class="tgl" :class="{ on }" :aria-pressed="on" :title="title" :disabled="disabled" @click.stop.prevent="emit('toggle')">
    <span class="tgl-mark" aria-hidden="true" /><span class="tgl-label"><slot /></span>
  </button>
</template>
