<script setup lang="ts">
// The pop-up menu (contextMenu.ts): a right-click menu or a button's menu, drawn as the menu bar's panels are. Closes on
// a click elsewhere, Esc (back to the button it came from), scrolling, a resize or another page.
import MenuPanel from '../ui/MenuPanel.vue'
import { onMounted, onUnmounted, watch } from 'vue'
import { closeContextMenu, contextMenu, menuOpener } from '../../app/contextMenu'
import { route } from '../../app/router'

function outside(ev: PointerEvent) {
  const t = ev.target as Element
  // a press on the menu's own button: its click closes it
  if (!t.closest?.('.menu-panel.ctx') && !menuOpener()?.contains(t)) closeContextMenu()
}
function onKey(ev: KeyboardEvent) {
  if (ev.key !== 'Escape' || !contextMenu.items) return
  ev.stopPropagation()
  const back = menuOpener()
  closeContextMenu()
  back?.focus()
}
onMounted(() => {
  document.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', onKey, true)
  window.addEventListener('scroll', closeContextMenu, true); window.addEventListener('resize', closeContextMenu); window.addEventListener('blur', closeContextMenu)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('scroll', closeContextMenu, true); window.removeEventListener('resize', closeContextMenu); window.removeEventListener('blur', closeContextMenu)
})
watch(() => route.current, closeContextMenu)
</script>

<template>
  <MenuPanel v-if="contextMenu.items && contextMenu.anchor" :key="contextMenu.n" class="ctx" :items="contextMenu.items" :anchor="contextMenu.anchor" :level="0" @close="closeContextMenu" />
</template>
