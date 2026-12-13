<script setup lang="ts">
// A QR code of a short text (app/qrLink.ts), drawn as SVG: black on white with a white margin whatever the theme, as
// scanners need the contrast. Shown next to the live-session code (PublishDialog) and the pairing code (DevicesDialog).
import { computed } from 'vue'
import qrcode from 'qrcode-generator'

const props = defineProps<{ text: string; /** What it is, for screen readers. */ label: string }>()
const code = computed(() => {
  const q = qrcode(0, 'M')
  q.addData(props.text)
  q.make()
  const n = q.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
  return { n, d }
})
</script>

<template>
  <svg class="qr" :viewBox="`-4 -4 ${code.n + 8} ${code.n + 8}`" role="img" :aria-label="label" shape-rendering="crispEdges">
    <rect x="-4" y="-4" :width="code.n + 8" :height="code.n + 8" fill="#fff" />
    <path :d="code.d" fill="#000" />
  </svg>
</template>
