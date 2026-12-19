<script setup lang="ts">
// One part of a form added on demand (see useParts): its label, the input (the default slot) and a × that removes
// it. A GM-only part (a secret) gets the badge and the secret's look; a fixed one keeps the layout without the ×.
// Given `labelFor`, the label and the input are two cells of the form grid around it, as its other rows are.
import GmOnlyBadge from '../ui/GmOnlyBadge.vue'
import { ref } from 'vue'
import { useFocusWhenAdded } from '../../composables/useParts'

const props = defineProps<{ label: string; dmOnly?: boolean; labelTitle?: string; labelFor?: string; fixed?: boolean }>()
const emit = defineEmits<{ remove: [] }>()
const row = ref<HTMLElement>()
// just added with its "+ X" button: the cursor goes into its field
useFocusWhenAdded(() => (props.labelFor ? document.getElementById(props.labelFor)?.closest('.npc-look') ?? document.getElementById(props.labelFor) : row.value))
</script>

<template>
  <template v-if="labelFor">
    <label :for="labelFor">{{ label }}</label>
    <div class="npc-look"><slot />
      <button type="button" class="x" :title="`Remove ${label.toLowerCase()}`" @click="emit('remove')"><Ico n="close" /></button></div>
  </template>
  <div v-else ref="row" class="npc-part" :class="{ 'npc-secret': dmOnly }">
    <span class="sf-label" :title="labelTitle">{{ label }}<GmOnlyBadge v-if="dmOnly" /></span>
    <slot />
    <span v-if="fixed" />
    <button v-else type="button" class="x" :title="`Remove ${label.toLowerCase()}`" @click="emit('remove')"><Ico n="close" /></button>
  </div>
</template>
