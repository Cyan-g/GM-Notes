<script setup lang="ts">
// The app's "are you sure" dialog (ask.ts): the question, what happens, and two buttons named for what they do. Esc,
// a click beside it or the other button leave things as they are. When going ahead loses something, its button is
// drawn in the danger colour and the focus starts on the other one. A question for an amount (askAmount) has a number
// field, and buttons that answer at once: one, as many as fit, all.
import { computed, nextTick, ref, watch } from 'vue'
import { answer, asking } from '../../app/ask'
import ModalFrame from '../ui/ModalFrame.vue'

const q = computed(() => asking.q)
const paras = computed(() => (q.value?.text ?? '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean))
const yesBtn = ref<HTMLButtonElement>()
const noBtn = ref<HTMLButtonElement>()
/** The amount typed (a question with `amount`); what's asked about starts at 1. */
const n = ref<number | ''>(1)
const amountField = ref<HTMLInputElement>()
const valid = computed(() => !q.value?.amount || (Number.isInteger(n.value) && Number(n.value) >= 1 && Number(n.value) <= q.value.amount.max))
function go() { if (valid.value) answer(q.value?.amount ? Number(n.value) : true) }
/** The amounts on buttons: one, what there's room for (when it isn't one or all), all. */
const quick = computed(() => {
  const a = q.value?.amount
  if (!a) return []
  const fits = a.fits != null && a.fits > 1 && a.fits < a.max ? [{ n: a.fits, text: `What fits (${a.fits})` }] : []
  return [{ n: 1, text: '1' }, ...fits, { n: a.max, text: `All ${a.max}` }]
})
/** A finger: the number field isn't focused, so the keyboard doesn't cover the question. */
const coarse = window.matchMedia?.('(pointer: coarse)').matches
// after the dialog frame has placed the focus: the safe button for a loss, else the one that goes ahead
watch(() => asking.n, () => {
  n.value = 1
  void nextTick(() => setTimeout(() => {
    if (q.value?.amount && !coarse) amountField.value?.select()
    else (q.value?.danger && noBtn.value ? noBtn : yesBtn).value?.focus()
  }, 0))
})
</script>

<template>
  <ModalFrame v-if="q" no-head role="alertdialog" back-class="ask-back" class="ask-modal" aria-labelledby="ask-title" aria-describedby="ask-text" @close="answer(false)">
    <h2 id="ask-title" class="ask-title">{{ q.title }}</h2>
    <div id="ask-text" class="ask-text">
      <p v-for="(p, i) in paras" :key="i">{{ p }}</p>
    </div>
    <div v-if="q.amount" class="ask-amount">
      <input ref="amountField" v-model.number="n" type="number" min="1" :max="q.amount.max" step="1" aria-label="How many" @keydown.enter.prevent="go" />
      <button v-for="x in quick" :key="x.text" type="button" class="chip-toggle" @click="answer(x.n)">{{ x.text }}</button>
    </div>
    <div class="ask-buttons">
      <button v-if="q.no !== false" ref="noBtn" type="button" @click="answer(false)">{{ q.no ?? 'Cancel' }}</button>
      <button ref="yesBtn" type="button" :class="q.danger ? 'ask-danger' : 'primary'" :disabled="!valid" @click="go">{{ q.yes }}</button>
    </div>
  </ModalFrame>
</template>
