<script setup lang="ts">
// The GM desk: the campaign at hand, the tools, favourites, the regions of the world
// with their factions, the gods, peoples (and a link to the subclasses), and a few links. Everything comes from the entries.
import { term } from '../rules/rules'
import TypeIcon from '../components/ui/TypeIcon.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import ScrollTable from '../components/ui/ScrollTable.vue'
import { classText, classesOf, totalLevel } from '../model/classes'
import { computed, ref } from 'vue'
import { optionLabel } from '../data/store'
import type { Entry, Id } from '../model/types'
import { byType, childrenOf, db, dmIds, entries, formatDate, get, placePath, playerMode, touch } from '../data/store'
import { hrefDashboard, hrefEntry, hrefList } from '../app/router'
import { DASHBOARDS } from '../entries/dashboards'
import { newEntry } from '../app/ui'
import { toggleFavourite } from '../data/edit'
import { describe } from '../entries/describe'
import { armorClass, maxHpOf } from '../character/sheet'
import { sheetOf } from '../character/sheetData'
import EntryLink from '../components/entry/EntryLink.vue'
import EntryLinkList from '../components/entry/EntryLinkList.vue'
import { createSession, currentCampaign, nextSessionNo, sessionsOf } from '../world/sessions'
import PartyAt from '../components/world/PartyAt.vue'
import BoardCard from '../components/board/BoardCard.vue'
import PlayerBoard from '../components/board/PlayerBoard.vue'

const byName = (a: Entry, b: Entry) => a.name.localeCompare(b.name)
const list = (t: Entry['type']) => byType.value.get(t) ?? []

// ---- campaigns: the one with the latest session first ----
const campaigns = computed(() => list('campaign').map(c => {
  const s = sessionsOf(c.id).reverse()
  return { c, sessions: s }
}).sort((a, b) => b.sessions.length - a.sessions.length || byName(a.c, b.c)))
// the campaign being played: the current one, else the most played, else (a player's world, where the GM's campaign
// has no sessions) the one the current character plays in, or the only one
const current = computed(() => {
  const l = campaigns.value
  const pc = get(db().meta.currentCharacter)
  const inIt = (x: (typeof l)[number]) => ((pc?.fields.campaigns as Id[] | undefined) ?? []).includes(x.c.id)
  return l.find(x => x.c.id === currentCampaign.value?.id) ?? (l[0]?.sessions.length ? l[0] : undefined) ?? l.find(inIt) ?? (l.length === 1 ? l[0] : undefined)
})
/** The GM's campaign in a player's world: sessions made in it are the player's own notes. */
const notesOnly = computed(() => !!current.value && dmIds.value.has(current.value.c.id))
const others = computed(() => campaigns.value.filter(x => x !== current.value))
const nextNumber = computed(() => (current.value ? nextSessionNo(current.value.c.id) : 1))
const newSession = () => current.value && createSession(current.value.c.id)
const notes = computed(() => list('note').sort(byName))

// ---- the desk: dashboards and tools ----
/** What the dashboard tiles hold (the Crafting tables aren't the Workbench). */
const DESK_HINT: Record<string, string> = { spells: 'Tables of every spell', crafting: 'Tables of recipes, ingredients and crafting kits', armory: 'Tables of weapons, armor and other items' }
const TOOLS = [
  { ui: 'spellbook' as const, label: 'Spellbook', href: '#/spellbook', hint: "The current character's spells and slots" },
  { ui: 'workbench' as const, label: 'Workbench', href: '#/crafting', hint: "Craft from the current character's recipes and ingredients" },
  { ui: 'combat' as const, label: 'Combat', href: '#/tracker', hint: 'Initiative, HP and conditions in a fight' },
  { ui: 'atlas' as const, label: 'Atlas', href: '#/atlas' },
  { ui: 'timeline' as const, label: 'Timeline', href: '#/atlas/timeline' },
  { ui: 'calendar' as const, label: 'Calendar', href: '#/calendar' },
]

// Player mode: the player's tools and the world, without the GM's (the fight, the armory, the lore cards).
const PLAYER_TOOLS = ['#/spellbook', '#/crafting', '#/atlas', '#/atlas/timeline', '#/calendar']
const tools = computed(() => (playerMode.value ? TOOLS.filter(t => PLAYER_TOOLS.includes(t.href)) : TOOLS))
// a player's Home: the people they know (the world's spell and crafting tables are the GM's; their own Spellbook and
// Workbench are in their tools)
const desks = computed(() => DASHBOARDS.filter(x => x.id !== 'recent' && (!playerMode.value || x.id === 'people')))
const characters = computed(() => list('pc').sort(byName).map(p => {
  const s = sheetOf(p)
  // AC and HP once the sheet is filled in (a max HP, something worn or a typed AC); the level only when it adds something.
  const filled = !!s && (s.maxHp != null || s.acOverride != null || s.inventory.some(l => l.equipped))
  const cls = classText(p, id => db().entries[id]?.name)
  return {
    p, cls: cls && classesOf(p).length > 1 ? `${cls} · Lv ${totalLevel(p)}` : cls || `Lv ${totalLevel(p)}`,
    hp: s?.maxHp != null ? `${s.hp ?? maxHpOf(p, s)} / ${maxHpOf(p, s)} HP` : '', ac: filled ? `AC ${armorClass(p, s!).ac}` : '',
  }
}))

// ---- favourites ----
const favourites = computed(() => (db().meta.favourites ?? []).map(id => get(id)).filter((e): e is Entry => !!e))
// ---- recently edited (sessions and notes included, so the last thing worked on is one click away); in a player's
// world only their own, and what last came from the GM apart ----
const newest = (l: Entry[], n: number) => [...l].sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? '')).slice(0, n)
/** Entries that came in a batch (a new world's starter rules, an import: 20 or more made in the same minute) and were
 * never changed since: not "recently edited" by anyone. */
const batchMinutes = computed(() => {
  const n = new Map<string, number>()
  for (const e of entries.value) { const k = (e.created ?? '').slice(0, 16); n.set(k, (n.get(k) ?? 0) + 1) }
  return new Set([...n].filter(([, c]) => c >= 20).map(([k]) => k))
})
const untouched = (e: Entry) => e.updated === e.created && batchMinutes.value.has((e.created ?? '').slice(0, 16))
const recent = computed(() => newest(entries.value.filter(e => !dmIds.value.has(e.id) && !untouched(e)), 8))
// ---- first steps: for a new world, what to do first; each ticks itself off; put away for good with × ----
const steps = computed(() => [
  { done: campaigns.value.length > 0, label: 'Start a campaign', hint: 'it holds the sessions, the party and its encounters', act: () => newEntry('campaign') },
  { done: list('pc').length > 0, label: 'Add the party’s characters', hint: 'the creator walks you through one', act: () => newEntry('pc') },
  { done: list('npc').length + list('place').length > 0, label: 'Write a first NPC or place', hint: 'type [[ in any text to link to it', act: () => newEntry('npc') },
  { done: !!db().meta.rulesSeen || !!db().meta.rules?.presets?.length, label: 'Look at the rules', hint: 'optional rules and the words your table uses', href: '#/rules' },
])
const showSteps = computed(() => !playerMode.value && !db().meta.firstStepsDone && !steps.value.every(s => s.done))
function stepsDone() { db().meta.firstStepsDone = true; touch() }
const fromDm = computed(() => (dmIds.value.size ? newest(entries.value.filter(e => dmIds.value.has(e.id)), 5) : []))
const dmTitle = computed(() => db().follow?.title ?? 'your GM')
const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  return !iso || isNaN(m) ? '' : m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}

// ---- regions: the parts of the world, with their subregions, the factions seated there and the mapped places ----
const world = computed(() => list('place').filter(p => !p.fields.parent).sort((a, b) => (childrenOf.value.get(b.id)?.length ?? 0) - (childrenOf.value.get(a.id)?.length ?? 0))[0])
const within = (id: Id | undefined, region: Id) => !!id && placePath(id).some(p => p.id === region)
const regions = computed(() => (world.value ? (childrenOf.value.get(world.value.id) ?? []).filter(c => c.type === 'place') : []).map(r => ({
  r,
  subs: (childrenOf.value.get(r.id) ?? []).filter(c => c.type === 'place').sort(byName),
  orgs: list('organization').filter(o => !o.fields.parent && (within(o.fields.seat, r.id) || ((o.fields.presence as string[] | undefined) ?? []).some(p => within(p, r.id)))).sort(byName),
  maps: list('place').filter(p => p.id !== r.id && p.fields.map && within(p.id, r.id)).sort(byName),
})).sort((a, b) => b.subs.length + b.orgs.length - (a.subs.length + a.orgs.length) || byName(a.r, b.r)))
const homeless = computed(() => list('organization').filter(o => !o.fields.parent && !regions.value.some(r => r.orgs.includes(o))).sort(byName))

// ---- gods, peoples, subclasses ----
const greater = computed(() => list('deity').filter(d => d.fields.rank === 'Greater deity').sort(byName))
const lesser = computed(() => list('deity').filter(d => d.fields.rank === 'Lesser deity').sort(byName))
const pantheon = computed(() => list('deity').find(d => !d.fields.rank && d.body.length > 500))
/** The first alias as a title: "the scarlet king" → "The Scarlet King". */
const SMALL = ['of', 'the', 'and', 'a', 'an', 'in']
const epithet = (e: Entry) => (e.aliases[0] ?? '').split(' ').map((w, i) => (i > 0 && SMALL.includes(w.toLowerCase()) ? w.toLowerCase() : w[0]?.toUpperCase() + w.slice(1))).join(' ')
const races = computed(() => list('race').sort(byName))
const subclasses = computed(() => list('subclass').sort(byName))
/** Tool items for the tools recipes are crafted with. */
const kits = computed(() => {
  const used = new Set(list('item').filter(i => i.fields.recipe?.length).map(i => i.fields.craftingType))
  return list('item').filter(i => i.fields.kind === 'Tool' && used.has(i.id)).sort(byName)
})

// ---- links: web pages you keep at hand (a watch-together room, a soundboard …) ----
const links = computed(() => db().meta.links ?? [])
const adding = ref(false)
const newLabel = ref(''), newUrl = ref('')
function addLink() {
  const url = newUrl.value.trim()
  if (!url) return
  const m = db().meta
  m.links = [...(m.links ?? []), { label: newLabel.value.trim() || url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: /^[a-z]+:/i.test(url) ? url : 'https://' + url }]
  touch()
  newLabel.value = ''; newUrl.value = ''; adding.value = false
}
function removeLink(i: number) { const m = db().meta; m.links = (m.links ?? []).filter((_, j) => j !== i); touch() }
const sessionDate = (s: Entry) => { const d = s.fields.date; return d?.year ? formatDate(d) : '' }
</script>

<template>
  <div class="home">
    <header>
      <h1>{{ db().meta.title }}</h1>
      <p class="muted">Today in the world: <a href="#/calendar"><b>{{ formatDate(db().meta.today) }}</b></a> · {{ entries.length }} entries</p>
    </header>

    <BoardCard v-if="!playerMode" />
    <PlayerBoard v-else />

    <section v-if="showSteps" class="card first-steps">
      <h3>First steps <span class="muted small card-hint">for a new world; each ticks itself off</span>
        <button type="button" class="x" title="Put away (it doesn't come back)" @click="stepsDone"><Ico n="close" /></button></h3>
      <ol>
        <li v-for="s in steps" :key="s.label" :class="{ done: s.done }">
          <Ico :n="s.done ? 'done' : 'caretRight'" />
          <a v-if="s.href" :href="s.href">{{ s.label }}</a><button v-else type="button" class="link-btn" @click="s.act!()">{{ s.label }}</button>
          <span class="muted small">{{ s.hint }}</span>
        </li>
      </ol>
    </section>

    <!-- the desk -->
    <div class="home-desk" :class="{ four: playerMode }">
      <section v-if="playerMode" class="card home-campaign">
        <h3><TypeIcon type="pc" /> Character</h3>
        <!-- the player's character as a tile: its name, class and level, HP and AC, and its sheet's tabs -->
        <div v-for="c in characters" :key="c.p.id" class="pc-tile">
          <a class="pc-tile-name" :href="hrefEntry(c.p.id)">{{ c.p.name }}</a>
          <span class="muted small">{{ c.cls }}</span>
          <div v-if="c.hp || c.ac" class="pc-tile-stats"><span v-if="c.hp"><b>{{ c.hp.replace(' HP', '') }}</b> HP</span><span v-if="c.ac"><b>{{ c.ac.replace('AC ', '') }}</b> AC</span></div>
          <nav class="pc-tile-tabs small"><a :href="hrefEntry(c.p.id)">Sheet</a><a :href="hrefEntry(c.p.id) + '/inventory'">Inventory</a><a :href="hrefEntry(c.p.id) + '/spellbook'">Spellbook</a></nav>
        </div>
        <template v-if="!characters.length">
          <p class="muted small">Your character's sheet: HP, spells, gear, everything at the table. The creator walks you through it.</p>
          <button class="primary" @click="newEntry('pc')"><Ico n="plus" /> Make your character</button>
        </template>
        <button v-else class="chip-btn" @click="newEntry('pc')"><Ico n="plus" /> Another character</button>
      </section>
      <section class="card home-campaign">
        <h3><TypeIcon type="campaign" /> Campaign</h3>
        <template v-if="current">
          <p class="home-current"><EntryLink :id="current.c.id" /> <span v-if="current.sessions.length" class="muted small">{{ current.sessions.length }} session{{ current.sessions.length === 1 ? '' : 's' }}</span></p>
          <PartyAt :campaign="current.c" />
          <EntryLinkList :items="current.sessions.slice(0, 3)" :icon="false"><template #default="{ item: s }"><span class="when">{{ sessionDate(s) }}</span></template></EntryLinkList>
          <button class="chip-btn" :title="notesOnly ? 'Your own notes for a session: they stay in your world' : undefined" @click="newSession"><Ico n="plus" /> {{ notesOnly ? 'My session notes' : `Session ${nextNumber}` }}</button>
        </template>
        <h4 v-if="others.length">Others</h4>
        <EntryLinkList compact :icon="false" :items="others.map(o => ({ ...o, id: o.c.id }))">
          <template #default="{ item: { c, sessions } }">
            <span class="when">{{ optionLabel('campaign.status', c.fields.status) || (sessions.length ? sessions.length + (sessions.length === 1 ? ' session' : ' sessions') : '') }}</span>
          </template>
        </EntryLinkList>
        <template v-if="!current && !others.length">
          <p class="muted small">A campaign holds its sessions, the party and its encounters; Home follows the one being played.</p>
          <button class="chip-btn" @click="newEntry('campaign')"><Ico n="plus" /> Campaign</button>
        </template>
        <template v-if="notes.length">
          <h4>Notes</h4>
          <EntryLinkList compact :items="notes" />
        </template>
      </section>

      <section class="card home-tools">
        <h3><AppIcon ui="desk" /> Desk <span class="muted small card-hint">your tools for the table</span></h3>
        <div class="tool-grid">
          <a v-for="d in desks" :key="d.id" class="tool" :href="hrefDashboard(d.id)" :title="DESK_HINT[d.id]"><span><AppIcon :ui="d.uiIcon" :type="d.typeIcon" :text="d.icon" /></span>{{ d.title }}</a>
          <a v-for="t in tools" :key="t.href" class="tool" :href="t.href" :title="'hint' in t ? t.hint : undefined"><span><AppIcon :ui="t.ui" /></span>{{ t.label }}</a>
        </div>
        <template v-if="kits.length">
          <h4>Crafting kits</h4>
          <p class="home-inline"><template v-for="(k, i) in kits" :key="k.id"><EntryLink :id="k.id" /><span v-if="i < kits.length - 1" class="muted"> · </span></template></p>
        </template>
      </section>

      <section class="card favourites">
        <h3><AppIcon ui="star" /> Favourites</h3>
        <EntryLinkList v-if="favourites.length" :items="favourites">
          <template #default="{ item: e }">
            <span class="role">{{ describe(e, { parent: false }) }}</span>
            <button class="link-btn unfav" title="Remove from favourites" @click="toggleFavourite(e.id)"><Ico n="close" /></button>
          </template>
        </EntryLinkList>
        <p v-else class="muted small">Star an entry with <AppIcon ui="star" /> next to its Edit button (or press F on its page) to keep it here.</p>
        <h4><AppIcon ui="history" /> Recently edited <a class="muted small" :href="hrefDashboard('recent')">more →</a></h4>
        <EntryLinkList compact :items="recent"><template #default="{ item: e }"><span class="when">{{ ago(e.updated) }}</span></template></EntryLinkList>
        <p v-if="!recent.length" class="muted small">Nothing of yours yet.</p>
        <template v-if="fromDm.length">
          <h4><AppIcon ui="history" /> New from {{ dmTitle }}</h4>
          <EntryLinkList compact :items="fromDm"><template #default="{ item: e }"><span class="when">{{ ago(e.updated) }}</span></template></EntryLinkList>
        </template>
      </section>
    </div>

    <!-- the world -->
    <section v-if="world" class="card home-regions">
      <h3><AppIcon ui="world" /> Regions of <EntryLink :id="world.id" /> <a class="muted small" href="#/atlas">Atlas →</a></h3>
      <ScrollTable framed>
        <table class="grid">
          <thead><tr><th>Region</th><th>Subregions</th><th>Organizations</th><th>Mapped places</th></tr></thead>
          <tbody>
            <tr v-for="x in regions" :key="x.r.id">
              <td class="home-region"><EntryLink :id="x.r.id" /></td>
              <td><span v-for="s in x.subs" :key="s.id" class="home-tag"><EntryLink :id="s.id" /></span></td>
              <td><span v-for="o in x.orgs" :key="o.id" class="home-tag"><EntryLink :id="o.id" /><span v-if="o.fields.orgType" class="muted small"> {{ optionLabel('organization.orgType', o.fields.orgType) }}</span></span></td>
              <td><span v-for="m in x.maps" :key="m.id" class="home-tag"><a :href="`#/map/${encodeURIComponent(m.id)}`" title="Open the map"><AppIcon ui="map" /></a> <EntryLink :id="m.id" /></span></td>
            </tr>
            <tr v-if="homeless.length">
              <td class="muted">Elsewhere</td><td />
              <td><span v-for="o in homeless" :key="o.id" class="home-tag"><EntryLink :id="o.id" /></span></td><td />
            </tr>
          </tbody>
        </table>
      </ScrollTable>
    </section>

    <!-- lore at hand -->
    <div class="home-lore">
      <section v-if="!playerMode" class="card">
        <h3><TypeIcon type="deity" /> Major deities <a v-if="pantheon" class="muted small" :href="`#/e/${pantheon.id}`">{{ pantheon.name }} →</a></h3>
        <EntryLinkList compact :icon="false" :items="greater"><template #default="{ item: d }"><span class="role">{{ epithet(d) }}</span></template></EntryLinkList>
        <template v-if="!greater.length && !lesser.length">
          <p class="muted small">The world's gods: for clerics and paladins, temples and oaths. A greater deity shows here.</p>
          <button class="chip-btn" @click="newEntry('deity')"><Ico n="plus" /> Deity</button>
        </template>
        <p v-if="lesser.length" class="muted small">Lesser: <template v-for="(d, i) in lesser" :key="d.id"><EntryLink :id="d.id" />{{ i < lesser.length - 1 ? ', ' : '' }}</template></p>
      </section>

      <section v-if="!playerMode" class="card">
        <h3><TypeIcon type="race" /> {{ term('species', undefined, 'Plural') }} <a class="muted small" :href="hrefList('race')">all →</a></h3>
        <p class="home-inline"><span v-for="r in races" :key="r.id" class="home-tag"><EntryLink :id="r.id" /></span></p>
        <!-- the subclasses are a list of their own (dozens of them): one link, not a column down the page -->
        <p v-if="subclasses.length" class="small"><a :href="hrefList('subclass')">{{ subclasses.length }} subclasses →</a></p>
      </section>

      <section class="card home-links">
        <h3><AppIcon ui="link" /> Links <button class="link-btn" :title="adding ? 'Cancel' : 'Add a link'" @click="adding = !adding"><Ico :n="adding ? 'close' : 'plus'" /></button></h3>
        <ul v-if="links.length" class="rel compact">
          <li v-for="(l, i) in links" :key="l.url + i">
            <a :href="l.url" target="_blank" rel="noopener">{{ l.label }}</a>
            <button class="link-btn unfav" title="Remove this link" @click="removeLink(i)"><Ico n="close" /></button>
          </li>
        </ul>
        <p v-else-if="!adding" class="muted small">Web pages you keep at hand, like a watch-together room. Entries go in <AppIcon ui="star" /> Favourites.</p>
        <form v-if="adding" class="home-link-form" @submit.prevent="addLink">
          <input v-model="newLabel" placeholder="Name (optional)" />
          <input v-model="newUrl" placeholder="https://…" required />
          <button class="primary" type="submit">Add</button>
        </form>
      </section>
    </div>
  </div>
</template>
