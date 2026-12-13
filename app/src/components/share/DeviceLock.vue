<script setup lang="ts">
// The optional lock on GM worlds on this computer, under Share → A player on this computer: a 4–6 digit PIN to open a
// GM world here (data/lock.ts). Off until a PIN is set; says plainly that it's a door lock, not a safe.
import { onMounted, ref } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import PinInput from '../ui/PinInput.vue'
import { ask } from '../../app/ask'
import { busy as run, isBusy } from '../../app/busy'
import { errorText } from '../../app/errors'
import { LOCK_NOTE, lockNow, validPin } from '../../data/lock'
import { loadWorlds } from '../../data/worlds'
import { desktop, type LockStatus } from '../../storage/desktop'

const status = ref<LockStatus>({ set: false, locked: false })
onMounted(async () => { status.value = await desktop!.lock.status() })
const setting = ref(false), pin = ref(''), again = ref(''), error = ref('')
function cancel() { setting.value = false; pin.value = ''; again.value = ''; error.value = '' }
const setPin = () => run('set-pin', 'Setting the PIN', async () => {
  error.value = ''
  if (pin.value !== again.value) { error.value = 'The two PINs differ: type the same one twice.'; again.value = ''; return }
  try {
    status.value = await desktop!.lock.set(pin.value)
    cancel()
    await loadWorlds()
  } catch (e) { error.value = errorText(e) }
})
async function remove() {
  if (!(await ask({ title: 'Take the lock away?', text: 'GM worlds on this computer open without a PIN again, for anyone using GM Notes here.', yes: 'Take it away', danger: true }))) return
  await run('set-pin', 'Taking the lock away', async () => { status.value = await desktop!.lock.set(null); await loadWorlds() })
}
const lock = () => run('lock', 'Locking GM worlds', lockNow)
</script>

<template>
  <details class="device-lock small" :open="setting || undefined">
    <summary><AppIcon ui="padlock" /> Lock GM worlds on this computer: <b>{{ status.set ? 'on' : 'off' }}</b></summary>
    <p v-if="status.set">GM worlds here open only with the PIN. Until it's typed, the world list shows the player copies and a <b>GM…</b> row that asks for it. They lock again when GM Notes starts and when a player's world is opened.</p>
    <p v-else>With a PIN, GM worlds here open only once it's typed: the player sees just their copy in the world list.</p>
    <p class="muted">{{ LOCK_NOTE }}</p>
    <form v-if="setting" class="lock-form" @submit.prevent="setPin">
      <PinInput v-model="pin" label="New PIN, 4–6 digits" autofocus />
      <PinInput v-model="again" label="The same PIN again" />
      <button type="submit" class="primary" :class="{ 'is-busy': isBusy('set-pin') }" :disabled="!validPin(pin) || !again || isBusy('set-pin')">Set the PIN</button>
      <button type="button" @click="cancel">Cancel</button>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="!setting" class="actions">
      <template v-if="status.set">
        <button type="button" :class="{ 'is-busy': isBusy('lock') }" :disabled="isBusy('lock')" title="GM worlds need the PIN again; this world closes" @click="lock">Lock now</button>
        <button type="button" @click="setting = true">Change the PIN…</button>
        <button type="button" class="link-btn" :disabled="isBusy('set-pin')" @click="remove">Take the lock away</button>
      </template>
      <button v-else type="button" @click="setting = true">Set a PIN…</button>
    </div>
  </details>
</template>
