<script setup lang="ts">
import { android } from '../../app/shell'
// A sortable, filterable table of entries. For the GM, a "Known" column switches entries between known to players
// and GM only, one by one or every row shown at once (asking first when that's many).
import { ask } from '../../app/ask'
import Dropdown from './Dropdown.vue'
import FilterBar from './FilterBar.vue'
import ScrollTable from './ScrollTable.vue'
import { printable } from '../../entries/cards'
import AppIcon from './AppIcon.vue'
import { activeSpellbook, currentPc } from '../../character/sheet'
import { get, playerMode, state as store, touch } from '../../data/store'
import EntryPopup from '../entry/EntryPopup.vue'
import { computed, ref, watch } from 'vue'
import type { Entry, EntryType } from '../../model/types'
import { column, facet } from '../../entries/columns'
import { formatMoney } from '../../rules/rules'
import { TYPES, TYPE_PURPOSE, byKey, isEmpty, pluralWord, typeWord } from '../../model/schema'
import TypeIcon from './TypeIcon.vue'
import { newEntry, printCards } from '../../app/ui'
import EntryLink from '../entry/EntryLink.vue'
import GmOnlyToggle from './GmOnlyToggle.vue'
import FieldValue from '../entry/FieldValue.vue'
import { changed } from '../../data/edit'
import { canExport } from '../../data/transfer'
import { isShared } from '../../sync/sync'
import { useTableMemory } from '../../composables/useTableMemory'

const props = withDefaults(defineProps<{
  rows: Entry[]
  cols: string[]
  facets?: string[]
  sort?: { key: string; dir: 1 | -1 }
  limit?: number
  type?: EntryType
  /** The type the view's ＋ New makes, for its empty state. */
  creates?: EntryType
  /** Show the rows as a tree by this field (a ref to the parent: a subrace's main race); children sort under it. */
  tree?: string
  /** Columns the rows can be grouped by (a heading row for each place, organization, race…). */
  groups?: string[]
  /** Keep the search, filters, sort and grouping under this name while the app runs (a list's type, a dashboard view). */
  memory?: string
}>(), { facets: () => [], sort: () => ({ key: 'name', dir: 1 as const }) })

/**
 * The columns, leaving out any with nothing in the rows shown (a Player nobody filled in; Magical while the filters
 * show only mundane things). With no rows shown they all stay, so the headers don't jump around an empty table.
 */
const columns = computed(() => {
  const rows = shown.value.length ? shown.value : props.rows
  return props.cols.map(k => column(k, props.type)).filter(c => !rows.length || rows.some(e => !isEmpty(c.value(e))))
})
// ---- known to players or GM only: entries that can be shared (not characters, sessions, encounters, nor what came
// from elsewhere and is read-only here) ----
const shareable = (e: Entry) => e.type !== 'pc' && canExport(e) && !isShared(e)
const knownCol = computed(() => !playerMode.value && !store.readOnly && props.rows.some(shareable))
// (in GM mode, where some rows can be shared: "Players see", to find what isn't shared yet)
const facetDefs = computed(() => [...props.facets, ...(knownCol.value ? ['@shared'] : [])].map(k => facet(k, props.type)).map(f => ({ f, values: f.values(props.rows) })).filter(x => x.values.length > 1))

const q = ref('')
const sortKey = ref(props.sort.key)
const sortDir = ref<number>(props.sort.dir)
const chosen = ref<Record<string, string>>({})
const groupBy = ref('')
useTableMemory(props.memory, { q, sortKey, sortDir, chosen, groupBy })
watch(() => [props.cols, props.sort, props.rows.length === 0] as const, () => {
  sortKey.value = props.sort.key; sortDir.value = props.sort.dir
})
watch(() => props.facets.join(), () => { chosen.value = {} })
// (a value no row has any more, as one kept from before, goes back to All rather than showing nothing)
watch(facetDefs, fs => { for (const x of fs) if (!x.values.includes(chosen.value[x.f.key] ??= '')) chosen.value[x.f.key] = '' }, { immediate: true })

const sorted = (list: Entry[], key: string, dir: number) => {
  const col = key === 'name' ? column('name') : column(key, props.type)
  return [...list].sort((a, b) => {
    const x = col.sort(a), y = col.sort(b)
    return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name, undefined, { numeric: true })) * dir
  })
}
/** A view with a limit ("Last 50 changes") picks its rows by its own sort first; re-sorting only reorders them. */
const base = computed(() => (props.limit ? sorted(props.rows, props.sort.key, props.sort.dir).slice(0, props.limit) : props.rows))
const shown = computed(() => {
  const n = q.value.trim().toLowerCase()
  const list = base.value.filter(e =>
    (!n || e.name.toLowerCase().includes(n) || e.aliases.some(a => a.toLowerCase().includes(n))) &&
    facetDefs.value.every(({ f }) => !chosen.value[f.key] || f.match(e, chosen.value[f.key])))
  return sorted(list, sortKey.value, sortDir.value)
})

// ---- as a tree: each row under its parent (rows that match a filter bring their parents along) ----
const collapsed = ref(new Set<string>())
const parentOf = (e: Entry) => (props.tree ? (byKey(e.fields)[props.tree] as string | undefined) : undefined)
const tableRows = computed(() => {
  if (!props.tree) return shown.value.map(e => ({ e, depth: 0, kids: 0 }))
  const byId = new Map(base.value.map(e => [e.id, e]))
  const keep = new Map(shown.value.map(e => [e.id, e]))
  for (const e of shown.value) for (let p = byId.get(parentOf(e) ?? ''); p && !keep.has(p.id); p = byId.get(parentOf(p) ?? '')) keep.set(p.id, p)
  const order = sorted([...keep.values()], sortKey.value, sortDir.value)
  const kids = new Map<string, Entry[]>()
  for (const e of order) { const p = parentOf(e); if (p && keep.has(p)) { if (!kids.has(p)) kids.set(p, []); kids.get(p)!.push(e) } }
  const filtering = !!q.value.trim() || Object.values(chosen.value).some(Boolean)
  const out: { e: Entry; depth: number; kids: number }[] = []
  const walk = (e: Entry, depth: number) => {
    out.push({ e, depth, kids: kids.get(e.id)?.length ?? 0 })
    if (filtering || !collapsed.value.has(e.id)) for (const k of kids.get(e.id) ?? []) if (depth < 10) walk(k, depth + 1)
  }
  for (const e of order) { const p = parentOf(e); if (!p || !keep.has(p)) walk(e, 0) }
  return out
})
// ---- grouped: a heading row per value of a column (an NPC in two places shows under the first) ----
const groupCols = computed(() => (props.groups ?? []).map(k => column(k, props.type)))
function groupLabel(e: Entry): string {
  const col = groupCols.value.find(c => c.key === groupBy.value)
  if (!col) return ''
  const v = col.value(e)
  if (col.key === '@status') return String(e.fields.status ?? '').trim() || 'Alive'
  const first = Array.isArray(v) ? v[0] : v
  if (first == null || first === '') return ''
  return col.kind === 'ids' || col.field?.kind === 'ref' ? get(String(first))?.name ?? '' : String(first)
}
const grouped = computed(() => {
  if (!groupBy.value) return null
  const m = new Map<string, Entry[]>()
  for (const e of shown.value) { const g = groupLabel(e); if (!m.has(g)) m.set(g, []); m.get(g)!.push(e) }
  // the named groups in order, the rows without one last
  return [...m].sort((a, b) => (!a[0] ? 1 : !b[0] ? -1 : a[0].localeCompare(b[0]))).map(([label, rows]) => ({ label, rows }))
})
function toggleTree(id: string) {
  const s = new Set(collapsed.value)
  if (s.has(id)) s.delete(id); else s.add(id)
  collapsed.value = s
}

function sortBy(k: string) {
  if (sortKey.value === k) sortDir.value *= -1
  else { sortKey.value = k; sortDir.value = 1 }
}
/** Columns whose values are all short (a word or two, a number): as narrow as their content and never wrapping, so the
 * name and the longer columns get the room (a wide window used to give "action" 440 px while "Saving throw" wrapped). */
const LONG_KINDS = ['longtext', 'refs', 'list', 'skills', 'effects', 'stock', 'speeds']
const shortCols = computed(() => new Set(columns.value.filter(c => {
  if (c.kind === 'ids' || LONG_KINDS.includes(c.field?.kind ?? '')) return false
  for (const e of shown.value.slice(0, 400)) {
    const v = c.value(e)
    if (Array.isArray(v) || (v != null && String(v).length > 24)) return false
  }
  return true
}).map(c => c.key)))
/** A column of numbers (money, weight, a number field): right-aligned, header too, in figures of one width. */
const isNumCol = (c: { kind?: string; field?: { kind: string } }) => c.kind === 'money' || ['money', 'weight', 'number'].includes(c.field?.kind ?? '')
const arrow = (k: string) => (sortKey.value === k ? (sortDir.value > 0 ? 'up' : 'down') : '')

// ---- every shown spell or item as a printed card, in the order shown (the filters pick) ----
const cardRows = computed(() => shown.value.filter(printable))
function printShown() {
  const kinds = new Set(cardRows.value.map(e => e.type))
  printCards(kinds.size === 1 ? (kinds.has('spell') ? 'Spells' : 'Items') : 'Cards', [{ label: 'Shown', ids: cardRows.value.map(e => e.id) }])
}

// ---- spells: a click opens the spell over the table; "+ Book" adds it to the current character's (or the world's) book ----
const spells = computed(() => !store.readOnly && props.rows.some(e => e.type === 'spell'))
const quick = ref<string | null>(null)
function open(ev: MouseEvent, e: Entry) {
  if (e.type !== 'spell' || ev.ctrlKey || ev.metaKey || ev.shiftKey) return
  ev.preventDefault()
  quick.value = e.id
}
const bookName = computed(() => (currentPc.value ? `${currentPc.value.name}'s spellbook` : "the world's spellbook"))
const inBook = (id: string) => activeSpellbook(undefined, false).known.includes(id)
function addToBook(id: string) {
  const b = activeSpellbook()
  if (!b.known.includes(id)) { b.known.push(id); touch() }
}
// ---- known to players or GM only (shareable and knownCol: above, for the facets) ----
const shownShareable = computed(() => shown.value.filter(shareable))
const allKnown = computed(() => shownShareable.value.length > 0 && shownShareable.value.every(e => e.visibility === 'known'))
const someKnown = computed(() => shownShareable.value.some(e => e.visibility === 'known'))
function setKnown(e: Entry, known: boolean) {
  const v = known ? 'known' : 'secret'
  if (e.visibility !== v) { e.visibility = v; changed(e) }
}
/** Every row shown known to players, or all GM only (the button above the table). */
async function setAllKnown(known: boolean, ev?: Event) {
  const list = shownShareable.value.filter(e => e.visibility !== (known ? 'known' : 'secret'))
  const one = new Set(list.map(e => e.type)).size === 1 ? TYPES[list[0].type] : undefined
  const what = list.length === 1 ? `1 ${one ? typeWord(one.type) : 'entry'}` : `${list.length} ${one ? one.plural.toLowerCase() : 'entries'}`
  if (list.length > 20 && !(await ask(known ? { title: `Make ${what} known to players?`, text: 'They go to the players with your next send.', yes: 'Make them known' } : { title: `Make ${what} GM only?`, text: 'Players lose them with your next send.', yes: 'Make them GM only', danger: true }))) {
    if (ev?.target instanceof HTMLInputElement) ev.target.checked = !known
    return
  }
  for (const e of list) setKnown(e, known)
}
defineExpose({ count: computed(() => shown.value.length) })
</script>

<template>
  <div class="data-table">
    <FilterBar v-if="base.length" v-model="q" class="table-filters" :shown="shown.length" :total="base.length">
      <label v-for="{ f, values } in facetDefs" :key="f.key" class="facet">
        <span>{{ f.label }}</span>
        <Dropdown v-model="chosen[f.key]">
          <option value="">All</option>
          <option v-for="v in values" :key="v" :value="v">{{ v }}</option>
        </Dropdown>
      </label>
      <label v-if="groupCols.length" class="facet">
        <span>Group by</span>
        <Dropdown v-model="groupBy">
          <option value="">Nothing</option>
          <option v-for="c in groupCols" :key="c.key" :value="c.key">{{ c.label }}</option>
        </Dropdown>
      </label>
      <template #actions>
      <button v-if="knownCol && shownShareable.length" type="button" class="link-btn small" :title="allKnown ? 'Every row shown is known to players' : 'Share every row shown with the players (GM-only rows are marked GM only)'" @click="setAllKnown(!allKnown)">{{ allKnown ? `Make the ${shownShareable.length} shown GM only` : someKnown ? `Make all ${shownShareable.length} shown known to players` : `Share the ${shownShareable.length} shown with players` }}</button>
      <button v-if="cardRows.length && !android" type="button" class="link-btn small" :title="`Print the ${cardRows.length} shown as cards (PDF, poker size, nine a page)`" @click="printShown"><AppIcon ui="cards" /> Print as cards</button>
      </template>
    </FilterBar>
    <ScrollTable v-if="base.length" framed>
      <table class="grid">
        <thead>
          <tr>
            <th class="sortable" title="Sort by name" @click="sortBy('name')">Name<span class="sort-arrow"><Ico v-if="arrow('name')" n="sortUp" :class="arrow('name')" /></span></th>
            <th v-for="c in columns" :key="c.key" class="sortable" :class="['col-' + c.key.replace('@', ''), { num: isNumCol(c), short: shortCols.has(c.key) }]" :title="c.key === '@concRitual' ? 'Concentration · Ritual' : `Sort by ${c.label.toLowerCase()}`" @click="sortBy(c.key)">{{ c.label }}<span class="sort-arrow"><Ico v-if="arrow(c.key)" n="sortUp" :class="arrow(c.key)" /></span></th>
            <th v-if="knownCol" class="col-dm" title="Whether players know of it: GM only, they don't (a click in a row flips it)">GM only</th>
            <th v-if="spells" class="book-col" />
          </tr>
        </thead>
        <tbody>
          <template v-for="g in grouped ?? [{ label: '', rows: [] }]" :key="g.label">
          <tr v-if="grouped" class="group-row"><td :colspan="columns.length + 1 + (spells ? 1 : 0) + (knownCol ? 1 : 0)">{{ g.label || `No ${groupCols.find(c => c.key === groupBy)?.label.toLowerCase()}` }} <span class="muted small">{{ g.rows.length }}</span></td></tr>
          <tr v-for="{ e, depth, kids } in (grouped ? g.rows.map(e => ({ e, depth: 0, kids: 0 })) : tableRows)" :key="e.id" :class="{ 'tree-child': depth }">
            <td class="name" :style="tree ? { paddingLeft: `${0.6 + depth * 1.3}rem` } : undefined" @click.capture="open($event, e)"><button v-if="tree" type="button" class="tree-toggle" :class="{ none: !kids }" :disabled="!kids"
                :title="kids ? (collapsed.has(e.id) ? `Show its ${kids}` : 'Hide them') : ''" @click.stop="toggleTree(e.id)"><Ico v-if="kids" :n="collapsed.has(e.id) ? 'caretRight' : 'caret'" /></button><EntryLink :id="e.id" :icon="e.type === 'pc'" /><span v-if="e.id === currentPc?.id" class="current-mark" title="The current character"><AppIcon ui="star" /> current</span></td>
            <td v-for="c in columns" :key="c.key" :class="['col-' + c.key.replace('@', ''), { num: isNumCol(c), short: shortCols.has(c.key), clip: c.field?.kind === 'longtext' }]">
              <template v-if="isEmpty(c.value(e))" />
              <FieldValue v-else-if="c.field" :def="c.field" :value="c.value(e)" :entry="e" />
              <span v-else-if="c.kind === 'ids'" class="chips"><EntryLink v-for="id in (c.value(e) as string[])" :key="id" :id="id" class="chip" /></span>
              <template v-else-if="c.kind === 'money'">{{ formatMoney(c.value(e)) }}</template>
              <template v-else>{{ c.value(e) }}</template>
            </td>
            <td v-if="knownCol" class="col-dm"><GmOnlyToggle v-if="shareable(e)" :on="e.visibility !== 'known'" :title="e.visibility !== 'known' ? 'GM only: players don’t know of it. Click to share it with them (with your next send).' : 'Known to players. Click to keep it GM only.'" @toggle="setKnown(e, e.visibility !== 'known')" /></td>
            <td v-if="spells" class="book-col">
              <template v-if="e.type === 'spell'">
                <span v-if="inBook(e.id)" class="muted small" :title="`In ${bookName}`">in book</span>
                <button v-else class="chip-btn" :title="`Add to ${bookName}`" @click="addToBook(e.id)"><Ico n="plus" /> Book</button>
              </template>
            </td>
          </tr>
          </template>
        </tbody>
      </table>
      <p v-if="!shown.length" class="muted pad">Nothing matches the filters.</p>
    </ScrollTable>
    <!-- nothing at all yet: what the list is for and one button, instead of filters and headers over nothing -->
    <div v-else class="empty-state">
      <TypeIcon v-if="creates ?? type" :type="(creates ?? type)!" class="empty-icon" />
      <p class="empty-title">No {{ creates ?? type ? pluralWord((creates ?? type)!) : 'entries' }} yet.</p>
      <p v-if="(creates ?? type) && TYPE_PURPOSE[(creates ?? type)!]" class="muted">{{ TYPE_PURPOSE[(creates ?? type)!] }}</p>
      <button v-if="(creates ?? type) && !playerMode" type="button" class="primary" @click="newEntry((creates ?? type)!)"><Ico n="plus" /> New {{ typeWord((creates ?? type)!) }}</button>
    </div>
    <EntryPopup v-if="quick" :id="quick" page edit @close="quick = null">
      <template v-if="spells" #actions>
        <span v-if="inBook(quick)" class="muted small">in {{ bookName }}</span>
        <button v-else class="chip-btn" :title="`Add to ${bookName}`" @click="addToBook(quick!)"><Ico n="plus" /> Book</button>
      </template>
    </EntryPopup>
  </div>
</template>
