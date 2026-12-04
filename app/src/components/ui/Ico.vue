<script setup lang="ts">
// An action icon (icons/actions.ts) at the size of the text beside it; registered for every template in main.ts.
import { ACTION_ICONS, type ActionIcon } from '../../icons/actions'
defineProps<{ n: ActionIcon }>()
</script>

<template>
  <svg class="ai" :class="`ai-${n}`" viewBox="0 0 24 24" aria-hidden="true" focusable="false" v-html="ACTION_ICONS[n]" />
</template>
