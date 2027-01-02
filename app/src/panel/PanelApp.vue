<script setup lang="ts">
// The TaleSpire panel's one page: the GM's combat tracker in DM mode (the fight changed here goes to GM Notes, which
// saves it; all else is read-only), the current character's sheet in
// player mode, from the world of the GM Notes on this computer. The player plays their character here as on its page
// (HP, conditions, slots and casting, uses and rests, inventory): each change goes to GM Notes, which saves it; all
// else is read-only. Links inside (a spell, an item) open their entry page here too; Home goes back. A save in GM
// Notes reloads the world (at most every 2 s), after this panel's own change is sent.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { db, get, open, playerMode, save, state } from '../data/store'
import { go, route } from '../app/router'
import { panelFight, panelOwn } from '../app/shell'
import { provideLocked } from '../composables/useReadOnly'
import { FightPanelBackend, PlayerPanelBackend, panelBackend, panelStorage, watchChanges } from './connect'
import { talespireWorldLoaded } from './talespireHooks'
import TrackerView from '../views/TrackerView.vue'
import EntryView from '../views/EntryView.vue'
import LinkPreview from '../components/entry/LinkPreview.vue'
import TipLayer from '../components/layout/TipLayer.vue'
import AskDialog from '../components/dialogs/AskDialog.vue'
import ImageViewer from '../components/dialogs/ImageViewer.vue'
import ContextMenu from '../components/layout/ContextMenu.vue'
import UndoNote from '../components/layout/UndoNote.vue'

const READ_ONLY = 'Shown from GM Notes, read-only: change things there.'
/** The world is loaded; `problem`: why it isn't. */
const ready = ref(false)
const problem = ref('')
const loading = ref(false)
/** What Home showed at the last load (the mode and the player's character), to notice it changed. */
let lastShown: string | null = null

async function load() {
  loading.value = true
  const t = performance.now()
  try {
    // the player's change waiting to go to GM Notes goes first, or the reload would drop it
    if (state.dirty && (panelOwn.value || panelFight.value)) await save()
    // (open() may set its own reason when the data is too old or too new; otherwise it's read-only because it's the
    // panel, except a player's own character, whose changes go to GM Notes)
    state.readOnly = ''
    panelOwn.value = null
    panelFight.value = false
    if (!(await open(panelBackend(), panelStorage()))) { problem.value = 'GM Notes has no world open.'; ready.value = false; return }
    const own = playerMode.value ? get(db().meta.currentCharacter) : undefined
    if (!state.readOnly && own?.type === 'pc') { state.backend = new PlayerPanelBackend(own.id, own); panelOwn.value = own.id }
    else if (!state.readOnly && !playerMode.value && !db().follow) { state.backend = new FightPanelBackend(db()); panelFight.value = true }
    else if (!state.readOnly) state.readOnly = READ_ONLY
    // switched between GM and player mode (or another character) in GM Notes: back to what Home shows now (the
    // tracker, or the character's sheet), from wherever the panel was (a sheet's tab, a spell)
    const shows = `${playerMode.value ? 'player' : 'gm'}:${own?.id ?? ''}`
    if (lastShown != null && shows !== lastShown && route.current.name !== 'home') go('#/')
    lastShown = shows
    ready.value = true
    problem.value = ''
    // TaleSpire hears the fight anew (the GM's panel only)
    talespireWorldLoaded()
    console.info(`[panel] world loaded in ${Math.round(performance.now() - t)} ms (${Object.keys(db().entries).length} entries)`)
  } catch (e) {
    problem.value = `GM Notes doesn't answer: ${(e as Error).message}. Is it running, with the TaleSpire panel switched on?`
  } finally { loading.value = false }
}

// a burst of saves reloads once, at most every 2 s
let last = 0, pending: ReturnType<typeof setTimeout> | undefined
function changed() {
  if (pending) return
  const wait = Math.max(0, last + 2000 - Date.now())
  pending = setTimeout(() => { pending = undefined; last = Date.now(); void load() }, wait)
}
let stop = () => {}
// everything shown is read-only but the player's own character (its entry page unlocks it: EntryView)
provideLocked(computed(() => true))
onMounted(async () => { await load(); stop = watchChanges(changed) })
onUnmounted(() => { stop(); clearTimeout(pending) })

/** The player's character: the one their app treats as theirs. */
const pc = computed(() => (ready.value ? get(db().meta.currentCharacter) : undefined))
/** What Home shows: the tracker for the GM, the character's sheet for a player. */
const home = computed(() => route.current.name === 'home' || (route.current.name !== 'entry' && route.current.name !== 'tracker'))
</script>

<template>
  <div v-if="ready" class="shell panel-app">
    <header class="topbar panel-bar">
      <a class="brand" href="#/" :title="playerMode ? 'Back to your character' : 'Back to the tracker'">{{ db().meta.title }}</a>
      <div id="bar-title" class="bar-title" />
      <div id="bar-tools" class="bar-slot" />
      <button class="bar-icon" :class="{ 'is-busy': loading }" title="Load again from GM Notes" aria-label="Reload" @click="load">⟳</button>
    </header>
    <main class="main">
      <template v-if="home">
        <TrackerView v-if="!playerMode" />
        <EntryView v-else-if="pc" :id="pc.id" :key="pc.id" />
        <p v-else class="muted panel-note">Pick your character in GM Notes (on its Home page) to see the sheet here.</p>
      </template>
      <TrackerView v-else-if="route.current.name === 'tracker'" />
      <EntryView v-else-if="route.current.name === 'entry' && get(route.current.id)" :id="route.current.id" :tab="route.current.tab" :key="route.current.id + (route.current.tab ?? '')" />
      <p v-else class="muted panel-note">That's not in this world any more. <a href="#/" @click.prevent="go('#/')">Back</a></p>
    </main>
    <LinkPreview />
    <TipLayer />
    <ImageViewer />
    <ContextMenu />
    <UndoNote />
    <AskDialog />
  </div>
  <div v-else class="panel-app panel-wait">
    <p v-if="problem">{{ problem }}</p>
    <p v-else class="muted">Loading from GM Notes…</p>
    <button v-if="problem" :class="{ 'is-busy': loading }" @click="load">Try again</button>
  </div>
</template>
