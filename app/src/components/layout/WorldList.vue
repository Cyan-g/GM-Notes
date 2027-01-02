<script setup lang="ts">
import { android } from '../../app/shell'
// The known worlds, to open one, and below them three ways to get another: an offline world (new, from a world's file,
// or from my other device), a local session (the GM's live session on this network) and online (the GM's shared
// folder). Shown on the Worlds page (⚙ → Your worlds) and on the start screen. On a phone
// the ways to get another are what it is instead (From my computer: AddDevice.vue's steps; My GM's game; a new world;
// from a file), and each world says whether it syncs or is another copy; `page`: on the Worlds page (#/worlds).
import { errorText } from '../../app/errors'
import { dayText } from '../../app/dates'
import { ask, tell } from '../../app/ask'
import AppIcon from '../ui/AppIcon.vue'
import LiveJoin from '../dialogs/LiveJoin.vue'
import DeviceJoin from '../dialogs/DeviceJoin.vue'
import AddDevice from '../devices/AddDevice.vue'
import WorldLock from '../share/WorldLock.vue'
import { devices } from '../../devicesync/devices'
import { nextTick, onMounted, ref, watch } from 'vue'
import { forgetWorld, joinLive, joinWorld, loadWorlds, moveWorld, newWorld, openWorldFolder, switchWorld, worlds } from '../../data/worlds'
import { desktop } from '../../storage/desktop'
import { FORMAT as EXPORT_FORMAT } from '../../data/transfer'
import { keepWorldFile } from '../../data/pendingFile'
import { busy as run, isBusy } from '../../app/busy'

defineProps<{ page?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const naming = ref(false)
/** The new world's name box: it has the focus as soon as it shows. */
const nameBox = ref<HTMLInputElement>()
watch(naming, on => { if (on) void nextTick(() => nameBox.value?.focus()) })
const name = ref('')
onMounted(loadWorlds)
const when = (iso: string) => dayText(iso)
/** What the list says after a world's name: when it was opened; a copy not settled yet, or one set aside; on a phone
 * also whether it syncs, or that it's another copy of the open world (copies share the world's ID, and only the open
 * one syncs). */
function hintOf(w: import('../../data/worlds').KnownWorld) {
  const tag = w.player === 'follows' ? `player · follows ${w.follows ?? 'a GM'}` : w.player === 'own' ? 'player' : ''
  const rest = stateOf(w)
  return tag ? `${tag} · ${rest}` : rest
}
/** When it was opened, and whether it's open, synced or a copy (hintOf puts whose world it is first). */
function stateOf(w: import('../../data/worlds').KnownWorld) {
  if (!w.exists) return 'folder missing'
  if (w.unsettled) return w.current ? 'open · copy, not settled' : `copy, not settled · opened ${when(w.opened)}`
  if (w.older) return `older copy · not synced · opened ${when(w.opened)}`
  if (!android) return w.current ? 'open' : when(w.opened)
  const paired = devices.status?.devices ?? []
  if (w.current) return paired.length ? `open · syncs with ${paired.map(d => d.name).join(' and ')}` : 'open'
  const open = worlds.list.find(x => x.current)
  return open && open.id === w.id ? `another copy · not synced · opened ${when(w.opened)}` : `opened ${when(w.opened)}`
}
/** Join: the worlds found in a shared folder. */
const found = ref<{ folder: string; worlds: { worldId: string; title: string; published: string }[] } | null>(null)
/** Taking a world off the list; on a phone that deletes it, so it asks first. */
async function removing(w: import('../../data/worlds').KnownWorld) {
  // another copy of the open world shares its name: say which one goes
  const which = w.older ? 'the older copy of ' : worlds.list.some(x => x.current && x.id === w.id) ? 'the other copy of ' : ''
  const kept = which ? ' The copy you have open stays as it is.' : ''
  if (android && !(await ask({ title: `Delete ${which}“${w.title}” from this device?`, text: `It is removed for good, with its pictures and backups, and cannot be brought back from here. A copy on a paired computer is not touched.${kept}`, yes: 'Delete it', no: 'Keep it', danger: true }))) return
  await forget(w)
}
const scan = () => run('scan', 'Reading the shared folder', async () => { found.value = await desktop!.shared.scan() })
/** Join: a GM's live session on this network. */
const joiningLive = ref(false)
const joiningDevice = ref(false)
const busy = ref('')
async function moving(w: import('../../data/worlds').KnownWorld) {
  if (!(await ask({ title: `Move “${w.title}” into GM Notes' own folder?`, text: "It's copied there with its pictures, files and backups, then the app uses the copy. The old folder is renamed “… (moved to GM Notes)” and kept, so you can delete it yourself once all is well.", yes: 'Move it' }))) return
  busy.value = `Moving ${w.title}…`
  try { await moveWorld(w) } catch (e) { void tell(`“${w.title}” couldn't be moved`, errorText(e)) } finally { busy.value = '' }
}
const create = () => run('create', 'Making the world', async () => {
  if (!name.value.trim()) return
  await newWorld(name.value)
  emit('done')
})
// opening, forgetting and joining worlds: the button shows it's at work until the window reloads
const open = (w: import('../../data/worlds').KnownWorld) => run(`open:${w.dir}`, `Opening ${w.title}`, () => switchWorld(w))
const forget = (w: import('../../data/worlds').KnownWorld) => run(`forget:${w.dir}`, `Taking ${w.title} off the list`, () => forgetWorld(w))
const openFolder = () => run('open-folder', 'Opening the world', () => openWorldFolder())
const join = (folder: string, w: { worldId: string; title: string }) => run(`join:${w.worldId}`, `Joining ${w.title}`, () => joinWorld(folder, w))
const joinSession = (s: Parameters<typeof joinLive>[0], device: Parameters<typeof joinLive>[1]) => run('join-live', 'Joining the live session', () => joinLive(s, device))
/** A new world from a world's file (Settings → Export the world): the file first, the world named after it; the start
 * screen then asks who you are and starts it from the file (StartScreen, pendingFile). */
const fileInput = ref<HTMLInputElement>()
const fileError = ref('')
async function fromFile(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  fileError.value = ''
  await run('from-file', `Reading ${file.name}`, () => readWorldFile(file))
}
async function readWorldFile(file: File) {
  try {
    const b = JSON.parse(await file.text())
    if (b?.format !== EXPORT_FORMAT || !Array.isArray(b.entries)) throw new Error(`${file.name} isn't a world's file. Use one made with Settings → Export the world.`)
    if (b.main) throw new Error(`${file.name} holds one entry and what it links to, not a world. Start a world, then import it with Settings → Import from a file.`)
    await keepWorldFile(file)
    await newWorld(String(b.from ?? '').trim() || file.name.replace(/\.json$/i, ''))
  } catch (e) {
    fileError.value = e instanceof SyntaxError ? `${file.name} isn't a file this app can read.` : errorText(e)
  }
}
</script>

<template>
  <div class="world-list" :class="{ phone: android }">
    <h5 v-if="page && worlds.list.length" class="world-sub">{{ android ? 'On this phone' : 'On this computer' }}</h5>
    <ul v-if="worlds.list.length">
      <li v-for="w in worlds.list" :key="w.dir" :class="{ current: w.current, gone: !w.exists }">
        <button class="world-open" :class="{ 'is-busy': isBusy(`open:${w.dir}`) }" :disabled="w.current || !w.exists || isBusy(`open:${w.dir}`)" :title="w.dir" @click="open(w)">
          <span class="world-name">{{ w.current ? '● ' : '' }}{{ w.title }}</span>
          <span class="hint">{{ hintOf(w) }}</span>
        </button>
        <button v-if="w.exists && !w.inApp && !worlds.locked" class="link-btn small" :title="`${w.dir}: move it into GM Notes' own folder, where new worlds go (the old folder is renamed, not deleted)`" :disabled="!!busy" @click="moving(w)">Move into GM Notes' folder</button>
        <button v-if="!w.current" class="link-btn x" :class="{ 'is-busy': isBusy(`forget:${w.dir}`) }" :disabled="isBusy(`forget:${w.dir}`)" :title="android ? `Delete ${w.title} from this device` : `Take ${w.title} off the list (its folder stays)`" :aria-label="android ? `Delete ${w.title}` : `Take ${w.title} off the list`" @click="removing(w)"><Ico v-if="!isBusy(`forget:${w.dir}`)" n="close" /></button>
      </li>
    </ul>
    <p v-else-if="worlds.loaded && !worlds.locked" class="muted small">No worlds yet.</p>
    <p v-else-if="!worlds.loaded" class="muted small" role="status"><span class="spinner" aria-hidden="true" />Looking for your worlds…</p>
    <!-- GM worlds locked on this computer: a "GM…" row asks for the PIN (a player can still add worlds of their own) -->
    <WorldLock />
    <!-- a phone keeps its worlds only in the app: nothing else holds a copy unless a computer is paired -->
    <p v-if="android && worlds.list.length" class="muted small">Kept only in this app: deleting one, or uninstalling GM Notes, removes it for good. A world from your computer has its copy there.</p>
    <p v-if="busy" class="muted small" role="status"><span class="spinner" aria-hidden="true" />{{ busy }} (a big world takes a moment)</p>

    <!-- a phone: a world by what it is, one way at a time -->
    <section v-if="android" class="world-section">
      <h5>Add a world</h5>
      <AddDevice v-if="joiningDevice" @cancel="joiningDevice = false" />
      <div v-else-if="joiningLive" class="world-join">
        <p v-if="isBusy('join-live')" class="small" role="status"><span class="spinner" aria-hidden="true" />Joining the session…</p>
        <LiveJoin v-else @chosen="joinSession" @cancel="joiningLive = false" />
      </div>
      <form v-else-if="naming" class="world-new" @submit.prevent="create">
        <input ref="nameBox" v-model="name" placeholder="Name of the new world" aria-label="Name of the new world" />
        <button type="submit" class="primary" :class="{ 'is-busy': isBusy('create') }" :disabled="!name.trim() || isBusy('create')">{{ isBusy('create') ? 'Creating…' : 'Create' }}</button>
        <button type="button" @click="naming = false">Cancel</button>
      </form>
      <div v-else class="world-add">
        <button v-if="desktop?.devices" type="button" @click="joiningDevice = true"><AppIcon ui="link" /><span><b>From my computer</b><span class="hint">a world of yours, kept in sync with it</span></span></button>
        <button type="button" @click="joiningLive = true"><AppIcon ui="share" /><span><b>My GM's game</b><span class="hint">their live session, on this Wi-Fi</span></span></button>
        <button type="button" @click="naming = true"><Ico n="plus" /><span><b>A new world</b><span class="hint">empty, on this phone</span></span></button>
        <button type="button" :class="{ 'is-busy': isBusy('from-file') }" :disabled="isBusy('from-file')" @click="fileInput?.click()"><AppIcon v-if="!isBusy('from-file')" ui="download" /><span><b>From a file</b><span class="hint">a world's file, made with Export the world</span></span></button>
      </div>
      <p v-if="fileError" class="warn-text small">{{ fileError }}</p>
    </section>
    <template v-else>
    <!-- an offline world: on this computer, no connection needed -->
    <section class="world-section">
      <h5>Offline world</h5>
      <form v-if="naming" class="world-new" @submit.prevent="create">
        <input ref="nameBox" v-model="name" placeholder="Name of the new world" aria-label="Name of the new world" />
        <button type="submit" class="primary" :class="{ 'is-busy': isBusy('create') }" :disabled="!name.trim() || isBusy('create')">{{ isBusy('create') ? 'Creating…' : 'Create' }}</button>
        <button type="button" @click="naming = false">Cancel</button>
        <p class="muted small" :title="worlds.worldsDir || undefined">It's kept in GM Notes' own folder (<Ico n="settings" /> → Data shows where).</p>
      </form>
      <DeviceJoin v-else-if="joiningDevice" @cancel="joiningDevice = false" />
      <template v-else>
        <p class="muted small">{{ android ? 'On this device' : 'On this computer' }}: a new world, one from a world's file, or a copy of yours from your other device, kept in sync with it.</p>
        <div class="world-actions">
          <button type="button" @click="naming = true"><Ico n="plus" /> New world…</button>
          <button type="button" title="A world's file, made with Settings → Export the world" :class="{ 'is-busy': isBusy('from-file') }" :disabled="isBusy('from-file')" @click="fileInput?.click()"><AppIcon v-if="!isBusy('from-file')" ui="download" /> {{ isBusy('from-file') ? 'Reading the file…' : 'From a file…' }}</button>
          <button v-if="desktop?.devices && !worlds.locked" type="button" title="A world of yours on another computer, kept in sync with it" @click="joiningDevice = true"><AppIcon ui="link" /> Pair with my other device…</button>
        </div>
        <p v-if="fileError" class="warn-text small">{{ fileError }}</p>
        <!-- worlds live in GM Notes' own folder; one kept elsewhere (a USB stick, a synced folder) is rare -->
        <p v-if="!android && !worlds.locked" class="muted small world-elsewhere">A world kept somewhere else (a USB stick, a synced folder)? <button type="button" class="link-btn small" :class="{ 'is-busy': isBusy('open-folder') }" :disabled="isBusy('open-folder')" @click="openFolder">Open it from its folder…</button></p>
      </template>
    </section>
    <!-- a local session: the GM's live session at the table -->
    <section class="world-section">
      <h5>Local session</h5>
      <div v-if="joiningLive" class="world-join">
        <p v-if="isBusy('join-live')" class="small" role="status"><span class="spinner" aria-hidden="true" />Joining the session…</p>
        <LiveJoin v-else @chosen="joinSession" @cancel="joiningLive = false" />
      </div>
      <template v-else>
        <p class="muted small">Your GM's live session, hosted from their GM Notes on this network (the same Wi-Fi).</p>
        <div class="world-actions"><button type="button" @click="joiningLive = true"><AppIcon ui="share" /> Join a live session…</button></div>
      </template>
    </section>
    <!-- online: the GM's shared folder -->
    <section v-if="!android" class="world-section">
      <h5>Online</h5>
      <div v-if="found" class="world-join">
        <p class="small">In {{ found.folder }}:</p>
        <ul v-if="found.worlds.length">
          <li v-for="w in found.worlds" :key="w.worldId">
            <span><b>{{ w.title }}</b> <span class="muted small">published {{ when(w.published) }}</span></span>
            <button type="button" class="primary" :class="{ 'is-busy': isBusy(`join:${w.worldId}`) }" :disabled="isBusy(`join:${w.worldId}`)" @click="join(found.folder, w)">{{ isBusy(`join:${w.worldId}`) ? 'Joining…' : 'Join' }}</button>
          </li>
        </ul>
        <p v-else class="muted small">No published worlds in that folder. Pick the folder your GM shared (not one inside it), and check it's synced to this computer.</p>
        <div class="world-actions"><button type="button" :class="{ 'is-busy': isBusy('scan') }" :disabled="isBusy('scan')" @click="scan">Another folder…</button><button type="button" @click="found = null">Cancel</button></div>
      </div>
      <template v-else>
        <p class="muted small">A world your GM publishes in a shared online folder (e.g. Google Drive), synced to this computer.</p>
        <div class="world-actions"><button type="button" :class="{ 'is-busy': isBusy('scan') }" :disabled="isBusy('scan')" @click="scan"><AppIcon v-if="!isBusy('scan')" ui="download" /> Join a shared folder…</button></div>
      </template>
    </section>
    </template>
    <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="fromFile" />
  </div>
</template>
