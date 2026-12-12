<script setup lang="ts">
// A spell's name as a link, with a "ritual" tag after it when asked (`ritual`) and the spell is one. A plain click
// sends `open` (the page shows the spell over itself); middle-click, Ctrl/Cmd/Shift-click or "open in new tab" use the
// link.
import { computed } from 'vue'
import { get } from '../../data/store'
import { hrefEntry } from '../../app/router'
import type { Id } from '../../model/types'

const props = defineProps<{ id: Id; ritual?: boolean }>()
const emit = defineEmits<{ open: [id: Id] }>()
const e = computed(() => get(props.id))
function click(ev: MouseEvent) {
  if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return
  ev.preventDefault()
  emit('open', props.id)
}
</script>

<template>
  <a :href="hrefEntry(id)" class="spell-link" @click="click">{{ e?.name }}</a>
  <template v-if="ritual && e?.fields.ritual">{{ ' ' }}<span class="tag-ritual" title="A ritual: it can be cast in 10 more minutes without a spell slot">ritual</span></template>
</template>
