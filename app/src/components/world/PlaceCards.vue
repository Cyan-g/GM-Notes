<script setup lang="ts">
// A place's people and trade, on its page: who lives here (what they do, how they stand with the party; the dead
// folded away), how many live in the places inside it, and for a shop or tavern its keeper, prices and what it buys
// (with a warning while it buys without a markup of 1 or more, so it buys nothing).
import { computed } from 'vue'
import type { Entry, Id } from '../../model/types'
import { byType, get, relatedIds } from '../../data/store'
import { statusText } from '../../world/npc'
import EntryLink from '../entry/EntryLink.vue'
import EntryLinkList from '../entry/EntryLinkList.vue'
import AttitudeBadge from '../ui/AttitudeBadge.vue'
import AppIcon from '../ui/AppIcon.vue'
import { hrefEntry } from '../../app/router'
import { playerMode } from '../../data/store'
import { shopBuys, validMarkup } from '../../items/shopPrices'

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
const shop = computed(() => ['Shop', 'Tavern'].includes(String(props.e.fields.placeType ?? '')))
const markup = computed(() => props.e.fields.markup as number | undefined)
const buys = computed(() => shopBuys(props.e))
</script>

<template>
  <div v-if="shop && (e.fields.shopkeeper || markup != null || buys.length)" class="card">
    <h3>{{ e.fields.placeType }}</h3>
    <dl>
      <template v-if="e.fields.shopkeeper"><dt>Keeper</dt><dd><EntryLink :id="String(e.fields.shopkeeper)" icon /></dd></template>
      <template v-if="markup != null"><dt>Prices</dt><dd>{{ markup === 1 ? 'the list price' : `×${markup} the list price` }}</dd></template>
      <template v-if="buys.length"><dt>Buys</dt><dd>{{ buys.join(', ') }} <span v-if="validMarkup(e)" class="muted">at {{ validMarkup(e) === 1 ? 'the list price' : `the list price ÷ ${validMarkup(e)}` }}</span></dd></template>
    </dl>
    <p v-if="buys.length && !validMarkup(e)" class="warn-note small"><AppIcon ui="warning" /> It buys nothing until its price markup is 1 or more, so it never pays more than it charges.<a v-if="!playerMode" :href="hrefEntry(e.id, true)"> Set it</a></p>
  </div>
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
