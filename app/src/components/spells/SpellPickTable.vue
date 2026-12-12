<script setup lang="ts">
// A short table of spells to pick from (the Spellbook's known spells and class list): the name, its level, and the
// row's buttons (the `actions` slot). A `remove` slot adds a narrow last column for an ×.
import type { ClassValue } from 'vue'
import type { Entry, Id } from '../../model/types'
import SpellLink from './SpellLink.vue'

defineProps<{
  spells: Entry[]
  /** The level column's head ("Level", or "Tier") and a spell's level in it. */
  levelHead: string
  levelOf: (e: Entry) => string
  rowClass?: (e: Entry) => ClassValue
}>()
const emit = defineEmits<{ open: [id: Id] }>()
</script>

<template>
  <table class="grid sbk-t-short">
    <thead><tr><th>Spell</th><th>{{ levelHead }}</th><th></th><th v-if="$slots.remove" class="sbk-x" aria-label="Remove"></th></tr></thead>
    <tbody>
      <tr v-for="e in spells" :key="e.id" :class="rowClass?.(e)">
        <td><SpellLink :id="e.id" ritual @open="emit('open', $event)" /></td>
        <td>{{ levelOf(e) }}</td>
        <td class="sbk-actions"><slot name="actions" :e="e" /></td>
        <!-- its own column, so the buttons before it line up whether or not a row has one -->
        <td v-if="$slots.remove" class="sbk-x"><slot name="remove" :e="e" /></td>
      </tr>
    </tbody>
  </table>
</template>
