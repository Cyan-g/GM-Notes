<script setup lang="ts">
// Markdown editor: the text drawn as it'll read while it's written (live/LiveEditor.vue, tables as grids in it), a toolbar,
// and a preview. Typing [[ suggests entries, ++ music links (those the world has, or one pasted); pasted or dropped pictures
// are saved to data/images.
import { entries, playerMode } from '../../data/store'
import type { MusicLink } from '../../model/types'
import LiveEditor from './live/LiveEditor.vue'
import AppIcon from '../ui/AppIcon.vue'
import SegButtons from '../ui/SegButtons.vue'
import TypeIcon from '../ui/TypeIcon.vue'
import { computed, ref, watch } from 'vue'
import { TYPES } from '../../model/schema'
import { search } from '../../app/search'
import { norm } from '../../model/text'
import { cleanLink, linkName, musicIn, musicMark } from '../../world/musicLinks'
import { saveImage } from '../../data/edit'
import MarkdownView from '../entry/MarkdownView.vue'
import type { MenuNode } from '../../app/menu'
import { applyEdit } from './writeMenu'
import { blockAt, headingAt, listAt } from '../../text/textInsert'
import { NEW_TABLE } from '../../text/textTables'

/** `compact`: start a few lines tall and grow with the text (short descriptions), instead of a tall page. */
/** `bare`: no toolbar and no preview, and links open with a click (a session's log: read and written in one box). */
/** `foldKey`: its sections' folds are those of the text as read under that key (entry/headingFold.ts). */
/** `narrow`: it sits in a narrow column (a journal's page). Every editor starts in Write; Split and Preview are a click away. */
const props = defineProps<{ modelValue: string; hint?: string; compact?: boolean; narrow?: boolean; bare?: boolean; foldKey?: string; placeholder?: string }>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()

const live = ref<InstanceType<typeof LiveEditor>>()
const box = () => live.value!.box
/** A new table where the caret is, on lines of its own. */
const insertTable = () => { const b = box(); applyEdit(b, blockAt(b.value, b.selectionStart, b.selectionEnd, NEW_TABLE)) }
// Write to start with (an empty preview half beside a new text said nothing); Split and Preview are a click away
const mode = ref<'write' | 'split' | 'preview'>('write')
const MODES = [{ value: 'write' as const, label: 'Write' }, { value: 'split' as const, label: 'Split' }, { value: 'preview' as const, label: 'Preview' }]
const busy = ref('')

// ---- [[ and ++ autocomplete ----
/** `music`: after ++, what the world's music links were when the list opened (they aren't read again at every key). */
const ac = ref<{ query: string; start: number; top: number; left: number; music?: MusicLink[] } | null>(null)
const writePane = ref<HTMLDivElement>()
const sel = ref(0)
const results = computed(() => (ac.value && !ac.value.music && ac.value.query ? search(ac.value.query, 8) : []))
/** After ++: a pasted address first (new), then the world's links whose name or address has what's typed. */
const musicHits = computed<{ l: MusicLink; fresh?: boolean }[]>(() => {
  const a = ac.value
  if (!a?.music) return []
  const q = a.query.trim(), url = cleanLink(q), had = url ? a.music.find(l => l.url === url) : undefined
  if (url) return [had ? { l: had } : { l: { url }, fresh: true }]
  return a.music.filter(l => !q || norm(linkName(l)).includes(norm(q))).slice(0, 8).map(l => ({ l }))
})
const hits = computed(() => (ac.value?.music ? musicHits.value.length : results.value.length))
watch([results, musicHits], () => { sel.value = 0 })

function onTyped() {
  const b = box(), before = b.value.slice(0, b.selectionStart)
  // (++ opens one only at the start of a word: not "C++", nor the ++ that ends a link)
  const music = before.match(/(?<![^\s([{"'*_>|–—-])\+\+((?:(?!\+\+)[^|\n]){0,500})$/)
  const m = music ?? before.match(/\[\[([^\]|\n]{0,40})$/)
  const at = m && live.value?.caret(), pane = writePane.value?.getBoundingClientRect()
  if (!m || !at || !pane) { ac.value = null; return }
  const start = b.selectionStart - m[1].length - 2
  const known = music ? (ac.value?.start === start && ac.value.music) || musicIn(playerMode.value ? [] : entries.value) : undefined
  ac.value = { query: m[1], start, top: at.bottom - pane.top + 2, left: Math.max(0, Math.min(at.left - pane.left, pane.width - 260)), ...(known ? { music: known } : {}) }
}

/** A music link put in: a new address gets a name to type over. */
function insertMusic(i = sel.value) {
  const h = musicHits.value[i], el = box()
  if (!h || !ac.value) return
  const end = el.selectionStart, start = ac.value.start
  const mark = musicMark(h.fresh ? { ...h.l, name: 'Name' } : h.l)
  replaceRange(start, end + (el.value.slice(end).startsWith('++') ? 2 : 0), mark, h.fresh ? [mark.length - 6, mark.length - 2] : undefined)
  ac.value = null
}
const insertHit = (i?: number) => (ac.value?.music ? insertMusic(i) : insertLink(i))
function insertLink(i = sel.value) {
  const e = results.value[i], el = box()
  if (!e || !ac.value) return
  const end = el.selectionStart
  const after = el.value.slice(end).startsWith(']]') ? 2 : 0
  const link = `[[${e.id}]]`
  replaceRange(ac.value.start, end + after, link)
  ac.value = null
}

function replaceRange(start: number, end: number, text: string, inner: [number, number] = [text.length, text.length]) {
  box().apply({ from: start, to: end, text, sel: [start + inner[0], start + inner[1]] })
}

function onKey(ev: KeyboardEvent) {
  if (ac.value && hits.value) {
    if (ev.key === 'ArrowDown') { sel.value = Math.min(sel.value + 1, hits.value - 1); ev.preventDefault(); return }
    if (ev.key === 'ArrowUp') { sel.value = Math.max(sel.value - 1, 0); ev.preventDefault(); return }
    if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); insertHit(); return }
  }
  if (ev.key === 'Escape') ac.value = null
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'b') { ev.preventDefault(); wrap('**', '**') }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'i') { ev.preventDefault(); wrap('*', '*') }
}

// ---- toolbar ----
function wrap(a: string, b: string, placeholder = 'text') {
  const el = box()
  const s = el.selectionStart, e = el.selectionEnd
  const inner = el.value.slice(s, e) || placeholder
  replaceRange(s, e, a + inner + b, [a.length, a.length + inner.length])
}
const heading = () => { const el = box(); applyEdit(el, headingAt(el.value, el.selectionStart, 2)) }
const listItem = () => { const el = box(); applyEdit(el, listAt(el.value, el.selectionStart, el.selectionEnd)) }
function secret() { wrap('\n:::secret\n', '\n:::\n', 'Only the GM sees this') }
/** The writing menu's own rows here (after its inserts): a link where the caret is, a picture. */
const menuMore = (): MenuNode[] => [
  { label: 'Link to an entry', hint: '[[', action: link },
  { label: 'Music link', hint: '++', action: music },
  { label: 'Picture…', uiIcon: 'picture', action: () => fileInput.value?.click() },
]
/** Types what opens the suggestions where the caret is. */
function startLink(mark: string) {
  const el = box()
  replaceRange(el.selectionStart, el.selectionEnd, mark)
}
const link = () => startLink('[[')
/** (++ opens a link only after a space or at a line's start) */
const music = () => { const el = box(); startLink(/\S$/.test(el.value.slice(0, el.selectionStart)) ? ' ++' : '++') }

// ---- pictures ----
async function insertImages(files: File[]) {
  const imgs = files.filter(f => f.type.startsWith('image/'))
  if (!imgs.length) return false
  busy.value = 'Saving picture…'
  try {
    for (const f of imgs) {
      const p = await saveImage(f, props.hint)
      const el = box()
      replaceRange(el.selectionStart, el.selectionEnd, `\n![](${encodeURI(p)})\n`)
    }
  } finally { busy.value = '' }
  return true
}
async function onPaste(ev: ClipboardEvent) {
  const files = [...(ev.clipboardData?.files ?? [])]
  if (files.some(f => f.type.startsWith('image/'))) { ev.preventDefault(); await insertImages(files) }
}
async function onDrop(ev: DragEvent) {
  const files = [...(ev.dataTransfer?.files ?? [])]
  if (files.length) { ev.preventDefault(); await insertImages(files) }
}
const fileInput = ref<HTMLInputElement>()
async function onPick(ev: Event) {
  const files = [...((ev.target as HTMLInputElement).files ?? [])]
  await insertImages(files)
  ;(ev.target as HTMLInputElement).value = ''
}
</script>

<template>
  <div class="body-editor" :class="[mode, { compact, bare }]">
    <div v-if="!bare" class="be-toolbar">
      <button type="button" title="Bold (Ctrl+B)" @click="wrap('**', '**')"><b>B</b></button>
      <button type="button" title="Italic (Ctrl+I)" @click="wrap('*', '*')"><i>I</i></button>
      <button type="button" title="Heading" @click="heading">H</button>
      <button type="button" title="List item" @click="listItem">•</button>
      <button type="button" title="Link to an entry (or type [[)" @click="link">[[ ]]</button>
      <button type="button" title="Music link (or type ++)" @click="music">♪</button>
      <button v-if="!playerMode" type="button" title="GM-only block" @click="secret"><AppIcon ui="padlock" /> Secret</button>
      <button type="button" title="Insert picture (or paste / drop one)" @click="fileInput?.click()"><AppIcon ui="picture" /> Picture</button>
      <button type="button" title="A table, edited as a grid (where the caret is)" @click="insertTable">▦ Table</button>
      <span class="muted small" role="status"><span v-if="busy" class="spinner" aria-hidden="true" />{{ busy }}</span>
      <SegButtons v-model="mode" class="be-modes" label="Write or preview" :options="MODES" />
    </div>
    <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onPick" />
    <div class="be-panes">
      <div v-show="mode !== 'preview'" ref="writePane" class="be-write">
        <LiveEditor ref="live" :more="menuMore" :links="bare" :value="modelValue" :fold-key="foldKey" :placeholder="placeholder ?? 'Write here. Type [[ to link to another entry, ++ for music.'"
          @update="v => emit('update:modelValue', v)" @typed="onTyped" @keydown="onKey" @blur="ac = null" @paste="onPaste" @drop="onDrop" />
        <ul v-if="ac && results.length" class="picker-list ac" :style="{ top: ac.top + 'px', left: ac.left + 'px' }">
          <li v-for="(e, i) in results" :key="e.id" :class="{ sel: i === sel }" @mousedown.prevent="insertLink(i)" @mousemove="sel = i">
            <span class="icon"><TypeIcon :type="e.type" /></span>{{ e.name }} <span class="muted small">{{ TYPES[e.type].label }}</span>
          </li>
        </ul>
        <ul v-if="ac?.music && (musicHits.length || !ac.query.trim())" class="picker-list ac" :style="{ top: ac.top + 'px', left: ac.left + 'px' }">
          <li v-for="(h, i) in musicHits" :key="h.l.url" :class="{ sel: i === sel }" :title="h.l.url" @mousedown.prevent="insertMusic(i)" @mousemove="sel = i">
            ♪ {{ linkName(h.l) }} <span v-if="h.fresh" class="muted small">add this link</span>
          </li>
          <li v-if="!ac.query.trim()" class="muted small ac-tip" @mousedown.prevent>Paste a link{{ musicHits.length ? ', or type to search yours' : '' }}</li>
        </ul>
      </div>
      <!-- the preview shows the outline too (headings not filled in yet), so a template reads as one -->
      <div v-if="!bare" v-show="mode !== 'write'" class="be-preview"><MarkdownView :source="modelValue" all-headings /></div>
    </div>
  </div>
</template>
