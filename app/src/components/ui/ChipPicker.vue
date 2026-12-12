<script setup lang="ts">
// A pick of several as a group of pills (.chip-toggles > .chip-toggle): ability scores, armor kinds, a spell's V S M.
// The list sent back keeps the order they were picked in, or with `sorted` the options' order. `max` turns the
// others off once that many are on. Each click is also sent as `toggle` (its value), for a list kept in pieces.
// ToggleChip is the single named on/off toggle; this is for short picks of several.
import { computed } from 'vue'

export interface ChipOption { value: string; label: string; title?: string }

const props = defineProps<{
  options: (string | ChipOption)[]
  modelValue?: readonly string[]
  /** What it's for, read by screen readers. */
  label?: string
  max?: number
  sorted?: boolean
  disabled?: boolean
  /** A ✓ before the ones that are on (a long list of names). */
  check?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string[]]; toggle: [value: string] }>()

const list = computed(() => props.options.map(o => (typeof o === 'string' ? { value: o, label: o } as ChipOption : o)))
const on = (v: string) => !!props.modelValue?.includes(v)
const full = () => props.max != null && (props.modelValue?.length ?? 0) >= props.max
function flip(v: string) {
  const cur = props.modelValue ?? []
  const next = on(v) ? cur.filter(x => x !== v) : [...cur, v]
  emit('toggle', v)
  emit('update:modelValue', props.sorted ? list.value.map(o => o.value).filter(x => next.includes(x)) : next)
}
</script>

<template>
  <span class="chip-toggles" role="group" :aria-label="label">
    <button v-for="o in list" :key="o.value" type="button" class="chip-toggle" :class="{ on: on(o.value) }" :aria-pressed="on(o.value)" :title="o.title"
            :disabled="disabled || (!on(o.value) && full())" @click="flip(o.value)"><Ico v-if="check && on(o.value)" n="done" />{{ o.label }}</button>
  </span>
</template>
