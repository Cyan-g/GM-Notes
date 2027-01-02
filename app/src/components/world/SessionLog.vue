<script setup lang="ts">
// A session's log: what happens, noted while playing, beside what was prepared. Typed straight into the card on the
// session's page (no Write button), with [[ links, ++ music and lists as in any text; each change saves like one there.
// The GM's alone: SessionSide leaves it out of player mode.
import { computed } from 'vue'
import type { Entry } from '../../model/types'
import { setField } from '../../data/edit'
import { isShared } from '../../sync/sync'
import { useReadOnly } from '../../composables/useReadOnly'
import MarkdownView from '../entry/MarkdownView.vue'
import BodyEditor from '../edit/BodyEditor.vue'

const props = defineProps<{ e: Entry }>()
const text = computed(() => props.e.fields.log ?? '')
const ro = useReadOnly()
const fixed = computed(() => ro.value || isShared(props.e))
</script>

<template>
  <div v-if="!fixed || text.trim()" class="card session-log">
    <h3>Log</h3>
    <MarkdownView v-if="fixed" :source="text" :fold-key="`${e.id}:log`" />
    <BodyEditor v-else :key="e.id" bare compact :model-value="text" :hint="e.name" :fold-key="`${e.id}:log`" placeholder="What happens, as you play. [[ links an entry."
      @update:model-value="v => setField(e, 'log', v.trim() ? v : undefined)" />
  </div>
</template>
