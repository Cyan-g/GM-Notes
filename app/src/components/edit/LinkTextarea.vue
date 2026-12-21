<script setup lang="ts">
// A textarea that shows links as they'll read while writing: [[entry]] links in the link colour (grey and dashed when
// they point to nothing), web links, and :::secret blocks tinted. The marks are drawn on a copy of the text behind it
// (textHighlight.ts); the textarea's own letters are see-through, so typing, undo, spell check and the caret stay the
// browser's. With the caret in a link, a small line in its corner says where it goes.
//   grow: as tall as its text (like v-grow)
// Tab and Shift+Tab indent the caret's lines; a right click (not on the phone) opens the writing menu (writeMenu.ts),
// with corrections on top for a misspelled word:
//   tables: a table can go in (the box around edits tables as grids); more: rows the box adds at the menu's end.
// Everything else (value, rows, placeholder, listeners, class) goes to the textarea; `el` is it, for the caller.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { TYPES } from '../../model/schema'
import { highlightHtml, linkAt } from '../../text/textHighlight'
import { grow as growTo } from '../../directives/grow'
import { android } from '../../app/shell'
import type { MenuNode } from '../../app/menu'
import { onTabKey, openWriteMenu } from './writeMenu'
import { linkHold } from '../../data/edit'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ value: string; grow?: boolean; tables?: boolean; more?: () => MenuNode[] }>()
const el = ref<HTMLTextAreaElement>()
const back = ref<HTMLDivElement>()
defineExpose({ el })

/** What's in the box now: the value, or what's typed since (a box that saves on change gets its value back only then,
 *  and the copy behind must show the letters as they're typed). */
const text = ref(props.value ?? '')
/** A text changed from outside while it's being written (saving turns a [[Name]] link into [[id|Name]]): only the
 *  letters that differ are replaced, so the caret stays where it was instead of jumping to the end. */
function keepCaret(next: string) {
  const t = el.value, was = t?.value ?? ''
  if (!t || document.activeElement !== t || was === next) return
  let a = 0, z = 0
  while (a < was.length && a < next.length && was[a] === next[a]) a++
  while (z < was.length - a && z < next.length - a && was[was.length - 1 - z] === next[next.length - 1 - z]) z++
  t.setRangeText(next.slice(a, next.length - z), a, was.length - z, 'preserve')
}
watch(() => props.value, v => { keepCaret(v ?? ''); text.value = v ?? ''; if (props.grow) nextTick(() => { if (el.value) growTo(el.value) }) }) // (another text in the same box: a list moved)
const html = computed(() => highlightHtml(text.value))
const COPY = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'tabSize', 'textIndent', 'textTransform',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'] as const
/** The copy behind exactly over the textarea's inside (its scrollbar left out), scrolled as it is. */
function sync() {
  const t = el.value, b = back.value
  if (!t || !b) return
  const cs = getComputedStyle(t)
  for (const k of COPY) b.style[k] = cs[k]
  b.style.top = `${t.offsetTop + t.clientTop}px`
  b.style.left = `${t.offsetLeft + t.clientLeft}px`
  b.style.width = `${t.clientWidth}px`
  b.style.height = `${t.clientHeight}px`
  b.scrollTop = t.scrollTop
  b.scrollLeft = t.scrollLeft
}
let ro: ResizeObserver | undefined
onMounted(() => {
  if (el.value) { ro = new ResizeObserver(sync); ro.observe(el.value) }
  if (props.grow && el.value) requestAnimationFrame(() => { if (el.value) { growTo(el.value); sync() } }) // (gone if the page closed first)
  nextTick(sync)
})
onBeforeUnmount(() => ro?.disconnect())
watch(text, () => nextTick(sync))

// ---- where the link at the caret goes ----
const caret = ref(-1)
const track = () => { caret.value = el.value?.selectionStart ?? -1; sync() }
const at = computed(() => linkAt(text.value, caret.value))
const hint = computed(() => {
  const l = at.value
  if (!l) return ''
  if (!l.entry) return `→ ${l.url}`
  return l.e ? `→ ${l.e.name} · ${TYPES[l.e.type]?.label ?? l.e.type}` : `No entry “${l.inner.split('|')[0].trim()}”`
})
// ---- Tab indents, the right-click menu ----
const tabState = { leave: false }
const onKey = (ev: KeyboardEvent) => el.value && onTabKey(el.value, ev, tabState)
function onMenu(ev: MouseEvent) {
  if (android || !el.value || el.value.readOnly || el.value.disabled) return
  openWriteMenu(ev, el.value, { tables: props.tables, more: props.more })
}
/** Leaving the box: a link left as typed while the caret was in it (data/edit.ts linkHold) is saved once more, now
 * that it's finished, so it points at its entry's id. */
function onBlur() {
  caret.value = -1
  const t = el.value
  if (!t || linkHold.box !== t) return
  linkHold.box = null
  if (document.activeElement === t) return
  t.dispatchEvent(new Event('input', { bubbles: true }))
  t.dispatchEvent(new Event('change', { bubbles: true }))
}
function onInput(ev: Event) {
  text.value = (ev.target as HTMLTextAreaElement).value
  if (props.grow) growTo(ev.target as HTMLTextAreaElement)
  track()
}
</script>

<template>
  <div class="lt-wrap">
    <div ref="back" class="lt-back" aria-hidden="true" v-html="html" />
    <textarea ref="el" v-bind="$attrs" class="lt-ta" :value="text" @scroll="sync" @input="onInput" @keyup="track" @click="track" @select="track" @focus="track" @blur="onBlur"
      @keydown="onKey" @contextmenu="onMenu" />
    <span v-if="hint" class="lt-hint" :class="{ missing: at?.entry && !at.e }">{{ hint }}</span>
  </div>
</template>
