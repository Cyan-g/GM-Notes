<script setup lang="ts">
// "TaleSpire panel": GM Notes inside TaleSpire on this computer (electron/talespire.cjs, talespireInstall.cjs). Switching
// the panel's server on and off, adding GM Notes to TaleSpire's Symbiotes (and taking it away), whether a panel is open,
// and a new key. Laid out like My devices (DevicesDialog.vue): a row with a status dot, then the steps.
import { computed, onMounted, ref } from 'vue'
import ModalFrame from '../ui/ModalFrame.vue'
import ToggleChip from '../ui/ToggleChip.vue'
import AppIcon from '../ui/AppIcon.vue'
import { errorText } from '../../app/errors'
import { ask } from '../../app/ask'
import { busy, isBusy } from '../../app/busy'
import { addToTalespire, newTalespireKey, refreshTalespire, removeFromTalespire, setTalespire, talespire } from '../../app/talespire'

const emit = defineEmits<{ close: [] }>()
const s = computed(() => talespire.status)
const error = ref('')
const loading = ref(true)
onMounted(async () => { try { await refreshTalespire() } catch (e) { error.value = errorText(e) } finally { loading.value = false } })

/** A job under a key (its button shows it's at work), its error shown below. */
async function run(key: string, title: string, job: () => Promise<unknown>) {
  error.value = ''
  await busy(key, title, async () => { try { await job() } catch (e) { error.value = errorText(e) } })
}
const state = computed(() => (!s.value?.on ? 'Off' : s.value.connected ? 'A panel is open in TaleSpire' : 'On, waiting for TaleSpire'))
const toggle = () => run('ts-on', s.value?.on ? 'Switching the panel off' : 'Switching the panel on', () => setTalespire(!s.value?.on))
const add = () => run('ts-add', 'Adding GM Notes to TaleSpire', addToTalespire)
const remove = () => run('ts-remove', 'Taking GM Notes out of TaleSpire', removeFromTalespire)
async function renew() {
  if (await ask({ title: 'Make a new key?', text: 'Anything that had the old key stops getting in. GM Notes in TaleSpire gets the new one.', yes: 'New key' }))
    void run('ts-key', 'Making a new key', newTalespireKey)
}
</script>

<template>
  <ModalFrame teleport class="devices-dialog" aria-label="TaleSpire panel" title="TaleSpire panel" @close="emit('close')">
    <p class="small muted">TaleSpire on this computer can show GM Notes in a panel beside the table: the combat tracker in GM mode, the current character's sheet in player mode. The fight (in GM mode) and the character (in player mode) are played there; GM Notes saves each change, and the panel follows each save.</p>
    <p v-if="loading" class="muted small" role="status"><span class="spinner" aria-hidden="true" />Looking…</p>
    <template v-else-if="s">
      <p v-if="s.added === 'unsupported'" class="small">TaleSpire runs on Windows only, so this computer can't show the panel.</p>
      <template v-else>
        <ul class="dev-list">
          <li>
            <span class="dev-dot" :class="{ connected: s.connected, connecting: s.on && !s.connected }" :title="state" />
            <span class="dev-name"><b>The panel</b><span class="muted small">{{ state }}<template v-if="s.on && s.port !== 47120"> · port {{ s.port }}</template></span></span>
            <ToggleChip :on="s.on" :disabled="isBusy('ts-on')" title="On: TaleSpire on this computer can open the panel (it stays on when GM Notes starts again)" @toggle="toggle">On</ToggleChip>
          </li>
        </ul>
        <h4>In TaleSpire</h4>
        <p v-if="s.added === 'no-talespire'" class="small">TaleSpire hasn't run on this computer yet: start it once, then come back here.</p>
        <template v-else-if="s.added === 'yes'">
          <p class="small">GM Notes {{ s.version }} is added. In TaleSpire, open the Symbiotes panel and pick <b>GM Notes</b>. (Symbiotes have to be switched on in TaleSpire's settings first.)</p>
          <button type="button" class="link-btn small" :class="{ 'is-busy': isBusy('ts-remove') }" :disabled="isBusy('ts-remove')" @click="remove">Remove from TaleSpire</button>
        </template>
        <p v-else-if="s.added === 'not-ours'" class="warn-text small">TaleSpire has a Symbiote folder named "GM Notes" that GM Notes didn't make; it's left alone.</p>
        <template v-else>
          <!-- (outdated: GM Notes updates it on start, once per version; a failed try leaves the old one) -->
          <p v-if="s.added === 'outdated'" class="warn-text small">TaleSpire has GM Notes {{ s.version || '(an older one)' }}; it couldn't be brought up to this version yet. Try again:</p>
          <p v-else class="small">Downloads GM Notes' Symbiote for this version from its releases on GitHub, adds it to TaleSpire's Symbiotes and switches the panel on. It's kept at GM Notes' version from then on.</p>
          <button type="button" class="primary" :class="{ 'is-busy': isBusy('ts-add') }" :disabled="isBusy('ts-add')" @click="add"><AppIcon v-if="!isBusy('ts-add')" ui="link" /> {{ s.added === 'outdated' ? 'Update it' : 'Add to TaleSpire' }}</button>
        </template>
      </template>
    </template>
    <p v-if="error" class="warn-text small">{{ error }}</p>
    <!-- (a new key only once there is one: it's made when the panel is first switched on) -->
    <p v-if="s && s.added !== 'unsupported' && (s.on || s.added === 'yes' || s.added === 'outdated')" class="muted small">Only TaleSpire on this computer can reach it, with a key GM Notes made. Think it got out? <button type="button" class="link-btn small" :class="{ 'is-busy': isBusy('ts-key') }" :disabled="isBusy('ts-key')" @click="renew">Make a new key</button></p>
  </ModalFrame>
</template>
