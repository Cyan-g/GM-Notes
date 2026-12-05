<script setup lang="ts">
// A shop on the board, as the GM and the players see it: each item with its price and how many are left (sold out
// dimmed). The item opens its entry where this world has it, else shows its name with its card text on hover. The
// `action` slot adds a last column per line (a player's Buy), with `actionHead` as its head.
import type { BoardLine, BoardShop } from '../../board/protocol'
import { formatMoney } from '../../rules/rules'
import { get } from '../../data/store'
import EntryLink from '../entry/EntryLink.vue'
import ScrollTable from '../ui/ScrollTable.vue'

defineProps<{ board: BoardShop }>()
defineSlots<{ action?(p: { line: BoardLine }): unknown; actionHead?(): unknown }>()
</script>

<template>
  <ScrollTable capped>
    <table class="grid stock-table board-shop">
      <thead><tr><th>Item</th><th class="num">Price</th><th class="num">In stock</th><th v-if="$slots.action" class="num"><slot name="actionHead" /></th></tr></thead>
      <tbody>
        <tr v-for="l in board.lines" :key="l.at + l.item.id" :class="{ 'sold-out': l.stock === 0 }">
          <td>
            <EntryLink v-if="get(l.item.id)" :id="l.item.id" />
            <span v-else :title="l.item.summary">{{ l.item.name }}</span>
            <span v-if="l.item.kind" class="muted small board-kind">{{ l.item.kind }}</span>
          </td>
          <td class="num">{{ l.price != null ? formatMoney(l.price) : '—' }}</td>
          <td class="num">{{ l.stock ?? '' }}</td>
          <td v-if="$slots.action" class="num"><slot name="action" :line="l" /></td>
        </tr>
        <tr v-if="!board.lines.length"><td colspan="4" class="muted">Nothing for sale right now.</td></tr>
      </tbody>
    </table>
  </ScrollTable>
</template>
