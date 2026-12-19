<script setup lang="ts">
// Archive → Lists: every dropdown's options (model/lists.ts). Entries store an option's id, so renaming an
// option here renames it everywhere at once. An option in use can't be removed, and the ones the app relies on
// (🔒) can be renamed but never removed. Item kinds carry their subtypes, which an item's Subtype field offers.
import InTopBar from '../components/ui/InTopBar.vue'
import MoveButtons from '../components/ui/MoveButtons.vue'
import EditTable from '../components/ui/EditTable.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import FilterBar from '../components/ui/FilterBar.vue'
import ListInput from '../components/edit/ListInput.vue'
import { computed, ref } from 'vue'
import type { Entry } from '../model/types'
import { MASTERY_OF, byKey } from '../model/schema'
import { LISTS, type ListDef, type ListOption } from '../model/lists'
import { entries, listOptions, setList, state } from '../data/store'
import { hrefEntry } from '../app/router'

const ro = computed(() => !!state.readOnly)
const q = ref('')
const shownLists = computed(() => LISTS.filter(l => !q.value.trim() || l.label.toLowerCase().includes(q.value.trim().toLowerCase())))
const pickedKey = ref(LISTS.find(l => l.key === 'item.kind')?.key ?? LISTS[0].key)
const list = computed<ListDef>(() => LISTS.find(l => l.key === pickedKey.value)!)
const options = computed(() => listOptions(pickedKey.value))
const message = ref('')

// ---- where each option is used ----
/** The entries using each option of a list: in its fields, and on character sheets for proficiency lists. */
function usersOf(l: ListDef): Map<string, Entry[]> {
  const out = new Map<string, Entry[]>()
  const add = (id: unknown, e: Entry) => { if (typeof id !== 'string') return; const a = out.get(id) ?? []; if (!a.includes(e)) a.push(e); out.set(id, a) }
  for (const e of entries.value) {
    for (const { type, def } of l.fields) {
      if (e.type !== type) continue
      const v = byKey(e.fields)[def.key]
      for (const id of Array.isArray(v) ? v : [v]) add(id, e)
    }
    // a weapon that names no mastery of its own has its base weapon's (a longsword: Sap)
    if (l.key === 'weaponMastery' && e.type === 'item' && !e.fields.mastery) add(MASTERY_OF[String(e.fields.baseWeapon ?? '')], e)
    const p = l.sheet && e.type === 'pc' ? e.fields.sheet?.proficiencies : undefined
    if (p && l.sheet) for (const id of p[l.sheet] ?? []) add(id, e)
  }
  return out
}
const users = computed(() => usersOf(list.value))
const countIn = (l: ListDef) => listOptions(l.key).length
const fixed = (o: ListOption) => list.value.fixed.includes(o.id)
const shownUsers = ref<string | null>(null)

// ---- changes ----
const save = (opts: ListOption[]) => { setList(pickedKey.value, opts); message.value = '' }
function rename(o: ListOption, ev: Event) {
  const input = ev.target as HTMLInputElement
  const label = input.value.trim()
  if (!label) { input.value = o.label; return }
  if (options.value.some(x => x !== o && x.label.toLowerCase() === label.toLowerCase())) {
    message.value = `“${label}” is already in this list.`
    input.value = o.label
    return
  }
  save(options.value.map(x => (x.id === o.id ? { ...x, label } : x)))
}
function move(i: number, by: number) {
  const l = [...options.value]
  const j = i + by
  if (j < 0 || j >= l.length) return
  ;[l[i], l[j]] = [l[j], l[i]]
  save(l)
}
/** Lists whose options carry a description (shown on hover and in item cards). */
const describes = computed(() => ['weaponProperty', 'ingredientProperty'].includes(pickedKey.value) || options.value.some(o => o.note))
function describe(o: ListOption, ev: Event) {
  const note = (ev.target as HTMLInputElement).value.trim()
  save(options.value.map(x => { if (x.id !== o.id) return x; const { note: _, ...rest } = x; return note ? { ...rest, note } : rest }))
}
/** Item kinds carry their subtypes. */
const subtyped = computed(() => pickedKey.value === 'item.kind')
function setSubtypes(o: ListOption, v: string[]) {
  save(options.value.map(x => { if (x.id !== o.id) return x; const { subtypes: _, ...rest } = x; return v.length ? { ...rest, subtypes: v } : rest }))
}
function sortAz() { save([...options.value].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))) }
function remove(o: ListOption) {
  if (fixed(o) || users.value.get(o.id)?.length) return
  save(options.value.filter(x => x.id !== o.id))
}
const newLabel = ref('')
function add() {
  const label = newLabel.value.trim()
  if (!label) return
  if (options.value.some(x => x.label.toLowerCase() === label.toLowerCase())) { message.value = `“${label}” is already in this list.`; return }
  // The id is the name it was first given; it never changes, so entries keep pointing at it after a rename.
  let id = label
  for (let n = 2; options.value.some(x => x.id === id); n++) id = `${label} ${n}`
  save([...options.value, { id, label }])
  newLabel.value = ''
}
const usedBy = (l: ListDef) => [...l.fields.map(f => `${f.def.label} of ${f.type === 'pc' ? 'characters' : f.type}s`), ...(l.sheet ? ['character sheet proficiencies'] : []), ...(l.key === 'class' ? ["characters' classes"] : [])].join(', ')
</script>

<template>
  <div class="lists-page">
    <div v-stick>
    <header class="list-head">
      <InTopBar><h1><span class="icon"><AppIcon ui="lists" /></span>Lists</h1></InTopBar>
    </header>
    <!-- the Ruleset's pages together: rules, conditions, the dropdowns' lists -->
    <nav class="tabs">
      <a href="#/rules"><AppIcon ui="scales" /> Rules</a>
      <a href="#/rules/conditions"><AppIcon ui="skull" /> Conditions</a>
      <a href="#/lists" class="on"><AppIcon ui="lists" /> Lists</a>
    </nav>
    </div>
    <p class="muted small">The options of every dropdown. Renaming one renames it everywhere; one in use can't be removed.</p>

    <div class="lists-grid">
      <aside class="card lists-nav">
        <FilterBar v-model="q" input-class="lists-search" placeholder="Find a list…" />
        <ul>
          <li v-for="l in shownLists" :key="l.key">
            <button class="link-btn" :class="{ on: l.key === pickedKey }" @click="pickedKey = l.key; shownUsers = null; message = ''">
              {{ l.label }} <span class="muted small">{{ countIn(l) }}</span>
            </button>
          </li>
        </ul>
      </aside>

      <section class="card lists-edit">
        <h3>{{ list.label }}</h3>
        <p class="muted small lists-tools"><span>Used by: {{ usedBy(list) }}.</span><button v-if="!ro" type="button" class="chip-btn" title="Sort the options A–Z" @click="sortAz">Sort A–Z</button></p>
        <p v-if="message" class="error small">{{ message }}</p>
        <EditTable class="lists-table" :rows="options" :cols="3" :readonly="ro" :row-key="o => o.id" actions-class="lists-move"
                   :can-remove="o => !fixed(o) && !users.get(o.id)?.length"
                   :remove-title="o => fixed(o) ? 'The app relies on this option' : users.get(o.id)?.length ? 'In use: change those entries first' : 'Remove this option'"
                   @remove="i => remove(options[i])">
          <template #head><th>Option</th><th>In use</th></template>
          <template #row="{ row: o }">
            <td>
              <input :value="o.label" :disabled="ro" :aria-label="`Name of ${o.label}`" @change="rename(o, $event)" @keydown.enter="($event.target as HTMLInputElement).blur()" />
              <span v-if="fixed(o)" class="lists-lock" :title="`The app relies on this option (${list.why}): it can be renamed but not removed.`"><AppIcon ui="padlock" /></span>
              <span v-if="o.label !== o.id" class="muted small" title="The option's id, which entries store; it stays the same when it's renamed"> was “{{ o.id }}”</span>
              <input v-if="describes" class="lists-note" :value="o.note ?? ''" :disabled="ro" placeholder="What it does (optional)" :aria-label="`Description of ${o.label}`" @change="describe(o, $event)" @keydown.enter="($event.target as HTMLInputElement).blur()" />
              <div v-if="subtyped" class="lists-subtypes" :title="`The subtypes an item of this kind can have. None: its Subtype field is hidden`">
                <ListInput v-if="!ro" :model-value="o.subtypes ?? []" placeholder="Add a subtype…" @update:model-value="v => setSubtypes(o, v)" />
                <span v-else class="muted">{{ o.subtypes?.join(', ') || 'no subtypes' }}</span>
              </div>
            </td>
            <td>
              <button v-if="users.get(o.id)?.length" class="link-btn small" @click="shownUsers = shownUsers === o.id ? null : o.id">{{ users.get(o.id)!.length }} {{ users.get(o.id)!.length === 1 ? 'entry' : 'entries' }}</button>
              <span v-else class="muted small">unused</span>
              <ul v-if="shownUsers === o.id" class="lists-users">
                <li v-for="e in users.get(o.id)!.slice(0, 40)" :key="e.id"><a :href="hrefEntry(e.id)">{{ e.name }}</a></li>
                <li v-if="users.get(o.id)!.length > 40" class="muted small">… and {{ users.get(o.id)!.length - 40 }} more</li>
              </ul>
            </td>
        </template>
          <template #actions="{ i }"><MoveButtons :up="i > 0" :down="i < options.length - 1" @move="by => move(i, by)" /></template>
          <template #add>
            <form class="lists-add" @submit.prevent="add">
              <input v-model="newLabel" placeholder="New option…" aria-label="New option" />
              <button type="submit" class="chip-btn" :disabled="!newLabel.trim()"><Ico n="plus" /> Add</button>
            </form>
          </template>
        </EditTable>
      </section>
    </div>
  </div>
</template>
