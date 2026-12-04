<script setup lang="ts">
// Create an entry: a name, a type from the grid (the page's own type picked already), and, on a place's page, the
// place it belongs to. Names that already exist are pointed out. The new entry then opens in edit mode.
import TypeIcon from '../ui/TypeIcon.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useDialog } from '../../composables/useDialog'
import type { Entry, EntryType } from '../../model/types'
import { TYPES, TYPE_PURPOSE, typeWord } from '../../model/schema'
import { addRelation, createEntry } from '../../data/edit'
import { get, playerMode } from '../../data/store'
import { carryOver } from '../../text/checklist'
import { sessionNo, sessionsOf } from '../../world/sessions'
import { search } from '../../app/search'
import { norm as normName } from '../../model/text'
import { go, hrefEntry, hrefWizard, route } from '../../app/router'
import { wizard } from '../../character/wizard'

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ type?: EntryType; fields?: Record<string, unknown> }>()

/** The types in groups, as the top menus have them. Player mode creates only what it shows. */
const GROUPS: { label: string; types: EntryType[] }[] = [
  { label: 'People and places', types: ['npc', 'organization', 'place', 'event'] },
  { label: 'Campaign', types: ['campaign', 'session', 'encounter', 'pc'] },
  { label: 'Things and spells', types: ['item', 'spell', 'creature', 'deity'] },
  { label: 'Rules and texts', types: ['race', 'background', 'class', 'subclass', 'feat', 'writing', 'note'] },
]
const PLAYER: EntryType[] = ['pc', 'npc', 'organization', 'campaign', 'session', 'note', 'place', 'event', 'spell', 'item']
const allowed = (t: EntryType) => !!TYPES[t] && (!playerMode.value || PLAYER.includes(t))
const groups = computed(() => GROUPS.map(g => ({ label: g.label, types: g.types.filter(allowed) })).filter(g => g.types.length))
/** In the order shown (the arrow keys walk it). */
const types = computed(() => groups.value.flatMap(g => g.types))

const type = ref<EntryType>('npc')
const name = ref('')
const input = ref<HTMLInputElement>()
const grid = ref<HTMLDivElement>()

/** The entry whose page is open. */
const page = computed<Entry | undefined>(() => (route.current.name === 'entry' ? get(route.current.id) : undefined))
/** The type it starts on: a list's own type, a place inside the place whose page is open; else an NPC (never the last
 * type used, which turned a quick goblin into a campaign). */
const pageType = computed<EntryType | undefined>(() => (route.current.name === 'list' ? route.current.type : page.value?.type === 'place' ? 'place' : undefined))

watch(open, async v => {
  if (!v) return
  name.value = props.type === 'session' && props.fields?.number != null ? `Session ${props.fields.number}` : ''
  inPlace.value = true
  const want = props.type ?? pageType.value
  type.value = want && types.value.includes(want) ? want : 'npc'
  if (!types.value.includes(type.value)) type.value = types.value[0]
  await nextTick()
  input.value?.focus()
})

// ---- on a place's page: a new place inside it, an NPC living there, an organization seated there ----
const place = computed(() => (page.value?.type === 'place' && !Object.keys(props.fields ?? {}).length ? page.value : undefined))
const inPlace = ref(true)
const placeText = computed(() => (type.value === 'place' ? 'Located in' : type.value === 'npc' ? 'Lives in' : type.value === 'organization' ? 'Seat in' : ''))

// ---- names that exist already ----
const norm = (s: string) => normName(s, ' ')
const similar = computed(() => {
  const n = name.value.trim()
  if (n.length < 3) return []
  return search(n, 4).map(e => ({ e, exact: norm(e.name) === norm(n) || e.aliases.some(a => norm(a) === norm(n)) }))
    .filter(x => x.exact || norm(x.e.name).startsWith(norm(n)) || norm(n).startsWith(norm(x.e.name)))
    .sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, 3)
})
// going to another page closes it (it would sit over the new page)
watch(() => route.current, () => { open.value = false })
function openExisting(e: Entry) { open.value = false; go(hrefEntry(e.id)) }
/** The creation guide instead of a blank sheet, with the name typed so far. */
function toGuide() { open.value = false; wizard.started = true; if (name.value.trim()) wizard.d.name = name.value.trim(); go(hrefWizard) }

/** Arrow keys move through the type grid (left/right, and up/down by its row length); Enter creates. */
function gridKey(ev: KeyboardEvent) {
  if (ev.key === 'Enter') { ev.preventDefault(); create(); return }
  const i = types.value.indexOf(type.value)
  const first = grid.value?.querySelector<HTMLElement>('.new-types')
  const cols = Math.max(1, Math.round((first?.clientWidth ?? 1) / ((first?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 1)))
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[ev.key]
  if (!step) return
  ev.preventDefault()
  const j = Math.max(0, Math.min(types.value.length - 1, i + step))
  type.value = types.value[j]
  grid.value?.querySelectorAll<HTMLElement>('.new-type-btn')[j]?.focus()
}

function create() {
  if (!name.value.trim()) return
  const fields = JSON.parse(JSON.stringify(props.fields ?? {}))
  const p = place.value && inPlace.value && placeText.value ? place.value : undefined
  if (p && type.value === 'place') fields.parent = p.id
  if (p && type.value === 'organization') fields.seat = p.id
  const e = createEntry(type.value, name.value, fields)
  if (p && type.value === 'npc') addRelation(e.id, p.id, 'lives-in')
  // a campaign's next session starts with the last one's headings and open checklist items
  if (e.type === 'session' && fields.campaign) {
    const before = sessionsOf(fields.campaign).filter(s => s.id !== e.id && (fields.number == null || sessionNo(s) < fields.number)).at(-1)
    if (before?.body.trim()) get(e.id)!.body = carryOver(before.body)
  }
  open.value = false
  go(hrefEntry(e.id, true))
}
// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { open.value = false }, { dirty: () => !!name.value.trim(), ask: 'Close it without making the entry?' })
</script>

<template>
  <div v-if="open" class="qs-backdrop" @mousedown.self="requestClose">
    <form ref="dlg" class="qs new-entry" @submit.prevent="create">
      <header class="modal-head"><h2>New {{ typeWord(type) }}</h2><span class="spacer" /><button type="button" class="x" title="Close (Esc)" @click="requestClose"><Ico n="close" /></button></header>
      <input ref="input" v-model="name" class="new-name" placeholder="Name" aria-label="Name" />
      <ul v-if="similar.length" class="new-similar">
        <li v-for="s in similar" :key="s.e.id">
          <span class="muted">{{ s.exact ? 'Already exists:' : 'Similar:' }}</span>
          <TypeIcon :type="s.e.type" /> <b>{{ s.e.name }}</b> <span class="muted small">{{ TYPES[s.e.type].label }}</span>
          <button type="button" class="link-btn" :data-href="hrefEntry(s.e.id)" @click="openExisting(s.e)">Open</button>
        </li>
      </ul>
      <div ref="grid" class="new-groups" role="radiogroup" aria-label="Type" @keydown="gridKey">
        <div v-for="g in groups" :key="g.label" class="new-group">
          <h4>{{ g.label }}</h4>
          <div class="new-types">
            <button v-for="t in g.types" :key="t" type="button" role="radio" :aria-checked="type === t" :tabindex="type === t ? 0 : -1"
                    class="new-type-btn" :class="{ on: type === t }" :title="TYPE_PURPOSE[t]" @click="type = t">
              <TypeIcon :type="t" /><span>{{ TYPES[t].label }}</span>
            </button>
          </div>
        </div>
      </div>
      <p v-if="TYPE_PURPOSE[type]" class="small muted new-hint">{{ TYPE_PURPOSE[type] }}</p>
      <p v-if="type === 'pc' && !Object.keys(fields ?? {}).length" class="small muted new-guide">A blank sheet with this name. <button type="button" class="link-btn" @click="toGuide">Make it with the guide instead →</button></p>
      <label v-if="place && placeText" class="new-in"><input v-model="inPlace" type="checkbox" /> {{ placeText }} <b>{{ place.name }}</b></label>
      <div class="actions">
        <button type="button" @click="open = false">Cancel</button>
        <button type="submit" class="primary" :disabled="!name.trim()">Create</button>
      </div>
    </form>
  </div>
</template>
