<script setup lang="ts">
// The six ability scores (STR … CHA) as a pick of several, on ChipPicker.
import ChipPicker from './ChipPicker.vue'
import { ABILITY_KEYS, ABILITY_UPPER, type Ability } from '../../model/dnd'

defineProps<{ modelValue?: readonly Ability[]; label?: string; max?: number; sorted?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: Ability[]]; toggle: [value: Ability] }>()
const OPTIONS = ABILITY_KEYS.map(a => ({ value: a, label: ABILITY_UPPER[a] }))
</script>

<template>
  <ChipPicker :model-value="modelValue" :options="OPTIONS" :label="label" :max="max" :sorted="sorted" :disabled="disabled"
              @update:model-value="v => emit('update:modelValue', v as Ability[])" @toggle="v => emit('toggle', v as Ability)" />
</template>
