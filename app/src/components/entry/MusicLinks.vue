<script setup lang="ts">
// The music of a session or an encounter: a list of web links. With a Watch2Gether key set (Settings), a click plays the
// link in the room and + puts it on the room's playlist; without one it's a plain link. `readonly` (the tracker) leaves
// out adding, renaming and removing.
import { computed, nextTick, onMounted, ref } from 'vue'
import type { Entry, MusicLink } from '../../model/types'
import { setField } from '../../data/edit'
import { isBusy } from '../../app/busy'
import { sendMusic as send } from '../../app/musicClicks'
import { loadW2g, w2gOn } from '../../app/w2g'
import { isShared } from '../../sync/sync'
import { useReadOnly } from '../../composables/useReadOnly'
import { cleanLink, linkName } from '../../world/musicLinks'

const props = defineProps<{ entry: Entry; readonly?: boolean }>()
onMounted(loadW2g)
const links = computed(() => props.entry.fields.music ?? [])
const ro = useReadOnly()
const fixed = computed(() => props.readonly || ro.value || isShared(props.entry))
const save = (l: MusicLink[]) => setField(props.entry, 'music', l.length ? l : undefined)

// the form opens from its button, and stays open for the next link until Esc
const adding = ref(false)
const urlBox = ref<HTMLInputElement>()
async function openForm() { adding.value = true; await nextTick(); urlBox.value?.focus() }
function closeForm() { adding.value = false; bad.value = false; url.value = ''; name.value = '' }

const url = ref(''), name = ref(''), bad = ref(false)
function add() {
  if (!url.value.trim()) return
  const u = cleanLink(url.value)
  bad.value = !u
  if (!u) return
  save([...links.value, { url: u, ...(name.value.trim() ? { name: name.value.trim() } : {}) }])
  url.value = ''; name.value = ''
  urlBox.value?.focus()
}
const remove = (i: number) => { renaming.value = null; save(links.value.filter((_, j) => j !== i)) }

const renaming = ref<number | null>(null)
const list = ref<HTMLElement>()
async function startRename(i: number) { renaming.value = i; await nextTick(); list.value?.querySelector<HTMLInputElement>('.music-rename')?.select() }
function rename(i: number, v: string) {
  if (renaming.value !== i) return
  renaming.value = null
  save(links.value.map((l, j) => (j === i ? { url: l.url, ...(v.trim() ? { name: v.trim() } : {}) } : l)))
}
</script>

<template>
  <div class="music-links">
    <ul v-if="links.length" ref="list" class="plain">
      <li v-for="(l, i) in links" :key="i">
        <input v-if="renaming === i" class="music-rename" :value="l.name ?? ''" :placeholder="linkName({ url: l.url })" aria-label="Name"
               @keydown.enter.prevent="rename(i, ($event.target as HTMLInputElement).value)" @keydown.esc.stop="renaming = null" @blur="rename(i, ($event.target as HTMLInputElement).value)" />
        <template v-else>
          <button v-if="w2gOn" type="button" class="link-btn music-name" :disabled="isBusy('w2g')" :title="`Play in the Watch2Gether room now: ${l.url}`" @click="send(l)"><Ico n="play" /> <span>{{ linkName(l) }}</span></button>
          <a v-else class="music-name" :href="l.url" target="_blank" rel="noopener" :title="l.url"><span>{{ linkName(l) }}</span></a>
          <button v-if="w2gOn" type="button" class="x" title="Add to the room's playlist" aria-label="Add to the room's playlist" :disabled="isBusy('w2g')" @click="send(l, true)"><Ico n="plus" /></button>
          <template v-if="!fixed">
            <button type="button" class="x" title="Rename" aria-label="Rename" @click="startRename(i)"><Ico n="edit" /></button>
            <button type="button" class="x" title="Remove" aria-label="Remove" @click="remove(i)"><Ico n="close" /></button>
          </template>
        </template>
      </li>
    </ul>
    <button v-if="!fixed && !adding" type="button" class="link-btn small music-new" @click="openForm"><Ico n="plus" /> Music link</button>
    <div v-else-if="!fixed" class="music-add" @keydown.esc.stop="closeForm">
      <input ref="urlBox" v-model="url" placeholder="Paste a link…" aria-label="Music link" :aria-invalid="bad" @input="bad = false" @keydown.enter.prevent="add" />
      <input v-model="name" placeholder="Name (optional)" aria-label="Name of the music" @keydown.enter.prevent="add" />
      <button type="button" class="chip-btn" :disabled="!url.trim()" @click="add"><Ico n="plus" /> Add</button>
    </div>
    <p v-if="bad" class="warn-text small" role="alert">That isn't a web link.</p>
  </div>
</template>
