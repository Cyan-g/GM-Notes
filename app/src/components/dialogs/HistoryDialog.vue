<script setup lang="ts">
// An entry's earlier versions (kept by the database at most every 10 minutes of editing, the last 40):
// see what it said, and go back to one. Going back is itself a change, so it can be undone the same way.
import { errorText } from '../../app/errors'
import { dateTimeText } from '../../app/dates'
import { ask } from '../../app/ask'
import AppIcon from '../ui/AppIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { useDialog } from '../../composables/useDialog'
import type { Entry } from '../../model/types'
import type { Version } from '../../storage/backend'
import { db, keepVersion, save, state, touch } from '../../data/store'
import { describe, excerpt } from '../../entries/describe'

const props = defineProps<{ entry: Entry }>()
const emit = defineEmits<{ close: [] }>()
const versions = ref<Version[] | null>(null)
const picked = ref(0)
const error = ref('')
const shown = computed(() => versions.value?.[picked.value])

onMounted(async () => {
  try {
    await save()
    versions.value = await state.backend!.history(props.entry.id)
  } catch (e) { error.value = errorText(e) }
})

/** What differs from the entry as it is now, in words. */
function diff(v: Entry): string[] {
  const now = props.entry, out: string[] = []
  if (v.name !== now.name) out.push(`name was “${v.name}”`)
  if (v.body !== now.body) out.push('text was different')
  const keys = new Set([...Object.keys(v.fields), ...Object.keys(now.fields)])
  const changed = [...keys].filter(k => JSON.stringify((v.fields as Record<string, unknown>)[k]) !== JSON.stringify((now.fields as Record<string, unknown>)[k]))
  if (changed.length) out.push(`${changed.length} field${changed.length === 1 ? '' : 's'} differed (${changed.slice(0, 4).join(', ')}${changed.length > 4 ? ', …' : ''})`)
  if (JSON.stringify(v.aliases) !== JSON.stringify(now.aliases) || JSON.stringify(v.tags) !== JSON.stringify(now.tags)) out.push('aliases or tags differed')
  if (v.image !== now.image) out.push('picture differed')
  return out.length ? out : ['same as now']
}

async function restore() {
  const v = shown.value
  if (!v || state.readOnly) return
  if (!(await ask({ title: 'Go back to this version?', text: `The version of ${dateTimeText(v.saved)} replaces what it says now. The current version is kept in the history, so this can be undone.`, yes: 'Go back to it' }))) return
  keepVersion.add(props.entry.id)
  db().entries[props.entry.id] = { ...JSON.parse(JSON.stringify(v.entry)), id: props.entry.id, updated: new Date().toISOString() }
  touch()
  emit('close')
}

// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { emit('close') })
</script>

<template>
  <div class="modal-back" @mousedown.self="requestClose">
    <div ref="dlg" class="modal history-modal" role="dialog" :aria-label="`Earlier versions of ${entry.name}`">
      <header class="modal-head">
        <h2><AppIcon ui="history" /> {{ entry.name }}: earlier versions</h2>
        <span class="spacer" />
        <button class="x" title="Close (Esc)" @click="emit('close')"><Ico n="close" /></button>
      </header>
      <p v-if="error" class="error">{{ error }}</p>
      <p v-else-if="!versions" class="muted" role="status"><span class="spinner" aria-hidden="true" />Loading the earlier versions…</p>
      <p v-else-if="!versions.length" class="muted">No earlier versions yet. One is kept each time the entry is changed, at most every 10 minutes.</p>
      <div v-else class="history-grid">
        <ol class="history-list">
          <li v-for="(v, i) in versions" :key="v.saved + i" :class="{ on: i === picked }">
            <button class="link-btn" @click="picked = i">{{ dateTimeText(v.saved) }}</button>
          </li>
        </ol>
        <div v-if="shown" class="history-show">
          <p class="small muted">Saved over on {{ dateTimeText(shown.saved) }}: {{ diff(shown.entry).join('; ') }}.</p>
          <h3>{{ shown.entry.name }} <span class="muted small">{{ describe(shown.entry) }}</span></h3>
          <p class="history-text">{{ excerpt(shown.entry, 900) || '(no text)' }}</p>
          <button class="primary" :disabled="!!state.readOnly" @click="restore">Go back to this version</button>
        </div>
      </div>
    </div>
  </div>
</template>
