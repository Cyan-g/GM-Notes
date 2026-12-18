<script setup lang="ts">
// An NPC's or creature's Shadowdark-style stat block for one rule preset (fields.stats[presetId]), in its row of the
// Stats card (StatsCard, which shows the finished block beside it): type, description, level, AC (and what it is),
// HP, alignment, morale, speed as written, the six modifiers, and the traits and attacks as name-and-text lists.
import { computed } from 'vue'
import type { Entry, Feature, Statblock } from '../../model/types'
import { listOptions } from '../../data/store'
import { statBlocks } from '../../combat/encounter'
import { putBlock } from '../../combat/blockEdit'
import { ABILITY_KEYS, ABILITY_UPPER, type Ability } from '../../model/dnd'
import { inputNumberOrNone } from '../../app/dom'
import Dropdown from '../ui/Dropdown.vue'

const props = defineProps<{ e: Entry; presetId: string }>()
const b = computed<Statblock>(() => statBlocks(props.e)[props.presetId] ?? {})
function put(patch: Partial<Statblock>) {
  const next: Statblock = { ...b.value, ...patch }
  for (const k of Object.keys(next) as (keyof Statblock)[]) if (next[k] === undefined || next[k] === '') delete next[k]
  putBlock(props.e, props.presetId, next)
}
const text = (ev: Event) => (ev.target as HTMLInputElement).value.trim() || undefined
const TYPES = computed(() => listOptions('creature.creatureType'))
const setMod = (a: Ability, ev: Event) => {
  const mods = { ...(b.value.mods ?? {}) }
  const v = inputNumberOrNone(ev)
  if (v == null) delete mods[a]; else mods[a] = v
  put({ mods: Object.keys(mods).length ? mods : undefined })
}
/** Traits and attacks: a list of names and texts each. */
const LISTS = [['traits', 'Traits', 'Trait', 'What it does'], ['actions', 'Attacks', 'Attack', 'e.g. +3 (1d6) or (near) +2 (1d6)']] as const
type ListKey = typeof LISTS[number][0]
const list = (k: ListKey): Feature[] => b.value[k] ?? []
const setItem = (k: ListKey, i: number, patch: Partial<Feature>) => put({ [k]: list(k).map((t, j) => (j === i ? { ...t, ...patch } : t)) })
const addItem = (k: ListKey) => put({ [k]: [...list(k), { name: '', text: '' }] })
const dropItem = (k: ListKey, i: number) => { const l = list(k).filter((_, j) => j !== i); put({ [k]: l.length ? l : undefined }) }
</script>

<template>
  <div class="sse-form">
    <div class="sse-row">
      <label>Type
        <Dropdown :value="b.creatureType ?? ''" aria-label="Type" @change="put({ creatureType: text($event) })">
          <option value="">—</option>
          <option v-for="o in TYPES" :key="o.id" :value="o.label">{{ o.label }}</option>
          <option v-if="b.creatureType && !TYPES.some(o => o.label === b.creatureType)" :value="b.creatureType">{{ b.creatureType }}</option>
        </Dropdown></label>
      <label>Level <input type="number" min="0" :value="b.level ?? ''" @change="put({ level: inputNumberOrNone($event) })" /></label>
      <label>AC <input type="number" min="0" :value="b.ac ?? ''" @change="put({ ac: inputNumberOrNone($event) })" /></label>
      <label class="sse-wide">AC from <input :value="b.acNote ?? ''" placeholder="e.g. leather + shield" @change="put({ acNote: text($event) })" /></label>
      <label>HP <input type="number" min="0" :value="b.hp ?? ''" @change="put({ hp: inputNumberOrNone($event) })" /></label>
      <label>Alignment <input :value="b.alignment ?? ''" placeholder="L, N or C" @change="put({ alignment: text($event) })" /></label>
      <label class="sse-check" title="It never checks morale (undead, constructs): the Combat tracker asks for no morale check"><input type="checkbox" :checked="!!b.noMorale" @change="put({ noMorale: ($event.target as HTMLInputElement).checked || undefined })" /> No morale</label>
    </div>
    <label class="sse-line">Description <textarea rows="2" :value="b.description ?? ''" placeholder="What it looks like, in a sentence or two" @change="put({ description: text($event) })" /></label>
    <label class="sse-line">Speed <input :value="b.speed ?? ''" placeholder="e.g. near (climb)" @change="put({ speed: text($event) })" /></label>
    <div class="sse-row">
      <label v-for="a in ABILITY_KEYS" :key="a">{{ ABILITY_UPPER[a] }} <input type="number" :value="b.mods?.[a] ?? ''" placeholder="+0" @change="setMod(a, $event)" /></label>
    </div>
    <template v-for="[k, title, one, hint] in LISTS" :key="k">
      <h4>{{ title }} <button type="button" class="link-btn small" @click="addItem(k)"><Ico n="plus" /> {{ one }}</button></h4>
      <div v-for="(t, i) in list(k)" :key="i" class="sse-trait">
        <input :value="t.name" :placeholder="k === 'actions' ? 'e.g. 2 claw' : 'Name'" :aria-label="`The ${one.toLowerCase()}'s name`" @change="setItem(k, i, { name: ($event.target as HTMLInputElement).value })" />
        <textarea rows="2" :value="t.text" :placeholder="hint" :aria-label="`What the ${one.toLowerCase()} does`" @change="setItem(k, i, { text: ($event.target as HTMLTextAreaElement).value })" />
        <button type="button" class="link-btn x" :title="`Remove this ${one.toLowerCase()}`" @click="dropItem(k, i)"><Ico n="close" /></button>
      </div>
    </template>
  </div>
</template>
