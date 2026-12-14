<script setup lang="ts">
import { android } from '../../app/shell'
// "My devices": this world kept in sync with the user's other computers (devicesync/, electron/devices.cjs). This
// device's name, the paired devices (reachable or not, last sync, a clock that's off, why the last try failed), "Sync now" and "Forget", and
// adding a device: a code shown here for ten minutes, typed in on the other one (world list → Pair with my other
// device…, on a phone the Worlds page → From my computer), which then gets a copy of the world (or syncs the copy it has, when paired again).
import { errorText } from '../../app/errors'
import { agoText } from '../../app/dates'
import { ask } from '../../app/ask'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import ModalFrame from '../ui/ModalFrame.vue'
import { devices, forgetDevice, pausedText, refreshDevices, retryDevices, setDeviceName, startPairing, stopPairing, syncNow } from '../../devicesync/devices'
import { state } from '../../data/store'
import AppIcon from '../ui/AppIcon.vue'
import QrCode from '../ui/QrCode.vue'
import { qrLink } from '../../app/qrLink'
import { busy, isBusy } from '../../app/busy'

const emit = defineEmits<{ close: [] }>()
const s = computed(() => devices.status)
const name = ref('')
const error = ref('')
const now = ref(Date.now())
let timer: number | undefined
const loading = ref(true)
onMounted(async () => {
  try { await refreshDevices() } finally { loading.value = false }
  name.value = s.value?.me.name ?? ''
  timer = window.setInterval(() => { now.value = Date.now() }, 1000)
})
onUnmounted(() => { clearInterval(timer) })

const left = computed(() => {
  const u = s.value?.pairing?.until
  if (!u) return ''
  const sec = Math.max(0, Math.round((u - now.value) / 1000))
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
})
function ago(iso: string | null) {
  if (!iso) return 'not yet'
  return agoText(iso, now.value)
}
const STATE = { connected: 'connected', connecting: 'looking…', away: 'not reachable' } as const
/** A job under a key (busy.ts: its button shows it's at work), its error shown below. */
async function run(key: string, title: string, job: () => Promise<unknown>) {
  error.value = ''
  await busy(key, title, async () => { try { await job() } catch (e) { error.value = errorText(e) } })
}
const rename = () => run('dev-name', 'Renaming this device', () => setDeviceName(name.value))
const pair = () => run('dev-pair', 'Opening pairing', startPairing)
const forget = async (id: string, n: string) => { if (await ask({ title: `Forget ${n}?`, text: "It stops syncing with this world until it's paired again. Its own copy of the world stays as it is.", yes: 'Forget it', danger: true })) void run(`dev-forget:${id}`, `Forgetting ${n}`, () => forgetDevice(id)) }
</script>

<template>
  <ModalFrame teleport class="devices-dialog" aria-label="My devices" title="My devices" @close="emit('close')">
    <p class="small muted">{{ state.db?.meta.title }} stays the same on your other computers: changes made on one show up on the others while both have it open, and a device that was off catches up when it's on again. Changed on two devices before they talked: the newer change wins; for an entry, the other one is kept in its History.</p>

    <label class="dev-me small">This device is called <input v-model="name" maxlength="60" aria-label="This device's name" @change="rename" /><span v-if="isBusy('dev-name')" class="spinner" aria-label="Saving the name" /></label>

    <h4>Paired devices</h4>
    <ul v-if="s?.devices.length" class="dev-list">
      <li v-for="d in s.devices" :key="d.id">
        <span class="dev-dot" :class="d.state" :title="STATE[d.state]" />
        <span class="dev-name"><b>{{ d.name }}</b>
          <span class="muted small">{{ pausedText(d, android) || STATE[d.state] }} · last synced {{ ago(d.lastSync) }}<template v-if="d.host"> · {{ d.host }}{{ d.port && d.port !== 47110 ? `:${d.port}` : '' }}</template></span>
          <span v-if="Math.abs(d.clockOff) > 60" class="warn-text small">Its clock is {{ Math.round(Math.abs(d.clockOff) / 60) }} min {{ d.clockOff > 0 ? 'behind' : 'ahead of' }} this one's: set both to the right time, or the wrong change may win.</span>
          <span v-if="d.error" class="warn-text small">{{ d.error }}</span>
        </span>
        <!-- stopped trying by itself (3 misses, or no network): a new round of tries -->
        <button v-if="d.paused" type="button" class="chip-btn" :class="{ 'is-busy': isBusy(`dev-retry:${d.id}`) }" :disabled="isBusy(`dev-retry:${d.id}`)" title="Look for it on the network again" @click="run(`dev-retry:${d.id}`, `Looking for ${d.name}`, () => retryDevices(d.id))">Try again</button>
        <button v-else type="button" class="chip-btn" :class="{ 'is-busy': devices.busy }" :disabled="d.state !== 'connected' || devices.busy" title="Get its latest changes now" @click="run(`dev-sync:${d.id}`, `Syncing with ${d.name}`, () => syncNow(d.id))">{{ devices.busy ? 'Syncing…' : 'Sync now' }}</button>
        <button type="button" class="link-btn small" :class="{ 'is-busy': isBusy(`dev-forget:${d.id}`) }" :disabled="isBusy(`dev-forget:${d.id}`)" @click="forget(d.id, d.name)">Forget</button>
      </li>
    </ul>
    <p v-else-if="loading" class="muted small" role="status"><span class="spinner" aria-hidden="true" />Looking up your devices…</p>
    <p v-else class="muted small">None yet.</p>
    <p v-if="devices.busy" class="muted small" role="status"><span class="spinner" aria-hidden="true" />Syncing…</p>
    <p v-if="devices.error" class="warn-text small">Last sync: {{ devices.error }}</p>

    <h4>Add a device</h4>
    <div v-if="s?.pairing" class="dev-pairing">
      <p class="small">On the other device, in GM Notes: on a phone, tap the world's name, then <b>From my computer</b>; on a computer, click the world's name at the top left, then <b>Pair with my other device…</b>. Enter this code, or scan the QR code with the phone. You'll be asked here to allow it.</p>
      <div class="qr-row">
        <p class="dev-code">{{ s.pairing.code }}</p>
        <QrCode v-if="s.addresses.length" :text="qrLink({ kind: 'pair', code: s.pairing.code, addresses: s.addresses, port: s.port ?? undefined })" label="The QR code for the phone to scan" />
      </div>
      <p class="muted small">Open for {{ left }}. If it isn't found by itself, enter this computer's address there: {{ s.addresses.map(a => s!.port && s!.port !== 47110 ? `${a}:${s!.port}` : a).join(' or ') }}.</p>
      <button type="button" :class="{ 'is-busy': isBusy('dev-stop') }" :disabled="isBusy('dev-stop')" @click="run('dev-stop', 'Stopping pairing', stopPairing)">Stop</button>
    </div>
    <template v-else>
      <p class="small">Both computers need GM Notes, on the same network (or connected through something like Tailscale). The other one gets a full copy of this world, pictures included.</p>
      <button v-if="!android" type="button" class="primary" :class="{ 'is-busy': isBusy('dev-pair') }" :disabled="isBusy('dev-pair')" @click="pair"><AppIcon v-if="!isBusy('dev-pair')" ui="link" /> Add a device…</button>
      <p v-else class="small muted">To add another device, show its pairing code on the computer (Settings → My devices → Add a device) and join it from the Worlds panel here.</p>
    </template>
    <p v-if="error" class="warn-text small">{{ error }}</p>
    <p class="muted small">Windows may ask whether GM Notes may accept connections: allow it for private networks. Devices don't find each other? In Windows' Wi-Fi settings, set this network to Private (a Public one keeps other devices out). Not synced: the look (theme, card style), GM or player mode, sharing set-up and backups; each device keeps its own.</p>
  </ModalFrame>
</template>
