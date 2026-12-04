<script setup lang="ts">
// An NPC's or creature's short stat blocks on its Edit page: one per rule preset that uses them (Shadowdark), beside
// the 5e block. A description, level, AC (and what it is), HP, the attacks and movement lines, the six modifiers, alignment and
// traits; a preview beside it. Shown once a preset uses short stat blocks, or when the entry already has one.
import { computed } from 'vue'
import type { Entry, ShortStatblock } from '../../model/types'
import { presets, rule } from '../../rules/rules'
import { changed } from '../../data/edit'
import { ABILITY_KEYS, ABILITY_UPPER, type Ability } from '../../model/dnd'
import ShortStatblockView from '../combat/ShortStatblock.vue'

const props = defineProps<{ e: Entry }>()
const blocks = computed<Record<string, ShortStatblock>>(() => (props.e.fields.shortStats ?? {}) as Record<string, ShortStatblock>)
/** The presets with short stat blocks, and any the entry has a block for. */
const shown = computed(() => [...new Set([...presets.value.filter(p => rule('statblocks', p) === 'short').map(p => p.id), ...Object.keys(blocks.value)])])
const nameOf = (id: string) => presets.value.find(p => p.id === id)?.name ?? `${id} (not in this world)`
function put(id: string, patch: Partial<ShortStatblock>) {
  const b: ShortStatblock = { ...(blocks.value[id] ?? {}), ...patch }
  for (const k of Object.keys(b) as (keyof ShortStatblock)[]) if (b[k] === undefined || b[k] === '') delete b[k]
  const next = { ...blocks.value, [id]: b }
  if (!Object.keys(b).length) delete next[id]
  if (Object.keys(next).length) props.e.fields.shortStats = next
  else delete props.e.fields.shortStats
  changed(props.e)
}
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }
const text = (ev: Event) => (ev.target as HTMLInputElement).value.trim() || undefined
const setMod = (id: string, a: Ability, ev: Event) => {
  const mods = { ...(blocks.value[id]?.mods ?? {}) }
  const v = num(ev)
  if (v == null) delete mods[a]; else mods[a] = v
  put(id, { mods: Object.keys(mods).length ? mods : undefined })
}
const traits = (id: string) => blocks.value[id]?.traits ?? []
const setTrait = (id: string, i: number, patch: { name?: string; text?: string }) => put(id, { traits: traits(id).map((t, j) => (j === i ? { ...t, ...patch } : t)) })
const addTrait = (id: string) => put(id, { traits: [...traits(id), { name: '', text: '' }] })
const dropTrait = (id: string, i: number) => { const l = traits(id).filter((_, j) => j !== i); put(id, { traits: l.length ? l : undefined }) }
</script>

<template>
  <section v-for="id in shown" :key="id" class="card short-stats-edit">
    <h3>{{ nameOf(id) }} stats <span class="muted small">a short stat block, for fights under these rules</span></h3>
    <div class="sse-grid">
      <div class="sse-form">
        <label class="sse-line">Description <textarea rows="2" :value="blocks[id]?.description ?? ''" placeholder="What it looks like, in a sentence or two" @change="put(id, { description: text($event) })" /></label>
        <div class="sse-row">
          <label>Level <input type="number" min="0" :value="blocks[id]?.level ?? ''" @change="put(id, { level: num($event) })" /></label>
          <label>AC <input type="number" min="0" :value="blocks[id]?.ac ?? ''" @change="put(id, { ac: num($event) })" /></label>
          <label class="sse-wide">AC from <input :value="blocks[id]?.acNote ?? ''" placeholder="e.g. leather + shield" @change="put(id, { acNote: text($event) })" /></label>
          <label>HP <input type="number" min="0" :value="blocks[id]?.hp ?? ''" @change="put(id, { hp: num($event) })" /></label>
          <label>Alignment <input :value="blocks[id]?.alignment ?? ''" placeholder="L, N or C" @change="put(id, { alignment: text($event) })" /></label>
          <label class="sse-check" title="It never checks morale (undead, constructs): the Combat tracker asks for no morale check"><input type="checkbox" :checked="!!blocks[id]?.noMorale" @change="put(id, { noMorale: ($event.target as HTMLInputElement).checked || undefined })" /> No morale</label>
        </div>
        <label class="sse-line">Attacks <input :value="blocks[id]?.attacks ?? ''" placeholder="e.g. 2 claw +3 (1d6) or 1 spear (near) +2 (1d6)" @change="put(id, { attacks: text($event) })" /></label>
        <label class="sse-line">Movement <input :value="blocks[id]?.movement ?? ''" placeholder="e.g. near (climb)" @change="put(id, { movement: text($event) })" /></label>
        <div class="sse-row">
          <label v-for="a in ABILITY_KEYS" :key="a">{{ ABILITY_UPPER[a] }} <input type="number" :value="blocks[id]?.mods?.[a] ?? ''" placeholder="+0" @change="setMod(id, a, $event)" /></label>
        </div>
        <h4>Traits <button type="button" class="link-btn small" @click="addTrait(id)"><Ico n="plus" /> Trait</button></h4>
        <div v-for="(t, i) in traits(id)" :key="i" class="sse-trait">
          <input :value="t.name" placeholder="Name" aria-label="The trait's name" @change="setTrait(id, i, { name: ($event.target as HTMLInputElement).value })" />
          <textarea rows="2" :value="t.text" placeholder="What it does" aria-label="What the trait does" @change="setTrait(id, i, { text: ($event.target as HTMLTextAreaElement).value })" />
          <button type="button" class="link-btn x" title="Remove this trait" @click="dropTrait(id, i)"><Ico n="close" /></button>
        </div>
      </div>
      <ShortStatblockView :sb="blocks[id] ?? {}" :name="e.name" :preset="nameOf(id)" />
    </div>
  </section>
</template>
