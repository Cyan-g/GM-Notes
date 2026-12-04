<script setup lang="ts">
// The "DM only" switch on a row (a relation in the editor, an entry in a list): on, players don't see it. A click flips
// it. `title` says what each state means where it's used.
defineProps<{ on: boolean; title?: string; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <button type="button" class="chip-toggle dm-toggle" :class="{ on }" :aria-pressed="on" :title="title" :disabled="disabled" @click.stop="emit('toggle')">DM only</button>
</template>
