<script setup lang="ts">
// Joining a world from another of the user's devices (it shows a code in ⚙ → My devices → Add a device): the
// computers pairing on this network are found by themselves; one elsewhere (Tailscale) is typed in by address. The
// copy of the world (pictures included) arrives in GM Notes' own folder and opens; a world this device has already
// (paired again) is paired and synced as it is, not copied a second time.
import { computed, ref, watch } from 'vue'
import { plainSyncError, useDeviceJoin } from '../../devicesync/useDeviceJoin'
import OptionCards, { type CardOption } from '../ui/OptionCards.vue'

const emit = defineEmits<{ cancel: [] }>()
const { found, looking, progress, error, look, join: joinWith } = useDeviceJoin()
const chosen = ref('')
const address = ref('')
const code = ref('')
/** The computers showing a code, and Another address (typed in below). */
const foundOptions = computed<CardOption<string>[]>(() => [
  ...found.value.map(f => ({ value: `${f.host}:${f.port}`, title: f.title, text: `on ${f.name || f.host}` })),
  { value: 'typed', title: 'Another address' },
])
const busy = computed(() => { const p = progress.value; return !p ? '' : p.total > 1 ? `${p.label}: ${p.done} of ${p.total}` : `${p.label}…` })
watch(found, f => { if (f.length === 1 && !chosen.value) chosen.value = `${f[0].host}:${f[0].port}` })
async function join() {
  const target = chosen.value === 'typed' || !chosen.value ? address.value.trim() : chosen.value
  if (!target || !code.value.trim()) return
  await joinWith(target, code.value)
}
</script>

<template>
  <form class="world-join dev-join" @submit.prevent="join">
    <p class="small"><b>Join from my other device</b>: on the computer that has the world, open <Ico n="settings" /> → My devices → Add a device. It shows a code.</p>
    <OptionCards v-if="found.length" v-model="chosen" :options="foundOptions" :cols="1" label="The computer" />
    <p v-else class="muted small"><span v-if="looking" class="spinner" aria-hidden="true" />{{ looking ? 'Looking on this network…' : 'No computer here is showing a code right now.' }} <button v-if="!looking" type="button" class="link-btn small" @click="look">Look again</button></p>
    <label v-if="!found.length || chosen === 'typed'" class="small">Its address <input v-model="address" placeholder="192.168.1.20" aria-label="The other computer's address" /></label>
    <label class="small">Code <input v-model="code" class="dev-code-input" placeholder="ABCD-1234" autocomplete="off" aria-label="The code it shows" /></label>
    <div class="world-actions">
      <button type="submit" class="primary" :class="{ 'is-busy': !!busy }" :disabled="!!busy || !code.trim() || (!chosen && !address.trim()) || (chosen === 'typed' && !address.trim())">Join</button>
      <button type="button" :disabled="!!busy" @click="emit('cancel')">Cancel</button>
    </div>
    <p v-if="busy" class="muted small" role="status"><span class="spinner" aria-hidden="true" />{{ busy }}</p>
    <!-- in plain words, with the next step (as on a phone's Add a device); the raw error stays under Details -->
    <p v-if="error" class="warn-text small" role="alert">{{ plainSyncError(error) }}
      <details v-if="plainSyncError(error) !== error" class="add-details"><summary>Details</summary>{{ error }}</details></p>
  </form>
</template>
