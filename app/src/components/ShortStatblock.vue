<script setup lang="ts">
// A short stat block (Shadowdark's layout): what it looks like, then AC, HP, attacks, movement, the six modifiers, alignment and level in a
// few lines, then the traits. An NPC or creature keeps one per rule preset that uses short stat blocks, beside its 5e
// block (creatures.ts shortStatsOf).
import { computed } from 'vue'
import type { ShortStatblock } from '../model/types'
import { ABILITY_KEYS, signed } from '../model/dnd'
import { renderInline } from '../markdown'

const props = defineProps<{ sb: ShortStatblock; name: string; /** The preset it's for, under the name. */ preset?: string }>()
const SHORT: Record<string, string> = { str: 'S', dex: 'D', con: 'C', int: 'I', wis: 'W', cha: 'Ch' }
const line = computed(() => [
  props.sb.ac != null && `AC ${props.sb.ac}${props.sb.acNote ? ` (${props.sb.acNote})` : ''}`,
  props.sb.hp != null && `HP ${props.sb.hp}`,
  props.sb.attacks && `ATK ${props.sb.attacks}`,
  props.sb.movement && `MV ${props.sb.movement}`,
  ABILITY_KEYS.some(a => props.sb.mods?.[a] != null) && ABILITY_KEYS.map(a => `${SHORT[a]} ${signed(props.sb.mods?.[a] ?? 0)}`).join(', '),
  props.sb.alignment && `AL ${props.sb.alignment}`,
  props.sb.level != null && `LV ${props.sb.level}`,
].filter(Boolean).join(', '))
</script>

<template>
  <div class="statblock short-statblock">
    <h3>{{ name }}</h3>
    <div v-if="preset" class="sb-sub">{{ preset }}</div>
    <hr />
    <p v-if="sb.description" class="ssb-desc">{{ sb.description }}</p>
    <p v-if="line" class="ssb-line">{{ line }}</p>
    <p v-else-if="!sb.description" class="muted small">Nothing filled in yet.</p>
    <p v-for="(t, i) in sb.traits ?? []" :key="i" class="ssb-trait"><b>{{ t.name }}.</b> <span v-html="renderInline(t.text)" /></p>
  </div>
</template>
