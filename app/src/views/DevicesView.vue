<script setup lang="ts">
// My devices as a page (#/devices, the phone's; a computer uses DevicesDialog.vue): first how syncing stands, in plain
// words (in sync, syncing, can't reach the computer with a checklist of what to try, or not paired yet), then the
// devices and this phone's name, what this phone keeps (the light copy or everything, with what takes the space:
// devicesync/lightCopy.ts), and Add a device (#/devices/add: AddDevice.vue's steps).
import { computed, onMounted, onUnmounted, ref } from 'vue'
import InTopBar from '../components/ui/InTopBar.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import AddDevice from '../components/devices/AddDevice.vue'
import { devices, forgetDevice, freeUpSpace, pausedText, refreshDevices, retryDevices, setDeviceName, setKeepAll, syncNow } from '../devicesync/devices'
import { LIGHT_W, setKeepEverything } from '../devicesync/lightCopy'
import { desktop } from '../storage/desktop'
import { plainSyncError } from '../devicesync/useDeviceJoin'
import { agoText } from '../app/dates'
import { ask } from '../app/ask'
import { errorText } from '../app/errors'
import { busy, isBusy } from '../app/busy'
import { goBack, nav, go } from '../app/router'
import { android } from '../app/shell'
import { ui } from '../app/ui'
import { state } from '../data/store'

defineProps<{ add?: boolean }>()
const now = ref(Date.now())
const timer = window.setInterval(() => { now.value = Date.now() }, 30_000)
onUnmounted(() => clearInterval(timer))
const name = ref('')
const error = ref('')
onMounted(async () => { await refreshDevices().catch(() => {}); name.value = devices.status?.me.name ?? ''; void measure() })

// ---- what this phone keeps, and the space it takes ----
const phone = computed(() => android && !!desktop?.devices.lightFiles && list.value.length > 0)
const space = ref<null | { pictures: number; previews: number; files: number; backups: number; away: number }>(null)
async function sizeOf(dir: string) {
  const names = await desktop!.list('data', dir)
  return (await desktop!.stats('data', names.map(n => `${dir}/${n}`))).reduce((a, s) => a + (s?.size ?? 0), 0)
}
async function measure() {
  if (!phone.value) return
  const [pictures, previews, files, backups, away] = await Promise.all([sizeOf('images'), sizeOf(`previews/${LIGHT_W}/images`), sizeOf('files'), sizeOf('backups'), desktop!.devices.lightFiles!().then(l => l.length)])
  space.value = { pictures, previews, files, backups, away }
}
const mb = (n: number) => !n ? 'none' : n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`
const done = ref('')
const keepStep = ref('')
async function keep(on: boolean) {
  done.value = ''
  await run('dev-keep', on ? 'Getting everything from your computer' : 'Making a light copy', async () => {
    const n = await setKeepAll(on, (i, t) => { keepStep.value = `${i} of ${t}` })
    done.value = on ? (n ? `${n} couldn't come: they're tried again when they're opened.` : 'Everything is on this phone now.') : `${n} pictures are previews now.`
  })
  keepStep.value = ''
  void measure()
}
async function freeUp() {
  done.value = ''
  await run('dev-free', 'Freeing up space', async () => { done.value = `${await freeUpSpace((i, t) => { keepStep.value = `${i} of ${t}` })} pictures are previews now.` })
  keepStep.value = ''
  void measure()
}

const list = computed(() => devices.status?.devices ?? [])
const on = computed(() => list.value.filter(d => d.state === 'connected'))
const names = (l: { name: string }[]) => l.map(d => d.name).join(' and ')
const last = computed(() => list.value.map(d => d.lastSync).filter((x): x is string => !!x).sort().pop() ?? null)
const lastText = computed(() => last.value ? `Last synced ${agoText(last.value, now.value)}` : 'Not synced yet')
/** Devices at another data version (devices.behind): 'here' when this phone needs the update, 'there' when they do. */
const gapHere = computed(() => list.value.filter(d => devices.behind[d.id] === 'here'))
const gapThere = computed(() => list.value.filter(d => devices.behind[d.id] === 'there'))
/** How syncing stands: the status card's look and words. A version gap is no network trouble: it says which to update
 * (as it was last seen: Sync now checks again once it's updated). */
const kind = computed(() => !list.value.length ? 'none' : devices.busy ? 'busy' : gapHere.value.length || gapThere.value.length ? 'update'
  : !on.value.length || devices.error ? 'trouble' : 'ok')
const rawErrors = computed(() => [devices.error, ...list.value.map(d => d.error ?? '')].filter(Boolean))
const STATE = { connected: 'connected', connecting: 'looking…', away: 'not reachable' } as const

async function run(key: string, title: string, job: () => Promise<unknown>) {
  error.value = ''
  await busy(key, title, async () => { try { await job() } catch (e) { error.value = errorText(e) } })
}
const syncAll = () => run('dev-sync', 'Syncing', async () => { await refreshDevices(); for (const d of on.value) await syncNow(d.id) })
/** Every computer stopped trying by itself (3 misses, or no Wi-Fi): Try again starts a new round of tries. */
const paused = computed(() => !on.value.length && list.value.some(d => d.paused))
const offline = computed(() => list.value.some(d => d.paused === 'no-network'))
const retry = (id?: string) => run(`dev-retry${id ? `:${id}` : ''}`, 'Trying again', () => retryDevices(id))
const rename = () => run('dev-name', 'Renaming this device', () => setDeviceName(name.value))
/** Forget a computer. On a light copy, what's only on it (pictures as previews here, files not at all) is offered first:
 * got now while it's reachable, or said plainly what stays missing when it isn't. */
async function forget(id: string, n: string) {
  const plain = "It stops syncing with this world until it's paired again. Each device keeps its own copy as it is."
  const away = phone.value ? (await desktop!.devices.lightFiles!()).length : 0
  if (!away) {
    if (await ask({ title: `Forget ${n}?`, text: plain, yes: 'Forget it', danger: true })) void run(`dev-forget:${id}`, `Forgetting ${n}`, () => forgetDevice(id))
    return
  }
  const reachable = list.value.find(d => d.id === id)?.state === 'connected'
  if (reachable) {
    if (!await ask({ title: `Forget ${n}?`, text: `${away} pictures and files are only whole on ${n}: this phone has previews of the pictures, and the files not at all. They're got from ${n} first, so they stay whole here.\n\n${plain}`, yes: 'Get them, then forget' })) return
    let failed = 0
    const before = devices.keepAll
    await run('dev-keep', `Getting everything from ${n}`, async () => { failed = await setKeepAll(true, (i, t) => { keepStep.value = `${i} of ${t}` }) })
    keepStep.value = ''
    void measure()
    if (failed && !await ask({ title: `Forget ${n} anyway?`, text: `${failed} of them couldn't come. After forgetting, those pictures stay previews and those files can't be opened on this phone.`, yes: 'Forget anyway', danger: true })) {
      // not forgotten after all: the light copy setting stays as it was (what came stays whole)
      if (!before && state.worldId) { setKeepEverything(state.worldId, false); devices.keepAll = false }
      return
    }
  } else if (!await ask({ title: `Forget ${n} while it can't be reached?`, text: `${away} pictures and files are only whole on ${n}. After forgetting, those pictures stay previews and those files can't be opened on this phone. Connect to ${n} first (same Wi-Fi, GM Notes open there) to get them.\n\n${plain}`, yes: 'Forget anyway', danger: true })) return
  void run(`dev-forget:${id}`, `Forgetting ${n}`, () => forgetDevice(id))
}
const addDevice = () => { if (android) go('#/devices/add'); else ui.devices = true }
const leaveAdd = () => { if (nav.canBack) goBack(); else go('#/devices') }
</script>

<template>
  <div class="devices-page">
    <header class="list-head"><InTopBar><h1><span class="icon"><AppIcon ui="link" /></span>{{ add ? 'Add a device' : 'My devices' }}</h1></InTopBar></header>

    <AddDevice v-if="add" @cancel="leaveAdd" />
    <div v-else class="dv-grid">
      <section class="card dv-status" :class="kind" role="status">
        <div class="dv-head">
          <span class="dv-badge" aria-hidden="true"><span v-if="kind === 'busy'" class="spinner" /><Ico v-else-if="kind === 'ok'" n="done" /><AppIcon v-else-if="kind === 'trouble'" ui="warning" /><AppIcon v-else-if="kind === 'update'" ui="upgrade" /><AppIcon v-else ui="link" /></span>
          <div>
            <h2 v-if="kind === 'none'">Not paired yet</h2>
            <h2 v-else-if="kind === 'busy'">Syncing…</h2>
            <h2 v-else-if="kind === 'ok'">In sync with {{ names(on) }}</h2>
            <h2 v-else-if="kind === 'update'">{{ gapHere.length ? 'Update GM Notes on this phone' : `Update GM Notes on ${names(gapThere)}` }}</h2>
            <h2 v-else-if="paused">Sync paused</h2>
            <h2 v-else-if="!on.length">Can't reach {{ names(list) }}</h2>
            <h2 v-else>The last sync didn't work</h2>
            <p v-if="kind === 'none'" class="muted">Pair with your computer to keep {{ state.db?.meta.title }} the same on both, and a copy safe off this phone.</p>
            <p v-if="kind === 'update'" class="muted">{{ gapHere.length ? `${names(gapHere)} ${gapHere.length > 1 ? 'run' : 'runs'} a newer GM Notes.` : `${names(gapThere)} ${gapThere.length > 1 ? 'run' : 'runs'} an older GM Notes.` }} Syncing with {{ gapHere.length + gapThere.length > 1 ? 'them' : 'it' }} waits until both are on the same version; changes on either side are kept until then. {{ lastText }}.</p>
            <p v-else-if="paused" class="muted">{{ offline ? 'This phone is on no Wi-Fi, so it stopped looking.' : `${names(list)} wasn't found 3 times, so this phone stopped looking.` }} It looks again when it joins a Wi-Fi, when GM Notes is opened again, or with Try again.</p>
            <p v-else-if="kind !== 'none'" class="muted">{{ lastText }}.<template v-if="kind === 'trouble' && list.some(d => d.waitingSince)"> Changes made here since {{ agoText(list.map(d => d.waitingSince).filter(Boolean).sort()[0], now) }} wait here and go as soon as it's back.</template></p>
          </div>
        </div>
        <div class="dv-actions">
          <button v-if="kind === 'none'" type="button" class="primary" @click="addDevice"><Ico n="plus" /> Add a device</button>
          <button v-else-if="kind === 'update'" type="button" :class="{ 'is-busy': isBusy('dev-sync') }" :disabled="isBusy('dev-sync')" @click="syncAll">Check again</button>
          <button v-else-if="paused" type="button" class="primary" :class="{ 'is-busy': isBusy('dev-retry') }" :disabled="isBusy('dev-retry')" @click="retry()">Try again</button>
          <button v-else-if="kind === 'trouble'" type="button" class="primary" :class="{ 'is-busy': isBusy('dev-sync') }" :disabled="isBusy('dev-sync')" @click="syncAll">Try again</button>
          <button v-else type="button" :class="{ 'is-busy': isBusy('dev-sync') || devices.busy }" :disabled="isBusy('dev-sync') || devices.busy" @click="syncAll">Sync now</button>
        </div>
        <template v-if="kind === 'trouble'">
          <h3>Check</h3>
          <ul class="dv-check">
            <li>This phone is on the same Wi-Fi as {{ names(list) }}, not on mobile data</li>
            <li>GM Notes is open there, with {{ state.db?.meta.title }}</li>
            <li>On Windows: GM Notes may accept connections on private networks (it asks the first time)</li>
          </ul>
          <details v-if="rawErrors.length" class="add-details"><summary>Details</summary><p v-for="e in rawErrors" :key="e">{{ plainSyncError(e) === e ? e : `${plainSyncError(e)} (${e})` }}</p></details>
        </template>
        <p v-if="error" class="warn-text small">{{ error }}</p>
      </section>

      <section class="dv-side">
        <ul class="dv-list">
          <li v-for="d in list" :key="d.id" class="card">
            <span class="dev-dot" :class="d.state" aria-hidden="true" />
            <span class="dv-name"><b>{{ d.name }}</b><span class="muted small">{{ pausedText(d, true) || STATE[d.state] }}</span>
              <span v-if="Math.abs(d.clockOff) > 60" class="warn-text small">Its clock is {{ Math.round(Math.abs(d.clockOff) / 60) }} min {{ d.clockOff > 0 ? 'behind' : 'ahead of' }} this one's: set both to the right time.</span></span>
            <button v-if="d.paused" type="button" class="link-btn" :class="{ 'is-busy': isBusy(`dev-retry:${d.id}`) }" :disabled="isBusy(`dev-retry:${d.id}`)" @click="retry(d.id)">Try again</button>
            <button type="button" class="link-btn" :class="{ 'is-busy': isBusy(`dev-forget:${d.id}`) }" :disabled="isBusy(`dev-forget:${d.id}`)" @click="forget(d.id, d.name)">Forget</button>
          </li>
          <li class="card">
            <span class="dev-dot connected" aria-hidden="true" />
            <label class="dv-name"><b>This phone</b><input v-model="name" maxlength="60" aria-label="This phone's name" @change="rename" /></label>
          </li>
        </ul>
        <button v-if="list.length" type="button" class="dv-add" @click="addDevice"><Ico n="plus" /> Add a device</button>
        <section v-if="phone" class="card dv-keep">
          <h3>On this phone</h3>
          <label class="add-choice" :class="{ on: !devices.keepAll }"><input type="radio" :checked="!devices.keepAll" :disabled="isBusy('dev-keep')" @change="keep(false)" />
            <span><b>A light copy</b><span class="muted small">Pictures as previews; the whole picture or file comes from {{ names(list) }} when it's opened, then stays. Maps stay whole. Backups: the last 7 days.</span></span></label>
          <label class="add-choice" :class="{ on: devices.keepAll }"><input type="radio" :checked="devices.keepAll" :disabled="isBusy('dev-keep')" @change="keep(true)" />
            <span><b>Keep everything</b><span class="muted small">For playing away from {{ names(list) }}: every picture and file whole, and backups as on a computer.</span></span></label>
          <p v-if="space" class="muted small">Whole pictures {{ mb(space.pictures) }} · previews {{ mb(space.previews) }} · files {{ mb(space.files) }} · backups {{ mb(space.backups) }}<template v-if="space.away"> · {{ space.away }} on {{ names(list) }} only</template></p>
          <p v-if="keepStep" class="muted small" role="status"><span class="spinner" aria-hidden="true" />{{ keepStep }}</p>
          <p v-else-if="done" class="small" role="status">{{ done }}</p>
          <button v-if="!devices.keepAll" type="button" :class="{ 'is-busy': isBusy('dev-free') }" :disabled="isBusy('dev-free') || isBusy('dev-keep')" @click="freeUp">Free up space</button>
        </section>
        <details class="add-details">
          <summary>What syncs?</summary>
          <p>The whole world, pictures included: a change made on one device shows up on the other while both have it open, and one that was off catches up when it's on again. Changed on both before they talked: the newer change wins, and the other is kept in the entry's History.</p>
          <p>Not synced: the look (theme, card style), GM or player mode, sharing and backups. Each device keeps its own.</p>
        </details>
      </section>
    </div>
  </div>
</template>
