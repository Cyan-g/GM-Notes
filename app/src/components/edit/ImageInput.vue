<script setup lang="ts">
// Choose, replace or remove an entry's main picture. Paste works too while the box is focused; on a phone it's a photo
// from the camera or the gallery (PicturePick).
import { ref } from 'vue'
import { saveImage } from '../../data/edit'
import { android } from '../../app/shell'
import DataImage from '../ui/DataImage.vue'
import PicturePick from './PicturePick.vue'

/** `noPreview`: the picture shows elsewhere already (a map shown as the map), so just the buttons. */
const props = defineProps<{ modelValue?: string | null; hint?: string; noPreview?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [string | undefined] }>()
const busy = ref(false)

async function use(file?: Blob | null) {
  if (!file || !file.type.startsWith('image/')) return
  busy.value = true
  try { emit('update:modelValue', await saveImage(file, props.hint)) } finally { busy.value = false }
}
const onDrop = (ev: DragEvent) => use(ev.dataTransfer?.files?.[0])
const onPaste = (ev: ClipboardEvent) => use([...(ev.clipboardData?.files ?? [])][0])
</script>

<template>
  <div class="image-input" tabindex="0" @drop.prevent="onDrop" @dragover.prevent @paste="onPaste">
    <DataImage v-if="modelValue && !noPreview" :path="modelValue" class="portrait" />
    <p v-else-if="!modelValue" class="muted small">{{ android ? 'Take a photo, or choose one from the gallery.' : 'Drop, paste or choose a picture.' }}</p>
    <div class="row">
      <PicturePick :busy="busy" :label="busy ? 'Saving…' : modelValue ? 'Replace…' : 'Choose…'" @pick="use" />
      <button v-if="modelValue" type="button" @click="emit('update:modelValue', undefined)">Remove</button>
    </div>
  </div>
</template>
