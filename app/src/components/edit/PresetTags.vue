<script setup lang="ts">
// The rule presets a rules entry belongs to (class, subclass, ancestry, background, feat, spell): one toggle per preset
// of the world. None picked: every preset. A character's pickers (the wizard, level-up, the sheet, the Spellbook)
// offer it only to characters of the presets picked (rules.ts fitsPreset). Shown once the world has two presets, or
// when the entry already names one.
import { computed } from 'vue'
import type { Entry } from '../../model/types'
import { presets } from '../../rules/rules'
import { changed } from '../../data/edit'
import PresetToggles from './PresetToggles.vue'

const props = defineProps<{ e: Entry; disabled?: boolean }>()
const picked = computed<string[]>(() => (Array.isArray(props.e.fields.presets) ? props.e.fields.presets : []))
const shown = computed(() => presets.value.length > 1 || picked.value.length > 0)
function set(next: string[] | undefined) {
  if (next?.length) props.e.fields.presets = next
  else delete props.e.fields.presets
  changed(props.e)
}
</script>

<template>
  <div v-if="shown" class="preset-tags" :title="e.type === 'encounter' ? 'The rules it’s fought under: its creatures’ stat blocks, morale and dying (the first picked). None: as the party plays.' : 'The rule presets this is for: characters of other presets aren’t offered it. None picked: every preset.'">
    <span>Rule presets</span>
    <PresetToggles :model-value="picked" :disabled="disabled" @update:model-value="set" />
    <span class="muted small">{{ picked.length ? '' : e.type === 'encounter' ? 'none picked: as the party plays' : 'none picked: every preset' }}</span>
  </div>
</template>
