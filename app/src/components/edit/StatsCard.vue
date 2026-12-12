<script setup lang="ts">
// An NPC's or creature's stats, a row per rule preset: none until asked for ("Add stats"), then its form with the
// finished block beside it, folded to one line once written; one row open at a time. The 5e block (fields.statblock) is
// shared by every preset with 5e stat blocks; a preset with short ones (Shadowdark) has its own (fields.shortStats, by
// preset id, also one the world no longer has). A creature is its 5e block already (its page is that form): it gets only
// the other presets' rows, and no card without them.
import { ask } from '../../app/ask'
import { computed, ref } from 'vue'
import type { Entry, ShortStatblock } from '../../model/types'
import { changed } from '../../data/edit'
import { statsOf } from '../../combat/encounter'
import { get } from '../../data/store'
import { srdMonster } from '../../combat/srd'
import { presetNames, presets, rule } from '../../rules/rules'
import CreatureForm from './CreatureForm.vue'
import ShortStatsForm from './ShortStatsForm.vue'
import StatblockView from '../combat/Statblock.vue'

const props = defineProps<{ entry: Entry; creature?: boolean }>()
/** The 5e block's row (the short blocks' rows are their preset ids). */
const FULL = '5e'
const sb = computed(() => props.entry.fields.statblock)
const full = computed(() => statsOf(props.entry))
const shorts = computed(() => (props.entry.fields.shortStats ?? {}) as Record<string, ShortStatblock>)
/** "Mummy Lord (SRD) · CR 15 · AC 17 · HP 187" */
const fullLine = computed(() => {
  const s = full.value, own = sb.value
  if (!s) return ''
  const base = own?.base ? get(own.base)?.name : own?.srd ? `${srdMonster(own.srd)?.name ?? own.srd} (SRD)` : ''
  return [base && `based on ${base}`, s.cr && `CR ${s.cr}`, s.ac != null && `AC ${s.ac}`, s.hp != null && `HP ${s.hp}`].filter(Boolean).join(' · ')
})
/** "Level 3 · AC 13 · HP 15" */
const shortLine = (b: ShortStatblock) => [b.level != null && `Level ${b.level}`, b.ac != null && `AC ${b.ac}`, b.hp != null && `HP ${b.hp}`].filter(Boolean).join(' · ')
const rows = computed(() => [
  ...(props.creature ? [] : [{ key: FULL, label: presets.value.filter(p => rule('statblocks', p) !== 'short').map(p => p.name).join(', ') || '5e', has: !!sb.value, line: fullLine.value }]),
  ...[...new Set([...presets.value.filter(p => rule('statblocks', p) === 'short').map(p => p.id), ...Object.keys(shorts.value)])]
    .map(id => ({ key: id, label: presetNames([id]), has: !!shorts.value[id], line: shorts.value[id] ? shortLine(shorts.value[id]) : '' })),
])
const open = ref<string | null>(null)
async function remove(key: string, label: string) {
  if (!(await ask({ title: `Remove ${props.entry.name}'s ${label} stats?`, yes: 'Remove stats', danger: true }))) return
  if (key === FULL) delete props.entry.fields.statblock
  else {
    const next = { ...shorts.value }
    delete next[key]
    if (Object.keys(next).length) props.entry.fields.shortStats = next
    else delete props.entry.fields.shortStats
  }
  if (open.value === key) open.value = null
  changed(props.entry)
}
</script>

<template>
  <section v-if="rows.length" class="card npc-stats" :class="{ open: open }">
    <h3>{{ creature ? 'Stats under other rule presets' : 'Stats' }}</h3>
    <div v-for="r in rows" :key="r.key" class="npc-stats-row">
      <div class="npc-stats-head">
        <b>{{ r.label }}</b>
        <span v-if="r.has" class="muted small">{{ r.line || 'not filled in yet' }}</span>
        <span v-else-if="open !== r.key" class="muted small">{{ r.key === FULL ? 'None: add them if they might fight, or for their skills and saves.' : 'None: add them for fights under these rules.' }}</span>
        <span class="spacer" />
        <template v-if="r.has || open === r.key">
          <button type="button" class="chip-btn" @click="open = open === r.key ? null : r.key"><Ico v-if="open !== r.key" n="edit" />{{ open === r.key ? 'Fold' : 'Edit stats' }}</button>
          <button v-if="r.has" type="button" class="link-btn small" @click="remove(r.key, r.label)">Remove</button>
        </template>
        <button v-else type="button" class="chip-btn" @click="open = r.key"><Ico n="plus" /> Add stats</button>
      </div>
      <div v-if="open === r.key && r.key === FULL" class="npc-stats-body">
        <CreatureForm :entry="entry" />
        <div class="npc-stats-preview">
          <StatblockView v-if="full" :sb="full" :name="entry.name" />
          <p v-else class="muted small">The statblock shows up here as you fill it in. Start from one of your creatures or an SRD monster to fill it in one go.</p>
        </div>
      </div>
      <ShortStatsForm v-else-if="open === r.key" :e="entry" :id="r.key" class="npc-stats-body" />
    </div>
  </section>
</template>
