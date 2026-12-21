<script setup lang="ts">
// A comma-separated text ("fire, cold, poison") edited as chips. Common choices are one-click toggles;
// anything else is typed as in every chip list (useChipTyping). Whatever was there before stays as its own chip, so
// nothing is lost.
import SuggestInput from '../ui/SuggestInput.vue'
import RemovableChip from '../ui/RemovableChip.vue'
import { useChipTyping } from '../../composables/useChipTyping'
import { computed } from 'vue'

const props = defineProps<{ modelValue?: string; options?: string[]; suggestions?: string[]; placeholder?: string }>()
const emit = defineEmits<{ 'update:modelValue': [string | undefined] }>()

/** "bludgeoning, piercing, and slashing from nonmagical attacks" is one thing, not three damage types. */
const PHYSICAL_FROM = /(?:(?:and\s+)?(?:bludgeoning|piercing|slashing)\s*,?\s*)+from\s+[^;]*$/i
const tokens = computed(() => (props.modelValue ?? '').split(';').flatMap(part => {
  const m = part.match(PHYSICAL_FROM)
  const head = m ? part.slice(0, m.index) : part
  return [...head.split(','), ...(m ? [m[0]] : [])]
}).map(t => t.trim()).filter(Boolean))
const norm = (s: string) => s.toLowerCase().replace(/^and\s+/, '')
const has = (o: string) => tokens.value.some(t => norm(t) === o.toLowerCase())
/** Chips that aren't one of the toggles. */
const others = computed(() => tokens.value.filter(t => !(props.options ?? []).some(o => o.toLowerCase() === norm(t))))

function save(list: string[]) { emit('update:modelValue', list.length ? list.join(', ') : undefined) }
function toggle(o: string) { save(has(o) ? tokens.value.filter(t => norm(t) !== o.toLowerCase()) : [...tokens.value, o]) }
function remove(t: string) { save(tokens.value.filter(x => x !== t)) }
const { typed, box } = useChipTyping({
  add: v => {
    const known = (props.options ?? []).find(o => o.toLowerCase() === v.toLowerCase())
    if (known) { if (!has(known)) toggle(known); return }
    if (!tokens.value.includes(v)) save([...tokens.value, v])
  },
  removeLast: () => { const last = others.value[others.value.length - 1]; if (last) remove(last) },
})
</script>

<template>
  <div class="token-field">
    <div v-if="options?.length" class="token-opts">
      <button v-for="o in options" :key="o" type="button" class="chip-toggle" :class="{ on: has(o) }" :aria-pressed="has(o)" @click="toggle(o)">{{ o }}</button>
    </div>
    <div class="token-free">
      <RemovableChip v-for="t in others" :key="t" :name="t" @remove="remove(t)" />
      <SuggestInput v-model="typed" v-bind="box" :options="suggestions ?? []" :placeholder="placeholder ?? (options?.length ? 'Other…' : 'Add…')" />
    </div>
  </div>
</template>
