<script setup lang="ts">
// An entry page's "Unlinked mentions" card: the entries whose text names this one (by name or alias) without a link,
// looked for in the background once the page is open (unlinked.ts). Link turns every plain mention in that entry
// into a link; Link all does so in every one listed, after asking.
import { ask } from '../../app/ask'
import { onBeforeUnmount, ref, watch } from 'vue'
import type { Entry, Id } from '../../model/types'
import { get, state } from '../../data/store'
import { findUnlinked, linkMentions, type UnlinkedMention } from '../../entries/unlinked'
import EntryLink from './EntryLink.vue'

const props = defineProps<{ e: Entry }>()
const found = ref<UnlinkedMention[]>([])
const looking = ref(false)
const SHOWN = 10
const all = ref(false)
let run = 0, timer: ReturnType<typeof setTimeout> | undefined

function look(target: Entry) {
  const mine = ++run
  found.value = []
  all.value = false
  clearTimeout(timer)
  if (state.readOnly) return
  // after the page has drawn itself
  timer = setTimeout(async () => {
    looking.value = true
    const done = await findUnlinked(target, m => { if (mine === run) found.value = [...found.value, m] }, () => mine !== run)
    if (done && mine === run) looking.value = false
  }, 300)
}
watch(() => props.e.id, () => look(props.e), { immediate: true })
onBeforeUnmount(() => { run++; clearTimeout(timer) })

function link(id: Id) {
  const m = get(id)
  if (m) linkMentions(m, props.e)
  found.value = found.value.filter(x => x.id !== id)
}
async function linkAll() {
  const n = found.value.reduce((s, m) => s + m.count, 0)
  if (!(await ask({ title: `Link ${n} mention${n === 1 ? '' : 's'} of “${props.e.name}”?`, text: `In ${found.value.length} entr${found.value.length === 1 ? 'y' : 'ies'}. Each keeps its words; an entry's history has the version before.`, yes: 'Link them' }))) return
  for (const m of found.value) { const x = get(m.id); if (x) linkMentions(x, props.e) }
  found.value = []
}
</script>

<template>
  <div v-if="found.length" class="card unlinked">
    <h3>Unlinked mentions <span class="muted small">{{ found.length }}<template v-if="looking">…</template></span>
      <button v-if="!looking && found.length > 1" type="button" class="link-btn small" @click="linkAll">Link all</button>
    </h3>
    <ul class="rel unlinked-list">
      <li v-for="m in (all ? found : found.slice(0, SHOWN))" :key="m.id">
        <span class="unlinked-head"><EntryLink :id="m.id" icon /><span v-if="m.count > 1" class="muted small">×{{ m.count }}</span>
          <button type="button" class="chip-btn" :title="`Link the ${m.count === 1 ? 'mention' : `${m.count} mentions`} in ${get(m.id)?.name}`" @click="link(m.id)">Link</button></span>
        <span class="muted small unlinked-ctx">{{ m.before }}<mark>{{ m.words }}</mark>{{ m.after }}</span>
      </li>
    </ul>
    <button v-if="found.length > SHOWN" type="button" class="link-btn small" @click="all = !all">{{ all ? 'Show fewer' : `Show all ${found.length}` }}</button>
  </div>
</template>
