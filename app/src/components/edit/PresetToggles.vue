<script setup lang="ts">
// A toggle per rule preset of the world, for a list of preset ids (an entry's, a trait's, a subrace's on its race's
// page). None picked: every preset. Shown once the world has two presets, or when the list already names one.
import { computed } from 'vue'
import { presets } from '../../rules/rules'
import ChipPicker from '../ui/ChipPicker.vue'

const props = defineProps<{ modelValue?: string[]; disabled?: boolean; /** What it's for, read by screen readers ("High Elf"). */ label?: string }>()
const emit = defineEmits<{ 'update:modelValue': [string[] | undefined] }>()
const picked = computed<string[]>(() => (Array.isArray(props.modelValue) ? props.modelValue : []))
/** The world's presets, and any the list names that the world doesn't have (from another world's file). */
const all = computed(() => [...presets.value.map(p => ({ value: p.id, label: p.name })), ...picked.value.filter(id => !presets.value.some(p => p.id === id)).map(id => ({ value: id, label: `${id} (not in this world)` }))])
const shown = computed(() => presets.value.length > 1 || picked.value.length > 0)

</script>

<template>
  <ChipPicker v-if="shown" :model-value="picked" :options="all" :disabled="disabled" :label="label ? `Rule presets of ${label}` : 'Rule presets'"
              @update:model-value="next => emit('update:modelValue', next.length ? next : undefined)" />
</template>
