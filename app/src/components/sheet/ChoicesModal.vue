<script setup lang="ts">
// The choices a character still has to make (an invocation, Expertise, a weapon mastery), in a small window on the
// sheet: the "N to pick" links open it, so the player stays on the sheet.
import ModalFrame from '../ui/ModalFrame.vue'
import type { CharacterSheet, Entry } from '../../model/types'
import FeatureChoices from './FeatureChoices.vue'

defineProps<{ pc: Entry; s: CharacterSheet }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <ModalFrame teleport class="choices-modal" aria-label="Choices to make" title="Choices to make" @close="emit('close')">
    <FeatureChoices :pc="pc" :s="s" />
    <template #foot><span class="spacer" /><button class="primary" @click="emit('close')">Done</button></template>
  </ModalFrame>
</template>
