<script setup lang="ts" generic="T extends string | { id: string; key?: string | number }">
// A list of entries as links (ul.rel), each with its icon, and after it what the default slot puts there for the row
// (a .role, a .when). Items are ids, or objects with the id (and a key of their own when an entry can be there twice).
import EntryLink from './EntryLink.vue'

withDefaults(defineProps<{
  items: readonly T[]
  /** Tighter rows (a home page card). */
  compact?: boolean
  /** A long list: it scrolls past a height. */
  scroll?: boolean
  icon?: boolean
  /** A class for a row (ended ones dimmed). */
  rowClass?: (item: T) => string | Record<string, boolean | undefined> | undefined
}>(), { icon: true })
const idOf = (x: T) => (typeof x === 'string' ? x : x.id)
const keyOf = (x: T) => (typeof x === 'string' ? x : x.key ?? x.id)
</script>

<template>
  <ul class="rel" :class="{ compact, 'rel-scroll': scroll }">
    <li v-for="x in items" :key="keyOf(x)" :class="rowClass?.(x)"><EntryLink :id="idOf(x)" :icon="icon" /><slot :item="x" /></li>
  </ul>
</template>
