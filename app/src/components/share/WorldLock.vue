<script setup lang="ts">
// The lock on GM worlds in the world list (WorldList.vue, so also on the start screen): while locked, a "GM…" row in
// place of the GM worlds that asks for the PIN; with the PIN typed, "Lock GM worlds" for handing the computer over.
// The lock itself: data/lock.ts.
import { ref } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import PinInput from '../ui/PinInput.vue'
import { lockNow, unlock, validPin } from '../../data/lock'
import { worlds } from '../../data/worlds'
import { busy as run, isBusy } from '../../app/busy'

const asking = ref(false), pin = ref(''), wrong = ref(false)
const tryPin = () => run('unlock', 'Checking the PIN', async () => {
  wrong.value = false
  const ok = await unlock(pin.value)
  pin.value = ''
  if (ok) asking.value = false; else wrong.value = true
})
function cancel() { asking.value = false; wrong.value = false; pin.value = '' }
const lock = () => run('lock', 'Locking GM worlds', lockNow)
</script>

<template>
  <div v-if="worlds.locked" class="world-lock">
    <button v-if="!asking" type="button" class="world-open" title="GM worlds on this computer are locked with a PIN" @click="asking = true">
      <span class="world-name">GM… <AppIcon ui="padlock" /></span><span class="hint">locked</span>
    </button>
    <form v-else class="world-pin" @submit.prevent="tryPin">
      <PinInput v-model="pin" label="PIN" autofocus />
      <button type="submit" class="primary" :class="{ 'is-busy': isBusy('unlock') }" :disabled="!validPin(pin) || isBusy('unlock')">Unlock</button>
      <button type="button" @click="cancel">Cancel</button>
      <p v-if="wrong" class="warn-text small" role="alert">That isn't the PIN.</p>
    </form>
  </div>
  <p v-else-if="worlds.lockSet" class="world-lock muted small">
    <button type="button" class="link-btn small" :class="{ 'is-busy': isBusy('lock') }" :disabled="isBusy('lock')" @click="lock"><AppIcon ui="padlock" /> Lock GM worlds</button>
    before you hand this computer over (opening a player's world locks them too).
  </p>
</template>
