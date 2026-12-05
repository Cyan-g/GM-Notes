<script setup lang="ts">
// A place's people, on its page: who lives here (what they do, how they stand with the party; the dead folded away)
// and how many live in the places inside it. Its shop, if it has one, is its own section (items/ShopSection.vue).
import { computed } from 'vue'
import type { Entry, Id } from '../../model/types'
import { byType, get, relatedIds } from '../../data/store'
import { statusText } from '../../world/npc'
import EntryLinkList from '../entry/EntryLinkList.vue'
import AttitudeBadge from '../ui/AttitudeBadge.vue'

const props = defineProps<{ e: Entry }>()
const residentsOf = (id: Id) => relatedIds(id, 'lives-in', 'in', { current: true }).map(get).filter((x): x is Entry => !!x)
const gone = (x: Entry) => /^(dead|missing)$/i.test(String(x.fields.status ?? '').trim())
const residents = computed(() => residentsOf(props.e.id).sort((a, b) => a.name.localeCompare(b.name)))
const living = computed(() => residents.value.filter(x => !gone(x)))
const away = computed(() => residents.value.filter(gone))
/** Everyone living in the places inside this one (all the way down). */
const inside = computed(() => {
  const places = byType.value.get('place') ?? []
  const kids = new Map<Id, Id[]>()
  for (const p of places) { const par = p.fields.parent as Id | undefined; if (par) kids.set(par, [...(kids.get(par) ?? []), p.id]) }
  let n = 0
  const seen = new Set<Id>()
  const walk = (id: Id) => { for (const k of kids.get(id) ?? []) if (!seen.has(k)) { seen.add(k); n += residentsOf(k).length; walk(k) } }
  walk(props.e.id)
  return n
})
const note = (x: Entry) => [x.fields.occupation, statusText(x)].filter(Boolean).join(' · ')
</script>

<template>
  <div v-if="residents.length || inside" class="card residents-card">
    <h3>Residents <span class="muted small">{{ living.length }}<template v-if="inside"> · {{ inside }} more in the places inside</template></span></h3>
    <EntryLinkList scroll :items="living">
      <template #default="{ item: x }">
        <span v-if="note(x)" class="role">{{ note(x) }}</span>
        <AttitudeBadge :e="x" class="small" />
      </template>
    </EntryLinkList>
    <details v-if="away.length">
      <summary class="muted small">Dead or missing ({{ away.length }})</summary>
      <EntryLinkList class="ended-list" :items="away"><template #default="{ item: x }"><span class="role">{{ statusText(x) }}</span></template></EntryLinkList>
    </details>
  </div>
</template>
