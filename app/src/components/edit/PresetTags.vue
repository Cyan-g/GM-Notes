<script setup lang="ts">
// The rule presets a rules entry belongs to (class, subclass, ancestry, background, feat, spell): one toggle per preset
// of the world. None picked: every preset. A character's pickers (the wizard, level-up, the sheet, the Spellbook)
// offer it only to characters of the presets picked (rules.ts fitsPreset). Shown once the world has two presets, or
// when the entry already names one.
import { computed } from 'vue'
import type { Entry } from '../../model/types'
import { presets } from '../../rules'
import { changed } from '../../edit'

const props = defineProps<{ e: Entry; disabled?: boolean }>()
const picked = computed<string[]>(() => (Array.isArray(props.e.fields.presets) ? props.e.fields.presets : []))
/** The world's presets, and any the entry names that the world doesn't have (from another world's file). */
const all = computed(() => [...presets.value.map(p => ({ id: p.id, name: p.name })), ...picked.value.filter(id => !presets.value.some(p => p.id === id)).map(id => ({ id, name: `${id} (not in this world)` }))])
const shown = computed(() => presets.value.length > 1 || picked.value.length > 0)
function toggle(id: string) {
  const next = picked.value.includes(id) ? picked.value.filter(x => x !== id) : [...picked.value, id]
  if (next.length) props.e.fields.presets = next
  else delete props.e.fields.presets
  changed(props.e)
}
</script>

<template>
  <div v-if="shown" class="preset-tags" :title="e.type === 'encounter' ? 'The rules it’s fought under: its creatures’ stat blocks, morale and dying (the first picked). None: as the party plays.' : 'The rule presets this is for: characters of other presets aren’t offered it. None picked: every preset.'">
    <span>Rule presets</span>
    <span class="chip-toggles">
      <button v-for="p in all" :key="p.id" type="button" class="chip-toggle" :class="{ on: picked.includes(p.id) }" :aria-pressed="!!(picked.includes(p.id))" :disabled="disabled" @click="toggle(p.id)">{{ p.name }}</button>
    </span>
    <span class="muted small">{{ picked.length ? '' : e.type === 'encounter' ? 'none picked: as the party plays' : 'none picked: every preset' }}</span>
  </div>
</template>
