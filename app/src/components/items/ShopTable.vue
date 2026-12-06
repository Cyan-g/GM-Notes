<script setup lang="ts">
// A shop's table, the same wherever a shop shows: its page (ShopSection) and the board on Home (BoardCard, PlayerBoard).
// Each line has its item (it opens its entry where this world has it, else shows the name with its card text on hover),
// its kind, its price and how many are left (sold out dimmed). `edit`: the GM changes it right here: pick another
// item, set a price of its own (empty: the item's value × the markup), the count (empty: no end), remove a line or add
// one. "In stock" shows only while a line has a count (or in edit mode). The `action` slot adds a last column per line ("Sell to …", a player's Buy), with `actionHead` as its head.
import type { Id, StockLine } from '../../model/types'
import type { ShopRow } from '../../items/shop'
import { formatMoney } from '../../rules/rules'
import { get } from '../../data/store'
import EditTable from '../ui/EditTable.vue'
import EntryLink from '../entry/EntryLink.vue'
import EntryPicker from '../edit/EntryPicker.vue'
import MoneyInput from '../edit/MoneyInput.vue'

const props = defineProps<{ rows: ShopRow[]; edit?: boolean }>()
const emit = defineEmits<{ set: [i: number, patch: Partial<StockLine>]; remove: [i: number]; add: [item: Id] }>()
const slots = defineSlots<{ action?(p: { row: ShopRow; i: number }): unknown; actionHead?(): unknown }>()
const count = (v: string) => (v === '' ? undefined : Math.max(0, Math.floor(Number(v)) || 0))
const counted = () => props.edit || props.rows.some(r => r.stock != null)
const cols = () => 2 + (counted() ? 1 : 0) + (props.edit ? 2 : 0) + (slots.action ? 1 : 0)
</script>

<template>
  <EditTable class="stock-table" :class="{ 'stock-edit': edit }" :rows="rows" :cols="cols()" :readonly="!edit" :row-key="(r, i) => r.item + i" :row-class="r => ({ 'sold-out': r.stock === 0 })" @remove="i => emit('remove', i)">
    <template #head>
      <th>Item</th><th class="num">Price</th><th v-if="edit" class="num" title="Its own price; empty: the item's value × the markup">Own price</th><th v-if="counted()" class="num">In stock</th>
      <th v-if="$slots.action" class="num"><slot name="actionHead" /></th>
    </template>
    <template #row="{ row: r, i }">
      <td>
        <EntryPicker v-if="edit" :model-value="r.item" :types="['item']" no-clear @update:model-value="v => v ? emit('set', i, { item: v }) : emit('remove', i)" />
        <template v-else>
          <EntryLink v-if="get(r.item)" :id="r.item" />
          <span v-else :title="r.summary">{{ r.name ?? '?' }}</span>
          <span v-if="r.kind" class="muted small shop-kind">{{ r.kind }}</span>
        </template>
      </td>
      <td class="num">{{ r.price != null ? formatMoney(r.price) : '—' }}</td>
      <td v-if="edit" class="num"><MoneyInput :model-value="r.own" placeholder="auto" @update:model-value="v => emit('set', i, { price: v })" /></td>
      <td v-if="counted()" class="num">
        <input v-if="edit" type="number" min="0" class="short" :value="r.stock ?? ''" placeholder="∞" title="How many are left; empty: no end" @change="emit('set', i, { stock: count(($event.target as HTMLInputElement).value) })" />
        <template v-else>{{ r.stock ?? '' }}</template>
      </td>
      <td v-if="$slots.action" class="num"><slot name="action" :row="r" :i="i" /></td>
    </template>
    <template #add><EntryPicker add :types="['item']" :exclude="rows.map(r => r.item)" placeholder="Add item…" @pick="id => emit('add', id)" /></template>
    <template v-if="!rows.length && !edit" #foot><tr><td :colspan="cols()" class="muted">Nothing for sale right now.</td></tr></template>
  </EditTable>
</template>
