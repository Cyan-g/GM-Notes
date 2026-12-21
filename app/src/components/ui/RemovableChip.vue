<script setup lang="ts">
// A chip with a × that removes it: what it shows goes in the slot (a word, an entry's link). Every editable list of
// chips uses it (ListInput, TokenField, ProfChips, EntryRefChips). `note`: a tip on it (a list option's description).
defineProps<{ /** For the ×: "Remove {name}". */ name: string; note?: string }>()
const emit = defineEmits<{ remove: [] }>()
</script>

<template>
  <span class="chip removable-chip" :class="{ tip: !!note }" :data-tip="note || undefined"><slot>{{ name }}</slot><button type="button" class="x" :title="`Remove ${name}`" :aria-label="`Remove ${name}`" @click="emit('remove')"><Ico n="close" /></button></span>
</template>
