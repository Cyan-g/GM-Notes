<script setup lang="ts">
import { android } from '../../app/shell'
// The ⚙ menu at the top right: the theme (colours, heading and text fonts), GM or player mode, exporting the world and
// importing a shared file, and data & backups (a MenuPanel). The button shows when the last backup copy is overdue. Worlds are in the
// menu under the world's name (top left; on a phone, whose world name goes Home, a row here opens the Worlds page); sharing and connecting are on the session button (SessionButton.vue). On a
// phone (`inline`) there is no button: the rows show right in the top bar's ⋯ panel, which scrolls (a popup there
// couldn't).
import AppIcon from '../ui/AppIcon.vue'
import MenuPanel from '../ui/MenuPanel.vue'
import { computed, nextTick, onMounted, ref } from 'vue'
import { printPage } from '../../app/printPage'
import { playerMode, setMode, state } from '../../data/store'
import { daysSince } from '../../data/backup'
import { openDevices, pickImport, ui } from '../../app/ui'
import type { MenuNode } from '../../app/menu'
import { menuOpen, toggleMenuAt } from '../../app/contextMenu'
import ThemeDialog from '../dialogs/ThemeDialog.vue'
import { devices } from '../../devicesync/devices'
import { desktop } from '../../storage/desktop'
import { loadW2g, w2gOn } from '../../app/w2g'
import { refreshTalespire, talespire } from '../../app/talespire'

defineProps<{ inline?: boolean }>()

const themeOpen = ref(false)
const backupAge = computed(() => daysSince(state.db?.meta.externalBackup))
/** A week without a backup copy; a world without one yet only once it's a week old (its oldest entry), not in its first
 * minute when there's nothing of the user's to keep. */
const worldAge = computed(() => { let t = Infinity; for (const e of Object.values(state.db?.entries ?? {})) { const x = Date.parse(e.created); if (x < t) t = x } return Number.isFinite(t) ? Math.floor((Date.now() - t) / 86400000) : 0 })
const overdue = computed(() => (backupAge.value == null ? worldAge.value > 7 : backupAge.value > 7))
const paired = computed(() => devices.status?.devices.length ?? 0)
/** The app's version, at the foot of the menu (the desktop app's; none in a browser). */
const version = ref('')
onMounted(() => { if (desktop) void desktop.info().then(i => { version.value = i.version }).catch(() => {}) })
// whether the TaleSpire panel is on, for its row's hint
onMounted(() => { void refreshTalespire().catch(() => {}) })
onMounted(loadW2g)

/** The menu's rows (a pop-up under the ⚙, or right in the phone's ⋯ panel). */
const items = computed<MenuNode[]>(() => [
  { label: 'Theme & colours', uiIcon: 'palette', hint: '…', action: () => { themeOpen.value = true } },
  ...(!state.db?.follow ? [{ label: 'GM mode', uiIcon: 'dice', checked: !playerMode.value, disabled: !!state.readOnly, note: 'Off: player mode, showing only what the players know (no GM-only entries, text or encounters)', action: () => setMode(playerMode.value ? 'dm' : 'player') } as MenuNode] : []),
  ...(android ? [{ label: 'Your worlds', uiIcon: 'world', hint: 'switch, add or join', href: '#/worlds' } as MenuNode] : []),
  ...(desktop?.devices && !state.db?.follow ? [{ label: 'My devices…', uiIcon: 'link', hint: paired.value ? `${paired.value} paired` : 'sync this world', action: openDevices } as MenuNode] : []),
  // GM Notes in TaleSpire's panel: the desktop app's only (TaleSpire doesn't run on phones)
  ...(desktop?.talespire && !android ? [{ label: 'TaleSpire panel…', uiIcon: 'map', hint: talespire.status?.connected ? 'open in TaleSpire' : talespire.status?.on ? 'on' : 'off', action: () => { ui.talespire = true } } as MenuNode] : []),
  // music links played in the GM's Watch2Gether room (optional)
  ...(desktop?.w2g && !playerMode.value ? [{ label: 'Watch2Gether…', uiIcon: 'share', hint: w2gOn.value ? 'plays your music links' : 'not set up', action: () => { ui.w2g = true } } as MenuNode] : []),
  ...(!android ? [{ label: 'Print this page…', uiIcon: 'scrolls', hint: 'Ctrl+P', action: () => void nextTick(printPage) } as MenuNode] : []),
  { label: 'Export the world…', uiIcon: 'exportFile', hint: playerMode.value ? 'a copy to share' : 'a copy for a player', action: () => { ui.worldExport = true } },
  { label: 'Import from a file…', uiIcon: 'importFile', hint: 'entry or world', action: pickImport },
  { label: 'Data & backups', uiIcon: 'save', href: '#/data', tone: overdue.value ? 'warn' : undefined,
    hint: backupAge.value == null ? 'no backup copy yet' : backupAge.value === 0 ? 'backup copy today' : `backup copy ${backupAge.value} d ago` },
  ...(version.value ? [{ label: `GM Notes ${version.value}`, caption: true }] : []),
])
const open = computed(() => menuOpen('settings'))
</script>

<template>
  <button v-if="!inline" class="theme-btn" :class="{ open, warn: overdue }" :aria-expanded="open" aria-haspopup="menu"
          :title="overdue ? `Settings: theme, mode, export and import, data & backups. ${backupAge == null ? 'No backup copy yet' : `Last backup copy ${backupAge} days ago`}` : 'Settings: theme, mode, export and import, data & backups'"
          @click="toggleMenuAt($event, items, 'settings')"><AppIcon ui="cog" /><span v-if="overdue" class="settings-dot" /></button>
  <MenuPanel v-else :items="items" :level="0" inline />
  <ThemeDialog v-if="themeOpen" @close="themeOpen = false" />
</template>
