<script setup lang="ts">
// The sync status in the top bar, only for a world with paired devices: "Synced with Laptop", "Syncing…" or
// "Laptop not reachable"; a click opens My devices. `quiet` (a phone's top bar): only when it needs you, syncing or
// "Not synced · 3 h ago", and hidden while all is well. "Sync paused" when every device stopped being looked for (3
// misses, or no network): My devices has Try again.
import { computed } from 'vue'
import { devices, pausedText } from '../../devicesync/devices'
import { openDevices } from '../../app/ui'
import { agoText } from '../../app/dates'
import AppIcon from '../ui/AppIcon.vue'

const props = defineProps<{ quiet?: boolean }>()

const list = computed(() => devices.status?.devices ?? [])
const on = computed(() => list.value.filter(d => d.state === 'connected'))
const needed = computed(() => devices.busy || !!devices.error || !on.value.length)
const last = computed(() => list.value.map(d => d.lastSync).filter((x): x is string => !!x).sort().pop())
// paused: nothing reachable and something stopped looking, or a device at another version (nothing syncs with it)
const paused = computed(() => (!on.value.length && list.value.some(d => d.paused)) || list.value.some(d => !!devices.behind[d.id]))
const label = computed(() => {
  if (devices.busy) return 'Syncing…'
  if (paused.value) return 'Sync paused'
  if (props.quiet) return last.value ? `Not synced · ${agoText(last.value).replace(/ ago$/, '')}` : 'Not synced'
  if (on.value.length) return on.value.length === 1 ? on.value[0].name : `${on.value.length} devices`
  return list.value.length === 1 ? `${list.value[0].name} away` : 'Devices away'
})
const title = computed(() => [
  ...list.value.map(d => `${d.name}: ${d.state === 'connected' ? 'connected' : pausedText(d) || 'not reachable'}`),
  devices.error ? `Last sync: ${devices.error}` : '',
  paused.value ? 'Click for My devices, to try again' : 'Click for My devices',
].filter(Boolean).join('\n'))
</script>

<template>
  <button v-if="list.length && (!quiet || needed)" type="button" class="sync-chip" :class="{ live: on.length && !quiet, err: !!devices.error, quiet }" :title="title" @click="openDevices">
    <span v-if="devices.busy" class="spinner" aria-hidden="true" /><AppIcon v-else ui="link" /> <span class="sync-label">{{ label }}</span>
  </button>
</template>
