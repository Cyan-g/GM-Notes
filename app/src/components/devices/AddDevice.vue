<script setup lang="ts">
// A phone joining a world from the user's computer, as three numbered steps: find the computer showing a code (it is
// looked for again every few seconds; one elsewhere, e.g. over Tailscale, is typed in), enter its code in one big box,
// then the sync with its progress. A world this phone has already only takes the changes; a new one is copied and
// opens by itself. Used on My devices (Add a device) and the Worlds page (From my computer). The computer's side is
// DevicesDialog.vue; a computer joining uses DeviceJoin.vue. Scanning the QR code on the computer's screen does the
// first two steps at once.
import { computed, onUnmounted, ref } from 'vue'
import ScanButton from '../ui/ScanButton.vue'
import StepTrack from '../ui/StepTrack.vue'
import OptionCards, { type CardOption } from '../ui/OptionCards.vue'
import { plainSyncError, unreachable, useDeviceJoin } from '../../devicesync/useDeviceJoin'
import { devices, refreshDevices, setDeviceName } from '../../devicesync/devices'
import { targetsOf, type QrLink } from '../../app/qrLink'

const emit = defineEmits<{ cancel: [] }>()
const { found, looking, progress, error, look, join } = useDeviceJoin()
const step = ref<1 | 2 | 3>(1)
const STEPS = ['Find the computer', 'Enter its code', 'Sync']

// ---- 1: which computer ----
const chosen = ref('')
const typing = ref(false)
const address = ref('')
const keyOf = (f: { host: string; port: number }) => `${f.host}:${f.port}`
const target = computed(() => typing.value ? address.value.trim() : (chosen.value || (found.value.length === 1 ? keyOf(found.value[0]) : '')))
/** The computers showing a code, as cards: the world, on which computer. */
const foundOptions = computed<CardOption<string>[]>(() => found.value.map(f => ({ value: keyOf(f), title: f.title, text: `on ${f.name || f.host}` })))
const targetName = computed(() => typing.value ? address.value.trim() : found.value.find(f => keyOf(f) === target.value)?.name || 'the computer')
// nothing found yet: looked for again while this step shows
const again = window.setInterval(() => { if (step.value === 1 && !looking.value && !found.value.length) void look() }, 4000)
onUnmounted(() => clearInterval(again))

// ---- 2: the code, ABCD-1234, the dash put in by itself ----
const code = ref('')
const plain = computed(() => code.value.replace(/[^A-Z0-9]/gi, '').toUpperCase())
function typed() {
  const p = plain.value.slice(0, 8)
  code.value = p.length > 4 ? `${p.slice(0, 4)}-${p.slice(4)}` : p
}
// ---- this phone's name, as the computer shows it (asks "Let … pair?", lists it); a new phone is just "Android" ----
const myName = ref(devices.status?.me.name ?? '')
void refreshDevices().then(() => { if (!myName.value) myName.value = devices.status?.me.name ?? '' }, () => undefined)
async function connect() {
  if (plain.value.length < 8 || !target.value) return
  const n = myName.value.trim()
  if (n && n !== devices.status?.me.name) await setDeviceName(n).catch(() => undefined)
  step.value = 3
  if (!await join(target.value, code.value)) step.value = 2
}
/** The QR code scanned: its code, and its addresses tried in turn (the one found on this Wi-Fi first). */
async function scanned(l: QrLink) {
  code.value = l.code
  typed()
  const all = targetsOf(l, 47110)
  const near = found.value.find(f => l.addresses.includes(f.host))
  typing.value = true
  step.value = 3
  for (const t of near ? [keyOf(near), ...all] : all) {
    address.value = t
    if (await join(t, code.value)) return
    if (!unreachable(error.value)) break
  }
  step.value = 2
}
const percent = computed(() => progress.value && progress.value.total > 1 ? Math.round(100 * progress.value.done / progress.value.total) : null)
</script>

<template>
  <div class="add-device">
    <StepTrack :steps="STEPS" :at="step - 1" />

    <div v-if="step === 1" class="add-body add-two">
      <div>
        <h3>On your computer</h3>
        <ol class="add-how">
          <li>Open GM Notes, with the world</li>
          <li><Ico n="settings" /> Settings → My devices → <b>Add a device</b></li>
          <li>Leave the code on its screen</li>
        </ol>
        <ScanButton kind="pair" @found="scanned" />
        <p class="muted small">Or find it here and type its code. Both need to be on the same Wi-Fi.</p>
      </div>
      <div>
        <h3>Showing a code nearby</h3>
        <OptionCards :options="foundOptions" :model-value="typing ? '' : target" :cols="1" label="The computer" @update:model-value="v => { chosen = v; typing = false }" />
        <p v-if="!found.length" class="add-looking muted" role="status"><span class="spinner" aria-hidden="true" />Looking on this Wi-Fi…</p>
        <label v-if="typing" class="add-address">Its address <input v-model="address" placeholder="192.168.1.20" inputmode="url" autocomplete="off" aria-label="The computer's address" /></label>
        <button v-else type="button" class="link-btn small" @click="typing = true; chosen = ''">Not listed? Type its address</button>
        <div class="add-nav">
          <button type="button" @click="emit('cancel')">Cancel</button>
          <button type="button" class="primary" :disabled="!target" @click="step = 2">Next</button>
        </div>
      </div>
    </div>

    <form v-else-if="step === 2" class="add-body add-center" @submit.prevent="connect">
      <h3>The code on {{ targetName }}'s screen</h3>
      <input v-model="code" class="add-code" placeholder="ABCD-1234" maxlength="9" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="The code" autofocus @input="typed" />
      <p v-if="error" class="warn-text" role="alert">{{ plainSyncError(error) }}
        <details v-if="plainSyncError(error) !== error" class="add-details"><summary>Details</summary>{{ error }}</details></p>
      <p v-else class="muted small">Letters and digits; the dash goes in by itself.</p>
      <label class="add-myname">This phone's name, as {{ targetName }} will show it <input v-model="myName" maxlength="60" autocomplete="off" aria-label="This phone's name" /></label>
      <div class="add-nav">
        <button type="button" @click="step = 1">Back</button>
        <button type="submit" class="primary" :disabled="plain.length < 8">Connect</button>
      </div>
    </form>

    <div v-else class="add-body add-center" role="status">
      <h3><span class="spinner" aria-hidden="true" />{{ progress?.label ?? 'Pairing' }}…</h3>
      <progress class="add-progress" :value="percent ?? undefined" max="100" />
      <p v-if="progress && progress.total > 1" class="muted small">{{ progress.done }} of {{ progress.total }}</p>
      <p class="add-note">A world this phone has already is kept: only what changed on either side moves. A new one is copied, pictures included, and opens by itself when it's done.</p>
    </div>
  </div>
</template>
