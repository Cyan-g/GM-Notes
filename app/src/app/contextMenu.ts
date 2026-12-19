// A pop-up menu: the rows of a MenuPanel at the mouse (a right click) or under a button (a button's menu: Edit's,
// Cast's, the ⚙). One at a time; ContextMenu.vue (in App) draws it, with the keys and the phone layout of every menu.
import { nextTick, reactive } from 'vue'
import type { MenuNode } from './menu'
import { openTab } from './router'

/** `key`: whose button menu is open ('' for a right-click menu), for its button's aria-expanded. */
export const contextMenu = reactive({ items: null as MenuNode[] | null, anchor: null as DOMRect | null, n: 0, key: '' })
/** The button a button menu opened from: a press on it toggles, Esc gives it the focus back (kept out of the reactive). */
let opener: HTMLElement | null = null
export function openContextMenu(ev: MouseEvent, items: MenuNode[]) {
  ev.preventDefault()
  openContextMenuAt(ev.clientX, ev.clientY, items)
}
/** The menu at a point in the window (a menu opened a moment after its click: the writing menu waits for spelling). */
export function openContextMenuAt(x: number, y: number, items: MenuNode[]) {
  opener = null
  contextMenu.items = items
  contextMenu.anchor = new DOMRect(x, y - 2, 0, 0)
  contextMenu.key = ''
  contextMenu.n++
}
/** A button's menu, under it (a phone: its right edge with the button's). Clicked again, it closes; opened from the
 * keyboard (Enter or Space), the focus goes to its first row. */
export function toggleMenuAt(ev: MouseEvent, items: MenuNode[], key: string) {
  const button = ev.currentTarget as HTMLElement
  if (contextMenu.items && opener === button) { closeContextMenu(); return }
  openContextMenuAt(0, 0, items)
  opener = button
  contextMenu.anchor = button.getBoundingClientRect()
  contextMenu.key = key
  if (ev.detail === 0) void nextTick(() => nextTick(() => document.querySelector<HTMLElement>('.menu-panel.ctx > .menu-row')?.focus()))
}
/** Whether the button menu `key` is open. */
export const menuOpen = (key: string) => !!contextMenu.items && contextMenu.key === key
/** The button the open menu came from (a press on it is not a press outside the menu). */
export const menuOpener = () => (contextMenu.items ? opener : null)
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
