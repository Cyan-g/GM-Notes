// A page's header (its title, buttons and the rule under it, with its tabs where it has some) stays in view under the
// menu bar while the page scrolls, as a character's header does: v-stick on the block, or v-stick="false" to leave
// it in place. Its height goes to --stick-h on the page, so what else sticks (the tracker's stat panel, an entry's
// outline) sits below it instead of under it.
import type { Directive } from 'vue'

const observers = new WeakMap<HTMLElement, ResizeObserver>()
let current: HTMLElement | null = null
const root = () => document.documentElement.style

function on(el: HTMLElement) {
  if (observers.has(el)) return
  el.classList.add('page-stick')
  const ro = new ResizeObserver(() => {
    // a narrow window: the block isn't sticky there (styles/app/layout.css), so nothing has to clear it
    const sticky = getComputedStyle(el).position === 'sticky'
    current = el
    root().setProperty('--stick-h', sticky ? `${Math.ceil(el.getBoundingClientRect().height)}px` : '0px')
  })
  ro.observe(el)
  observers.set(el, ro)
}
function off(el: HTMLElement) {
  observers.get(el)?.disconnect()
  observers.delete(el)
  el.classList.remove('page-stick')
  if (current === el) { current = null; root().removeProperty('--stick-h') }
}
const want = (v: unknown) => v !== false

export const vStick: Directive<HTMLElement, boolean | undefined> = {
  mounted(el, b) { if (want(b.value)) on(el) },
  updated(el, b) { if (want(b.value)) on(el); else off(el) },
  beforeUnmount: off,
}
