<script setup lang="ts">
// The buttons that get a picture: on a computer one "Choose…" button and the system's file chooser; on a phone "Take a
// photo" (the camera) and "From the gallery". `compact`: just their icons (the sheet's slim portrait spot). Used by
// ImageInput (an entry's picture on the Edit page) and PcPortrait (the character sheet).
import { ref } from 'vue'
import { android } from '../../app/shell'
import { tell } from '../../app/ask'
import { errorText } from '../../app/errors'
import AppIcon from '../ui/AppIcon.vue'

defineProps<{ /** The computer's button. */ label?: string; busy?: boolean; disabled?: boolean; compact?: boolean }>()
const emit = defineEmits<{ pick: [Blob] }>()
const input = ref<HTMLInputElement>()

async function photo(from: 'camera' | 'gallery') {
  try {
    const { getPhoto } = await import('../../android/photo')
    const b = await getPhoto(from)
    if (b) emit('pick', b)
  } catch (e) {
    void tell(from === 'camera' ? "The camera didn't open" : "The gallery didn't open", errorText(e))
  }
}
function onPick(ev: Event) {
  const el = ev.target as HTMLInputElement, f = el.files?.[0]
  if (f) emit('pick', f)
  el.value = ''
}
</script>

<template>
  <span class="picture-pick" :class="{ compact, phone: android }">
    <template v-if="android">
      <button type="button" :disabled="busy || disabled" :title="compact ? 'Take a photo' : undefined" :aria-label="compact ? 'Take a photo' : undefined" @click="photo('camera')"><AppIcon ui="camera" /><template v-if="!compact"> Take a photo</template></button>
      <button type="button" :disabled="busy || disabled" :title="compact ? 'From the gallery' : undefined" :aria-label="compact ? 'From the gallery' : undefined" @click="photo('gallery')"><AppIcon ui="picture" /><template v-if="!compact"> From the gallery</template></button>
      <span v-if="busy" class="muted small" role="status"><span class="spinner" aria-hidden="true" />Saving…</span>
    </template>
    <template v-else>
      <button type="button" :class="{ 'is-busy': busy }" :disabled="busy || disabled" @click="input?.click()">{{ label ?? 'Choose…' }}</button>
      <input ref="input" type="file" accept="image/*" hidden @change="onPick" />
    </template>
  </span>
</template>
