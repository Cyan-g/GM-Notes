<script setup lang="ts" generic="T">
// The table of an editor for a list of lines (an encounter's creatures, a recipe, a shop's stock, ranks): a row per
// line with its cells (the `row` slot), a × at its end that sends `remove` (anything before it in `actions`), and a
// last row to add one (`add`). `cols` counts every column, the ×'s too. `readonly` draws the same table to read: no
// × column and no add row.
defineProps<{
  rows: T[]
  cols: number
  readonly?: boolean
  /** A row's key (its place in the list when left out). */
  rowKey?: (row: T, i: number) => string | number
  /** A class for the cell with the ×. */
  actionsClass?: string
  /** A class for a row (a sold-out line dimmed). */
  rowClass?: (row: T, i: number) => string | Record<string, boolean> | undefined
}>()
const emit = defineEmits<{ remove: [i: number] }>()
</script>

<template>
  <table class="mini" :class="{ 'edit-table': !readonly }">
    <thead><tr><slot name="head" /><th v-if="!readonly" /></tr></thead>
    <tbody>
      <tr v-for="(row, i) in rows" :key="rowKey ? rowKey(row, i) : i" :class="rowClass?.(row, i)">
        <slot name="row" :row="row" :i="i" />
        <td v-if="!readonly" :class="actionsClass"><slot name="actions" :row="row" :i="i" /><button type="button" class="x" title="Remove" @click="emit('remove', i)"><Ico n="close" /></button></td>
      </tr>
      <tr v-if="!readonly"><td :colspan="cols"><slot name="add" /></td></tr>
    </tbody>
    <tfoot v-if="$slots.foot"><slot name="foot" /></tfoot>
  </table>
</template>
