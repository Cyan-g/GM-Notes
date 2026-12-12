<script setup lang="ts">
// The open tabs, above the top bar, shown once there are two or more. A click opens one, a middle click or × closes
// it, a right click has the rest; drag one to move it. Ctrl+T, Ctrl+W and Ctrl+Tab in App.vue.
import EntryIcon from '../ui/EntryIcon.vue'
import { ref } from 'vue'
import { closeOtherTabs, closeTab, closeTabsRight, duplicateTab, moveTab, openTab, parseHref, switchTab, tabHref, tabs, type Tab } from '../../app/router'
import { pageName } from '../../app/title'
import { get } from '../../data/store'
import { openContextMenu } from '../../app/contextMenu'

const routeOf = (t: Tab) => parseHref(tabHref(t))
const title = (t: Tab) => pageName(routeOf(t)) || 'Home'
function entryOf(t: Tab) { const r = routeOf(t); return r.name === 'entry' || r.name === 'map' ? get(r.id) : undefined }
function menu(ev: MouseEvent, t: Tab) {
  const i = tabs.list.indexOf(t)
  openContextMenu(ev, [
    { label: 'Close', hint: 'Ctrl+W', action: () => closeTab(t.id) },
    ...(tabs.list.length > 1 ? [{ label: 'Close others', action: () => closeOtherTabs(t.id) }] : []),
    ...(i < tabs.list.length - 1 ? [{ label: 'Close tabs to the right', action: () => closeTabsRight(t.id) }] : []),
    { label: '', separator: true },
    { label: 'Duplicate', action: () => duplicateTab(t.id) },
    { label: 'New tab', hint: 'Ctrl+T', action: () => openTab('#/', true) },
  ])
}
function aux(ev: MouseEvent, t: Tab) { if (ev.button === 1) { ev.preventDefault(); closeTab(t.id) } }
// ---- moving a tab: it follows the mouse along the strip while dragged ----
const dragging = ref<string | null>(null)
function start(ev: DragEvent, t: Tab) { dragging.value = t.id; ev.dataTransfer?.setData('text/plain', t.id); if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move' }
function over(i: number) { if (dragging.value) moveTab(dragging.value, i) }
</script>

<template>
  <div v-if="tabs.list.length > 1" class="tabstrip" role="tablist" aria-label="Open tabs">
    <div v-for="(t, i) in tabs.list" :key="t.id" class="tab" :class="{ on: t.id === tabs.active, dragging: dragging === t.id }" role="tab"
         :aria-selected="t.id === tabs.active" tabindex="0" draggable="true" :title="title(t)"
         @click="switchTab(t.id)" @keydown.enter.prevent="switchTab(t.id)" @keydown.space.prevent="switchTab(t.id)"
         @mousedown="$event.button === 1 && $event.preventDefault()" @auxclick="aux($event, t)" @contextmenu="menu($event, t)"
         @dragstart="start($event, t)" @dragover.prevent="over(i)" @drop.prevent @dragend="dragging = null">
      <EntryIcon v-if="entryOf(t)" :e="entryOf(t)!" />
      <span class="tab-name">{{ title(t) }}</span>
      <button type="button" class="x tab-x" :aria-label="`Close ${title(t)}`" title="Close (Ctrl+W)" @click.stop="closeTab(t.id)">×</button>
    </div>
    <button type="button" class="x tab-new" aria-label="New tab" title="New tab (Ctrl+T)" @click="openTab('#/', true)">+</button>
  </div>
</template>
