<script setup lang="ts">
// The menu bar at the top: one menu per category, cascading into types and entries.
import AppIcon from '../ui/AppIcon.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { visibleMenus, type MenuNode } from '../../app/menu'
import { android, short } from '../../app/shell'
import { db, playerMode, save, setMode, state } from '../../data/store'
import { newEntry } from '../../app/ui'
import { goBack, goForward, nav, route } from '../../app/router'
import MenuPanel from '../ui/MenuPanel.vue'
import SettingsMenu from './SettingsMenu.vue'
import WorldList from './WorldList.vue'
import { desktop } from '../../storage/desktop'
import SessionButton from './SessionButton.vue'
import SyncChip from './SyncChip.vue'
import { autoSend, syncStatus } from '../../sync/sync'
/** The world's name: on a computer a menu with Home and the known worlds; on a phone a link Home (the worlds and
 * devices are in the ⋯ panel). */
const worldsOpen = ref(false)
/** The fight going on (a turn taken), away from the tracker. */
const fight = computed(() => {
  const t = db().tracker
  if (!t || t.turn < 0 || !t.combatants.length || route.current.name === 'tracker') return null
  return { round: t.round || 1, who: t.combatants[t.turn]?.name ?? 'someone' }
})
const brandBox = ref<HTMLElement | null>(null)
function brandOutside(ev: PointerEvent) { if (worldsOpen.value && !brandBox.value?.contains(ev.target as Node)) worldsOpen.value = false }
onMounted(() => document.addEventListener('pointerdown', brandOutside))
onUnmounted(() => document.removeEventListener('pointerdown', brandOutside))
watch(() => route.current, () => { worldsOpen.value = false })
const worldsMenu = !!desktop && !android

// The menu titles' row fits the bar, never scrolls: when the titles don't fit, their spacing tightens (.tight), then
// they go on in a second row (.tighter). Measured whenever the row or its menus change.
const menubar = ref<HTMLElement | null>(null)
function fitMenus() {
  const m = menubar.value
  if (!m) return
  m.classList.remove('tight', 'tighter')
  // a wide screen whose one row is full (a device chip, a fight going on): the menus take a row of their own, as on a
  // narrower screen
  const bar = m.parentElement
  bar?.classList.remove('two-rows')
  if (bar && !window.matchMedia('(max-width: 1200px)').matches && bar.scrollWidth > bar.clientWidth + 1) bar.classList.add('two-rows')
  const over = () => m.scrollWidth > m.clientWidth + 1
  if (over()) m.classList.add('tight')
  if (over()) m.classList.add('tighter')
}
let fitter: ResizeObserver | undefined
// the menus, and the tools beside them (they grow when a chip shows up)
watch(menubar, m => {
  fitter?.disconnect()
  if (!m) return
  fitter = new ResizeObserver(() => fitMenus())
  fitter.observe(m)
  const tools = m.parentElement?.querySelector('.bar-tools')
  if (tools) fitter.observe(tools)
  fitMenus()
})
watch(visibleMenus, () => nextTick(fitMenus))
onMounted(() => { void document.fonts?.ready.then(fitMenus) })
onUnmounted(() => fitter?.disconnect())

defineEmits<{ search: [] }>()

const open = ref<number | null>(null)
const anchor = ref<DOMRect | null>(null)

function show(i: number, ev: Event) {
  anchor.value = (ev.currentTarget as HTMLElement).getBoundingClientRect()
  open.value = i
}
const close = () => { clearTimeout(timer); open.value = null }

// Hovering a title opens its menu; leaving the title and its menu closes it after a moment,
// so moving the mouse from the title down into the menu doesn't lose it.
let timer: number | undefined
function hoverTitle(i: number, ev: MouseEvent) {
  clearTimeout(timer)
  const el = ev.currentTarget as HTMLElement
  if (open.value === i) return
  timer = window.setTimeout(() => show(i, { currentTarget: el } as unknown as Event), open.value == null ? 90 : 0)
}
const keep = () => clearTimeout(timer)
const leave = () => { clearTimeout(timer); timer = window.setTimeout(close, 280) }

// Clicking a title opens the menu's dashboard if it has one (a real link, so middle-click opens a tab);
// otherwise it opens or closes the menu. On a touch screen the first tap opens the menu.
let touch = false
const notePointer = (ev: PointerEvent) => { touch = ev.pointerType === 'touch' }
function clickTitle(i: number, ev: MouseEvent) {
  const m = visibleMenus.value[i]
  if (m.home && !(touch && open.value !== i)) { close(); return }
  ev.preventDefault()
  // Hovering usually opened it already; a click keeps it open (Esc, a click elsewhere or leaving closes it).
  if (open.value !== i) show(i, ev)
  // Enter or Space on a title button (a click with no pointer): into the menu
  if (ev.detail === 0) focusMenu()
}
/** Focus the open menu's first row (after it's drawn). */
const focusMenu = () => nextTick(() => nextTick(() => (document.querySelector('.menu-host .menu-panel > .menu-row') as HTMLElement | null)?.focus()))
const titles = () => [...document.querySelectorAll<HTMLElement>('.menubar .menu-title')]
/** A title's keys: ↓ (Space on a link title) opens its menu and goes into it; ← → move to the next title. */
function titleKey(i: number, ev: KeyboardEvent) {
  if (ev.key === 'ArrowDown' || (ev.key === ' ' && visibleMenus.value[i].home)) {
    ev.preventDefault()
    show(i, { currentTarget: ev.currentTarget } as unknown as Event)
    focusMenu()
  } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
    ev.preventDefault()
    const l = titles()
    l[(i + (ev.key === 'ArrowRight' ? 1 : -1) + l.length) % l.length]?.focus()
  }
}

function outside(ev: PointerEvent) {
  if (!(ev.target as Element).closest?.('.menubar, .menu-panel')) close()
}
const onKey = (ev: KeyboardEvent) => {
  if (ev.key !== 'Escape') return
  // a dialog on top (a question asked from the worlds panel) answers Escape itself (useDialog)
  if (document.querySelector('[aria-modal="true"]')) return
  // the worlds panel under the title closes first, back to its button
  if (worldsOpen.value) {
    ev.stopPropagation(); worldsOpen.value = false
    brandBox.value?.querySelector<HTMLElement>('.brand')?.focus()
    return
  }
  // the phone bar's menus and ⋯ panel close first (Back reaches them as Esc)
  if (drawer.value || moreOpen.value) { ev.preventDefault(); ev.stopPropagation(); drawer.value = false; moreOpen.value = false; return }
  if (open.value == null) return
  ev.stopPropagation()
  const i = open.value, inside = !!(document.activeElement as HTMLElement | null)?.closest?.('.menu-panel')
  close()
  // back to the title the menu came from
  if (inside) titles()[i]?.focus()
}
onMounted(() => { document.addEventListener('pointerdown', outside); window.addEventListener('keydown', onKey, true); window.addEventListener('resize', close) })
onUnmounted(() => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', close) })
watch(() => route.current, close)
watch(visibleMenus, close)

// A short screen (a phone held sideways) gets one row: ← the world's name › the page's heading (InTopBar.vue), Search, ☰ (the menus, drilled into with
// the panel's Back row) and ⋯ (everything else the bar carries).
const drawer = ref(false), moreOpen = ref(false)
const drawerAnchor = ref<DOMRect | null>(null)
const drawerItems = computed<MenuNode[]>(() => visibleMenus.value.map(m => ({
  label: m.title,
  children: () => [...(m.home ? [{ label: `Open ${m.title.toLowerCase()}`, href: m.home }] : []), ...m.items()],
})))
function openDrawer(ev: Event) {
  moreOpen.value = false
  if (drawer.value) { drawer.value = false; return }
  drawerAnchor.value = (ev.currentTarget as HTMLElement).getBoundingClientRect()
  drawer.value = true
}
watch(short, () => { drawer.value = false; moreOpen.value = false })
watch(() => route.current, () => { drawer.value = false; moreOpen.value = false })
const savePending = computed(() => state.dirty || state.saving || !!state.error)
function moreOutside(ev: PointerEvent) {
  // (a dialog opened from the panel, such as Theme, is teleported out of it: a tap in it keeps the panel, and so the dialog, alive)
  if (moreOpen.value && !(ev.target as Element).closest?.('.more-panel, .more-btn, .theme-panel, .menu-panel, [aria-modal="true"], .modal-back, .qs-backdrop')) moreOpen.value = false
  if (drawer.value && !(ev.target as Element).closest?.('.menu-panel, .drawer-btn')) drawer.value = false
}
onMounted(() => document.addEventListener('pointerdown', moreOutside))
onUnmounted(() => document.removeEventListener('pointerdown', moreOutside))

// Which menu the open page belongs to, so its title can be marked.
const current = computed(() => visibleMenus.value.findIndex(m => m.owns(route.current)))
</script>

<template>
  <header v-if="short" class="topbar compact">
    <button class="nav-back" :disabled="!nav.canBack" aria-label="Go back" @click="goBack"><Ico n="arrowLeft" /></button>
    <div ref="brandBox" class="brand-box">
      <button v-if="worldsMenu" class="brand" :aria-expanded="worldsOpen" aria-haspopup="dialog" @click="worldsOpen = !worldsOpen">{{ db().meta.title }} <Ico class="brand-caret" n="caret" /></button>
      <a v-else class="brand" href="#/">{{ db().meta.title }}</a>
      <div v-if="worldsOpen" class="theme-panel brand-panel" role="dialog" aria-label="Home and worlds">
        <a class="brand-home" href="#/" @click="worldsOpen = false"><AppIcon ui="home" /> Home of {{ db().meta.title }}</a>
        <h4>Worlds</h4>
        <WorldList @done="worldsOpen = false" />
      </div>
    </div>
    <!-- the open page's heading, moved up here from the page (InTopBar.vue) -->
    <div id="bar-title" class="bar-title" />
    <!-- and its main buttons: New…, Edit, Done (InTopBar.vue, tools) -->
    <div id="bar-tools" class="bar-slot" />
    <a v-if="fight" class="fight-chip" href="#/tracker" :title="`Combat, round ${fight.round}: ${fight.who}'s turn`"><AppIcon ui="combat" /> R{{ fight.round }}</a>
    <SyncChip v-if="android" quiet />
    <button class="bar-icon" aria-label="Search" @click="$emit('search')">⌕</button>
    <button class="bar-icon drawer-btn" :aria-expanded="drawer" aria-haspopup="menu" aria-label="Menus" @click="openDrawer">☰</button>
    <button class="bar-icon more-btn" :aria-expanded="moreOpen" aria-haspopup="dialog" aria-label="More" @click="moreOpen = !moreOpen; drawer = false">⋯<span v-if="savePending" class="save-dot" :class="{ warn: !!state.error }" /></button>
    <MenuPanel v-if="drawer && drawerAnchor" :items="drawerItems" :anchor="drawerAnchor" :level="0" @close="drawer = false" />
    <div v-if="moreOpen" class="more-panel" role="dialog" aria-label="More">
      <button type="button" @click="moreOpen = false; newEntry()"><Ico n="plus" /> New entry</button>
      <span class="save-status" :class="{ err: !!state.error }">
        <template v-if="state.readOnly"><AppIcon ui="padlock" /> Not saving</template>
        <template v-else-if="state.error"><AppIcon ui="warning" /> Not saved <button class="link-btn" :title="state.error" @click="save()">Retry</button></template>
        <template v-else-if="state.saving">Saving…</template>
        <template v-else-if="state.dirty">Unsaved…</template>
        <template v-else-if="state.savedAt"><Ico n="done" /> Saved</template>
      </span>
      <SyncChip />
      <SessionButton />
      <!-- a world the GM shares is always in player mode: said here, as the settings have no GM mode switch for it -->
      <button v-if="state.db?.follow" type="button" class="mode-tag player" disabled>Player mode</button>
      <SettingsMenu inline />
    </div>
  </header>
  <header v-else class="topbar">
    <button class="nav-back" :disabled="!nav.canBack" title="Go back (Alt+←)" aria-label="Go back" @click="goBack"><Ico n="arrowLeft" /></button>
    <button class="nav-back nav-fwd" :disabled="!nav.canForward" title="Go forward (Alt+→)" aria-label="Go forward" @click="goForward"><Ico n="arrowRight" /></button>
    <div ref="brandBox" class="brand-box">
      <button v-if="worldsMenu" class="brand" :aria-expanded="worldsOpen" aria-haspopup="dialog" title="Home and your worlds" @click="worldsOpen = !worldsOpen">{{ db().meta.title }} <Ico class="brand-caret" n="caret" /></button>
      <a v-else class="brand" href="#/">{{ db().meta.title }}</a>
      <div v-if="worldsOpen" class="theme-panel brand-panel" role="dialog" aria-label="Home and worlds">
        <a class="brand-home" href="#/" @click="worldsOpen = false"><AppIcon ui="home" /> Home of {{ db().meta.title }}</a>
        <h4>Worlds</h4>
        <WorldList @done="worldsOpen = false" />
      </div>
    </div>
    <nav ref="menubar" class="menubar" role="menubar">
      <component :is="m.home ? 'a' : 'button'" v-for="(m, i) in visibleMenus" :key="m.title" class="menu-title" role="menuitem" aria-haspopup="menu"
              :href="m.home" :title="m.home ? `${m.about ? m.about + '. ' : ''}Open ${m.title.toLowerCase()} (hover, or ↓, for the menu)` : m.about"
              :aria-expanded="open === i" :class="{ open: open === i, current: current === i }"
              @pointerdown="notePointer" @click="clickTitle(i, $event)" @keydown="titleKey(i, $event)"
              @mouseenter="hoverTitle(i, $event)" @mouseleave="leave">{{ m.title }}</component>
    </nav>
    <div class="menu-host" @mouseenter="keep" @mouseleave="leave">
      <MenuPanel v-if="open != null && anchor" :key="open" :items="visibleMenus[open].items()" :anchor="anchor" :level="0" @close="close" />
    </div>
    <div class="bar-tools">
      <button class="search-btn" @click="$emit('search')"><span>Search…</span><kbd v-if="!android">Ctrl K</kbd></button>
      <button class="new-btn" title="New entry" @click="newEntry()"><Ico n="plus" /></button>
      <!-- a fight going on, seen from any other page: its round and whose turn, back to the tracker in a click -->
      <a v-if="fight" class="fight-chip" href="#/tracker" :title="`Combat, round ${fight.round}: ${fight.who}'s turn. Back to the tracker`"><AppIcon ui="combat" /> R{{ fight.round }}<span class="fight-who"> · {{ fight.who }}</span></a>
      <span class="save-status" :class="{ err: !!state.error }">
        <template v-if="state.readOnly"><span :title="state.readOnly"><AppIcon ui="padlock" /> Not saving</span></template>
        <template v-else-if="state.error"><AppIcon ui="warning" /> Not saved <button class="link-btn" :title="state.error" @click="save()">Retry</button></template>
        <template v-else-if="state.saving"><span class="spinner" aria-hidden="true" />Saving…</template>
        <template v-else-if="state.dirty">Unsaved…</template>
        <template v-else-if="state.savedAt"><Ico n="done" /> Saved</template>
      </span>
      <!-- a shared world's updates coming in, or changes going out to the players -->
      <span v-if="syncStatus.busy || autoSend.busy" class="save-status" role="status"><span class="spinner" aria-hidden="true" />{{ syncStatus.busy ? 'Getting updates…' : 'Sending to players…' }}</span>
      <SyncChip :quiet="android" />
      <SessionButton />
      <!-- the mode, switched right here: player mode shows only what the players know -->
      <button class="mode-tag" :class="{ player: playerMode }" :disabled="!!state.db?.follow || !!state.readOnly" :aria-pressed="playerMode"
              :title="state.db?.follow ? 'Player mode: a world your GM shares' : playerMode ? 'Player mode: only what the players know is shown. Click for GM mode' : 'GM mode: everything is shown. Click for player mode, to see what the players see'"
              @click.stop="setMode(playerMode ? 'dm' : 'player')">{{ playerMode ? 'Player mode' : 'GM mode' }}</button>
      <SettingsMenu ref="settingsMenu" />
    </div>
  </header>
</template>
