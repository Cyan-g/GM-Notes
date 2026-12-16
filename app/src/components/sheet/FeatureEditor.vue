<script setup lang="ts">
// The Edit page's part of a character's Features & traits card: the Origin feat (the background's unless the sheet
// names another, or none) and the features written on the sheet. A feat of the world is read here and only taken off;
// anything else typed is a name and a text to edit.
// Split out of CharacterSheet.vue.
import { stripSource } from '../../model/text'
import LinkTextarea from '../edit/LinkTextarea.vue'
import Dropdown from '../ui/Dropdown.vue'
import MarkdownView from '../entry/MarkdownView.vue'
import EntryLink from '../entry/EntryLink.vue'
import { useReadOnly } from '../../composables/useReadOnly'
import { computed } from 'vue'
import type { CharacterSheet, Entry, Feature, Id } from '../../model/types'
import { byType, get } from '../../data/store'
import { changed } from '../../data/edit'
import { sheetToEdit } from '../../character/sheetData'
import { term, rule } from '../../rules/rules'
import { featOfFeature, originFeatOf } from '../../character/species'

const props = defineProps<{ pc: Entry; s: CharacterSheet }>()
/** Shown only while building; nothing changes in a read-only world, nor on a character that's read-only here. */
const ro = useReadOnly()

function edit(fn: (s: CharacterSheet) => void) {
  if (ro.value) return
  fn(sheetToEdit(props.pc))
  changed(props.pc)
}
// ---- the Origin feat: the background's unless the sheet names another, or none ----
const background = computed(() => get(props.pc.fields.background as Id | undefined))
const bgFeat = computed(() => get(background.value?.fields.originFeat as Id | undefined))
const originFeats = computed(() => (byType.value.get('feat') ?? []).filter(e => e.fields.category === 'Origin Feat' && e.id !== bgFeat.value?.id).sort((a, b) => a.name.localeCompare(b.name)))
const originValue = computed(() => (props.s.originFeat === null ? 'none' : props.s.originFeat ?? ''))
function setOrigin(v: string) {
  const before = originFeatOf(props.pc, props.s)?.id
  edit(x => {
    if (v === '') delete x.originFeat; else x.originFeat = v === 'none' ? null : v
    // a feature line that was the old Origin feat (the wizard writes one) goes with it
    if (before) x.features = x.features.filter(f => featOfFeature(f)?.id !== before)
  })
}
/** A feat line's text to read: the one written on the sheet, else the feat's own; without the SRD's source line. */
const featText = (f: Feature) => stripSource(f.text?.trim() || featOfFeature(f)?.fields.summary || '')
</script>

<template>
  <label v-if="(background || s.originFeat !== undefined) && rule('originFeat', pc) !== 'none'" class="cs-origin"><span>Origin feat</span>
    <Dropdown :value="originValue" @change="setOrigin(($event.target as HTMLSelectElement).value)">
      <option value="">{{ bgFeat ? `${bgFeat.name}${background?.fields.originFeatNote ? ` (${background.fields.originFeatNote})` : ''}: from ${background?.name}` : `none from ${background?.name ?? 'the background'}` }}</option>
      <option v-for="f in originFeats" :key="f.id" :value="f.id">{{ f.name }} instead</option>
      <option value="none">None</option>
    </Dropdown>
    <small class="muted">{{ originValue === '' ? 'The background\'s; pick another if the GM allows it' : originValue === 'none' ? 'No Origin feat' : 'Instead of the background\'s' }}</small>
  </label>
  <div v-for="(f, i) in s.features" :key="i" class="cs-feature" :class="{ 'cs-feature-feat': !!featOfFeature(f) }">
    <!-- a feat of the world (Poisoner): its rules are the feat's, to read here, not to edit; only taken off -->
    <details v-if="featOfFeature(f)" class="sp-fold">
      <summary class="sp-head"><b><EntryLink :id="featOfFeature(f)!.id" :label="f.name" /></b> <span class="feat-tag tag-feat">{{ term('feat', pc, 'lower') }}</span></summary>
      <MarkdownView v-if="featText(f)" class="small sp-text" :source="featText(f)" />
    </details>
    <template v-else>
      <input :value="f.name" placeholder="Name, e.g. Bardic Inspiration (d6)" aria-label="The feature's name" @change="edit(x => x.features[i].name = ($event.target as HTMLInputElement).value)" />
      <LinkTextarea rows="2" :value="f.text" placeholder="What it does" aria-label="What the feature does" @change="edit(x => x.features[i].text = ($event.target as HTMLTextAreaElement).value)" />
    </template>
    <button class="link-btn" :title="featOfFeature(f) ? 'Take this feat off the character' : 'Remove'" @click="edit(x => x.features.splice(i, 1))"><Ico n="close" /></button>
  </div>
</template>
