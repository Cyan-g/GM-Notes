<script setup lang="ts">
import { android } from '../../app/shell'
// The ⚙ menu at the top right: the theme (colours, heading and text fonts), GM or player mode, exporting the world and
// importing a shared file, and data & backups. The button shows when the last backup copy is overdue. Worlds are in the
// menu under the world's name (top left; on a phone, whose world name goes Home, a row here opens the Worlds page); sharing and connecting are on the session button (SessionButton.vue). On a
// phone (`inline`) there is no button: the list shows right in the top bar's ⋯ panel, which scrolls (a popup there
// couldn't).
import AppIcon from '../ui/AppIcon.vue'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { printPage } from '../../app/printPage'
import { playerMode, setMode, state } from '../../data/store'
import { daysSince } from '../../data/backup'
import { openDevices, pickImport, ui } from '../../app/ui'
import { go } from '../../app/router'
import ThemeDialog from '../dialogs/ThemeDialog.vue'
import { devices } from '../../devicesync/devices'
import { desktop } from '../../storage/desktop'

defineProps<{ inline?: boolean }>()

/** The short menu, open or closed; the theme dialog. */
const open = ref<null | 'menu'>(null)
const themeOpen = ref(false)
function theme() { open.value = null; themeOpen.value = true }
const backupAge = computed(() => daysSince(state.db?.meta.externalBackup))
/** A week without a backup copy; a world without one yet only once it's a week old (its oldest entry), not in its first
 * minute when there's nothing of the user's to keep. */
const worldAge = computed(() => { let t = Infinity; for (const e of Object.values(state.db?.entries ?? {})) { const x = Date.parse(e.created); if (x < t) t = x } return Number.isFinite(t) ? Math.floor((Date.now() - t) / 86400000) : 0 })
const overdue = computed(() => (backupAge.value == null ? worldAge.value > 7 : backupAge.value > 7))
const toggle = () => { open.value = open.value ? null : 'menu' }
defineExpose({ toggle })
function importFile() { open.value = null; pickImport() }
function exportWorld() { open.value = null; ui.worldExport = true }
function print() { open.value = null; void nextTick(printPage) }
function myDevices() { open.value = null; openDevices() }
const paired = computed(() => devices.status?.devices.length ?? 0)
function data() { open.value = null; go('#/data') }
function worldsPage() { open.value = null; go('#/worlds') }
const root = ref<HTMLElement | null>(null)
/** The app's version, at the foot of the menu (the desktop app's; none in a browser). */
const version = ref('')
onMounted(() => { if (desktop) void desktop.info().then(i => { version.value = i.version }).catch(() => {}) })

function outside(ev: PointerEvent) { if (open.value && !root.value?.contains(ev.target as Node)) open.value = null }
const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && open.value) { ev.stopPropagation(); open.value = null } }
onMounted(() => { document.addEventListener('pointerdown', outside); window.addEventListener('keydown', onKey, true) })
onUnmounted(() => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', onKey, true) })
</script>

<template>
  <div ref="root" class="theme-menu">
    <button v-if="!inline" class="theme-btn" :class="{ open: !!open, warn: overdue }" :aria-expanded="!!open" aria-haspopup="menu"
            :title="overdue ? `Settings: theme, mode, export and import, data & backups. ${backupAge == null ? 'No backup copy yet' : `Last backup copy ${backupAge} days ago`}` : 'Settings: theme, mode, export and import, data & backups'"
            @click="toggle"><AppIcon ui="cog" /><span v-if="overdue" class="settings-dot" /></button>
    <div v-if="inline || open === 'menu'" class="settings-list" :class="inline ? 'settings-inline' : 'theme-panel'" role="menu">
      <button role="menuitem" @click="theme"><span><AppIcon ui="palette" /></span>Theme &amp; colours<span class="hint">…</span></button>
      <label v-if="!state.db?.follow" class="settings-switch" title="Off: player mode, showing only what the players know (no GM-only entries, text or encounters)">
        <span><AppIcon ui="dice" /></span>GM mode
        <input type="checkbox" role="switch" :checked="!playerMode" :disabled="!!state.readOnly" @change="setMode(($event.target as HTMLInputElement).checked ? 'dm' : 'player')" />
      </label>
      <button v-if="android" role="menuitem" data-href="#/worlds" @click="worldsPage"><span><AppIcon ui="world" /></span>Your worlds<span class="hint">switch, add or join</span></button>
      <button v-if="desktop?.devices && !state.db?.follow" role="menuitem" @click="myDevices"><span><AppIcon ui="link" /></span>My devices…<span class="hint">{{ paired ? `${paired} paired` : 'sync this world' }}</span></button>
      <button v-if="!android" role="menuitem" @click="print"><span><AppIcon ui="scrolls" /></span>Print this page…<span class="hint">Ctrl+P</span></button>
      <button role="menuitem" @click="exportWorld"><span><AppIcon ui="exportFile" /></span>Export the world…<span class="hint">{{ playerMode ? 'a copy to share' : 'a copy for a player' }}</span></button>
      <button role="menuitem" @click="importFile"><span><AppIcon ui="importFile" /></span>Import from a file…<span class="hint">entry or world</span></button>
      <button role="menuitem" :class="{ warn: overdue }" data-href="#/data" @click="data"><span><AppIcon ui="save" /></span>Data &amp; backups
        <span class="hint">{{ backupAge == null ? 'no backup copy yet' : backupAge === 0 ? 'backup copy today' : `backup copy ${backupAge} d ago` }}</span></button>
      <p v-if="version" class="settings-version">GM Notes {{ version }}</p>
    </div>
    <ThemeDialog v-if="themeOpen" @close="themeOpen = false" />
  </div>
</template>
