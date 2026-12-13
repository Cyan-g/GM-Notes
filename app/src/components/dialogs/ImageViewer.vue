<script setup lang="ts">
// A picture in a text, opened large: a click on it (in any .md text) shows it as big as the window allows, at full
// brightness (dark themes dim pictures in the page, styles/app/base.css). Esc, ×, or a click beside it closes it.
import { onMounted, onUnmounted, ref } from 'vue'
import { useDialog } from '../../composables/useDialog'
import { openFull } from '../../devicesync/openFull'

const src = ref('')
const alt = ref('')
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { src.value = '' })

function onClick(ev: MouseEvent) {
  const img = (ev.target as Element | null)?.closest?.('.md img') as HTMLImageElement | null
  if (!img || img.closest('a') || ev.button !== 0 || !img.currentSrc) return
  ev.preventDefault()
  src.value = img.currentSrc
  alt.value = img.alt
  // a phone's light copy shows a preview in the text: the whole picture comes from the computer for this
  const path = img.dataset.path, was = src.value
  if (path) void openFull(path, true).then(u => { if (u && src.value === was) src.value = u })
}
onMounted(() => document.addEventListener('click', onClick))
onUnmounted(() => document.removeEventListener('click', onClick))
</script>

<template>
  <Teleport to="body">
    <div v-if="src" class="modal-back image-back" @mousedown.self="requestClose">
      <div ref="dlg" class="image-view" role="dialog" :aria-label="alt || 'Picture'">
        <button type="button" class="x" title="Close (Esc)" @click="requestClose"><Ico n="close" /></button>
        <img :src="src" :alt="alt" />
        <p v-if="alt" class="small">{{ alt }}</p>
      </div>
    </div>
  </Teleport>
</template>
