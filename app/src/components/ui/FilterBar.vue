<script setup lang="ts">
// The bar above a list or table that narrows it down: a search box (type="search", the same look everywhere), the
// list's own filters after it (the default slot: facets, kind buttons), how many rows are shown, then actions on what's
// shown. `lead` comes before the search (a pick count). A short list can do without the search: `threshold` hides it
// until there are more rows than that. Nothing at all to show draws nothing.
import { computed, useSlots } from 'vue'

const props = withDefaults(defineProps<{
  placeholder?: string
  /** The search box's name for screen readers (else the placeholder's words). */
  label?: string
  /** A class for the search box itself (its width where it sits). */
  inputClass?: string
  /** Only filters, no search box. */
  noSearch?: boolean
  /** Every row: the search shows only when there are more than `threshold`; with `shown`, "N of M shown". */
  total?: number
  threshold?: number
  /** The rows the filters let through: "N shown" (or "N of M shown"). Left out, no count. */
  shown?: number
  /** The element the bar is (a span inside a heading). */
  tag?: string
}>(), { placeholder: 'Filter by name…', tag: 'div' })
const q = defineModel<string>({ default: '' })
const slots = useSlots()

const search = computed(() => !props.noSearch && (props.threshold == null || props.total == null || props.total > props.threshold))
const count = computed(() => (props.total != null && props.total !== props.shown ? `${props.shown} of ${props.total} shown` : `${props.shown} shown`))
const any = computed(() => search.value || props.shown != null || !!slots.default || !!slots.lead || !!slots.actions)
</script>

<template>
  <component :is="tag" v-if="any" class="filters">
    <slot name="lead" />
    <input v-if="search" v-model="q" type="search" class="filter-search" :class="inputClass" :placeholder="placeholder" :aria-label="label ?? placeholder.replace(/…$/, '')" />
    <slot />
    <span v-if="shown != null" class="muted small filter-count">{{ count }}<slot name="count" /></span>
    <slot name="actions" />
  </component>
</template>
