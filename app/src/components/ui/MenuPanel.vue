<script setup lang="ts">
// One dropdown panel. A row with children opens another panel beside it (hover, or the › button on touch).
// Panels are position: fixed so a scrolling parent never clips its submenus; an `inline` one is part of the page (the
// settings in a phone's ⋯ panel).
import AppIcon from './AppIcon.vue'
import TypeIcon from './TypeIcon.vue'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import type { MenuNode } from '../../app/menu'
import { short } from '../../app/shell'

const props = defineProps<{ items: MenuNode[]; anchor?: DOMRect; level: number; inline?: boolean }>()
const emit = defineEmits<{ close: []; back: []; enter: [] }>()

const el = ref<HTMLElement | null>(null)
const pos = ref({ left: 0, top: 0 })
const openIndex = ref<number | null>(null)
const childAnchor = ref<DOMRect | null>(null)
// narrow: a phone's width, or a short screen (a menu beside its parent would run off the bottom)
const isNarrow = () => window.innerWidth < 640 || short.value
const narrow = ref(isNarrow())
let timer: number | undefined

const children = computed(() => (openIndex.value != null ? props.items[openIndex.value].children?.() ?? [] : []))

/** The camera's cutout on a phone held sideways (styles/app/touch.css): a panel stays clear of it. */
const cut = (side: 'l' | 'r') => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--cut-${side}`)) || 0
function place() {
  const a = props.anchor
  const p = el.value
  if (!a || !p || props.inline) return
  const w = p.offsetWidth, h = p.offsetHeight
  // narrow: a compact panel under its button (its right edge with the button's, as the ⋯ panel) that scrolls when it's
  // long, a submenu in its parent's place, a context menu at the finger (moved up when it would run off the bottom);
  // never past the screen's edges
  if (narrow.value) {
    const point = props.level === 0 && !a.width
    const left = props.level === 0 && !point ? a.right - w : a.left
    const top = props.level > 0 ? a.top : point ? Math.max(8, Math.min(a.bottom, innerHeight - h - 8)) : a.bottom
    pos.value = { left: Math.max(8 + cut('l'), Math.min(left, innerWidth - w - 8 - cut('r'))), top }
    return
  }
  let left = props.level === 0 ? a.left : a.right - 2
  let top = props.level === 0 ? a.bottom + 2 : a.top - 5
  // too wide to the right: a button's menu ends with its button, a menu at a point with the window
  if (left + w > innerWidth - 8) left = props.level === 0 ? (a.width ? a.right - w : innerWidth - w - 8) : a.left - w + 2
  left = Math.max(8, left)
  top = Math.max(8, Math.min(top, innerHeight - h - 8))
  pos.value = { left, top }
}
onMounted(() => nextTick(place))
const onResize = () => { narrow.value = isNarrow(); place() }
window.addEventListener('resize', onResize)
onUnmounted(() => { window.removeEventListener('resize', onResize); clearTimeout(timer) })

/** The pointer reached this panel: keep it (and its parent's open row) open. */
function hold() { clearTimeout(timer); emit('enter') }
function openAt(i: number, row: HTMLElement) {
  clearTimeout(timer)
  if (openIndex.value === i) return
  openIndex.value = null
  childAnchor.value = narrow.value ? el.value!.getBoundingClientRect() : row.getBoundingClientRect()
  nextTick(() => { openIndex.value = i })
}
function hover(i: number, ev: MouseEvent) {
  if (narrow.value) return
  const row = ev.currentTarget as HTMLElement
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    if (props.items[i].children) openAt(i, row)
    else openIndex.value = null
  }, openIndex.value == null ? 60 : 180)
}
function toggle(i: number, ev: Event) {
  const row = (ev.currentTarget as HTMLElement).closest('.menu-row') as HTMLElement
  if (openIndex.value === i) openIndex.value = null
  else openAt(i, row)
}
/** This panel's rows (not a submenu's), but greyed ones. */
const rows = () => [...(el.value?.querySelectorAll<HTMLElement>(':scope > .menu-row:not(:disabled)') ?? [])]
/** Keys inside a menu: ↑ ↓ Home End move, → opens a submenu and goes in, ← goes back out of one. */
function keys(ev: KeyboardEvent) {
  const list = rows(), at = list.indexOf(document.activeElement as HTMLElement)
  if (at < 0 && !['ArrowDown', 'ArrowUp'].includes(ev.key)) return
  let to: number | undefined
  if (ev.key === 'ArrowDown') to = at < 0 ? 0 : (at + 1) % list.length
  else if (ev.key === 'ArrowUp') to = at < 0 ? list.length - 1 : (at - 1 + list.length) % list.length
  else if (ev.key === 'Home') to = 0
  else if (ev.key === 'End') to = list.length - 1
  else if (ev.key === 'ArrowRight') {
    const row = list[at], i = Number(row.dataset.i)
    if (Number.isNaN(i) || !props.items[i]?.children) return
    ev.preventDefault(); ev.stopPropagation()
    openAt(i, row)
    nextTick(() => nextTick(() => (el.value?.querySelector(':scope > .menu-panel > .menu-row') as HTMLElement | null)?.focus()))
    return
  } else if (ev.key === 'ArrowLeft' && props.level > 0) { ev.preventDefault(); ev.stopPropagation(); emit('back'); return }
  else return
  ev.preventDefault(); ev.stopPropagation()
  list[to]?.focus()
}
/** A submenu closed by ←: focus comes back to the row it opened from. */
function back() {
  const i = openIndex.value
  openIndex.value = null
  nextTick(() => rows().find(r => r.dataset.i === String(i))?.focus())
}
function pick(n: MenuNode, i: number, ev: Event) {
  if (n.action) { ev.preventDefault(); n.action(); emit('close') }
  else if (n.href) emit('close')
  else if (n.children) { ev.preventDefault(); toggle(i, ev) }
}
</script>

<template>
  <div ref="el" class="menu-panel" :class="{ narrow, inline, covered: narrow && openIndex != null }" role="menu"
       :style="inline ? undefined : { left: pos.left + 'px', top: pos.top + 'px', maxHeight: narrow ? `calc(100vh - ${pos.top + 8}px)` : 'calc(100vh - 16px)' }"
       @mouseenter="hold" @keydown="keys">
    <button v-if="narrow && level > 0" class="menu-row back" @click="emit('back')">‹ Back</button>
    <template v-for="(n, i) in items" :key="i">
      <hr v-if="n.separator" />
      <p v-else-if="n.caption" class="menu-caption">{{ n.label }}</p>
      <component :is="n.href ? 'a' : 'button'" v-else class="menu-row" :role="n.checked != null ? 'menuitemcheckbox' : 'menuitem'" :title="n.note"
                 :href="n.href" :data-i="i" :class="[n.tone, { open: openIndex === i, sub: !!n.children }]" :disabled="n.disabled"
                 :aria-checked="n.checked" :aria-haspopup="n.children ? 'menu' : undefined" :aria-expanded="n.children ? openIndex === i : undefined"
                 @mouseenter="hover(i, $event)" @click="pick(n, i, $event)">
        <span v-if="n.uiIcon" class="icon"><AppIcon :ui="n.uiIcon" /></span>
        <span v-else-if="n.actionIcon" class="icon"><Ico :n="n.actionIcon" /></span>
        <span v-else-if="n.typeIcon" class="icon"><TypeIcon :type="n.typeIcon" /></span>
        <span v-else-if="n.icon" class="icon">{{ n.icon }}</span>
        <span class="menu-label">{{ n.label }}</span>
        <span v-if="n.hint" class="menu-hint">{{ n.hint }}</span>
        <span v-if="n.checked != null" class="menu-switch" :class="{ on: n.checked }" aria-hidden="true" />
        <span v-if="n.children" class="menu-arrow" title="Open submenu" @click.stop.prevent="toggle(i, $event)">›</span>
      </component>
    </template>
    <MenuPanel v-if="openIndex != null && childAnchor" :key="openIndex" :items="children" :anchor="childAnchor" :level="level + 1"
               @close="emit('close')" @back="back" @enter="hold" />
  </div>
</template>
