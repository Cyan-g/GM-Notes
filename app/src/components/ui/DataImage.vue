<script setup lang="ts">
// Shows a picture stored in the data folder (images/...). `preview`: shown small, so a preview about that many pixels
// wide does (storage.previewUrl), not the whole picture.
import { ref, watch } from 'vue'
import { state } from '../../data/store'

const props = defineProps<{ path?: string | null; alt?: string; preview?: number }>()
const url = ref<string | null>(null)
watch(() => [props.path, props.preview] as const, async ([p, w]) => {
  const s = state.storage
  const u = p && s ? await (w && s.previewUrl ? s.previewUrl(p, w) : s.fileUrl(p)) : null
  // (a later path may have answered first)
  if (p === props.path) url.value = u
}, { immediate: true })
</script>

<template>
  <img v-if="url" :src="url" :alt="alt ?? ''" decoding="async" />
</template>
