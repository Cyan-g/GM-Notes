<script setup lang="ts">
// "Sell · 5 gp" for a line of a character's things while a shop buys (the board): off, with the reason on hover, when
// the shop won't take it; "Selling…" while the GM's app answers.
import { formatMoney } from '../../rules/rules'

defineProps<{ offer: { price?: number; why?: string }; busy?: boolean }>()
const emit = defineEmits<{ sell: [] }>()
</script>

<template>
  <button type="button" class="chip-btn board-sell" :class="{ 'is-busy': busy }" :disabled="busy || offer.price == null"
          :title="offer.why ?? `Sell one to the shop for ${formatMoney(offer.price)}`" @click.stop="emit('sell')">
    {{ busy ? 'Selling…' : offer.price != null ? `Sell · ${formatMoney(offer.price)}` : 'Sell' }}
  </button>
</template>
