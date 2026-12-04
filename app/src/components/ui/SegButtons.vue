<script setup lang="ts" generic="T">
// A row of joined buttons with one lit (the .seg look): a pick of one among a few (radio buttons for screen readers),
// or with `tabs` a switch between tabs. Every click is sent, on the lit one too; with `toggle` a click on the lit one
// sends `empty` instead (nothing, or "All"). An option's text can be the default slot (a dot before it, a note after it): it gets the option and its place.
export interface SegOption<V> {
  value: V
  label: string
  title?: string
  /** A class of the button's own (a colour). */
  class?: unknown
  disabled?: boolean
  /** A number after the label, muted (how many it holds). */
  count?: number | string
}

const props = defineProps<{
  options: SegOption<T>[]
  modelValue?: T
  /** What it's for, read by screen readers. */
  label?: string
  /** A switch between tabs (role tablist) rather than a pick of one. */
  tabs?: boolean
  toggle?: boolean
  /** What a second click on the lit one picks, with `toggle`. */
  empty?: T
  /** Every button off at once. */
  disabled?: boolean
  /** Buttons apart, wrapping onto more lines (a long list). */
  wrap?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()

const pick = (o: SegOption<T>) => emit('update:modelValue', props.toggle && props.modelValue === o.value ? props.empty as T : o.value)
</script>

<template>
  <div class="seg" :class="{ wrap }" :role="tabs ? 'tablist' : 'radiogroup'" :aria-label="label">
    <button v-for="(o, i) in options" :key="String(o.value)" type="button" :role="tabs ? 'tab' : 'radio'"
            :aria-checked="tabs ? undefined : modelValue === o.value" :aria-selected="tabs ? modelValue === o.value : undefined"
            :class="[o.class, { on: modelValue === o.value }]" :title="o.title" :disabled="disabled || o.disabled" @click="pick(o)">
      <slot :option="o" :i="i" :on="modelValue === o.value">{{ o.label }} <span v-if="o.count != null" class="muted small">{{ o.count }}</span></slot>
    </button>
  </div>
</template>
