<script setup lang="ts">
// A row of a list of things a character has (.cs-inv: the inventory, its ingredient pouch, a container's contents, the
// treasury): how many, then the name (the character's own name for it, with the item's after it), which opens the
// item. A line of its own (no item) shows its name, or what the `free` slot puts there (a box to type it). After the
// name in its cell, `extra` (its kind, a container's button); then the row's own cells (the default slot: toggles, a
// weight); last `end`, a × that sends `remove` unless something else goes there.
import type { Entry, InventoryLine } from '../../model/types'

defineProps<{
  line: InventoryLine
  /** The line's item, when it has one. */
  e?: Entry
  ro?: boolean
  /** The count lights up when it changes (the carried inventory). */
  flash?: boolean
}>()
const emit = defineEmits<{ qty: [n: number | undefined]; open: []; remove: [] }>()
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }
</script>

<template>
  <tr>
    <td class="cs-qty"><input v-flash="flash ? line.qty : undefined" type="number" min="0" :value="line.qty" aria-label="How many" :disabled="ro" @change="emit('qty', num($event))" /></td>
    <td class="cs-iname">
      <button v-if="e" type="button" class="link-btn cs-item" :title="line.note || undefined" @click="emit('open')">{{ line.label || e.name }}<span v-if="line.label" class="muted small"> ({{ e.name }})</span></button>
      <slot v-else name="free"><span>{{ line.name }}</span></slot>
      <slot name="extra" />
    </td>
    <slot />
    <slot name="end"><td><button type="button" class="link-btn" title="Remove" :disabled="ro" @click="emit('remove')"><Ico n="close" /></button></td></slot>
  </tr>
</template>
