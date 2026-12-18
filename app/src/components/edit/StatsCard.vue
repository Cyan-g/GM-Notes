<script setup lang="ts">
// An NPC's or creature's stats: a row per rule preset (and one per block of a preset the world no longer has), each
// with its own stat block (fields.stats) in that preset's style (statStyle.ts). A preset without one offers to add it:
// empty, copied from another preset's block, or copied from an SRD monster or another of the world's creatures (a copy,
// not a link: what's copied is the block's own). The open row shows its form (CreatureForm for the 5e style,
// ShortStatsForm for Shadowdark's) with the finished block beside it; one row open at a time. A creature's edit page
// is this card, the default preset's row open.
import { ask } from '../../app/ask'
import { computed, ref, watch } from 'vue'
import type { Entry, Statblock } from '../../model/types'
import { statBlocks } from '../../combat/encounter'
import { dropBlock, putBlock } from '../../combat/blockEdit'
import { blockLine, blockStyle, copyBlock, type BlockStyle } from '../../combat/statStyle'
import { loadSrdMonsters, srdMonster, srdMonsterNames, srdMonstersReady } from '../../combat/srd'
import { get } from '../../data/store'
import { activePreset, presets } from '../../rules/rules'
import { inputValue as val } from '../../app/dom'
import CreatureForm from './CreatureForm.vue'
import ShortStatsForm from './ShortStatsForm.vue'
import EntryPicker from './EntryPicker.vue'
import SuggestInput from '../ui/SuggestInput.vue'
import StatblockView from '../combat/Statblock.vue'

const props = defineProps<{ entry: Entry; creature?: boolean }>()
const blocks = computed(() => statBlocks(props.entry))
const has = (id: string) => blocks.value[id] != null
interface Row { key: string; label: string; style: BlockStyle; has: boolean; line: string }
/** A block of a preset that's gone: its style read from what it holds. */
const guess = (sb: Statblock): BlockStyle => (sb.level != null || (sb.mods && !sb.abilities) ? 'short' : '5e')
const rows = computed<Row[]>(() => [
  ...presets.value.map(p => ({ key: p.id, label: p.name, style: blockStyle(p) })),
  ...Object.keys(blocks.value).filter(id => !presets.value.some(p => p.id === id)).map(id => ({ key: id, label: 'A preset that was removed', style: guess(blocks.value[id]) })),
].map(r => ({ ...r, has: has(r.key), line: blockLine(blocks.value[r.key], r.style) })))
/** The presets with a block, to copy from. */
const sources = computed(() => rows.value.filter(r => r.has))

const open = ref<string | null>(null)
const adding = ref<string | null>(null)
// a creature's page opens on its default preset's block
watch(() => props.entry.id, () => { open.value = props.creature && has(activePreset.value.id) ? activePreset.value.id : null; adding.value = null }, { immediate: true })
function startAdding(r: Row) { adding.value = r.key; void loadSrdMonsters() }
function add(r: Row, sb: Statblock) {
  putBlock(props.entry, r.key, sb)
  adding.value = null
  open.value = r.key
}
function fromSrd(r: Row, ev: Event) {
  const m = srdMonster(val(ev).trim())
  if (m) add(r, copyBlock(m.statblock, r.style))
}
/** Another creature's block: the one for this preset, else its first. */
function fromEntry(r: Row, id: string) {
  const all = statBlocks(get(id)), sb = all[r.key] ?? Object.values(all).find(b => Object.keys(b).length)
  add(r, sb ? copyBlock(sb, r.style) : {})
}
const others = computed(() => (adding.value ? sources.value.filter(s => s.key !== adding.value) : []))
async function remove(r: Row) {
  if (!(await ask({ title: `Remove ${props.entry.name}'s stats for ${r.label}?`, yes: 'Remove stats', danger: true }))) return
  dropBlock(props.entry, r.key)
  if (open.value === r.key) open.value = null
}
</script>

<template>
  <section class="card npc-stats" :class="{ open: open }">
    <h3>Stats</h3>
    <div v-for="r in rows" :key="r.key" class="npc-stats-row">
      <div class="npc-stats-head">
        <b>{{ r.label }}</b>
        <span v-if="r.has" class="muted small">{{ r.line || 'not filled in yet' }}</span>
        <span v-else-if="adding !== r.key" class="muted small">None{{ creature ? '' : ': add them if they might fight, or for their skills and saves' }}.</span>
        <span class="spacer" />
        <template v-if="r.has">
          <button type="button" class="chip-btn" @click="open = open === r.key ? null : r.key"><Ico v-if="open !== r.key" n="edit" />{{ open === r.key ? 'Fold' : 'Edit stats' }}</button>
          <button type="button" class="link-btn small" @click="remove(r)">Remove</button>
        </template>
        <button v-else-if="adding !== r.key" type="button" class="chip-btn" @click="startAdding(r)"><Ico n="plus" /> Add stats</button>
      </div>
      <!-- a new block: empty, or a copy of what there is (only what this preset's style holds) -->
      <div v-if="adding === r.key" class="ps-add">
        <button type="button" class="chip-btn" @click="add(r, {})">Empty</button>
        <button v-for="s in others" :key="s.key" type="button" class="chip-btn" :title="`A copy of its stats for ${s.label}, with what ${r.label}'s stat blocks hold`" @click="add(r, copyBlock(blocks[s.key], r.style))"><Ico n="copy" /> Copy from {{ s.label }}</button>
        <SuggestInput class="ps-srd" :options="srdMonsterNames" :placeholder="srdMonstersReady ? 'From an SRD monster…' : 'Loading the SRD monsters…'" @change="fromSrd(r, $event)" />
        <EntryPicker class="ps-entry" add no-create :types="['creature', 'npc']" :exclude="[entry.id]" placeholder="From one of your creatures…" @pick="id => fromEntry(r, id)" />
        <button type="button" class="link-btn small" @click="adding = null">Cancel</button>
      </div>
      <div v-if="open === r.key && r.has" class="npc-stats-body">
        <CreatureForm v-if="r.style === '5e'" :entry="entry" :preset-id="r.key" />
        <ShortStatsForm v-else :e="entry" :preset-id="r.key" />
        <div class="npc-stats-preview">
          <StatblockView :sb="blocks[r.key] ?? {}" :name="entry.name" :block-style="r.style" />
        </div>
      </div>
    </div>
  </section>
</template>
