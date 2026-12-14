// Tiny hash router: #/ , #/t/<type> , #/e/<id> , #/e/<id>/edit , #/atlas/timeline , #/d/<dashboard>/<view> , #/devices(/add) , #/worlds , #/copy
import { nextTick, reactive, watch } from 'vue'
import type { EntryType, Id } from '../model/types'
import { TYPES } from '../model/schema'

/** A person's second tabs: the family tree, and a character's spellbook and workbench. */
export type EntryTab = 'family' | 'inventory' | 'spellbook' | 'crafting' | 'companions'
const TABS: EntryTab[] = ['family', 'inventory', 'spellbook', 'crafting', 'companions']
export type Route =
  | { name: 'home' }
  | { name: 'list'; type: EntryType }
  | { name: 'entry'; id: Id; edit: boolean; tab?: EntryTab }
  | { name: 'calendar'; year?: number; month?: number; edit?: boolean }
  | { name: 'tracker' }
  | { name: 'spellbook' }
  | { name: 'crafting' }
  | { name: 'atlas'; tab?: 'timeline' }
  | { name: 'orgs' }
  | { name: 'data' }
  | { name: 'styles' }
  | { name: 'lists' }
  | { name: 'rules'; tab?: 'conditions' }
  | { name: 'wizard' }
  | { name: 'map'; id: Id; pin?: string }
  | { name: 'dashboard'; id: string; view?: string }
  | { name: 'devices'; add?: boolean }
  | { name: 'worlds' }
  | { name: 'copy' }

/** The page an address shows. */
export function parseHref(hash: string): Route {
  const [, kind, arg, extra] = hash.replace(/^#/, '').split('/').map(decodeURIComponent)
  // The timeline lives on the Atlas now; old #/timeline links still land there.
  if (kind === 'timeline') return { name: 'atlas', tab: 'timeline' }
  if (kind === 'calendar' && arg === 'edit') return { name: 'calendar', edit: true }
  if (kind === 'calendar') return { name: 'calendar', year: arg ? Number(arg) : undefined, month: extra ? Number(extra) : undefined }
  if (kind === 'tracker') return { name: 'tracker' }
  if (kind === 'spellbook') return { name: 'spellbook' }
  if (kind === 'crafting') return { name: 'crafting' }
  if (kind === 'atlas') return { name: 'atlas', tab: arg === 'timeline' ? 'timeline' : undefined }
  if (kind === 'organizations') return { name: 'orgs' }
  if (kind === 'data') return { name: 'data' }
  if (kind === 'devices') return { name: 'devices', add: arg === 'add' }
  if (kind === 'worlds') return { name: 'worlds' }
  if (kind === 'copy') return { name: 'copy' }
  if (kind === 'styles') return { name: 'styles' }
  if (kind === 'lists') return { name: 'lists' }
  if (kind === 'rules') return { name: 'rules', tab: arg === 'conditions' ? 'conditions' : undefined }
  if (kind === 'new-character') return { name: 'wizard' }
  if (kind === 'map' && arg) return { name: 'map', id: arg, pin: extra }
  if (kind === 'd' && arg) return { name: 'dashboard', id: arg, view: extra }
  // An address naming a type that doesn't exist (an old or mistyped link) goes Home instead of a blank page.
  if (kind === 't' && arg && Object.hasOwn(TYPES, arg)) return { name: 'list', type: arg as EntryType }
  if (kind === 'e' && arg) return { name: 'entry', id: arg, edit: extra === 'edit', tab: TABS.includes(extra as EntryTab) ? (extra as EntryTab) : undefined }
  return { name: 'home' }
}
const parse = () => parseHref(location.hash)

export const route = reactive({ current: parse() as Route })

// ---- tabs: each one a page with its own back and forward, as in a browser. Only the open tab's page is drawn; the
// others keep their address and where they were scrolled to. Closing the last tab leaves Home. Edit modes aren't steps
// of their own: a step remembers the page (an entry, the calendar), so back from editing goes to the page before it. ----
/** `scroll`: how far the window was scrolled; `inner`: a table page's table (it scrolls inside, .table-page). */
export interface TabPage { href: string; scroll: number; inner?: number }
export interface Tab { id: string; pages: TabPage[]; at: number }
/** How many steps back each tab remembers. */
const STEPS = 50
const here = () => (location.hash && location.hash !== '#' ? location.hash : '#/')
/** The page an address is on: an edit mode's is the page it edits (#/e/x/edit → #/e/x, #/calendar/edit → #/calendar). */
export const pageHref = (href: string) => href.replace(/^(#\/(?:e\/[^/]+|calendar))\/edit$/, '$1')
let made = 0
const newId = () => `t${Date.now().toString(36)}${(made++).toString(36)}`
const blank = (href = here()): Tab => ({ id: newId(), pages: [{ href: pageHref(href), scroll: 0 }], at: 0 })
const first = blank()
export const tabs = reactive({ list: [first] as Tab[], active: first.id })
export const activeTab = (): Tab => tabs.list.find(t => t.id === tabs.active) ?? tabs.list[0]
const pageOf = (t: Tab) => t.pages[t.at]
/** Whether the open tab has a page to go back (or forward) to. */
export const nav = reactive({ canBack: false, canForward: false })
function syncNav() { const t = activeTab(); nav.canBack = t.at > 0; nav.canForward = t.at < t.pages.length - 1 }
/** Background tabs opened one after another from the same tab line up in the order they were opened. */
let lastOpened: string | null = null

const tableWrap = () => document.querySelector<HTMLElement>('.table-page .table-wrap')
/** Show a page of the open tab without a new step, scrolled to where it was. */
function show(href: string, scroll = 0, inner = 0) {
  history.replaceState(history.state, '', href)
  route.current = parse()
  syncNav()
  void nextTick(() => requestAnimationFrame(() => { window.scrollTo(0, scroll); const w = tableWrap(); if (w) w.scrollTop = inner }))
}
const showPage = (p: TabPage) => show(p.href, p.scroll, p.inner)
/** Where the page being left was scrolled to. */
function keepScrollOf(p: TabPage) { p.scroll = window.scrollY; const w = tableWrap(); if (w) p.inner = w.scrollTop; else delete p.inner }
const keepScroll = () => keepScrollOf(pageOf(activeTab()))

window.addEventListener('hashchange', () => {
  // a link or go(): a new step in the open tab (the page left keeps where it was scrolled to); into or out of an edit
  // mode stays on the same step
  const t = activeTab(), href = pageHref(here())
  if (pageOf(t).href !== href) {
    keepScrollOf(pageOf(t))
    t.pages.splice(t.at + 1, Infinity, { href, scroll: 0 })
    if (t.pages.length > STEPS) t.pages.splice(0, t.pages.length - STEPS)
    t.at = t.pages.length - 1
  }
  lastOpened = null
  const prev = route.current
  route.current = parse()
  syncNav()
  const same = prev.name === 'entry' && route.current.name === 'entry' && prev.id === route.current.id
  if (!same) window.scrollTo(0, 0)
})

export function goBack() {
  const t = activeTab()
  if (t.at <= 0) return
  keepScroll(); t.at--; showPage(pageOf(t))
}
export function goForward() {
  const t = activeTab()
  if (t.at >= t.pages.length - 1) return
  keepScroll(); t.at++; showPage(pageOf(t))
}

/** Open a page in a new tab: shown at once, or behind the open one (a middle click). */
export function openTab(href = '#/', focus = true) {
  const t = blank(href)
  const prevAt = !focus && lastOpened ? tabs.list.findIndex(x => x.id === lastOpened) : -1
  const after = prevAt >= 0 ? prevAt : tabs.list.indexOf(activeTab())
  tabs.list.splice(after + 1, 0, t)
  if (focus) switchTab(t.id)
  else lastOpened = t.id
}
export function switchTab(id: string) {
  if (id === tabs.active || !tabs.list.some(t => t.id === id)) return
  keepScroll()
  tabs.active = id
  lastOpened = null
  const t = activeTab()
  showPage(pageOf(t))
}
/** The next tab (or the one before, -1), round the end. */
export function cycleTab(by: 1 | -1) {
  const i = tabs.list.indexOf(activeTab())
  switchTab(tabs.list[(i + by + tabs.list.length) % tabs.list.length].id)
}
function closeMany(ids: string[]) {
  const wasOpen = ids.includes(tabs.active), i = tabs.list.indexOf(activeTab())
  const left = tabs.list.filter(t => !ids.includes(t.id))
  if (!left.length) { const t = blank('#/'); tabs.list = [t]; tabs.active = t.id; show('#/'); return }
  tabs.list = left
  if (!wasOpen) return
  // the tab to its right takes its place, else the one to its left
  const next = left.find((t, k) => k >= i) ?? left[left.length - 1]
  tabs.active = next.id
  showPage(pageOf(next))
}
export const closeTab = (id: string) => closeMany([id])
export const closeOtherTabs = (id: string) => closeMany(tabs.list.filter(t => t.id !== id).map(t => t.id))
export function closeTabsRight(id: string) {
  const i = tabs.list.findIndex(t => t.id === id)
  if (i >= 0) closeMany(tabs.list.slice(i + 1).map(t => t.id))
}
export function duplicateTab(id: string) {
  const t = tabs.list.find(x => x.id === id)
  if (!t) return
  if (t.id === tabs.active) keepScroll()
  const copy: Tab = { id: newId(), pages: t.pages.map(p => ({ ...p })), at: t.at }
  tabs.list.splice(tabs.list.indexOf(t) + 1, 0, copy)
  switchTab(copy.id)
}
/** Drag a tab to another place in the strip. */
export function moveTab(id: string, to: number) {
  const from = tabs.list.findIndex(t => t.id === id)
  if (from < 0 || from === to) return
  const [t] = tabs.list.splice(from, 1)
  tabs.list.splice(Math.max(0, Math.min(to, tabs.list.length)), 0, t)
}
/** The address a tab shows. */
export const tabHref = (t: Tab) => pageOf(t).href

// ---- the open tabs are kept for each world on this computer (not in the world, so they don't sync) ----
let kept = ''
const KEY = (world: string) => `gm-notes.tabs.${world}`
function valid(x: unknown): x is { list: Tab[]; active: string } {
  const s = x as { list?: Tab[]; active?: string } | null
  return !!s && Array.isArray(s.list) && s.list.length > 0 && s.list.every(t => typeof t?.id === 'string' && Array.isArray(t.pages) && t.pages.length > 0
    && t.pages.every(p => typeof p?.href === 'string' && p.href.startsWith('#/')) && Number.isInteger(t.at) && t.at >= 0 && t.at < t.pages.length)
}
/** A world was opened: its tabs as they were left, or one tab with the page that's showing. */
export function tabsForWorld(world: string) {
  if (world === kept) return
  const switching = !!kept
  kept = world
  let saved: unknown = null
  try { saved = JSON.parse(localStorage.getItem(KEY(world)) ?? 'null') } catch { /* nothing usable */ }
  if (valid(saved)) {
    tabs.list = saved.list.map(t => ({ ...t, pages: t.pages.map(p => ({ href: pageHref(p.href), scroll: Number(p.scroll) || 0, ...(Number(p.inner) ? { inner: Number(p.inner) } : {}) })) }))
    tabs.active = tabs.list.some(t => t.id === saved.active) ? saved.active : tabs.list[0].id
  } else if (switching) {
    const t = blank(); tabs.list = [t]; tabs.active = t.id
  } else return syncNav()
  const t = activeTab()
  showPage(pageOf(t))
}
watch(tabs, () => { if (kept) { try { localStorage.setItem(KEY(kept), JSON.stringify(tabs)) } catch { /* full: tabs aren't kept */ } } }, { deep: true, flush: 'sync' })

export const hrefEntry = (id: Id, edit = false) => `#/e/${encodeURIComponent(id)}${edit ? '/edit' : ''}`
/** A person's family tree tab. */
export const hrefFamily = (id: Id) => `#/e/${encodeURIComponent(id)}/family`
/** A character's Spellbook or Workbench tab. */
export const hrefTab = (id: Id, tab: EntryTab) => `#/e/${encodeURIComponent(id)}/${tab}`
export const hrefList = (type: EntryType) => `#/t/${type}`
/** The character creation wizard. */
export const hrefWizard = '#/new-character'
export const go = (href: string) => { location.hash = href.replace(/^#/, '') }
/** Show another address without a new step in the history (turning a journal's pages: Back leaves the book, it doesn't
 * flip back through every page) and without scrolling to the top. */
export function replaceTo(href: string) {
  const h = href.startsWith('#') ? href : '#' + href
  pageOf(activeTab()).href = h
  history.replaceState(history.state, '', h)
  route.current = parse()
}
export const hrefDashboard = (id: string, view?: string) => `#/d/${id}${view ? '/' + encodeURIComponent(view) : ''}`
export const hrefMap = (id: Id, pin?: string) => `#/map/${encodeURIComponent(id)}${pin ? '/' + pin : ''}`
