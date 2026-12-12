<script setup lang="ts">
// A player's board on Home, while the GM shows a shop in a live session: the shop's table with Buy on the left, the
// character's inventory with Sell (on what the shop buys) on the right, side by side, one above the other in a narrow
// window. A player with several characters at the table picks whose purse it is. Buying and selling is done by the
// GM's app (board/playerBoard.ts); the inventory and purse change when its answer comes back.
import { computed, ref } from 'vue'
import type { Entry, Id } from '../../model/types'
import { currentPc } from '../../character/sheet'
import { sheetOf } from '../../character/sheetData'
import { linkedCharacters } from '../../sync/playerCharacters'
import { formatMoney } from '../../rules/rules'
import { noteUndo } from '../../app/undoNote'
import { buyHere, cantBuyHere, playerBoard, sellHere, sellOffer } from '../../board/playerBoard'
import { boardRows, type BoardLine } from '../../board/protocol'
import ShopTable from '../items/ShopTable.vue'
import ScrollTable from '../ui/ScrollTable.vue'
import InventoryCard from '../items/InventoryCard.vue'
import SegButtons from '../ui/SegButtons.vue'

const board = computed(() => playerBoard.board)
/** The characters at the GM's table: the open one first picked. */
const pcs = computed(() => linkedCharacters())
const picked = ref<Id | null>(null)
const pc = computed<Entry | undefined>(() => pcs.value.find(p => p.id === picked.value) ?? pcs.value.find(p => p.id === currentPc.value?.id) ?? pcs.value[0])
const purse = computed(() => (pc.value ? sheetOf(pc.value)?.money ?? 0 : 0))

const tell = (r: { ok: true; note: string } | { error: string }) => noteUndo('ok' in r ? r.note : r.error)
async function buy(l: BoardLine) { if (pc.value) tell(await buyHere(pc.value, l)) }
async function sell(i: number) { if (pc.value) tell(await sellHere(pc.value, i)) }
const selling = (i: number) => { const l = pc.value ? sheetOf(pc.value)?.inventory?.[i] : undefined; return !!l && playerBoard.busy.has(`sell:${l.id ?? i}`) }
const offer = (i: number) => (pc.value ? sellOffer(pc.value, i) : { why: 'No character' })
</script>

<template>
  <section v-if="board" class="card board-card player-board">
    <h3>At the board: {{ board.name }}<span v-if="board.keeper" class="muted small card-hint">kept by {{ board.keeper }}</span>
      <SegButtons v-if="pcs.length > 1" class="board-who" :model-value="pc?.id" :options="pcs.map(p => ({ value: p.id, label: p.name }))" label="Whose purse" @update:model-value="v => picked = v ?? null" />
    </h3>
    <p v-if="!pc" class="muted">Link a character to the GM's campaign to buy and sell here.</p>
    <div class="board-split">
      <div class="board-shop-side">
        <ScrollTable capped><ShopTable class="board-shop" :rows="boardRows(board)">
          <template v-if="pc" #actionHead><span class="muted small">{{ pc.name }}: {{ formatMoney(purse) }}</span></template>
          <template v-if="pc" #action="{ i }">
            <template v-for="line in [board.lines[i]]" :key="line.at">
            <button type="button" class="chip-btn" :class="{ 'is-busy': playerBoard.busy.has(`buy:${line.at}`) }" :disabled="!!cantBuyHere(pc, line) || playerBoard.busy.has(`buy:${line.at}`)"
                    :title="cantBuyHere(pc, line) ?? `Buy one for ${formatMoney(line.price)}`" @click="buy(line)">{{ playerBoard.busy.has(`buy:${line.at}`) ? 'Buying…' : 'Buy' }}</button>
            </template>
          </template>
        </ShopTable></ScrollTable>
        <p class="muted small">{{ board.buys.length ? `Buys ${board.buys.join(', ')}: Sell is on those in your inventory.` : `${board.name} doesn't buy from you.` }}</p>
      </div>
      <InventoryCard v-if="pc" class="board-inv" :pc="pc" side :sell="board.buys.length ? offer : undefined" :selling="selling" @sell="sell" />
    </div>
  </section>
</template>
