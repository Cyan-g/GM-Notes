<script setup lang="ts">
// The People menu's front page: every organization as a card, grouped by the region its seat is in, with its leader,
// members and ranks at a glance; and the people tables beside it (All NPCs among them).
import InTopBar from '../components/ui/InTopBar.vue'
import { playerMode } from '../data/store'
import AppIcon from '../components/ui/AppIcon.vue'
import TypeIcon from '../components/ui/TypeIcon.vue'
import FilterBar from '../components/ui/FilterBar.vue'
import SegButtons from '../components/ui/SegButtons.vue'
import { computed, ref } from 'vue'
import { optionLabel, listOptions } from '../data/store'
import type { Entry, Id } from '../model/types'
import { byType, childrenOf, placePath } from '../data/store'
import { hrefDashboard, hrefEntry } from '../app/router'
import { newEntry } from '../app/ui'
import EntryLink from '../components/entry/EntryLink.vue'
import { leadersOf, leads, membersOf } from '../world/org'

const orgs = computed(() => byType.value.get('organization') ?? [])
const npcs = computed(() => byType.value.get('npc') ?? [])
const ORG_TYPES = computed(() => listOptions('organization.orgType').map(o => o.id))

// ---- filters ----
const typeFilter = ref<string>('')
const q = ref('')
const types = computed(() => ORG_TYPES.value.filter(t => orgs.value.some(o => o.fields.orgType === t)))
const shown = computed(() => orgs.value.filter(o =>
  (!typeFilter.value || (typeFilter.value === '—' ? !o.fields.orgType : o.fields.orgType === typeFilter.value))
  && (!q.value.trim() || [o.name, ...o.aliases].some(n => n.toLowerCase().includes(q.value.trim().toLowerCase())))))

// ---- per organization ----
const members = (o: Entry) => membersOf(o)
const ranks = (o: Entry) => (o.fields.ranks) ?? []
/** Who leads it (org.ts, as the entry's page and the list say): the holder of the top rank, else a member whose role leads. */
function leader(o: Entry): { id: Id; role?: string } | undefined {
  const id = leadersOf(o)[0]
  return id ? { id, role: members(o).find(r => r.a === id && leads(o, r.role))?.role } : undefined
}
const subOrgs = (o: Entry) => (childrenOf.value.get(o.id) ?? []).filter(c => c.type === 'organization')

// ---- grouped by the region of the seat (Ardenvale, Harrowmere, …) ----
const world = computed(() => (byType.value.get('place') ?? []).filter(p => !p.fields.parent)
  .sort((a, b) => (childrenOf.value.get(b.id)?.length ?? 0) - (childrenOf.value.get(a.id)?.length ?? 0))[0])
function regionOf(o: Entry): Entry | undefined {
  const seat = o.fields.seat
  if (!seat) return undefined
  const path = placePath(seat)
  const i = path.findIndex(p => p.id === world.value?.id)
  return i >= 0 ? path[i + 1] ?? path[i] : path[0]
}
const groups = computed(() => {
  const m = new Map<string, { region?: Entry; list: Entry[] }>()
  for (const o of shown.value.filter(o => !o.fields.parent || !shown.value.some(p => p.id === o.fields.parent))) {
    const r = regionOf(o)
    const k = r?.id ?? '~'
    if (!m.has(k)) m.set(k, { region: r, list: [] })
    m.get(k)!.list.push(o)
  }
  for (const g of m.values()) g.list.sort((a, b) => members(b).length - members(a).length || a.name.localeCompare(b.name))
  return [...m.values()].sort((a, b) => (a.region ? 0 : 1) - (b.region ? 0 : 1) || b.list.length - a.list.length)
})

// ---- people at a glance ----
const inOrg = computed(() => new Set(orgs.value.flatMap(o => members(o).map(r => r.a))))
const people = computed(() => [
  { label: 'All NPCs', type: 'npc' as const, href: hrefDashboard('people', 'All NPCs'), n: npcs.value.length },
  { label: 'Player characters', type: 'pc' as const, href: hrefDashboard('people', 'Player characters'), n: byType.value.get('pc')?.length ?? 0 },
  { label: 'Organizations as a table', type: 'organization' as const, href: hrefDashboard('people', 'Organizations'), n: orgs.value.length },
])
</script>

<template>
  <div class="orgs-page">
    <header v-stick class="list-head">
      <InTopBar><h1><span class="icon"><AppIcon ui="overview" /></span>People</h1></InTopBar>
      <span class="muted">{{ npcs.length }} NPCs · {{ orgs.length }} organizations · {{ inOrg.size }} NPCs belong to one</span>
      <span class="spacer" />
      <button @click="newEntry('npc')"><Ico n="plus" /> NPC</button>
      <button :class="playerMode ? 'chip-btn' : 'primary'" @click="newEntry('organization')"><Ico n="plus" /> Organization</button>
    </header>

    <div class="orgs-grid">
      <div class="orgs-main">
        <FilterBar v-model="q" class="orgs-filter" placeholder="Find an organization…" />

        <h2 class="people-orgs-head">Organizations <span class="muted small">{{ shown.length }}</span></h2>
        <div class="orgs-filter">
          <SegButtons v-model="typeFilter" wrap toggle empty="" label="Kind of organization" :options="[
            { value: '', label: 'All' },
            ...types.map(t => ({ value: t, label: optionLabel('organization.orgType', t) })),
            ...(orgs.some(o => !o.fields.orgType) ? [{ value: '—', label: 'No type', title: 'Organizations without a type' }] : []),
          ]" />
        </div>

        <section v-for="g in groups" :key="g.region?.id ?? '~'" class="org-group">
          <h2><EntryLink v-if="g.region" :id="g.region.id" /><span v-else>No seat</span> <span class="muted small">{{ g.list.length }}</span></h2>
          <div class="org-cards">
            <article v-for="o in g.list" :key="o.id" class="card org-card">
              <header>
                <a class="org-name" :href="hrefEntry(o.id)">{{ o.name }}</a>
                <span v-if="o.fields.orgType" class="badge">{{ optionLabel('organization.orgType', o.fields.orgType) }}</span>
              </header>
              <p v-if="o.fields.seat" class="org-line"><TypeIcon type="place" /> <EntryLink :id="o.fields.seat" /></p>
              <p v-if="leader(o)" class="org-line"><AppIcon ui="crown" /> <EntryLink :id="leader(o)!.id" /><span v-if="leader(o)!.role" class="muted small"> · {{ leader(o)!.role }}</span></p>
              <p class="org-line muted small">
                {{ members(o).length }} {{ members(o).length === 1 ? 'member' : 'members' }}
                <template v-if="ranks(o).length"> · {{ ranks(o).length }} ranks</template>
                <template v-if="subOrgs(o).length"> · {{ subOrgs(o).length }} branches</template>
              </p>
              <div v-if="ranks(o).length" class="org-ranks" title="Ranks, highest first">
                <span v-for="(k, i) in ranks(o)" :key="i" class="org-rank">{{ k.title }}</span>
              </div>
              <div v-if="subOrgs(o).length" class="org-subs">
                <EntryLink v-for="s in subOrgs(o)" :key="s.id" :id="s.id" icon />
              </div>
            </article>
          </div>
        </section>
        <p v-if="!groups.length" class="muted pad">No organization matches.</p>
      </div>

      <aside class="orgs-side">
        <section class="card">
          <h3><AppIcon ui="overview" /> People</h3>
          <ul class="rel compact">
            <li v-for="p in people" :key="p.label"><span><TypeIcon :type="p.type" /></span><a :href="p.href">{{ p.label }}</a></li>
          </ul>
        </section>
      </aside>
    </div>
  </div>
</template>
