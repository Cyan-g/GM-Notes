<script setup lang="ts">
// "Scan the QR code" on a phone: the camera (android/scan.ts), then the link read back (app/qrLink.ts). Gives what it
// found when it's the right kind of code; otherwise says plainly what was scanned. Used by AddDevice (pairing with the
// user's computer) and LiveJoin (a GM's live session); the computer shows the code with QrCode.vue.
import { ref } from 'vue'
import { readQrLink, type QrLink } from '../../app/qrLink'
import { errorText } from '../../app/errors'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ kind: QrLink['kind'] }>()
const emit = defineEmits<{ found: [QrLink] }>()
const busy = ref(false), error = ref('')

async function scan() {
  error.value = ''
  busy.value = true
  try {
    const { scanQr } = await import('../../android/scan')
    const text = await scanQr()
    if (text === null) return
    const l = readQrLink(text)
    if (!l) error.value = "That isn't a GM Notes code. Scan the QR code shown next to the code on the computer."
    else if (l.kind !== props.kind) error.value = l.kind === 'join'
      ? "That's a GM's live session. Join it from Worlds → My GM's game."
      : "That's for pairing your own devices. Use it in My devices → Add a device."
    else emit('found', l)
  } catch (e) { error.value = errorText(e) } finally { busy.value = false }
}
</script>

<template>
  <div class="scan-qr">
    <button type="button" class="primary" :class="{ 'is-busy': busy }" :disabled="busy" @click="scan"><AppIcon ui="camera" /> Scan the QR code</button>
    <p v-if="error" class="warn-text small" role="alert">{{ error }}</p>
  </div>
</template>
