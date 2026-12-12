<script setup lang="ts">
// One tooltip for the whole app: any element with data-tip shows its text right away on hover (or keyboard focus),
// placed against the window so scrolling tables and cards can't cut it off. It's a manual popover, in the top layer,
// so it shows over an open dropdown's list too: an <option> with data-tip gets its tip beside the list.
import { nextTick, onMounted, onUnmounted, ref } from 'vue'

const text = ref('')
const pos = ref({ left: 0, top: 0 })
const box = ref<HTMLElement | null>(null)
let current: HTMLElement | null = null

async function show(el: HTMLElement, text_ = el.dataset.tip) {
  const t = text_
  if (!t) return
  current = el
  text.value = t
  const r = el.getBoundingClientRect()
  const width = Math.min(352, window.innerWidth - 16)
  const beside = el.tagName === 'OPTION'
  pos.value = beside ? { left: r.right + 8, top: r.top } : { left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: r.bottom + 6 }
  await nextTick()
  const b = box.value
  if (!b || current !== el) return
  // shown again each time, so it's above whatever opened since (a dropdown's list)
  try { if (b.matches(':popover-open')) b.hidePopover(); b.showPopover() } catch { /* not in the page any more */ }
  const w = b.offsetWidth, h = b.offsetHeight
  if (beside) {
    // the list's other side when there's no room on the right; never under the window's bottom
    const left = r.right + 8 + w > window.innerWidth - 8 ? Math.max(8, r.left - w - 8) : r.right + 8
    pos.value = { left, top: Math.max(8, Math.min(r.top, window.innerHeight - h - 8)) }
  } else if (pos.value.top + h > window.innerHeight - 8) pos.value = { ...pos.value, top: Math.max(8, r.top - h - 6) }
}
function hide() {
  if (current?.getAttribute('aria-describedby') === 'tip-layer') current.removeAttribute('aria-describedby')
  current = null; text.value = ''
  try { if (box.value?.matches(':popover-open')) box.value.hidePopover() } catch { /* gone */ }
}
function over(ev: Event) {
  // a touchscreen: focus follows a tap and would put a tip under the keyboard; a long press shows them (below)
  if (ev.type === 'focusin' && matchMedia('(pointer: coarse)').matches) return
  const el = (ev.target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null
  if (el && el !== current) { void show(el); if (!el.hasAttribute('aria-describedby')) el.setAttribute('aria-describedby', 'tip-layer') }
  else if (!el && current) hide()
}
// On a touchscreen a long press on anything with a tip (data-tip) or a title shows its text, which a mouse gets by
// hovering; it goes away after a few seconds, or at the next touch. The tap that ends the press doesn't also press.
let press: number | undefined, gone: number | undefined, pressed = false, from = { x: 0, y: 0 }
function touchStart(ev: TouchEvent) {
  clearTimeout(press); clearTimeout(gone)
  from = { x: ev.touches[0].clientX, y: ev.touches[0].clientY }
  if (current && !(ev.target as Element).closest?.('#tip-layer')) hide()
  const el = (ev.target as Element | null)?.closest?.('[data-tip], [title]') as HTMLElement | null
  const t = el && (el.dataset.tip || el.getAttribute('title'))
  // what drags has its press (touchDrag.ts); fields take the keyboard
  if (!el || !t || el.matches('[draggable="true"]') || el.closest('input, textarea, select')) return
  press = window.setTimeout(() => { pressed = true; window.setTimeout(() => { pressed = false }, 1500); void show(el, t); navigator.vibrate?.(10); gone = window.setTimeout(hide, 4500) }, 450)
}
const touchEnd = () => clearTimeout(press)
// a fingertip always wobbles a little: only a real move (a scroll) cancels the press
const touchMove = (ev: TouchEvent) => { if (Math.hypot(ev.touches[0].clientX - from.x, ev.touches[0].clientY - from.y) > 10) clearTimeout(press) }
// no click may follow a long press: then the next real tap must not be taken for it
const touchLift = () => { clearTimeout(press); if (pressed) window.setTimeout(() => { pressed = false }, 500) }
const swallow = (ev: Event) => { if (pressed) { pressed = false; ev.preventDefault(); ev.stopPropagation() } }
const noMenu = (ev: Event) => { if (press != null || pressed) ev.preventDefault() }
onMounted(() => {
  document.addEventListener('touchstart', touchStart, { passive: true })
  document.addEventListener('touchmove', touchMove, { passive: true })
  document.addEventListener('touchend', touchLift)
  document.addEventListener('touchcancel', touchLift)
  document.addEventListener('click', swallow, true)
  document.addEventListener('contextmenu', noMenu)
  document.addEventListener('mouseover', over)
  document.addEventListener('focusin', over)
  document.addEventListener('change', hide, true)
  window.addEventListener('scroll', hide, true)
})
onUnmounted(() => {
  document.removeEventListener('touchstart', touchStart)
  document.removeEventListener('touchmove', touchMove)
  document.removeEventListener('touchend', touchLift)
  document.removeEventListener('touchcancel', touchEnd)
  document.removeEventListener('click', swallow, true)
  document.removeEventListener('contextmenu', noMenu)
  document.removeEventListener('mouseover', over)
  document.removeEventListener('focusin', over)
  document.removeEventListener('change', hide, true)
  window.removeEventListener('scroll', hide, true)
})
</script>

<template>
  <div id="tip-layer" ref="box" popover="manual" class="tip-layer" role="tooltip" :style="{ left: pos.left + 'px', top: pos.top + 'px' }">{{ text }}</div>
</template>
