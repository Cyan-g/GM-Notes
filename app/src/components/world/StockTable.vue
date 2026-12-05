<script setup lang="ts">
// A shop's stock on its page: price (the item's value × the markup, or the shop's own) and how many are left.
// "Sell to …" hands the current character the item and takes the price from their purse (items/shop.ts):
// bookkeeping for the table, a sale the players agreed to. While the GM hosts a live session, "On the board" shows the
// shop to the players, who buy and sell there themselves (board/board.ts).
import { formatMoney } from '../../rules/rules'
import { noteUndo } from '../../app/undoNote'
import { computed } from 'vue'
import type { Entry, StockLine } from '../../model/types'
import { playerMode, state } from '../../data/store'
import { currentPc } from '../../character/sheet'
import { sheetOf } from '../../character/sheetData'
import { shopPrice } from '../../items/items'
import { buyFromShop, cantBuy } from '../../items/shop'
import EntryLink from '../entry/EntryLink.vue'
import ToggleChip from '../ui/ToggleChip.vue'
import { live } from '../../sync/live'
import { clearBoard, onBoard, showOnBoard } from '../../board/board'

const props = defineProps<{ shop: Entry; lines: StockLine[] }>()
const rows = computed(() => props.lines.map((l, i) => ({ ...l, i, price: shopPrice(props.shop, l) })))
const buyer = computed(() => (state.readOnly ? undefined : currentPc.value))
const purse = computed(() => (buyer.value ? sheetOf(buyer.value)?.money ?? 0 : 0))
const why = (i: number) => (buyer.value ? cantBuy(buyer.value, props.shop, i) : 'No character')
function sell(i: number) {
  if (!buyer.value) return
  const t = buyFromShop(buyer.value, props.shop, i)
  noteUndo(t.ok ? t.note : t.why, t.ok ? t.undo : undefined)
}
</script>

<template>
  <p v-if="!playerMode && !state.readOnly && (live.host.hosting || onBoard(shop))" class="board-bar small">
    <ToggleChip :on="onBoard(shop)" :title="onBoard(shop) ? 'Take it off the board' : 'Show this shop to the players on their Home page: they buy and sell there themselves (GM-only items stay hidden)'"
                @toggle="onBoard(shop) ? clearBoard() : showOnBoard(shop)">On the board</ToggleChip>
    <span v-if="onBoard(shop) && !live.host.hosting" class="muted">players see it once you host</span>
  </p>
  <table class="mini stock-table">
    <thead><tr><th>Item</th><th class="num">Price</th><th class="num">In stock</th><th v-if="buyer && !playerMode" class="num"><span class="muted small">{{ buyer.name }}: {{ formatMoney(purse) }}</span></th></tr></thead>
    <tbody>
      <tr v-for="r in rows" :key="r.item + r.i" :class="{ 'sold-out': r.stock === 0 }">
        <td><EntryLink :id="r.item" /></td>
        <td class="num">{{ formatMoney(r.price) }}</td>
        <td class="num">{{ r.stock ?? '' }}</td>
        <td v-if="buyer && !playerMode" class="num">
          <button type="button" class="chip-btn" :disabled="!!why(r.i)" :title="why(r.i) ?? `Add it to ${buyer.name}'s inventory and take ${formatMoney(r.price)} from their purse`" @click="sell(r.i)">Sell to {{ buyer.name.split(' ')[0] }}</button>
        </td>
      </tr>
    </tbody>
  </table>
</template>
