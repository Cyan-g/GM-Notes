<script setup lang="ts">
// A short stat block (Shadowdark's layout): AC, HP, attacks, movement, the six modifiers, alignment and level first,
// each with its key in bold (the numbers are what a fight needs), then the traits, then what it looks like. An NPC or
// creature keeps one per rule preset that uses short stat blocks, beside its 5e block (creatures.ts shortStatsOf).
import { computed } from 'vue'
import type { ShortStatblock } from '../../model/types'
import { ABILITY_KEYS, signed } from '../../model/dnd'
import { renderInline } from '../../text/markdown'

const props = defineProps<{ sb: ShortStatblock; name: string; /** The preset it's for, under the name. */ preset?: string }>()
const SHORT: Record<string, string> = { str: 'S', dex: 'D', con: 'C', int: 'I', wis: 'W', cha: 'Ch' }
/** The stat line's parts: a key and its value each. */
const parts = computed(() => ([
  props.sb.ac != null && ['AC', `${props.sb.ac}${props.sb.acNote ? ` (${props.sb.acNote})` : ''}`],
  props.sb.hp != null && ['HP', String(props.sb.hp)],
  props.sb.attacks && ['ATK', props.sb.attacks],
  props.sb.movement && ['MV', props.sb.movement],
  ...(ABILITY_KEYS.some(a => props.sb.mods?.[a] != null) ? ABILITY_KEYS.map(a => [SHORT[a], signed(props.sb.mods?.[a] ?? 0)]) : []),
  props.sb.alignment && ['AL', props.sb.alignment],
  props.sb.level != null && ['LV', String(props.sb.level)],
].filter(Boolean) as [string, string][]))
</script>

<template>
  <div class="statblock short-statblock">
    <h3 class="entry-name">{{ name }}</h3>
    <div v-if="preset" class="sb-sub">{{ preset }}</div>
    <hr />
    <p v-if="parts.length" class="ssb-line"><span v-for="([k, v], i) in parts" :key="i" class="ssb-part"><b>{{ k }}</b> {{ v }}</span></p>
    <p v-else-if="!sb.description" class="muted small">Nothing filled in yet.</p>
    <p v-for="(t, i) in sb.traits ?? []" :key="i" class="ssb-trait"><b>{{ t.name }}.</b> <span v-html="renderInline(t.text)" /></p>
    <p v-if="sb.description" class="ssb-desc">{{ sb.description }}</p>
  </div>
</template>
