<script setup lang="ts">
// "Watch2Gether": optional. With the account's key, the music links of sessions and encounters play in the GM's room
// (shared/w2g.js); without it they open as links. The key is typed here, kept by the app on this device and never shown
// again; the room is the GM's own, or a new one.
import { computed, onMounted, ref } from 'vue'
import ModalFrame from '../ui/ModalFrame.vue'
import { errorText } from '../../app/errors'
import { busy, isBusy } from '../../app/busy'
import { desktop } from '../../storage/desktop'
import { loadW2g, newW2gRoom, setW2g, w2g, w2gOn } from '../../app/w2g'

const emit = defineEmits<{ close: [] }>()
const key = ref(''), room = ref(''), error = ref(''), copied = ref(false)
const saved = computed(() => w2g.status?.room ?? '')
onMounted(async () => { await loadW2g(); room.value = saved.value })

/** A job with its error shown below; true when it went through. */
async function run(title: string, job: () => Promise<unknown>) {
  error.value = ''; copied.value = false
  let ok = false
  await busy('w2g-set', title, async () => { try { await job(); ok = true } catch (e) { error.value = errorText(e) } })
  return ok
}
const changed = computed(() => !!key.value.trim() || room.value.trim() !== saved.value)
async function save() {
  if (!changed.value) return
  if (await run('Saving', () => setW2g({ ...(key.value.trim() ? { key: key.value } : {}), room: room.value }))) { key.value = ''; room.value = saved.value }
}
const forget = () => run('Removing the key', () => setW2g({ key: '' }))
const make = async () => { if (await run('Making a room', newW2gRoom)) room.value = saved.value }
const copy = async () => { try { await navigator.clipboard.writeText(saved.value); copied.value = true } catch (e) { error.value = errorText(e) } }
</script>

<template>
  <ModalFrame teleport form class="w2g-dialog" aria-label="Watch2Gether" title="Watch2Gether" :dirty="() => changed" @submit="save" @close="emit('close')">
    <p class="small muted">Optional. With a key, the music links of your sessions and encounters play in your Watch2Gether room with one click. Without one they open as links.</p>
    <label class="sheet-field"><span>API key {{ w2gOn ? '(one is set)' : '' }}</span>
      <input v-model="key" type="password" autocomplete="off" spellcheck="false" :placeholder="w2gOn ? 'Paste another to replace it' : 'Paste your key'" /></label>
    <p class="small muted">On w2g.tv: your account → Edit Profile → New, at the bottom. It's kept on this device only: never in the world, its backups or what players get.
      <button v-if="w2gOn" type="button" class="link-btn small" :disabled="isBusy('w2g-set')" @click="forget">Remove the key</button></p>
    <label class="sheet-field"><span>Room</span>
      <input v-model="room" spellcheck="false" placeholder="Paste your room's link" /></label>
    <p class="small muted">Your account has to be a member of the room. Left empty, the first link you play makes a new room.
      <template v-if="saved">
        <button type="button" class="link-btn small" @click="desktop?.open(saved)">Open it</button> ·
        <button type="button" class="link-btn small" @click="copy">{{ copied ? 'Copied' : 'Copy its link' }}</button> ·
      </template>
      <button v-if="w2gOn" type="button" class="link-btn small" :disabled="isBusy('w2g-set')" @click="make">Make a new room</button></p>
    <p v-if="error" class="warn-text small" role="alert">{{ error }}</p>
    <button type="submit" class="primary" :class="{ 'is-busy': isBusy('w2g-set') }" :disabled="!changed || isBusy('w2g-set')">Save</button>
  </ModalFrame>
</template>
