<script setup lang="ts">
// The app's "are you sure" dialog (ask.ts): the question, what happens, and two buttons named for what they do. Esc,
// a click beside it or the other button leave things as they are. When going ahead loses something, its button is
// drawn in the danger colour and the focus starts on the other one.
import { computed, nextTick, ref, watch } from 'vue'
import { answer, asking } from '../../app/ask'
import { useDialog } from '../../composables/useDialog'

const q = computed(() => asking.q)
const paras = computed(() => (q.value?.text ?? '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean))
const dlg = ref<HTMLElement>()
const yesBtn = ref<HTMLButtonElement>()
const noBtn = ref<HTMLButtonElement>()
const { requestClose } = useDialog(dlg, () => answer(false))
// after the dialog frame has placed the focus: the safe button for a loss, else the one that goes ahead
watch(() => asking.n, () => { void nextTick(() => setTimeout(() => (q.value?.danger && noBtn.value ? noBtn : yesBtn).value?.focus(), 0)) })
</script>

<template>
  <div v-if="q" class="modal-back ask-back" @mousedown.self="requestClose">
    <div ref="dlg" class="modal ask-modal" role="alertdialog" aria-labelledby="ask-title" aria-describedby="ask-text">
      <h2 id="ask-title" class="ask-title">{{ q.title }}</h2>
      <div id="ask-text" class="ask-text">
        <p v-for="(p, i) in paras" :key="i">{{ p }}</p>
      </div>
      <div class="ask-buttons">
        <button v-if="q.no !== false" ref="noBtn" type="button" @click="answer(false)">{{ q.no ?? 'Cancel' }}</button>
        <button ref="yesBtn" type="button" :class="q.danger ? 'ask-danger' : 'primary'" @click="answer(true)">{{ q.yes }}</button>
      </div>
    </div>
  </div>
</template>
