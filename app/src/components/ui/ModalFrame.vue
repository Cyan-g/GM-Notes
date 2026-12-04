<script setup lang="ts">
// The frame every dialog is drawn in: the dimmed page behind it, the box, and its head (the title, the dialog's own
// buttons, ×). It behaves the same everywhere (composables/useDialog): focus in and back, Tab kept inside, Esc for the
// topmost; Esc, × and a click beside it ask first while it holds picks or typing that closing would lose (`dirty`).
// The box takes the classes and attributes given to the frame (its size, aria-label); `qs` draws it in the quick
// switcher's frame (New, Export, Import, Copy, Share), `form` makes it a form that sends `submit`.
import { h, ref, type FunctionalComponent } from 'vue'
import { useDialog } from '../../composables/useDialog'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{
  title?: string
  role?: 'dialog' | 'alertdialog'
  /** Drawn at the end of the page (body), out of whatever it was opened from. */
  teleport?: boolean
  /** The quick switcher's frame (.qs-backdrop, .qs) instead of .modal-back and .modal. */
  qs?: boolean
  /** The box is a form: Enter in a field sends `submit`. */
  form?: boolean
  /** No head: the dialog draws its own top (the "are you sure" question). */
  noHead?: boolean
  /** Not a dialog right now: only what's inside, in the page (the Spellbook's known spells for a check caster). */
  inline?: boolean
  /** More classes for the dimmed page behind it. */
  backClass?: unknown
  /** The class of the footer (the `foot` slot). */
  footClass?: string
  /** A class for a block holding the head and the `top` slot, kept at the top while the rest scrolls. */
  topClass?: string
  /** Picks or typing that closing would lose: closing asks first. */
  dirty?: () => boolean
  /** The question asked then. */
  ask?: string
  /** Esc handled inside first (a name being typed is cancelled); true when it was. */
  escape?: () => boolean
}>(), { role: 'dialog', footClass: 'lu-foot' })
const emit = defineEmits<{ close: []; submit: []; /** dragover, dragleave and drop on the dimmed page itself */ drag: [ev: DragEvent] }>()

const box = ref<HTMLElement>()
const { requestClose } = useDialog(box, () => emit('close'), {
  dirty: () => props.dirty?.() ?? false,
  get ask() { return props.ask },
  onEscape: () => props.escape?.() ?? false,
})
defineExpose({ requestClose })
function onSubmit(ev: Event) { if (!props.form) return; ev.preventDefault(); emit('submit') }
/** The head as it is, or in a block with what's under it (`topClass`). */
const Top: FunctionalComponent<{ cls?: string }> = (p, { slots }) => (p.cls ? h('div', { class: p.cls }, slots.default?.()) : slots.default?.())
</script>

<template>
  <slot v-if="inline" />
  <Teleport v-else to="body" :disabled="!teleport">
    <div :class="[qs ? 'qs-backdrop' : 'modal-back', backClass]" @mousedown.self="requestClose" @dragover.self="emit('drag', $event)" @dragleave.self="emit('drag', $event)" @drop.self="emit('drag', $event)">
      <component :is="form ? 'form' : 'div'" ref="box" :class="qs ? 'qs' : 'modal'" :role="role" v-bind="$attrs" @submit="onSubmit">
        <Top :cls="topClass">
          <header v-if="!noHead" class="modal-head">
            <h2><slot name="title">{{ title }}</slot></h2>
            <span class="spacer" />
            <slot name="actions" />
            <button type="button" class="x" title="Close (Esc)" @click="requestClose"><Ico n="close" /></button>
          </header>
          <slot name="top" />
        </Top>
        <slot />
        <footer v-if="$slots.foot" :class="footClass"><slot name="foot" /></footer>
      </component>
    </div>
  </Teleport>
</template>
