<script setup lang="ts">
// A list of linked entries in a form (a feat's "Needs feats", an organization's places, a requirement's races): each
// one a link chip with a × to take it off, and a search box to add another.
import { get } from '../../data/store'
import type { EntryType } from '../../model/types'
import EntryLink from '../entry/EntryLink.vue'
import RemovableChip from '../ui/RemovableChip.vue'
import EntryPicker from './EntryPicker.vue'

const props = defineProps<{
  ids: string[]
  types?: readonly EntryType[]
  /** Entries never offered (the entry being edited). */
  exclude?: string[]
  /** If given, only these entries can be picked. */
  only?: string[]
  placeholder?: string
}>()
const emit = defineEmits<{ change: [ids: string[]] }>()
const add = (id: string) => { if (!props.ids.includes(id)) emit('change', [...props.ids, id]) }
</script>

<template>
  <span class="entry-ref-chips">
    <RemovableChip v-for="id in ids" :key="id" :name="get(id)?.name ?? id" @remove="emit('change', ids.filter(x => x !== id))"><EntryLink :id="id" /></RemovableChip>
    <EntryPicker add :types="types" :exclude="[...(exclude ?? []), ...ids]" :only="only" :placeholder="placeholder ?? 'Add…'" @pick="add" />
  </span>
</template>
