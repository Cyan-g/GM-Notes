<script setup lang="ts" generic="T">
// The table of an editor for a list of lines (an encounter's creatures, a recipe, a shop's stock, ranks): a row per
// line with its cells (the `row` slot), a × at its end that sends `remove` (anything before it in `actions`, such as
// MoveButtons), and a last row to add one (`add`). `cols` counts every column, the ×'s too. `readonly` draws the same
// table to read: no × column and no add row. A line that can't go (the last month, an option in use) gets its × greyed,
// with `removeTitle` saying why.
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
  /** Whether a line can be removed (its × greyed when not). */
  canRemove?: (row: T, i: number) => boolean
  /** The ×'s tip (why it can't go, what removing does); "Remove" when left out. */
  removeTitle?: (row: T, i: number) => string
}>()
const emit = defineEmits<{ remove: [i: number] }>()
</script>

<template>
  <table class="mini" :class="{ 'edit-table': !readonly }">
    <thead><tr><slot name="head" /><th v-if="!readonly" /></tr></thead>
    <tbody>
      <tr v-for="(row, i) in rows" :key="rowKey ? rowKey(row, i) : i" :class="rowClass?.(row, i)">
        <slot name="row" :row="row" :i="i" />
        <td v-if="!readonly" :class="actionsClass"><slot name="actions" :row="row" :i="i" /><button type="button" class="x" :title="removeTitle?.(row, i) ?? 'Remove'" :disabled="canRemove && !canRemove(row, i)" @click="emit('remove', i)"><Ico n="close" /></button></td>
      </tr>
      <tr v-if="!readonly"><td :colspan="cols"><slot name="add" /></td></tr>
    </tbody>
    <tfoot v-if="$slots.foot"><slot name="foot" /></tfoot>
  </table>
</template>
