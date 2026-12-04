<script setup lang="ts">
// The choices a character still has to make (an invocation, Expertise, a weapon mastery), in a small window on the
// sheet: the "N to pick" links open it, so the player stays on the sheet.
import { ref } from 'vue'
import { useDialog } from '../../composables/useDialog'
import type { CharacterSheet, Entry } from '../../model/types'
import FeatureChoices from './FeatureChoices.vue'

defineProps<{ pc: Entry; s: CharacterSheet }>()
const emit = defineEmits<{ close: [] }>()
// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { emit('close') })
</script>

<template>
  <Teleport to="body">
    <div class="modal-back" @mousedown.self="requestClose">
      <div ref="dlg" class="modal choices-modal" role="dialog" aria-label="Choices to make">
        <header class="modal-head">
          <h2>Choices to make</h2>
          <span class="spacer" />
          <button class="x" title="Close (Esc)" @click="emit('close')"><Ico n="close" /></button>
        </header>
        <FeatureChoices :pc="pc" :s="s" />
        <footer class="lu-foot"><span class="spacer" /><button class="primary" @click="emit('close')">Done</button></footer>
      </div>
    </div>
  </Teleport>
</template>
