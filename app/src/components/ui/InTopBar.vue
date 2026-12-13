<script setup lang="ts">
// A page's heading (its h1), or its main buttons (`tools`: New…, Edit, Done). On a short screen (a phone held sideways)
// they move up into the top bar (TopBar.vue: #bar-title after the world's name, #bar-tools before Search) instead of
// taking a row of the page; elsewhere they stay where they are. `barOnly`: in the bar only, left out on a larger screen
// (the heading of a page whose name is a field). In the bar, a button's `.bar-label` is left out (its icon and tip stay).
import { short } from '../../app/shell'
defineProps<{ tools?: boolean; barOnly?: boolean }>()
</script>

<template>
  <!-- (made anew when the screen changes shape: the bar is drawn anew then, and these go into the new one) -->
  <Teleport v-if="short || !barOnly" :key="String(short)" defer :to="tools ? '#bar-tools' : '#bar-title'" :disabled="!short"><slot /></Teleport>
</template>
