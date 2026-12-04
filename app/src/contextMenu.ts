// A right-click menu: the rows of a MenuPanel at the mouse. One at a time; ContextMenu.vue (in App) draws it.
import { reactive } from 'vue'
import type { MenuNode } from './menu'
import { openTab } from './router'

export const contextMenu = reactive({ items: null as MenuNode[] | null, anchor: null as DOMRect | null, n: 0 })
export function openContextMenu(ev: MouseEvent, items: MenuNode[]) {
  ev.preventDefault()
  contextMenu.items = items
  contextMenu.anchor = new DOMRect(ev.clientX, ev.clientY - 2, 0, 0)
  contextMenu.n++
}
export const closeContextMenu = () => { contextMenu.items = null }

// ---- links into the app open in a new tab: a middle click or Ctrl+click behind the open one, the right-click menu
// either way. Caught before the page's own click handlers (some links open a preview instead on a plain click). A button
// or row that opens a page by script (a search result, a ring of the sunburst) says which in data-href, and works the
// same. ----
const linkOf = (ev: Event) => (ev.target as Element | null)?.closest?.('a[href^="#/"], [data-href^="#/"]') as HTMLElement | null
const hrefOf = (el: HTMLElement) => (el.getAttribute('href')?.startsWith('#/') ? el.getAttribute('href')! : el.dataset.href!)
function onClick(ev: MouseEvent) {
  if (ev.button !== 0 || !(ev.ctrlKey || ev.metaKey)) return
  const a = linkOf(ev)
  if (!a) return
  ev.preventDefault(); ev.stopPropagation()
  openTab(hrefOf(a), false)
}
function onAuxClick(ev: MouseEvent) {
  if (ev.button !== 1) return
  const a = linkOf(ev)
  if (!a) return
  ev.preventDefault(); ev.stopPropagation()
  openTab(hrefOf(a), false)
}
/** No scrolling with the middle button when it presses a link. */
function onMouseDown(ev: MouseEvent) { if (ev.button === 1 && linkOf(ev)) ev.preventDefault() }
function onContextMenu(ev: MouseEvent) {
  const a = linkOf(ev)
  if (!a) return
  const href = hrefOf(a)
  openContextMenu(ev, [
    { label: 'Open in new tab', action: () => openTab(href, true) },
    { label: 'Open in background tab', hint: 'Middle click', action: () => openTab(href, false) },
  ])
}
export function catchTabLinks() {
  window.addEventListener('click', onClick, true)
  window.addEventListener('auxclick', onAuxClick, true)
  window.addEventListener('mousedown', onMouseDown, true)
  window.addEventListener('contextmenu', onContextMenu, true)
}
