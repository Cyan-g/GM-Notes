<script setup lang="ts">
// An NPC's or creature's stats: a chip per rule preset (and one per block of a preset the world no longer has), as the
// read page's switch (PresetStatblock), and the picked preset's stat block edited in the block itself, in that preset's
// style (statStyle.ts): CreatureForm for the 5e style, ShortStatsForm for Shadowdark's. A preset without a block has a
// dashed "+" chip; picking it offers to add one: empty, copied from another preset's block, or copied from an SRD
// monster or another of the world's creatures (a copy, not a link: what's copied is the block's own). A creature's
// edit page opens on the default preset.
import { ask } from '../../app/ask'
import { computed, ref, watch } from 'vue'
import type { Entry, Statblock } from '../../model/types'
import { statBlocks } from '../../combat/encounter'
import { dropBlock, putBlock } from '../../combat/blockEdit'
import { blockLine, blockStyle, copyBlock, type BlockStyle } from '../../combat/statStyle'
import { loadSrdMonsters, srdBlock, srdMonsterNames, srdMonstersReady } from '../../combat/srd'
import { get } from '../../data/store'
import { activePreset, presets } from '../../rules/rules'
import { inputValue as val } from '../../app/dom'
import CreatureForm from './CreatureForm.vue'
import ShortStatsForm from './ShortStatsForm.vue'
import EntryPicker from './EntryPicker.vue'
import SuggestInput from '../ui/SuggestInput.vue'
import SegButtons from '../ui/SegButtons.vue'

const props = defineProps<{ entry: Entry; creature?: boolean }>()
const blocks = computed(() => statBlocks(props.entry))
const has = (id: string) => blocks.value[id] != null
interface Row { key: string; label: string; style: BlockStyle; has: boolean; line: string }
/** A block of a preset that's gone: its style read from what it holds. */
const guess = (sb: Statblock): BlockStyle => (sb.level != null || (sb.mods && !sb.abilities) ? 'short' : '5e')
const rows = computed<Row[]>(() => [
  ...presets.value.map(p => ({ key: p.id, label: p.name, style: blockStyle(p) })),
  ...Object.keys(blocks.value).filter(id => !presets.value.some(p => p.id === id)).map(id => ({ key: id, label: 'A removed preset', style: guess(blocks.value[id]) })),
].map(r => ({ ...r, has: has(r.key), line: blockLine(blocks.value[r.key], r.style) })))
/** The chips: a preset with a block, or a dashed "+" one without. */
const chips = computed(() => rows.value.map(r => ({ value: r.key, label: r.has ? r.label : `+ ${r.label}`, class: { 'ps-none': !r.has }, title: r.has ? r.line || 'not filled in yet' : `No stats for ${r.label} yet: add them` })))

/** The preset picked: its block edited, or (without one) the ways to add it. */
const open = ref<string | null>(null)
const row = computed(() => rows.value.find(r => r.key === open.value))
// a creature's page opens on its default preset; an NPC's on it when it has a block there
watch(() => props.entry.id, () => { open.value = props.creature || has(activePreset.value.id) ? activePreset.value.id : null }, { immediate: true })
watch(() => row.value && !row.value.has, adding => { if (adding) void loadSrdMonsters() }, { immediate: true })
function add(r: Row, sb: Statblock) { putBlock(props.entry, r.key, sb) }
function fromSrd(r: Row, ev: Event) {
  const sb = srdBlock(val(ev).trim(), presets.value.find(p => p.id === r.key))
  if (sb) add(r, copyBlock(sb, r.style))
}
/** Another creature's block: the one for this preset, else its first. */
function fromEntry(r: Row, id: string) {
  const all = statBlocks(get(id)), sb = all[r.key] ?? Object.values(all).find(b => Object.keys(b).length)
  add(r, sb ? copyBlock(sb, r.style) : {})
}
/** The presets with a block, to copy from. */
const others = computed(() => rows.value.filter(s => s.has && s.key !== open.value))
async function remove(r: Row) {
  if (!(await ask({ title: `Remove ${props.entry.name}'s stats for ${r.label}?`, yes: 'Remove stats', danger: true }))) return
  dropBlock(props.entry, r.key)
}
</script>

<template>
  <section class="card npc-stats">
    <div class="ps-head">
      <h3>Stats</h3>
      <SegButtons wrap class="ps-switch" :options="chips" :model-value="open ?? undefined" label="Stats for" @update:model-value="v => (open = v)" />
      <button v-if="row?.has" type="button" class="link-btn small" :title="`Remove the stat block for ${row.label}`" @click="remove(row)">Remove {{ row.label }}'s stats</button>
    </div>
    <p v-if="!row" class="muted small">{{ rows.some(r => r.has) ? 'Pick a preset to change its stats.' : 'None: add them if they might fight, or for their skills and saves.' }}</p>
    <!-- a new block: empty, or a copy of what there is (only what this preset's style holds) -->
    <div v-else-if="!row.has" class="ps-add">
      <span class="muted small">No stats for {{ row.label }} yet:</span>
      <button type="button" class="chip-btn" @click="add(row, {})">Empty</button>
      <button v-for="s in others" :key="s.key" type="button" class="chip-btn" :title="`A copy of its stats for ${s.label}, with what ${row.label}'s stat blocks hold`" @click="add(row, copyBlock(blocks[s.key], row.style))"><Ico n="copy" /> Copy from {{ s.label }}</button>
      <SuggestInput class="ps-srd" :options="srdMonsterNames" :placeholder="srdMonstersReady ? 'From an SRD monster…' : 'Loading the SRD monsters…'" @change="fromSrd(row, $event)" />
      <EntryPicker class="ps-entry" add no-create :types="['creature', 'npc']" :exclude="[entry.id]" placeholder="From one of your creatures…" @pick="id => fromEntry(row!, id)" />
    </div>
    <CreatureForm v-else-if="row.style === '5e'" :key="row.key" :entry="entry" :preset-id="row.key" />
    <ShortStatsForm v-else :key="row.key" :e="entry" :preset-id="row.key" />
  </section>
</template>
