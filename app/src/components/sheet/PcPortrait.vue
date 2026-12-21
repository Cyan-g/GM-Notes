<script setup lang="ts">
// The character's portrait at the top left of their sheet: their picture, or a spot to drop, paste or choose one
// (the same picture as on the Edit page); on a phone, a photo from the camera or the gallery (PicturePick).
import { ref } from 'vue'
import { android } from '../../app/shell'
import type { Entry } from '../../model/types'
import { state } from '../../data/store'
import { changed, saveImage } from '../../data/edit'
import EntryIcon from '../ui/EntryIcon.vue'
import DataImage from '../ui/DataImage.vue'
import PicturePick from '../edit/PicturePick.vue'

const props = defineProps<{ pc: Entry }>()
const input = ref<HTMLInputElement>()
const busy = ref(false)
async function use(file?: Blob | null) {
  if (!file || !file.type.startsWith('image/') || state.readOnly) return
  busy.value = true
  try {
    props.pc.image = await saveImage(file, props.pc.name)
    changed(props.pc)
  } finally { busy.value = false }
}
</script>

<template>
  <!-- a read-only world (the TaleSpire panel) shows the picture, or nothing: no place to drop one -->
  <div v-if="pc.image || !state.readOnly" class="pc-portrait">
    <DataImage v-if="pc.image" :path="pc.image" :alt="pc.name" class="pc-portrait-img" />
    <div v-else-if="android" class="pc-portrait-empty picks">
      <span class="pc-portrait-icon"><EntryIcon :e="pc" /></span>
      <span class="row"><PicturePick compact :busy="busy" :disabled="!!state.readOnly" @pick="use" /></span>
    </div>
    <button v-else type="button" class="pc-portrait-empty" :disabled="busy || !!state.readOnly" tabindex="0"
            @click="input?.click()" @drop.prevent="use($event.dataTransfer?.files?.[0])" @dragover.prevent
            @paste="use([...($event.clipboardData?.files ?? [])][0])">
      <span class="pc-portrait-icon"><EntryIcon :e="pc" /></span>
      <span class="small"><span v-if="busy" class="spinner" aria-hidden="true" />{{ busy ? 'Saving…' : 'Drop or paste a picture, or click to choose' }}</span>
    </button>
    <input ref="input" type="file" accept="image/*" hidden @change="use(($event.target as HTMLInputElement).files?.[0])" />
  </div>
</template>
