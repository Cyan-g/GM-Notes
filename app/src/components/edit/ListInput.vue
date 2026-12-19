<script setup lang="ts">
// A list of short texts as removable chips, typed as every chip list is (useChipTyping): Enter, a comma, a picked
// suggestion or leaving the box adds one; Backspace in the empty box takes the last one off.
import SuggestInput from '../ui/SuggestInput.vue'
import RemovableChip from '../ui/RemovableChip.vue'
import { useChipTyping } from '../../composables/useChipTyping'

const props = defineProps<{ modelValue?: string[]; options?: readonly string[]; placeholder?: string }>()
const emit = defineEmits<{ 'update:modelValue': [string[]] }>()

function remove(i: number) {
  const list = [...(props.modelValue ?? [])]
  list.splice(i, 1)
  emit('update:modelValue', list)
}
const { typed, box } = useChipTyping({
  add: v => { const list = props.modelValue ?? []; if (!list.includes(v)) emit('update:modelValue', [...list, v]) },
  removeLast: () => { if (props.modelValue?.length) remove(props.modelValue.length - 1) },
})
</script>

<template>
  <div class="list-input">
    <RemovableChip v-for="(v, i) in modelValue ?? []" :key="v + i" :name="v" @remove="remove(i)" />
    <SuggestInput v-model="typed" v-bind="box" :options="(options ?? []).filter(o => !(modelValue ?? []).includes(o))" :placeholder="placeholder || 'Add…'" />
  </div>
</template>
