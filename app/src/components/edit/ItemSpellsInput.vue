<script setup lang="ts">
// The spells an item lets its user cast (items.ts), as a table: the spell, how it's cast, what it costs in charges,
// the level it's cast at (blank: its own), and the item's own save DC and attack bonus (blank: the caster's).
import { newPartId } from '../../model/traits'
import Dropdown from '../ui/Dropdown.vue'
import { computed } from 'vue'
import type { ItemSpell } from '../../model/types'
import { howCast } from '../../items/items'
import EntryPicker from './EntryPicker.vue'
import { ORD } from '../../model/dnd'
import { inputNumber, inputNumberOrNone } from '../../app/dom'

const model = defineModel<ItemSpell[] | undefined>()
const list = computed(() => model.value ?? [])
const HOW: { id: ItemSpell['how']; label: string }[] = [
  { id: 'charges', label: 'for charges' }, { id: 'short', label: '1/short rest' }, { id: 'long', label: '1/long rest' },
  { id: 'day', label: '1/day' }, { id: 'atWill', label: 'at will' }, { id: 'prepared', label: 'prepared (own slots)' },
]
function put(i: number, patch: Partial<ItemSpell>) {
  const l = list.value.map(x => ({ ...x }))
  l[i] = { ...l[i], ...patch }
  if (l[i].how !== 'charges') delete l[i].cost
  else if (!l[i].cost) l[i].cost = 1
  if (!l[i].level) delete l[i].level
  if (l[i].dc == null) delete l[i].dc
  if (l[i].attack == null) delete l[i].attack
  model.value = l
}
const add = (spell: string) => (model.value = [...list.value, { id: newPartId('s', list.value.map(x => x.id)), spell, how: 'long' }])
const remove = (i: number) => { const l = [...list.value]; l.splice(i, 1); model.value = l.length ? l : undefined }
const num = (ev: Event) => inputNumber(ev) || undefined
/** A number that may be 0 or negative (an attack bonus); blank: none. */
const anyNum = (ev: Event) => { const n = inputNumberOrNone(ev); return n === undefined || isNaN(n) ? undefined : n }
</script>

<template>
  <div class="item-spells">
    <!-- one spell in two lines: the spell across the width (and its remove), then how it's cast and its numbers -->
    <div v-for="(x, i) in list" :key="i" class="if-spell" :title="howCast(x)">
      <div class="if-spell-top">
        <EntryPicker class="if-spell-name" no-clear :model-value="x.spell" :types="['spell']" @update:model-value="v => v ? put(i, { spell: v }) : remove(i)" />
        <button type="button" class="x" title="Remove this spell" aria-label="Remove this spell" @click="remove(i)"><Ico n="close" /></button>
      </div>
      <div class="if-spell-how">
        <label><span>How</span><Dropdown compact :value="x.how" aria-label="How it's cast" @change="put(i, { how: ($event.target as HTMLSelectElement).value as ItemSpell['how'] })">
          <option v-for="h in HOW" :key="h.id" :value="h.id">{{ h.label }}</option>
        </Dropdown></label>
        <label v-if="x.how === 'charges'" title="Charges each casting costs"><span>Cost</span><input type="number" min="1" class="effect-value" :value="x.cost ?? 1" aria-label="Charges it costs" @change="put(i, { cost: num($event) ?? 1 })" /></label>
        <label title="Cast at this level (its own: the spell's level)"><span>Level</span><Dropdown compact :value="x.level ?? ''" aria-label="Level it's cast at" @change="put(i, { level: Number(($event.target as HTMLSelectElement).value) || undefined })">
          <option value="">its own</option>
          <option v-for="l in 9" :key="l" :value="l">{{ ORD[l] }}</option>
        </Dropdown></label>
        <label title="The item's own save DC (blank: the caster's)"><span>DC</span><input type="number" min="1" class="effect-value" :value="x.dc ?? ''" placeholder="—" aria-label="Its save DC" @change="put(i, { dc: anyNum($event) })" /></label>
        <label title="The item's own spell attack bonus (blank: the caster's)"><span>Attack</span><input type="number" class="effect-value" :value="x.attack ?? ''" placeholder="—" aria-label="Its spell attack bonus" @change="put(i, { attack: anyNum($event) })" /></label>
      </div>
    </div>
    <EntryPicker add :types="['spell']" :exclude="list.map(x => x.spell)" placeholder="＋ Add a spell…" @pick="add" />
  </div>
</template>
