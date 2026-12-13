<script setup lang="ts">
// The World menu's dashboard: the whole world as rings, every map, what's coming up in the calendar,
// and the factions at a glance.
import InTopBar from '../components/ui/InTopBar.vue'
import TypeIcon from '../components/ui/TypeIcon.vue'
import { newEntry } from '../app/ui'
import { playerMode } from '../data/store'
import Dropdown from '../components/ui/Dropdown.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import { computed, ref } from 'vue'
import type { Entry, WorldDate } from '../model/types'
import { byType, db, formatDate, placePath } from '../data/store'
import { membersOf } from '../world/org'
import { hrefMap } from '../app/router'
import { dayNumber } from '../world/calendar'
import Sunburst from '../components/world/Sunburst.vue'
import DataImage from '../components/ui/DataImage.vue'
import EntryLink from '../components/entry/EntryLink.vue'
import EntryLinkList from '../components/entry/EntryLinkList.vue'
import TimelineView from './TimelineView.vue'
import { holidayGods } from '../world/deity'
import PartyAt from '../components/world/PartyAt.vue'

/** The World menu's dashboard has two tabs: the atlas itself and the timeline. */
defineProps<{ tab?: 'timeline' }>()

const places = computed(() => byType.value.get('place') ?? [])
const roots = computed(() => places.value.filter(p => !p.fields.parent).sort((a, b) => a.name.localeCompare(b.name)))
const rootId = ref<string | null>(null)
const root = computed(() => roots.value.find(r => r.id === rootId.value) ?? roots.value[0])

// ---- maps: every place with a map picture, outermost first ----
const maps = computed(() => places.value.filter(p => p.fields.map)
  .map(p => ({ p, path: placePath(p.id).slice(0, -1).map(x => x.name), pins: ((p.fields.pins) ?? []).length }))
  .sort((a, b) => a.path.length - b.path.length || a.p.name.localeCompare(b.p.name)))

// ---- coming up: holidays (every year) and dated events after today, within the next year ----
const cal = computed(() => db().meta.calendar)
const today = computed(() => db().meta.today)
const upcoming = computed(() => {
  const c = cal.value, t = today.value, tn = dayNumber(c, t)
  const out: { when: WorldDate; days: number; label: string; id?: string; kind: 'holiday' | 'event' }[] = []
  for (const h of c.holidays ?? []) {
    let when: WorldDate = { year: t.year, month: h.month, day: h.day }
    if (dayNumber(c, when) < tn) when = { ...when, year: t.year + 1 }
    // whose holy day it is, when a deity names it
    const gods = holidayGods(h.name).map(g => g.name)
    out.push({ when, days: dayNumber(c, when) - tn, label: gods.length ? `${h.name} (${gods.join(', ')})` : h.name, kind: 'holiday' })
  }
  for (const e of byType.value.get('event') ?? []) {
    const d = e.fields.date
    if (!d?.year) continue
    const n = dayNumber(c, { year: d.year, month: d.month ?? 1, day: d.day ?? 1 })
    if (n >= tn && n - tn <= 366) out.push({ when: d, days: n - tn, label: e.name, id: e.id, kind: 'event' })
  }
  return out.sort((a, b) => a.days - b.days).slice(0, 8)
})
const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)

// ---- factions: top-level organizations with members and seat ----
/** Whether any campaign's party has a place (the card shows then). */
const partyPlaces = computed(() => (byType.value.get('campaign') ?? []).some(c => c.fields.partyAt && c.fields.status !== 'Finished'))
const factions = computed(() => (byType.value.get('organization') ?? [])
  .filter(o => !o.fields.parent)
  .map(o => ({ o, members: membersOf(o).length }))
  .sort((a, b) => b.members - a.members || a.o.name.localeCompare(b.o.name)))
const seat = (o: Entry) => o.fields.seat
</script>

<template>
  <div class="atlas">
    <div v-stick>
    <header class="list-head">
      <InTopBar><h1><span class="icon"><AppIcon ui="atlas" /></span>Atlas</h1></InTopBar>
      <span class="muted atlas-count">{{ places.length }} places · {{ maps.length }} maps</span>
    </header>
    <nav class="tabs">
      <a href="#/atlas" :class="{ on: tab !== 'timeline' }"><AppIcon ui="atlas" /> Atlas</a>
      <a href="#/atlas/timeline" :class="{ on: tab === 'timeline' }"><AppIcon ui="timeline" /> Timeline</a>
      <a href="#/calendar"><AppIcon ui="calendar" /> Calendar</a>
      <!-- the count, at the tabs' end on a short screen (the heading row is gone there) -->
      <span class="muted small tabs-end">{{ places.length }} places · {{ maps.length }} maps</span>
    </nav>
    </div>

    <TimelineView v-if="tab === 'timeline'" embedded />
    <div v-else-if="!places.length" class="empty-state">
      <TypeIcon type="place" class="empty-icon" />
      <p class="empty-title">No places yet.</p>
      <p class="muted">The atlas shows your world as rings of regions and places, with their maps and what's coming up in the calendar.</p>
      <button v-if="!playerMode" type="button" class="primary" @click="newEntry('place')"><Ico n="plus" /> New place</button>
    </div>
    <div v-else class="atlas-grid">
      <div class="atlas-main">
        <section v-if="root" class="card atlas-world">
          <h3>
            <span>The world</span>
            <Dropdown compact v-if="roots.length > 1" :value="root.id" @change="rootId = ($event.target as HTMLSelectElement).value">
              <option v-for="r in roots" :key="r.id" :value="r.id">{{ r.name }}</option>
            </Dropdown>
          </h3>
          <Sunburst :id="root.id" :key="root.id" :max="640" :rings="3" />
        </section>

      </div>

      <aside class="atlas-side">
        <section class="card">
          <h3>Today</h3>
          <p class="atlas-today"><a href="#/calendar">{{ formatDate(today) }}</a></p>
          <ul v-if="upcoming.length" class="rel">
            <li v-for="u in upcoming" :key="u.kind + u.label + u.days">
              <span><AppIcon :ui="u.kind === 'holiday' ? 'holiday' : 'timeline'" /></span>
              <EntryLink v-if="u.id" :id="u.id" /><b v-else>{{ u.label }}</b>
              <span class="when">{{ inDays(u.days) }}</span>
            </li>
          </ul>
          <p v-else class="muted small">Nothing on the calendar in the next year.</p>
        </section>

        <section v-if="partyPlaces" class="card">
          <h3><Ico n="flag" /> The party</h3>
          <PartyAt />
        </section>
        <section class="card">
          <h3>Factions <span class="muted small">{{ factions.length }}</span></h3>
          <EntryLinkList :items="factions.map(f => ({ id: f.o.id, f }))">
            <template #default="{ item: { f } }">
              <span v-if="seat(f.o)" class="role">· <EntryLink :id="seat(f.o)!" /></span>
              <span class="when">{{ f.members }} {{ f.members === 1 ? 'member' : 'members' }}</span>
            </template>
          </EntryLinkList>
        </section>
      </aside>
      <!-- the maps below both columns, the whole width -->
      <section class="card atlas-maps">
        <h3>Maps <span class="muted small">{{ maps.length }}</span></h3>
        <div class="map-gallery">
          <a v-for="m in maps" :key="m.p.id" class="map-tile" :href="hrefMap(m.p.id)" :title="`Open the map of ${m.p.name}`">
            <DataImage v-if="m.p.fields.map" :path="m.p.fields.map" :alt="m.p.name" :preview="480" />
            <span v-else class="map-tile-none muted small">no picture</span>
            <span class="map-tile-text">
              <b>{{ m.p.name }}</b>
              <span class="muted small" :title="m.path.join(' › ')">{{ m.path.slice(1).join(' › ') || m.path.join(' › ') }}<template v-if="m.pins"> · {{ m.pins }} pins</template></span>
            </span>
          </a>
        </div>
      </section>
    </div>
  </div>
</template>
