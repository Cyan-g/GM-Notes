<script setup lang="ts">
import InTopBar from '../components/ui/InTopBar.vue'
import { android } from '../app/shell'
import { errorText } from '../app/errors'
import { dateTimeText } from '../app/dates'
import { ask, tell } from '../app/ask'
import AppIcon from '../components/ui/AppIcon.vue'
import { TYPES } from '../model/schema'
import { hrefEntry } from '../app/router'
// Where the data lives, copying it somewhere safe, and going back to an earlier version.
import { computed, onMounted, ref } from 'vue'
import { db, entries, save, state, touch } from '../data/store'
import type { Entry } from '../model/types'
import { checkDatabase } from '../data/validate'
import EntryLink from '../components/entry/EntryLink.vue'
import { backupTo, daysSince, listBackups, restoreBackup } from '../data/backup'
import { DesktopStorage, desktop, folderName } from '../storage/desktop'
import { loadWorlds, moveWorld, worlds } from '../data/worlds'
import { busy, isBusy } from '../app/busy'
import { sizeText } from '../app/sizes'
import { findUnused, removeUnused, type Unused } from '../data/unusedFiles'

const progress = ref<{ done: number; total: number } | null>(null)
const message = ref('')
const error = ref('')
const backups = ref<string[]>([])

// The desktop app: folders are paths chosen with the system dialog.
const destPath = ref<string | null>(null)
const dataPath = ref<string | null>(null)
const version = ref('')
const destName = computed(() => (destPath.value ? folderName(destPath.value) : ''))

// Deleted entries the database still remembers (their last version), to bring back.
const deleted = ref<{ saved: string; entry: Entry }[]>([])
async function loadDeleted() { try { deleted.value = await state.backend!.deleted() } catch { deleted.value = [] } }
const broughtBack = ref<Entry | null>(null)
const bringBack = (d: { entry: Entry }) => busy(`bring:${d.entry.id}`, `Bringing back ${d.entry.name}`, async () => {
  db().entries[d.entry.id] = { ...JSON.parse(JSON.stringify(d.entry)), updated: new Date().toISOString() }
  touch()
  await save()
  await loadDeleted()
  broughtBack.value = db().entries[d.entry.id] ?? null
})
// Pictures and files nothing uses any more (data/unusedFiles.ts): looked for when asked, removed when the user says so.
const unused = ref<Unused[] | null>(null)
const unusedTotal = computed(() => (unused.value ?? []).reduce((n, u) => n + u.size, 0))
const showUnused = ref(false)
const unusedDone = ref('')
const unusedError = ref('')
const lookUnused = () => busy('unused', 'Looking for unused pictures and files', async () => {
  unusedDone.value = unusedError.value = ''
  try { unused.value = await findUnused() } catch (e) { unusedError.value = errorText(e) }
})
async function removeAllUnused() {
  const list = unused.value ?? []
  if (!list.length) return
  const what = `${list.length} ${list.length === 1 ? 'picture or file' : 'pictures and files'}`
  const copied = last.value ? `The last backup copy is from ${when(last.value)}; anything in it stays there.` : "There's no backup copy yet: make one first if you might want them back."
  if (!(await ask({ title: `Delete ${what} (${sizeText(unusedTotal.value)})?`, text: `No entry, earlier version or deleted entry uses them. They're deleted for good, here and on the paired devices. ${copied}`, yes: 'Delete them', danger: true }))) return
  await busy('unused', `Deleting ${what}`, async () => {
    try {
      const gone = await removeUnused(list.map(u => u.path))
      unusedDone.value = `${gone.length} deleted, ${sizeText(gone.reduce((n, u) => n + u.size, 0))} freed.`
      unused.value = await findUnused()
    } catch (e) { unusedError.value = errorText(e) }
  })
}
/** Until the earlier versions are listed. */
const backupsLoaded = ref(false)

onMounted(async () => {
  if (desktop) void loadWorlds()
  loadDeleted()
  if (desktop) {
    destPath.value = await desktop.getFolder('backup')
    dataPath.value = await desktop.getFolder('data')
    version.value = (await desktop.info()).version
  }
  try { backups.value = await listBackups() } finally { backupsLoaded.value = true }
})

/** The open world in the list of worlds: whether it's in the app's own folder. */
const here = computed(() => worlds.list.find(w => w.current))
const moving = ref('')
async function moveHere() {
  const w = here.value
  if (!w || !(await ask({ title: `Move “${w.title}” into GM Notes' own folder?`, text: "It's copied there with its pictures, files and backups, then the app uses the copy. The old folder is renamed “… (moved to GM Notes)” and kept, so you can delete it yourself once all is well.", yes: 'Move it' }))) return
  moving.value = 'Moving… (a big world takes a moment)'
  try { await moveWorld(w) } catch (e) { moving.value = ''; void tell(`“${w.title}” couldn't be moved`, errorText(e)) }
}
/** Desktop: open another data folder (the app starts over with it). */
const changeDataFolder = () => busy('data-folder', 'Opening another folder', async () => {
  if (state.dirty) await save()
  if (await desktop!.pickFolder('data')) location.reload()
})

// The data check, run again whenever the data changes while this page is open.
const problems = computed(() => checkDatabase(db()).sort((a, b) => Number(!!b.serious) - Number(!!a.serious)))
const showAll = ref(false)
const last = computed(() => db().meta.externalBackup)
const age = computed(() => daysSince(last.value))
const edited = computed(() => db().meta.edited)

const run = (choose: boolean) => busy('backup', 'Making a backup copy', () => copyOut(choose))
async function copyOut(choose: boolean) {
  error.value = ''
  message.value = ''
  try {
    if (!desktop) throw new Error('Copying to another folder works in the desktop app.')
    if (choose || !destPath.value) destPath.value = await desktop.pickFolder('backup')
    if (!destPath.value) return
    const folder = await backupTo(new DesktopStorage('backup', folderName(destPath.value)), (done, total) => { progress.value = { done, total } })
    message.value = `Copied to “${folderName(destPath.value)}”, into the folder ${folder}.`
  } catch (e) {
    error.value = errorText(e)
  } finally {
    progress.value = null
  }
}

/** Who else goes back with a restore: the paired devices (it reaches them as the newest change) and, with their next
 * update, the player copies on this computer. */
async function alsoBack(): Promise<string> {
  const devs = (await desktop?.devices?.status().catch(() => null))?.devices.map(d => `“${d.name}”`) ?? []
  const copies = (await desktop?.publish?.copies?.().catch(() => []) ?? []).map(c => `“${c.title}”`)
  const list = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0])
  return [
    devs.length ? `\n\nThe paired ${devs.length === 1 ? 'device' : 'devices'} ${list(devs)} ${devs.length === 1 ? 'goes' : 'go'} back to it too, the next time ${devs.length === 1 ? 'it syncs' : 'they sync'}: ${devs.length === 1 ? 'its' : 'their'} changes since then are replaced as well.` : '',
    copies.length ? `\n\nThe player ${copies.length === 1 ? 'copy' : 'copies'} ${list(copies)} on this computer ${copies.length === 1 ? 'gets' : 'get'} it with the next Send.` : '',
  ].join('')
}
async function restore(name: string) {
  if (!(await ask({ title: `Go back to ${name}?`, text: `Everything changed since then is replaced. The current state is kept as a backup first, so this can be undone.${await alsoBack()}`, yes: 'Go back to it', danger: true }))) return
  await busy(`restore:${name}`, `Going back to ${pretty(name)}`, () => restoreTo(name))
}
async function restoreTo(name: string) {
  error.value = ''
  try {
    await restoreBackup(name)
    message.value = `Restored ${name}.`
    backups.value = await listBackups()
  } catch (e) { error.value = errorText(e) }
}
const pretty = (n: string) => {
  const m = n.match(/(\d{4})-(\d\d)-(\d\d)-(\d\d)-?(\d\d)-?(\d\d)?/)
  const kind = n.startsWith('before-restore') ? ' (before a restore)' : ''
  return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}${kind}` : n
}
/** Links open in the browser (desktop app) or a new tab. */
const open = (url: string) => (desktop ? desktop.open(url) : window.open(url, '_blank'))
/** One way to write a moment on this page: "22 Nov 2026, 14:03". */
const when = (t: string | number | Date) => dateTimeText(t)
</script>

<template>
  <div class="data-view">
    <header class="list-head"><InTopBar><h1><span class="icon"><AppIcon ui="save" /></span>Data & backups</h1></InTopBar></header>

    <div class="home-grid">
      <section class="card">
        <h3>Your data</h3>
        <dl>
          <dt>Folder</dt>
          <dd v-if="desktop"><code class="data-path" :title="dataPath ?? undefined">{{ dataPath }}</code><span v-if="!android" class="data-path-actions"><button class="chip-btn" @click="desktop.showFolder('data')">Show in Explorer</button><button class="chip-btn" :class="{ 'is-busy': isBusy('data-folder') }" :disabled="isBusy('data-folder')" @click="changeDataFolder">Open another…</button></span>
            <template v-if="here && !here.inApp"><br /><button class="link-btn" title="Copy it into GM Notes' own folder, where new worlds go; the old folder is renamed, not deleted" :class="{ 'is-busy': !!moving }" :disabled="!!moving" @click="moveHere">Move into GM Notes' folder</button>
              <span class="muted small" role="status">{{ moving }}</span></template></dd>
          <dd v-else>{{ state.storage?.label }}</dd>
          <dt>Entries</dt><dd>{{ entries.length }}, with {{ db().relations.length }} relations</dd>
          <dt>Saved</dt><dd><span v-if="state.saving" class="spinner" aria-hidden="true" />{{ state.saving ? 'saving…' : state.dirty ? 'unsaved changes' : state.savedAt ? `all saved, ${when(state.savedAt)}` : 'all saved' }} <button v-if="state.dirty && !state.saving" class="link-btn" @click="save()">Save now</button></dd>
          <dt v-if="version">App</dt><dd v-if="version">GM Notes {{ version }}</dd>
          <dt>Last edit</dt><dd>{{ edited ? when(edited) : 'none yet' }}</dd>
        </dl>
      </section>

      <section class="card" :class="{ warn: age == null || age > 7 }">
        <h3>Backup copy</h3>
        <p class="small">The app keeps its own backups, but they're on the same drive as the world. A backup copy on another drive (or a USB stick) survives losing that one.</p>
        <p><b>Last backup copy:</b> {{ last ? `${when(last)} (${age === 0 ? 'today' : age + ' days ago'})` : 'never' }}</p>
        <template v-if="desktop">
          <div class="row-btns">
            <button class="primary" :class="{ 'is-busy': isBusy('backup') }" :disabled="isBusy('backup')" @click="run(false)">{{ destName ? `Make a backup copy in “${destName}”` : 'Make a backup copy…' }}</button>
            <button v-if="destName" :disabled="isBusy('backup')" @click="run(true)">Other folder…</button>
          </div>
          <p v-if="progress" class="small" role="status"><span class="spinner" aria-hidden="true" />Copying {{ progress.done }} of {{ progress.total }} files…</p>
          <p v-else-if="isBusy('backup')" class="small muted" role="status"><span class="spinner" aria-hidden="true" />Saving and getting ready…</p>
        </template>
        <p v-else class="small muted">Copying to another folder works in the desktop app.</p>
        <p v-if="message" class="small ok">{{ message }}</p>
        <p v-if="error" class="small error">{{ error }}</p>
      </section>
    </div>

    <section class="card data-check" :class="{ warn: problems.some(p => p.serious) }">
      <h3>Data check <span class="muted small">{{ problems.length ? `${problems.length} to look at` : 'all fine' }}</span></h3>
      <p class="small muted">Every entry and relation is checked against what the app expects: known fields, values of the right kind, links to entries that exist. Nothing is changed here; fix what's listed on the entry itself.</p>
      <ul v-if="problems.length" class="rel">
        <li v-for="(p, i) in showAll ? problems : problems.slice(0, 30)" :key="i" :class="{ serious: p.serious }">
          <EntryLink v-if="p.entry && db().entries[p.entry]" :id="p.entry" :label="p.where" />
          <span v-else>{{ p.where }}</span>
          <span class="role">{{ p.message }}</span>
        </li>
      </ul>
      <button v-if="problems.length > 30 && !showAll" class="link-btn" @click="showAll = true">Show all {{ problems.length }}</button>
    </section>

    <section v-if="deleted.length" class="card">
      <h3>Deleted entries <span class="muted small">{{ deleted.length }}</span></h3>
      <p class="small muted">The last version of every deleted entry is kept. Bringing one back restores the entry; its relations have to be added again.</p>
      <p v-if="broughtBack" class="ok small"><Ico n="done" /> <a :href="hrefEntry(broughtBack.id)">{{ broughtBack.name }}</a> is back. Add its relations again on its page.</p>
      <ul class="rel deleted-list">
        <li v-for="d in deleted" :key="d.entry.id + d.saved">
          <span>{{ d.entry.name }}</span><span class="role">{{ TYPES[d.entry.type]?.label ?? d.entry.type }}, deleted {{ when(d.saved) }}</span>
          <button class="link-btn" :class="{ 'is-busy': isBusy(`bring:${d.entry.id}`) }" :disabled="!!state.readOnly || !!db().entries[d.entry.id] || isBusy(`bring:${d.entry.id}`)" @click="bringBack(d)">Bring back</button>
        </li>
      </ul>
    </section>

    <section v-if="!android" class="card unused-card">
      <h3>Unused pictures and files <span v-if="unused" class="muted small">{{ unused.length ? `${unused.length}, ${sizeText(unusedTotal)}` : 'none' }}</span></h3>
      <p class="small muted">Pictures and files stay in the world's folder after nothing shows them any more. Only those that no entry, no earlier version of one and no deleted entry uses are listed.</p>
      <p v-if="unusedDone" class="ok small"><Ico n="done" /> {{ unusedDone }}</p>
      <p v-if="unusedError" class="error small" role="alert">{{ unusedError }}</p>
      <template v-if="unused?.length">
        <ul class="rel">
          <li v-for="u in showUnused ? unused : unused.slice(0, 10)" :key="u.path"><span>{{ u.path }}</span><span class="role">{{ sizeText(u.size) }}</span></li>
        </ul>
        <button v-if="unused.length > 10 && !showUnused" class="link-btn" @click="showUnused = true">Show all {{ unused.length }}</button>
      </template>
      <div class="row-btns">
        <button v-if="!unused" :class="{ 'is-busy': isBusy('unused') }" :disabled="isBusy('unused')" @click="lookUnused">Look for them</button>
        <button v-else-if="unused.length" class="danger" :class="{ 'is-busy': isBusy('unused') }" :disabled="isBusy('unused') || !!state.readOnly" @click="removeAllUnused">Delete them…</button>
      </div>
    </section>

    <section class="card backups-card">
      <h3>Earlier versions</h3>
      <p class="small muted">Copies of the whole database, made automatically at most every 10 minutes while you edit. Thinned out over time: everything from the last 2 hours, then one per hour for 2 days, one per day for 2 months, and one per month after that.</p>
      <ul v-if="backups.length" class="rel">
        <li v-for="b in backups" :key="b"><span>{{ pretty(b) }}</span><button class="link-btn" :class="{ 'is-busy': isBusy(`restore:${b}`) }" :disabled="isBusy('backup') || backups.some(x => isBusy(`restore:${x}`))" @click="restore(b)">Go back to this</button></li>
      </ul>
      <p v-else-if="!backupsLoaded" class="muted small" role="status"><span class="spinner" aria-hidden="true" />Looking for earlier versions…</p>
      <p v-else class="muted small">None yet. They appear once you've edited something.</p>
    </section>

    <p class="muted small credits">Icons from <a href="https://game-icons.net" @click.prevent="open('https://game-icons.net')">game-icons.net</a> by Lorc, Delapouite and the other game-icons.net artists, under <a href="https://creativecommons.org/licenses/by/3.0/" @click.prevent="open('https://creativecommons.org/licenses/by/3.0/')">CC BY 3.0</a>.</p>
    <p class="muted small credits">Fonts Cinzel, EB Garamond, Cormorant Garamond, IM Fell English, Uncial Antiqua, MedievalSharp, Almendra, Alegreya, Crimson Pro, Lora and Atkinson Hyperlegible, under the <a href="https://openfontlicense.org" @click.prevent="open('https://openfontlicense.org')">SIL Open Font License 1.1</a>.</p>
    <p class="muted small credits">This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at <a href="https://www.dndbeyond.com/srd" @click.prevent="open('https://www.dndbeyond.com/srd')">dndbeyond.com/srd</a>. The SRD 5.2.1 is licensed under the <a href="https://creativecommons.org/licenses/by/4.0/legalcode" @click.prevent="open('https://creativecommons.org/licenses/by/4.0/legalcode')">Creative Commons Attribution 4.0 International License</a>.</p>
  </div>
</template>
