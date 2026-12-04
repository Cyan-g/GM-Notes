<script setup lang="ts">
// A character's own copy of an item, in its pop-up: a name and a note of theirs (the world's item stays as it is).
// `set` gives the field and its new text, empty to take it away.
import type { InventoryLine } from '../../model/types'
import { get } from '../../data/store'

defineProps<{ line: InventoryLine; ro?: boolean }>()
const emit = defineEmits<{ set: [key: 'label' | 'note', value: string] }>()
const typed = (ev: Event) => (ev.target as HTMLInputElement).value.trim()
</script>

<template>
  <div class="item-own small">
    <label>Own name for it <input :value="line.label ?? ''" :placeholder="get(line.item)?.name" :disabled="ro" @change="emit('set', 'label', typed($event))" /></label>
    <label>Note <input :value="line.note ?? ''" placeholder="engraved, a gift from…" :disabled="ro" @change="emit('set', 'note', typed($event))" /></label>
  </div>
</template>
