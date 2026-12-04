<script setup lang="ts">
// Pick an entry by typing its name. Single mode shows the current pick; add mode clears after each pick. A picker
// limited to a few entries (`only`: the Tool items for a recipe's "Crafted with") lists them all, before anything is typed too.
// Enter takes the highlighted entry; it never creates one or adds typed text unless that row was chosen on purpose
// (arrow keys or the mouse), so a typo can't make a new world entry. `noCreate`: no "＋ Create" row at all.
import EntryIcon from '../ui/EntryIcon.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Entry, EntryType } from '../../model/types'
import { forPreset, presetNames, presets } from '../../rules/rules'
import { TYPES, typeWord } from '../../model/schema'
import { search } from '../../app/search'
import { entries, get } from '../../data/store'
import { createEntry } from '../../data/edit'

const props = withDefaults(defineProps<{
  modelValue?: string | null
  types?: readonly EntryType[]
  placeholder?: string
  add?: boolean
  exclude?: string[]
  /** If given, only these entries can be picked. */
  only?: string[]
  /** Offer to use the typed text as it is (an option labelled "＋ Add “…” {freeText}"), emitted as `text`. */
  freeText?: string
  /** No "＋ Create" row: only existing entries (and the free text, if offered). */
  noCreate?: boolean
  /** No × to clear the pick (a table row with its own remove button). */
  noClear?: boolean
  /** Opens as a dropdown: an arrow, and the whole list on a click (typing filters it), not only once something's typed. */
  dropdown?: boolean
  /** Put the cursor in it when it shows (opened by a button: "＋ Parent"). */
  focus?: boolean
  /** A character whose rules the list follows (rules.ts forPreset: no other preset's entries, no look-alikes). Without
   * one, entries made for a preset say which, while the world has more than one. */
  who?: Entry
}>(), { modelValue: null, add: false })
const emit = defineEmits<{ 'update:modelValue': [string | null]; pick: [string]; text: [string] }>()

const editing = ref(false)
const q = ref('')
const sel = ref(0)
const input = ref<HTMLInputElement>()
const current = computed(() => get(props.modelValue))
const allowed = (e: Entry) => (!props.types?.length || props.types.includes(e.type)) && !props.exclude?.includes(e.id) && (!props.only || props.only.includes(e.id))
const found = computed(() => {
  // a dropdown with nothing typed: everything it offers, by name
  if (!props.only && props.dropdown && !q.value.trim()) return entries.value.filter(allowed).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300)
  if (!props.only) return search(q.value, props.dropdown ? 100 : 10, allowed)
  if (q.value.trim()) return search(q.value, props.only.length, allowed)
  return props.only.map(id => get(id)).filter((e): e is Entry => !!e && allowed(e)).sort((a, b) => a.name.localeCompare(b.name))
})
const results = computed(() => (props.who ? forPreset(found.value, props.who) : found.value))
/** A row's preset, said on the GM's pickers in a world with more than one ("Shadowdark"). */
const presetTag = (e: Entry) => (!props.who && presets.value.length > 1 && e.fields.presets?.length ? presetNames(e.fields.presets) : '')
const createType = computed(() => props.types?.length === 1 && !props.only && !props.noCreate ? props.types[0] : null)
const options = computed(() => [
  ...results.value.map(e => ({ kind: 'pick' as const, e })),
  ...(createType.value && q.value.trim() && !results.value.some(e => e.name.toLowerCase() === q.value.trim().toLowerCase())
    ? [{ kind: 'create' as const, e: null }] : []),
  ...(props.freeText && q.value.trim() && !results.value.some(e => e.name.toLowerCase() === q.value.trim().toLowerCase())
    ? [{ kind: 'text' as const, e: null }] : []),
])
// whether the highlighted row was chosen (arrows, mouse) rather than just being first
const moved = ref(false)
watch(q, () => { sel.value = 0; moved.value = false })

// The list floats over the page (fixed, at the input), so a card or a scrolling list it sits in never grows or
// scrolls when it opens; it opens upwards when there's no room below.
const place = ref<Record<string, string>>({})
function position() {
  const r = input.value?.getBoundingClientRect()
  if (!r) return
  const below = window.innerHeight - r.bottom, up = below < 220 && r.top > below
  place.value = {
    left: `${Math.max(4, Math.min(r.left, window.innerWidth - Math.max(240, r.width) - 4))}px`,
    width: `${Math.max(240, r.width)}px`,
    ...(up ? { bottom: `${window.innerHeight - r.top + 2}px`, maxHeight: `${Math.min(300, r.top - 8)}px` } : { top: `${r.bottom + 2}px`, maxHeight: `${Math.min(300, below - 8)}px` }),
  }
}
const showList = computed(() => editing.value && (!!q.value || !!props.only || props.dropdown) && options.value.length > 0)
watch(showList, on => {
  if (on) { position(); window.addEventListener('scroll', position, true); window.addEventListener('resize', position) }
  else { window.removeEventListener('scroll', position, true); window.removeEventListener('resize', position) }
})
onMounted(() => { if (props.focus) void (props.add ? nextTick().then(() => input.value?.focus()) : start()) })
onBeforeUnmount(() => { window.removeEventListener('scroll', position, true); window.removeEventListener('resize', position) })

async function start() {
  editing.value = true
  q.value = ''
  await nextTick()
  input.value?.focus()
}
function choose(i = sel.value) {
  const o = options.value[i]
  if (!o) return
  if (o.kind === 'text') { emit('text', q.value.trim()); q.value = ''; return }
  const id = o.kind === 'pick' ? o.e!.id : createEntry(createType.value!, q.value.trim()).id
  if (props.add) emit('pick', id)
  else emit('update:modelValue', id)
  q.value = ''
  // done: the list closes (in add mode it opens again on typing)
  editing.value = false
}
function key(ev: KeyboardEvent) {
  if (ev.key === 'ArrowDown') { sel.value = Math.min(sel.value + 1, options.value.length - 1); moved.value = true; ev.preventDefault() }
  else if (ev.key === 'ArrowUp') { sel.value = Math.max(sel.value - 1, 0); moved.value = true; ev.preventDefault() }
  else if (ev.key === 'Enter') {
    ev.preventDefault()
    // the best match; a "＋ Create" or "＋ Add" row only when it was chosen
    if (options.value[sel.value]?.kind === 'pick' || moved.value) choose()
  }
  else if (ev.key === 'Escape') { editing.value = false; q.value = '' }
}
function blur() { setTimeout(() => { editing.value = false; q.value = '' }, 150) }
</script>

<template>
  <div class="picker">
    <div v-if="!add && !editing" class="picker-current">
      <button type="button" class="picker-value" :title="current?.name" @click="start">
        <template v-if="current"><span class="icon"><EntryIcon :e="current" /></span>{{ current.name }}</template>
        <span v-else class="muted">{{ placeholder || 'Choose…' }}</span>
      </button>
      <button v-if="modelValue && !noClear" type="button" class="x" title="Clear" @click="emit('update:modelValue', null)"><Ico n="close" /></button>
    </div>
    <template v-else>
      <input ref="input" v-model="q" :class="{ 'picker-dd': dropdown }" :placeholder="placeholder || 'Type a name…'" @keydown="key" @blur="blur" @focus="editing = true" @input="editing = true" @click="editing = true" />
      <span v-if="dropdown" class="picker-caret" aria-hidden="true"><Ico n="caret" /></span>
      <Teleport to="body">
      <ul v-if="showList" class="picker-list floating" :style="place">
        <li v-for="(o, i) in options" :key="o.e?.id ?? o.kind" :class="{ sel: i === sel }" @mousedown.prevent="choose(i)" @mousemove="sel = i; moved = true">
          <template v-if="o.kind === 'pick'">
            <span class="icon"><EntryIcon :e="o.e!" /></span>{{ o.e!.name }}<span v-if="presetTag(o.e!)" class="muted small ep-preset"> · {{ presetTag(o.e!) }}</span>
            <span class="muted small ep-type">{{ TYPES[o.e!.type].label }}</span>
          </template>
          <template v-else-if="o.kind === 'text'"><Ico n="plus" /> Add “{{ q.trim() }}” <span class="muted small">{{ freeText }}</span></template>
          <template v-else><Ico n="plus" /> Create {{ typeWord(createType!) }} “{{ q.trim() }}”</template>
        </li>
      </ul>
      </Teleport>
    </template>
  </div>
</template>
