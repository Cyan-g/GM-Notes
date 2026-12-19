<script setup lang="ts">
// An item's recipe as a table: each ingredient, how many, and what it costs, then the ingredients' total and the
// crafting time (from the item's value). To read on the item's page (with each ingredient's own price), or with
// `editable` to change on its Edit page (an ingredient picker per line, × to remove, a last row to add one).
import { computed } from 'vue'
import { formatMoney } from '../../rules/rules'
import type { RecipeLine } from '../../model/types'
import { craftingRule, craftingTime, linesCost, recipeRows } from '../../items/crafting'
import AppIcon from '../ui/AppIcon.vue'
import EditTable from '../ui/EditTable.vue'
import EntryLink from '../entry/EntryLink.vue'
import EntryPicker from '../edit/EntryPicker.vue'
import { inputNumberOr } from '../../app/dom'

const props = defineProps<{ modelValue?: RecipeLine[]; itemValue?: unknown; editable?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [RecipeLine[]] }>()
const lines = computed(() => props.modelValue ?? [])
const rows = computed(() => recipeRows(lines.value))
const total = computed(() => linesCost(lines.value))
const known = computed(() => rows.value.every(r => r.total != null))
/** The columns before the cost (Each only to read). */
const lead = computed(() => (props.editable ? 2 : 3))

function update(i: number, patch: Partial<RecipeLine>) { emit('update:modelValue', lines.value.map((l, j) => (j === i ? { ...l, ...patch } : l))) }
function remove(i: number) { emit('update:modelValue', lines.value.filter((_, j) => j !== i)) }
function add(id: string) { emit('update:modelValue', [...lines.value, { item: id, amount: 1 }]) }
</script>

<template>
  <EditTable :rows="rows" :cols="4" :readonly="!editable" :class="{ 'recipe-table': editable }" @remove="remove">
    <template #head><th>Ingredient</th><th class="num">Amount</th><th v-if="!editable" class="num">Each</th><th class="num">Cost</th></template>
    <template #row="{ row: r, i }">
      <template v-if="editable">
        <td><EntryPicker :model-value="r.item" :types="['item']" no-clear @update:model-value="v => v ? update(i, { item: v }) : remove(i)" /></td>
        <td class="num"><input type="number" min="0" step="1" class="short" :value="r.amount" @change="update(i, { amount: inputNumberOr($event, 0, { min: 0 }) })" /></td>
        <td class="num">{{ formatMoney(r.total ?? 0) }}</td>
      </template>
      <template v-else>
        <td><EntryLink :id="r.item" /></td><td class="num">{{ r.amount }}</td><td class="num">{{ formatMoney(r.each) }}</td><td class="num">{{ formatMoney(r.total) }}</td>
      </template>
    </template>
    <template #add><EntryPicker add :types="['item']" placeholder="Add ingredient…" @pick="add" /></template>
    <template #foot>
      <tr><td :colspan="lead">Ingredient cost{{ known ? '' : ' (some prices unknown)' }}</td><td class="num">{{ formatMoney(total) }}</td><td v-if="editable" /></tr>
      <tr class="craft-time" :title="craftingRule()"><td :colspan="lead"><AppIcon ui="timeline" /> Crafting time <span v-if="editable && !itemValue" class="muted small">(set the item's value)</span></td><td class="num">{{ craftingTime(itemValue) || '—' }}</td><td v-if="editable" /></tr>
    </template>
  </EditTable>
</template>
