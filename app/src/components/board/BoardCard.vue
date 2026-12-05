<script setup lang="ts">
// The GM's board on Home: what players see right now (a shop's table as it reaches them, GM-only items left out),
// "Take down", and this session's sales at it. Shown while something is on the board; a note says when players can't
// see it because the world isn't hosted.
import { computed } from 'vue'
import { boardOf, boardSales, boardShop, clearBoard } from '../../board/board'
import { live } from '../../sync/live'
import EntryLink from '../entry/EntryLink.vue'
import BoardShopTable from './BoardShopTable.vue'

const board = computed(() => (boardShop.value ? boardOf(boardShop.value) : undefined))
const hidden = computed(() => (boardShop.value ? ((boardShop.value.fields.stock as unknown[] | undefined)?.length ?? 0) - (board.value?.lines.length ?? 0) : 0))
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <section v-if="board && boardShop" class="card board-card">
    <h3>On the board: <EntryLink :id="boardShop.id" icon />
      <span class="muted small card-hint">{{ live.host.hosting ? `${live.host.players.length} player${live.host.players.length === 1 ? '' : 's'} connected` : 'players see it once you host' }}</span>
      <button type="button" class="link-btn small board-down" title="Players no longer see it" @click="clearBoard">Take down</button>
    </h3>
    <BoardShopTable :board="board" />
    <p class="muted small">
      <template v-if="board.buys.length">Buys {{ board.buys.join(', ') }} at {{ board.markup === 1 ? 'the list price' : `the list price ÷ ${board.markup}` }}.</template>
      <template v-else>Doesn't buy from players.</template>
      <template v-if="hidden"> {{ hidden }} GM-only item{{ hidden === 1 ? ' is' : 's are' }} left out.</template>
    </p>
    <details v-if="boardSales.length" open>
      <summary class="small">Sales this session ({{ boardSales.length }})</summary>
      <ul class="board-sales small"><li v-for="(s, i) in boardSales" :key="i"><span class="muted">{{ time(s.at) }}</span> {{ s.note }}</li></ul>
    </details>
  </section>
</template>
