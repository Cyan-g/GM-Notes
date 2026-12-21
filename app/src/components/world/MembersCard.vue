<script setup lang="ts">
// Members of an organization as of a chosen year: who was in, who had left, who came later.
import SuggestInput from '../ui/SuggestInput.vue'
import { computed, ref } from 'vue'
import type { Entry, Relation } from '../../model/types'
import { db, formatDate, get, playerMode, relationsWith, state } from '../../data/store'
import { addRelation, relationChanged } from '../../data/edit'
import { ranksOf } from '../../world/org'
import EntryLinkList from '../entry/EntryLinkList.vue'
import EntryPicker from '../edit/EntryPicker.vue'
import { inputNumberOr } from '../../app/dom'

const props = defineProps<{ org: Entry }>()
const year = ref<number>(db().meta.today.year)

const members = computed(() => relationsWith(props.org.id, 'member', 'in'))
const split = computed(() => {
  const y = year.value
  const now: Relation[] = [], before: Relation[] = [], later: Relation[] = []
  for (const r of members.value) {
    if (r.from && r.from.year > y) later.push(r)
    else if (r.to && r.to.year < y) before.push(r)
    else now.push(r)
  }
  // by rank (highest first, as the ranks are listed), then by name
  const order = ranksOf(props.org).map(k => k.title.toLowerCase())
  const at = (r: Relation) => { const i = order.indexOf((r.role ?? '').toLowerCase()); return i < 0 ? order.length : i }
  const byName = (a: Relation, b: Relation) => at(a) - at(b) || (get(a.a)?.name ?? '').localeCompare(get(b.a)?.name ?? '')
  return { now: now.sort(byName), before: before.sort(byName), later: later.sort(byName) }
})
// ---- adding a member with a rank ----
const canEdit = computed(() => !state.readOnly && !playerMode.value)
const newRank = ref('')
function addMember(id: string) {
  const r = addRelation(id, props.org.id, 'member')
  if (newRank.value.trim()) { r.role = newRank.value.trim(); relationChanged(r) }
}
/** Member relations as list rows: the member's link, keyed by the relation. */
const rows = (l: Relation[]) => l.map(r => ({ id: r.a, key: r.id, r }))
const range = (r: Relation) => (r.from || r.to) ? `${r.from ? formatDate(r.from) : '?'} – ${r.to ? formatDate(r.to) : 'now'}` : ''
/** The add-a-member fields are open. */
const adding = ref(false)
</script>

<template>
  <div class="card members-card">
    <h3>Members <span class="muted small">as of</span>
      <input type="number" class="short" :value="year" @change="year = inputNumberOr($event, db().meta.today.year, { whole: true })" />
    </h3>
    <EntryLinkList :items="rows(split.now)"><template #default="{ item: { r } }"><span v-if="r.role" class="role">{{ r.role }}</span><span class="when">{{ range(r) }}</span></template></EntryLinkList>
    <p v-if="!split.now.length" class="muted small">Nobody known in {{ year }}.</p>
    <!-- adding a member: a button while reading; the fields once it's pressed -->
    <button v-if="canEdit && !adding" type="button" class="chip-btn" @click="adding = true"><Ico n="plus" /> Member</button>
    <div v-if="canEdit && adding" class="members-add">
      <EntryPicker add focus :types="['npc', 'pc', 'creature', 'deity', 'organization']" :exclude="[org.id, ...members.map(r => r.a)]" placeholder="＋ member…" @pick="addMember" />
      <span class="muted small">as</span>
      <SuggestInput v-model="newRank" class="short" :options="ranksOf(org).map(k => k.title)" :placeholder="ranksOf(org).length ? 'rank' : 'role'" title="Their rank or role (optional)" />
    </div>
    <details v-if="split.before.length">
      <summary class="muted small">Earlier members ({{ split.before.length }})</summary>
      <EntryLinkList class="ended-list" :items="rows(split.before)"><template #default="{ item: { r } }"><span v-if="r.role" class="role">{{ r.role }}</span><span class="when">{{ range(r) }}</span></template></EntryLinkList>
    </details>
    <details v-if="split.later.length">
      <summary class="muted small">Joined later ({{ split.later.length }})</summary>
      <EntryLinkList class="ended-list" :items="rows(split.later)"><template #default="{ item: { r } }"><span v-if="r.role" class="role">{{ r.role }}</span><span class="when">{{ range(r) }}</span></template></EntryLinkList>
    </details>
  </div>
</template>
