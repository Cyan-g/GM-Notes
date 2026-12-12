<script setup lang="ts">
// A list of short texts as removable chips. Enter, comma or a picked suggestion adds one; leaving the field keeps
// what's typed in it as it is (it became a chip by itself: "s" as a trait), with a hint that Enter adds it.
import SuggestInput from '../ui/SuggestInput.vue'
import { ref } from 'vue'

const props = defineProps<{ modelValue?: string[]; options?: readonly string[]; placeholder?: string }>()
const emit = defineEmits<{ 'update:modelValue': [string[]] }>()
const q = ref('')

function add() {
  const v = q.value.trim().replace(/,$/, '')
  if (!v) return
  const list = [...(props.modelValue ?? [])]
  if (!list.includes(v)) list.push(v)
  emit('update:modelValue', list)
  q.value = ''
}
/** A suggestion picked with the mouse adds it (SuggestInput sends its own change event); the browser's change on
 * leaving the field doesn't. */
function picked(ev: Event) { if (!ev.isTrusted) add() }
function remove(i: number) {
  const list = [...(props.modelValue ?? [])]
  list.splice(i, 1)
  emit('update:modelValue', list)
}
function key(ev: KeyboardEvent) {
  if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); add() }
  else if (ev.key === 'Backspace' && !q.value && props.modelValue?.length) remove(props.modelValue.length - 1)
}
</script>

<template>
  <div class="list-input">
    <span v-for="(v, i) in modelValue ?? []" :key="v + i" class="chip">{{ v }}<button type="button" class="x" :title="`Remove ${v}`" :aria-label="`Remove ${v}`" @click="remove(i)"><Ico n="close" /></button></span>
    <SuggestInput v-model="q" :options="(options ?? []).filter(o => !(modelValue ?? []).includes(o))" :placeholder="placeholder || 'Add…'" @keydown="key" @change="picked" />
    <span v-if="q.trim()" class="muted small list-pending">Enter adds it</span>
  </div>
</template>
