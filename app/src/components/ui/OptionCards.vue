<script setup lang="ts" generic="T">
// A pick of one among a few, as cards: each with its title (and a muted tag after it) and a line saying what it means
// (Start with, You are, a rule's options, a starting kit, the computer to join). A radio group for screen readers: Tab
// reaches the picked card, the arrow keys move between cards, Space, Enter or a click picks one (so a card that does
// something when picked, as "From a file…", never fires while moving past it). The default slot adds more to a card
// (no buttons or links inside: the card is one). Styles: styles/app/optioncards.css.
import { computed, ref } from 'vue'

export interface CardOption<V> {
  value: V
  title: string
  /** Muted, after the title ("the default", "standard"). */
  tag?: string
  /** What it means, in a line or two under the title. */
  text?: string
  disabled?: boolean
}

const props = defineProps<{
  options: CardOption<T>[]
  modelValue?: T
  /** What the pick is for, read by screen readers. */
  label?: string
  /** Every card off at once. */
  disabled?: boolean
  /** Cards across (a list of choices: 1); left out, as many as fit at 14rem, never three and a lone fourth. */
  cols?: number
}>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()

const on = (o: CardOption<T>) => props.modelValue === o.value
/** The card Tab stops at: the picked one, else the first. */
const stop = computed(() => Math.max(0, props.options.findIndex(on)))
const el = ref<HTMLElement | null>(null)
function keys(ev: KeyboardEvent) {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key]
  if (!step && ev.key !== 'Home' && ev.key !== 'End') return
  const cards = [...(el.value?.querySelectorAll<HTMLButtonElement>(':scope > .option-card:not(:disabled)') ?? [])]
  if (!cards.length) return
  ev.preventDefault()
  const at = cards.indexOf(document.activeElement as HTMLButtonElement)
  const to = ev.key === 'Home' ? 0 : ev.key === 'End' ? cards.length - 1 : (at + step! + cards.length) % cards.length
  cards[to].focus()
}
</script>

<template>
  <div ref="el" class="option-cards" role="radiogroup" :aria-label="label" :style="cols ? { '--oc-cols': cols } : undefined" :class="{ fixed: !!cols }" @keydown="keys">
    <button v-for="(o, i) in options" :key="i" type="button" role="radio" class="option-card" :class="{ on: on(o) }" :aria-checked="on(o)"
            :tabindex="i === stop ? 0 : -1" :disabled="disabled || o.disabled" @click="emit('update:modelValue', o.value)">
      <span class="oc-title"><b>{{ o.title }}</b><span v-if="o.tag" class="muted small"> · {{ o.tag }}</span></span>
      <span v-if="o.text" class="oc-text muted small">{{ o.text }}</span>
      <slot :option="o" :on="on(o)" :i="i" />
    </button>
  </div>
</template>
