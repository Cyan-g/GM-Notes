<script setup lang="ts">
// Find a GM's live session on this network (or type its address), then join it with the code (this app gets its own
// key; the code itself never goes over the network). Used to join a world live
// (the world list) and to connect a world that already follows the GM's world, e.g. through Drive (⚙). On a phone,
// scanning the QR code on the GM's screen fills in both.
import { errorText } from '../../app/errors'
import { onMounted, ref } from 'vue'
import { desktop, type FoundSession, type LiveKey } from '../../storage/desktop'
import { whoAmI } from '../../sync/live'
import { android } from '../../app/shell'
import { targetsOf, type QrLink } from '../../app/qrLink'
import { unreachable } from '../../devicesync/useDeviceJoin'
import ScanButton from '../ui/ScanButton.vue'
import OptionCards from '../ui/OptionCards.vue'

const props = defineProps<{ /** Only this GM world (connecting a world that already follows it). */ worldId?: string }>()
const emit = defineEmits<{ chosen: [s: FoundSession, device: LiveKey]; cancel: [] }>()

const found = ref<FoundSession[] | null>(null)
const searching = ref(false)
const picked = ref<FoundSession | null>(null)
const address = ref(''), code = ref(''), error = ref(''), checking = ref(false)

async function search() {
  searching.value = true; error.value = ''
  try {
    const all = await desktop!.live.discover()
    found.value = props.worldId ? all.filter(s => s.worldId === props.worldId) : all
    // the one picked stays picked when it's found again (as the new search's own object, so its card is lit)
    const was = picked.value
    if (was) picked.value = found.value.find(s => s.host === was.host && s.port === was.port) ?? was
    if (found.value.length === 1 && !picked.value) picked.value = found.value[0]
  } finally { searching.value = false }
}
onMounted(search)

async function connect() {
  error.value = ''
  // a plain object: Vue's reactive copy can't be sent to the main process
  const target = picked.value ? { host: picked.value.host, port: picked.value.port } : address.value.trim()
  if (!target || !code.value.trim()) return
  checking.value = true
  try {
    const r = await desktop!.live.join(target, code.value.trim(), whoAmI())
    if (!r.ok) { error.value = r.error; return }
    if (props.worldId && r.worldId !== props.worldId) { error.value = `That session is “${r.title}”, not the world this one follows.`; return }
    emit('chosen', { host: r.host, port: r.port, worldId: r.worldId, title: r.title }, { id: r.device.id, key: r.device.key })
  } catch (e) { error.value = errorText(e) } finally { checking.value = false }
}
/** The GM's QR code scanned: its code, and its addresses tried in turn until one answers. */
async function scanned(l: QrLink) {
  code.value = l.code
  picked.value = null
  for (const t of targetsOf(l, 47100)) {
    address.value = t
    await connect()
    if (!error.value || !unreachable(error.value)) return
  }
}
</script>

<template>
  <form class="live-join" @submit.prevent="connect">
    <ScanButton v-if="android" kind="join" @found="scanned" />
    <p v-if="searching" class="muted small" role="status"><span class="spinner" aria-hidden="true" />Looking for sessions on this network…</p>
    <template v-else-if="found">
      <OptionCards v-if="found.length" v-model="picked" :options="found.map(s => ({ value: s, title: s.title || 'A GM Notes world', text: `at ${s.host}` }))" :cols="1" label="The session" />
      <p v-else class="muted small">No session found{{ worldId ? ' for this world' : '' }}. Is your GM hosting (the Share button in their top bar), and are you on the same network?</p>
    </template>
    <p v-if="!picked" class="small"><label>Or the address your GM sees: <input v-model="address" class="live-address" placeholder="192.168.1.20" /></label></p>
    <p v-else class="small"><button type="button" class="link-btn small" @click="picked = null">Type an address instead</button></p>
    <p class="small"><label>Code: <input v-model="code" class="live-code-input" placeholder="K7QM-4XPT" autocomplete="off" spellcheck="false" /></label></p>
    <p v-if="error" class="error small">{{ error }}</p>
    <div class="world-actions">
      <button type="submit" class="primary" :class="{ 'is-busy': checking }" :disabled="checking || !code.trim() || !(picked || address.trim())">{{ checking ? 'Connecting…' : 'Connect' }}</button>
      <button type="button" :class="{ 'is-busy': searching }" :disabled="searching" @click="search">Search again</button>
      <button type="button" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>
