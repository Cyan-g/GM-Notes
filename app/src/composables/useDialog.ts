// What every dialog does the same way: focus moves into it when it opens (its first field, else its first button
// other than ×, else the dialog itself) and comes back to what had it when it closes; Tab stays inside it; Esc closes
// it from anywhere, the topmost first; it's marked aria-modal. A click beside it (`requestClose`, on the backdrop) and
// Esc ask first while it holds picks or typing that closing would lose (`dirty`).
import { ask } from '../app/ask'
import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'

const FOCUSABLE = 'input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
/** The dialogs open now, the topmost last: only it answers Esc and keeps Tab. */
const stack: symbol[] = []
/** Whether a dialog is open: what would change the page under it (tabs, back) waits until it's closed. */
export const dialogOpen = () => stack.length > 0

export interface DialogOptions {
  /** Picks or typing that closing would lose: a click beside it or Esc asks first. */
  dirty?: () => boolean
  /** The question asked then. */
  ask?: string
  /** Esc handled inside first (a name being typed is cancelled before the dialog closes); true when it was. */
  onEscape?: () => boolean
}

export function useDialog(el: Ref<HTMLElement | null | undefined>, close: () => void, o: DialogOptions = {}) {
  const me = Symbol('dialog')
  let opener: HTMLElement | null = null
  /** Close, asking first while something would be lost. */
  const requestClose = async () => {
    if (o.dirty?.() && !(await ask(o.ask ? { title: o.ask, yes: 'Close it', no: 'Keep it open', danger: true } : { title: 'Close it?', text: 'What was picked or typed here is lost.', yes: 'Close it', no: 'Keep it open', danger: true }))) return
    close()
  }
  // what Tab reaches: shown, and not taken out of the order (a sample field, tabindex -1)
  const focusables = (node: HTMLElement) => [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => (x.offsetParent !== null || x === document.activeElement) && x.tabIndex >= 0)
  function onKey(ev: KeyboardEvent) {
    const node = el.value
    if (!node || stack.at(-1) !== me) return
    if (ev.key === 'Escape') {
      ev.preventDefault(); ev.stopPropagation()
      if (!o.onEscape?.()) requestClose()
      return
    }
    if (ev.key !== 'Tab') return
    const list = focusables(node)
    if (!list.length) { ev.preventDefault(); node.focus(); return }
    const first = list[0], last = list[list.length - 1], at = document.activeElement as HTMLElement | null
    if (!at || !node.contains(at)) { ev.preventDefault(); (ev.shiftKey ? last : first).focus() }
    else if (ev.shiftKey && at === first) { ev.preventDefault(); last.focus() }
    else if (!ev.shiftKey && at === last) { ev.preventDefault(); first.focus() }
  }
  function open(node: HTMLElement) {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    stack.push(me)
    window.addEventListener('keydown', onKey, true)
    node.setAttribute('aria-modal', 'true')
    if (!node.getAttribute('role')) node.setAttribute('role', 'dialog')
    if (!node.hasAttribute('tabindex')) node.tabIndex = -1
    void nextTick(() => {
      if (node.contains(document.activeElement)) return
      // a touchscreen: focusing a field would raise the keyboard over the dialog; the dialog itself takes focus
      if (matchMedia('(pointer: coarse)').matches) { node.focus({ preventScroll: true }); return }
      const list = focusables(node)
      const field = list.find(x => /^(INPUT|SELECT|TEXTAREA)$/.test(x.tagName)) ?? list.find(x => !x.classList.contains('x')) ?? node
      field.focus({ preventScroll: true })
    })
  }
  function shut() {
    const i = stack.indexOf(me)
    if (i >= 0) stack.splice(i, 1)
    window.removeEventListener('keydown', onKey, true)
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true })
    opener = null
  }
  watch(el, (now, was) => { if (now && !was) open(now); else if (!now && was) shut() }, { immediate: true, flush: 'post' })
  onBeforeUnmount(() => { if (stack.includes(me)) shut() })
  return { requestClose }
}
