<script setup lang="ts">
// An item's numbers under other rule presets, where they differ (Shadowdark's chainmail: AC 13, no Dex limit, 2
// slots, another price): one block per preset, with only what it changes. Characters of that preset see the item
// with these (items.ts itemFor); everyone else, and the item's own page, with the item's own fields. Shown once the
// world has two presets, or when the item already has a block.
import { computed } from 'vue'
import type { Entry } from '../../model/types'
import { presets } from '../../rules'
import { changed } from '../../edit'
import { listOptions } from '../../store'
import type { PresetStats } from '../../model/types'
import Dropdown from '../Dropdown.vue'
import MoneyInput from './MoneyInput.vue'
import ProfChips from '../ProfChips.vue'

const props = defineProps<{ entry: Entry }>()
const blocks = computed<Record<string, PresetStats>>(() => (props.entry.fields.presetStats ?? {}) as Record<string, PresetStats>)
const kind = computed(() => String(props.entry.fields.kind ?? ''))
const shown = computed(() => presets.value.length > 1 || Object.keys(blocks.value).length > 0)
const nameOf = (id: string) => presets.value.find(p => p.id === id)?.name ?? `${id} (not in this world)`
/** Presets without a block yet. */
const addable = computed(() => presets.value.filter(p => !blocks.value[p.id]))

function put(id: string, patch: Partial<PresetStats>) {
  const next = { ...blocks.value, [id]: { ...(blocks.value[id] ?? {}), ...patch } }
  // what was just emptied goes back to "as above"; an empty Properties list set before (none here) stays
  for (const k of Object.keys(patch) as (keyof PresetStats)[]) if (next[id][k] === undefined || next[id][k] === '' || (Array.isArray(next[id][k]) && !(next[id][k] as unknown[]).length)) delete next[id][k]
  props.entry.fields.presetStats = next
  changed(props.entry)
}
function add(id: string) { if (id) { props.entry.fields.presetStats = { ...blocks.value, [id]: {} }; changed(props.entry) } }
function remove(id: string) {
  const { [id]: _gone, ...rest } = blocks.value
  if (Object.keys(rest).length) props.entry.fields.presetStats = rest
  else delete props.entry.fields.presetStats
  changed(props.entry)
}
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }
const text = (ev: Event) => (ev.target as HTMLInputElement).value.trim() || undefined
</script>

<template>
  <div v-if="shown" class="item-preset-stats">
    <h4>Under other rule presets <span class="muted small">only what differs; the rest is as above</span></h4>
    <div v-for="(b, id) in blocks" :key="id" class="ips-block">
      <div class="ips-head"><b>{{ nameOf(String(id)) }}</b> <button type="button" class="link-btn small danger" title="Remove this preset's numbers" @click="remove(String(id))">×</button></div>
      <div class="ips-grid">
        <template v-if="kind === 'Armor'">
          <label>Armor class <input type="number" min="0" :value="b.armorClass ?? ''" :placeholder="String(entry.fields.armorClass ?? '')" @change="put(String(id), { armorClass: num($event) })" /></label>
          <label>Armor type <Dropdown :value="b.armorType ?? ''" @change="put(String(id), { armorType: ($event.target as HTMLSelectElement).value || undefined })">
            <option value="">as above</option><option v-for="o in listOptions('item.armorType')" :key="o.id" :value="o.id">{{ o.label }}</option></Dropdown></label>
          <label class="check-chip"><input type="checkbox" :checked="!!b.stealthDis" @change="put(String(id), { stealthDis: ($event.target as HTMLInputElement).checked || undefined })" /> Stealth disadvantage</label>
        </template>
        <template v-if="kind === 'Weapon'">
          <label>Damage <input :value="b.damage ?? ''" :placeholder="String(entry.fields.damage ?? '')" @change="put(String(id), { damage: text($event) })" /></label>
          <label>Range <input :value="b.range ?? ''" :placeholder="String(entry.fields.range ?? '')" @change="put(String(id), { range: text($event) })" /></label>
          <div class="ips-wide"><span>Properties</span><ProfChips :values="b.properties ?? []" :suggest="listOptions('weaponProperty')" placeholder="as above; add one to replace them…" @change="v => put(String(id), { properties: v })" />
            <small v-if="Array.isArray(b.properties) && !b.properties.length" class="muted">none under this preset</small></div>
        </template>
        <label>Value <MoneyInput :model-value="b.value" @update:model-value="v => put(String(id), { value: v ?? undefined })" /></label>
        <label>Weight <input type="number" min="0" step="0.1" :value="b.weight ?? ''" :placeholder="String(entry.fields.weight ?? '')" @change="put(String(id), { weight: num($event) })" /></label>
        <label>Inventory slots <input type="number" min="0" step="1" :value="b.slots ?? ''" :placeholder="String(entry.fields.slots ?? '')" @change="put(String(id), { slots: num($event) })" /></label>
        <!-- what it does under this preset, shown to its characters in place of the short description above -->
        <label class="ips-wide">Description <textarea rows="2" :value="b.summary ?? ''" placeholder="as above" @change="put(String(id), { summary: text($event) })" /></label>
      </div>
    </div>
    <label v-if="addable.length" class="ips-add">
      <Dropdown value="" aria-label="Numbers for another rule preset" @change="add(($event.target as HTMLSelectElement).value)">
        <option value="">＋ Changes for another preset…</option><option v-for="p in addable" :key="p.id" :value="p.id">{{ p.name }}</option>
      </Dropdown>
    </label>
  </div>
</template>
