<script setup lang="ts">
// The GM's board on Home: what players see right now (a shop's table as it reaches them, GM-only items left out),
// "Take down", and this session's sales at it (the newest with Undo). Shown while something is on the board; a note says when players can't
// see it because the world isn't hosted.
import { computed } from 'vue'
import { boardOf, boardSales, boardShop, clearBoard, undoSale } from '../../board/board'
import { get } from '../../data/store'
import { formatMoney } from '../../rules/rules'
import type { StockLine } from '../../model/types'
import { live } from '../../sync/live'
import EntryLink from '../entry/EntryLink.vue'
import ShopTable from '../items/ShopTable.vue'
import ScrollTable from '../ui/ScrollTable.vue'
import { boardRows } from '../../board/protocol'

const board = computed(() => (boardShop.value ? boardOf(boardShop.value) : undefined))
const hidden = computed(() => ((boardShop.value?.fields.stock as StockLine[] | undefined) ?? []).filter(l => { const it = get(l.item); return it && it.visibility !== 'known' }).length)
/** What it buys, and how many GM-only items players don't see. */
const note = computed(() => {
  const b = board.value
  if (!b) return ''
  const buys = b.buys.length ? `Buys ${b.buys.join(', ')} at ${b.markup === 1 ? 'the list price' : `the list price ÷ ${b.markup}`}, ${formatMoney(b.budget)} left to spend.` : "Doesn't buy from players."
  return hidden.value ? `${buys} ${hidden.value} GM-only item${hidden.value === 1 ? ' is' : 's are'} left out.` : buys
})
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <section v-if="board && boardShop" class="card board-card">
    <h3>On the board: <EntryLink :id="boardShop.id" icon />
      <span class="muted small card-hint">{{ live.host.hosting ? `${live.host.players.length} player${live.host.players.length === 1 ? '' : 's'} connected` : 'players see it once you host' }}</span>
      <button type="button" class="link-btn small board-down" title="Players no longer see it" @click="clearBoard">Take down</button>
    </h3>
    <ScrollTable capped><ShopTable class="board-shop" :rows="boardRows(board)" /></ScrollTable>
    <p class="muted small">{{ note }}</p>
    <details v-if="boardSales.length" open>
      <summary class="small">Sales this session ({{ boardSales.length }})</summary>
      <ul class="board-sales small"><li v-for="(s, i) in boardSales" :key="i"><span class="muted">{{ time(s.at) }}</span> {{ s.note }} <button v-if="s.undo" type="button" class="link-btn small" title="Put the character and the stock back" @click="undoSale">Undo</button></li></ul>
    </details>
  </section>
</template>
