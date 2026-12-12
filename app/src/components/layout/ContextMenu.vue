<script setup lang="ts">
// The right-click menu (contextMenu.ts), drawn as the menu bar's panels are. Closes on a click elsewhere, Esc,
// scrolling, a resize or another page.
import MenuPanel from '../ui/MenuPanel.vue'
import { onMounted, onUnmounted, watch } from 'vue'
import { closeContextMenu, contextMenu } from '../../app/contextMenu'
import { route } from '../../app/router'

function outside(ev: PointerEvent) { if (!(ev.target as Element).closest?.('.menu-panel.ctx')) closeContextMenu() }
function onKey(ev: KeyboardEvent) { if (ev.key === 'Escape' && contextMenu.items) { ev.stopPropagation(); closeContextMenu() } }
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
