<script setup lang="ts">
// A feat the character gets in a creator step, set up where it's given: what it asks to choose first (Magic
// Initiate's spell list and spells), then its card. The Feats step shows a fixed Origin feat this way, the Background
// step its Origin feat, and a trait that gives a feat (a Human's Versatile) the feat picked for it. The `default` slot
// goes above it (where it comes from). Every place edits the same choices.
import { get } from '../../data/store'
import FeatCard from '../world/FeatCard.vue'
import WzTraitChoices from './WzTraitChoices.vue'

/** `via`: how it was taken: "origin", or the giving trait's name. */
defineProps<{ feat: string; via: string }>()
</script>

<template>
  <div class="wz-feat-fixed">
    <slot />
    <WzTraitChoices which="feat" :feat="feat" :via="via" />
    <FeatCard v-if="get(feat)" :e="get(feat)!" title />
  </div>
</template>
