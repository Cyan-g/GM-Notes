<script setup lang="ts">
import PrintCards from './components/dialogs/PrintCards.vue'
import AppIcon from './components/ui/AppIcon.vue'
import ProgressBar from './components/ui/ProgressBar.vue'
import { computed, onMounted, onUnmounted, ref, watch, watchEffect } from 'vue'
import { anyBusy, busy, isBusy } from './app/busy'
import { android } from './app/shell'
import { get, overwrite, save, state } from './data/store'
import { openWhichCopy, ui } from './app/ui'
import { desktop, type UpdateInfo } from './storage/desktop'
import { activeTab, closeTab, cycleTab, goBack, goForward, openTab, route, tabs, tabsForWorld } from './app/router'
import { catchTabLinks } from './app/contextMenu'
import { dialogOpen } from './composables/useDialog'
import TabStrip from './components/layout/TabStrip.vue'
import ContextMenu from './components/layout/ContextMenu.vue'
import { startFlash } from './app/flash'
import { watchSummons } from './combat/summons'
import TopBar from './components/layout/TopBar.vue'
import QuickSwitcher from './components/layout/QuickSwitcher.vue'
import HomeView from './views/HomeView.vue'
import ListView from './views/ListView.vue'
import EntryView from './views/EntryView.vue'
import EditView from './views/EditView.vue'
import EncounterView from './views/EncounterView.vue'
import DashboardView from './views/DashboardView.vue'
import CalendarView from './views/CalendarView.vue'
import CalendarEditView from './views/CalendarEditView.vue'
import TrackerView from './views/TrackerView.vue'
import SpellbookView from './views/SpellbookView.vue'
import CraftingView from './views/CraftingView.vue'
import AtlasView from './views/AtlasView.vue'
import OrgsView from './views/OrgsView.vue'
import MapPage from './views/MapPage.vue'
import DataView from './views/DataView.vue'
import DevicesView from './views/DevicesView.vue'
import WorldsView from './views/WorldsView.vue'
import StylesView from './views/StylesView.vue'
import ListsView from './views/ListsView.vue'
import RulesetView from './views/RulesetView.vue'
import CharacterWizard from './views/CharacterWizard.vue'
import NewEntryDialog from './components/dialogs/NewEntryDialog.vue'
import ImportDialog from './components/dialogs/ImportDialog.vue'
import ExportDialog from './components/dialogs/ExportDialog.vue'
import DevicesDialog from './components/dialogs/DevicesDialog.vue'
import TalespireDialog from './components/dialogs/TalespireDialog.vue'
import { catchMusicLinks } from './app/musicClicks'
import W2gDialog from './components/dialogs/W2gDialog.vue'
import { startTalespireNews } from './combat/talespire'
import WhichCopy from './components/dialogs/WhichCopy.vue'
import SyncNotice from './components/layout/SyncNotice.vue'
import LinkPreview from './components/entry/LinkPreview.vue'
import TipLayer from './components/layout/TipLayer.vue'
import UndoNote from './components/layout/UndoNote.vue'
import AskDialog from './components/dialogs/AskDialog.vue'
import ImageViewer from './components/dialogs/ImageViewer.vue'
import { printPage } from './app/printPage'
import StartScreen from './components/layout/StartScreen.vue'
import PublishDialog from './components/dialogs/PublishDialog.vue'
import { checkShared, isShared, syncStatus } from './sync/sync'
import { go, hrefEntry } from './app/router'
import { toggleFavourite } from './data/edit'
import { syncTitle } from './app/title'
// players' characters at the GM's table: sent by a player's app, received by the GM's (live sessions)
import './sync/playerCharacters'
// the board in live sessions: what the GM shows, and the players' buys and sells at it
import './board/board'
import './board/playerBoard'

syncTitle()
// tabs: each world's open tabs come back with it; the strip's height is part of the bar's (--bar-h) while it shows
watch(() => (state.db ? state.worldId ?? state.db.meta.title ?? 'world' : ''), w => { if (w) tabsForWorld(w) }, { immediate: true })
watchEffect(() => document.documentElement.classList.toggle('has-tabs', tabs.list.length > 1))
startFlash()
// summons go when their spell ends or they drop to 0 HP (summons.ts)
watchSummons()

/** A world is open (StartScreen opens it). */
const ready = ref(false)
/** What the entry page is made anew for: each entry, except a campaign's journal, kept across its pages (the campaign
 * and its sessions), so turning them redraws only the pages, and a page still turning goes on. */
const entryKey = computed(() => {
  const r = route.current
  if (r.name !== 'entry') return ''
  const x = get(r.id)
  const c = x?.type === 'campaign' ? x : x?.type === 'session' ? get(x.fields.campaign as string | undefined) : undefined
  return c?.type === 'campaign' ? `journal-${c.id}` : r.id
})
/** A new version of the desktop app: downloaded and ready to install (Windows), or out to download (Mac). */
const update = ref<UpdateInfo | null>(null)
desktop?.onUpdate(info => { update.value = info })
// a phone hands the download to Android's installer, which replaces the app; the desktop restarts into the new version
const installUpdate = () => busy('update', android ? 'Opening the installer' : 'Restarting to update', async () => { if (state.dirty) await save(); if (!android) leaving = true; await desktop!.installUpdate() })
const getUpdate = (u: UpdateInfo) => { if (desktop!.downloadUpdate && !u.url) void desktop!.downloadUpdate(); else void desktop!.open(u.url!) }
// the pointer shows that something runs (busy.ts)
watchEffect(() => document.documentElement.classList.toggle('waiting', anyBusy.value))

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
function onKey(ev: KeyboardEvent) {
  const mod = ev.ctrlKey || ev.metaKey
  if (mod && ev.key.toLowerCase() === 'k') { ev.preventDefault(); ui.switcher = !ui.switcher }
  else if (mod && ev.key.toLowerCase() === 's') { ev.preventDefault(); void saveAndClose() }
  else if (mod && ev.key.toLowerCase() === 'p' && !ui.printCards) { ev.preventDefault(); void printPage() }
  // tabs, as in a browser: Ctrl+T a new one (Home), Ctrl+W closes the open one, Ctrl+Tab and Ctrl+Shift+Tab go round.
  // Not while a dialog is open: the page under it would go, and what was picked in it with no question asked.
  else if (mod && !ev.shiftKey && ev.key.toLowerCase() === 't') { ev.preventDefault(); if (!dialogOpen()) openTab('#/', true) }
  else if (mod && !ev.shiftKey && ev.key.toLowerCase() === 'w') { ev.preventDefault(); if (!dialogOpen()) closeTab(activeTab().id) }
  else if (ev.ctrlKey && ev.key === 'Tab') { ev.preventDefault(); if (!dialogOpen()) cycleTab(ev.shiftKey ? -1 : 1) }
  // back and forward as in a browser, but not while typing (Alt+arrows move by word there) or in a dialog
  else if (ev.altKey && !mod && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !typing(ev.target)) {
    ev.preventDefault()
    if (dialogOpen()) return
    if (ev.key === 'ArrowLeft') goBack(); else goForward()
  }
  else if (!mod && !ev.altKey && !typing(ev.target) && route.current.name === 'entry' && !ui.switcher && !ui.newOpen) {
    if (ev.key === 'e' && !route.current.edit && !isShared(get(route.current.id))) { ev.preventDefault(); go(hrefEntry(route.current.id, true)) }
    else if (ev.key === 'f' && !route.current.edit) { ev.preventDefault(); toggleFavourite(route.current.id) }
    else if (ev.key === 'Escape' && route.current.edit) go(hrefEntry(route.current.id))
  }
}
/** Ctrl+S: save; in an edit mode (an entry's, the calendar's) also leave it, as Done does. The field being typed in is
 * committed first (most fields take their value when they lose focus). */
async function saveAndClose() {
  const r = route.current
  const editing = (r.name === 'entry' && r.edit) || (r.name === 'calendar' && r.edit)
  if (editing && document.activeElement instanceof HTMLElement) document.activeElement.blur()
  await save()
  if (r.name === 'entry' && r.edit) go(hrefEntry(r.id))
  else if (r.name === 'calendar' && r.edit) go('#/calendar')
}
// Closing with changes not saved yet: save them and stay open (closing again then works). Never when a save can't
// succeed (read-only, a conflict, a failed save) or for a second try within a few seconds: Electron cancels a
// prevented close silently, so that would leave a window that can't be closed. Reload (from the banner) and installing
// an update go without saving.
let leaving = false, triedToClose = 0
const reload = () => { leaving = true; location.reload() }
function beforeUnload(ev: BeforeUnloadEvent) {
  if (leaving || state.readOnly || state.error || !(state.dirty || state.saving) || Date.now() - triedToClose < 5000) return
  triedToClose = Date.now()
  save()
  ev.preventDefault()
}
/** The mouse's side buttons: back (button 3) and forward (button 4). */
function onMouseUp(ev: MouseEvent) {
  if (ev.button === 3) { ev.preventDefault(); if (!dialogOpen()) goBack() }
  else if (ev.button === 4) { ev.preventDefault(); if (!dialogOpen()) goForward() }
}
// TaleSpire's panel tells the tracker about the minis (desktop only; nothing when it's off)
onMounted(startTalespireNews)
onMounted(() => { catchTabLinks(); catchMusicLinks(); window.addEventListener('keydown', onKey); window.addEventListener('mouseup', onMouseUp); window.addEventListener('beforeunload', beforeUnload) })
onUnmounted(() => { window.removeEventListener('keydown', onKey); window.removeEventListener('mouseup', onMouseUp); window.removeEventListener('beforeunload', beforeUnload) })
</script>

<template>
  <div v-if="ready && state.db" class="shell">
    <TabStrip />
    <TopBar @search="ui.switcher = true" />
    <div v-if="state.readOnly || state.error" class="save-banner" :class="{ err: state.conflict || !!state.error }" role="alert">
      <span><AppIcon :ui="state.readOnly ? 'padlock' : 'warning'" /> {{ state.readOnly || state.error }}
        <details v-if="!state.readOnly && state.errorDetail && state.errorDetail !== state.error" class="err-detail"><summary>Details</summary><code>{{ state.errorDetail }}</code></details></span>
      <button @click="reload">Reload</button>
      <button v-if="state.conflict" class="danger" :class="{ 'is-busy': state.saving }" :disabled="state.saving" @click="overwrite">Overwrite with this window's version</button>
      <button v-else-if="state.error" :class="{ 'is-busy': state.saving }" :disabled="state.saving" @click="save()">{{ state.saving ? 'Saving…' : 'Try again' }}</button>
      <!-- many entries going at once: the check stops it; saving anyway makes a backup first -->
      <button v-if="state.massRemoval" class="danger" :class="{ 'is-busy': state.saving }" :disabled="state.saving" @click="save(false, true)">Save anyway</button>
    </div>
    <div v-if="state.problems.some(p => p.serious) && !state.readOnly && !state.error" class="save-banner" role="status">
      <span><AppIcon ui="warning" /> The data check found {{ state.problems.filter(p => p.serious).length }} serious problem(s) in the data. Nothing was changed.</span>
      <a class="button" href="#/data">Show them</a>
    </div>
    <div v-if="syncStatus.note || syncStatus.error" class="save-banner" :class="{ 'update-banner': !syncStatus.error }" role="status">
      <span><template v-if="syncStatus.error"><AppIcon ui="warning" /> {{ syncStatus.error }}</template><template v-else>✓ {{ syncStatus.note }}</template></span>
      <button v-if="syncStatus.error" :class="{ 'is-busy': syncStatus.busy }" :disabled="syncStatus.busy" @click="checkShared(true)">{{ syncStatus.busy ? 'Checking…' : 'Try again' }}</button>
      <button @click="syncStatus.note = ''; syncStatus.error = ''">OK</button>
    </div>
    <!-- the choice itself is "Which is this?" (WhichCopy.vue): both copies side by side; until then syncing and sending
         to players wait -->
    <div v-if="state.copyOf && route.current.name !== 'copy'" class="save-banner" role="status">
      <span>This world looks like a copy of “{{ state.copyOf.title }}”. Syncing with your devices and sending to players wait until you say which it is.</span>
      <button class="primary" @click="openWhichCopy">Which is this?</button>
    </div>
    <div v-if="state.converted" class="save-banner update-banner" role="status">
      <span>✓ Your data moved into the database (dndesk.sqlite): {{ state.converted.entries }} entries and {{ state.converted.relations }} relations, all checked. The old eldoria.json and session.json stay in the data folder, untouched.</span>
      <button @click="state.converted = null">OK</button>
    </div>
    <div v-if="update" class="save-banner update-banner" role="status">
      <template v-if="update.state === 'downloading'"><span><AppIcon ui="upgrade" /> Downloading GM Notes {{ update.version }}… {{ update.percent ?? 0 }} %</span>
        <progress class="update-progress" :value="update.percent ?? 0" max="100" /></template>
      <template v-else-if="update.state === 'ready'"><span><AppIcon ui="upgrade" /> GM Notes {{ update.version }} is downloaded.<template v-if="android"> The first time, Android asks you to allow GM Notes to install updates.</template></span><button class="primary" :class="{ 'is-busy': isBusy('update') }" :disabled="isBusy('update')" @click="installUpdate">{{ android ? 'Install' : isBusy('update') ? 'Restarting…' : 'Restart and update' }}</button></template>
      <template v-else-if="update.state === 'failed'"><span><AppIcon ui="upgrade" /> <template v-if="update.message">GM Notes {{ update.version }} couldn't be updated: {{ update.message }}</template><template v-else>GM Notes {{ update.version }} couldn't be downloaded; it's tried again the next time the app starts.</template></span></template>
      <template v-else><span><AppIcon ui="upgrade" /> GM Notes {{ update.version }} is out.</span><button class="primary" @click="getUpdate(update)">Download</button></template>
      <button @click="update = null">{{ update.state === 'ready' || update.state === 'available' ? 'Later' : update.state === 'failed' ? 'OK' : 'Hide' }}</button>
    </div>
    <main class="main">
      <HomeView v-if="route.current.name === 'home'" />
      <ListView v-else-if="route.current.name === 'list'" :type="route.current.type" />
      <CalendarEditView v-else-if="route.current.name === 'calendar' && route.current.edit" />
      <CalendarView v-else-if="route.current.name === 'calendar'" :year="route.current.year" :month="route.current.month" />
      <TrackerView v-else-if="route.current.name === 'tracker'" />
      <SpellbookView v-else-if="route.current.name === 'spellbook'" />
      <CraftingView v-else-if="route.current.name === 'crafting'" />
      <AtlasView v-else-if="route.current.name === 'atlas'" :tab="route.current.tab" />
      <OrgsView v-else-if="route.current.name === 'orgs'" />
      <DataView v-else-if="route.current.name === 'data'" />
      <DevicesView v-else-if="route.current.name === 'devices'" :add="route.current.add" />
      <WorldsView v-else-if="route.current.name === 'worlds'" />
      <WhichCopy v-else-if="route.current.name === 'copy'" page />
      <StylesView v-else-if="route.current.name === 'styles'" />
      <ListsView v-else-if="route.current.name === 'lists'" />
      <RulesetView v-else-if="route.current.name === 'rules'" :tab="route.current.tab" />
      <CharacterWizard v-else-if="route.current.name === 'wizard'" />
      <MapPage v-else-if="route.current.name === 'map'" :id="route.current.id" :pin="route.current.pin" :key="'map-' + route.current.id" />
      <DashboardView v-else-if="route.current.name === 'dashboard'" :id="route.current.id" :view="route.current.view" />
      <EncounterView v-else-if="route.current.name === 'entry' && get(route.current.id)?.type === 'encounter'" :id="route.current.id" :key="'enc-' + route.current.id" />
      <EditView v-else-if="route.current.name === 'entry' && route.current.edit" :id="route.current.id" :key="'edit-' + route.current.id" />
      <EntryView v-else-if="route.current.name === 'entry'" :id="route.current.id" :tab="route.current.tab" :key="entryKey" />
    </main>
    <QuickSwitcher v-model="ui.switcher" />
    <PrintCards v-if="ui.printCards" />
    <NewEntryDialog v-model="ui.newOpen" :type="ui.newType" :fields="ui.newFields" />
    <ImportDialog v-model="ui.importPlan" />
    <ExportDialog v-model="ui.worldExport" />
    <DevicesDialog v-if="ui.devices" @close="ui.devices = false" />
    <W2gDialog v-if="ui.w2g" @close="ui.w2g = false" />
    <TalespireDialog v-if="ui.talespire" @close="ui.talespire = false" />
    <WhichCopy v-if="ui.whichCopy" @close="ui.whichCopy = false" />
    <SyncNotice />
    <PublishDialog v-model="ui.publishOpen" />
    <LinkPreview />
    <TipLayer />
    <ContextMenu />
    <UndoNote />
    <AskDialog />
    <ImageViewer />
  </div>

  <StartScreen v-model:ready="ready" />
  <ProgressBar />
</template>
