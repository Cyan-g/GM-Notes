<script setup lang="ts">
// An encounter is something you prepare and then run, so it has one page that is both view and editor:
// where and when, who fights on the party's side, the creatures (with how hard they are for the party), and notes
// (tactics, terrain, treasure). No picture or relations.
import { ask } from '../app/ask'
import InTopBar from '../components/ui/InTopBar.vue'
import TypeIcon from '../components/ui/TypeIcon.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import { computed, ref } from 'vue'
import { TYPES } from '../model/schema'
import { get } from '../data/store'
import { changed, deleteEntry, isFavourite, toggleFavourite } from '../data/edit'
import HistoryDialog from '../components/dialogs/HistoryDialog.vue'
import { go, hrefEntry, hrefList } from '../app/router'
import { noteUndo } from '../app/undoNote'
import { difficulty, encounterParty, encounterPreset, lineInfo } from '../combat/encounter'
import { levelOf } from '../character/sheet'
import { loadEncounter, partyOf } from '../combat/tracker'
import FieldInput from '../components/edit/FieldInput.vue'

const props = defineProps<{ id: string }>()
const showHistory = ref(false)
const e = computed(() => get(props.id))
const field = (key: string) => TYPES.encounter.fields.find(f => f.key === key)!

const campaign = computed(() => e.value?.fields.campaign)
const party = computed(() => (e.value?.fields.party) ?? [])
const campaignParty = computed(() => (campaign.value ? partyOf(campaign.value) : []))
function useCampaignParty() {
  const x = e.value!
  x.fields.party = campaignParty.value.map(p => p.id)
  changed(x)
}

// ---- totals ----
const lines = computed(() => (e.value?.fields.creatures) ?? [])
const count = computed(() => lines.value.reduce((s, l) => s + l.count, 0))
/** How hard it is for the party: its own, else the campaign's (2024 XP budgets). */
const partyPcs = computed(() => encounterParty(e.value))
/** The preset it's fought under (encounterPreset: its tag, else its party's, else the default). */
const encRules = computed(() => encounterPreset(e.value, partyPcs.value))
const xp = computed(() => lines.value.reduce((s, l) => s + (lineInfo(l, encRules.value).xp ?? 0) * l.count, 0))
const unknownXp = computed(() => lines.value.some(l => lineInfo(l, encRules.value).xp == null))
const hard = computed(() => difficulty(xp.value, partyPcs.value.map(p => levelOf(p))))

function setName(v: string) { if (v.trim()) { e.value!.name = v.trim(); changed(e.value!) } }
function run() { loadEncounter(props.id); go('#/tracker') }
async function remove() {
  if (!(await ask({ title: `Delete “${e.value!.name}”?`, text: "Undo brings it back right after; later, the Data page's Deleted entries do.", yes: 'Delete encounter', no: 'Keep it', danger: true }))) return
  const name = e.value!.name, id = props.id
  const undo = deleteEntry(id)
  go(hrefList('encounter'))
  noteUndo(`Deleted “${name}”.`, () => { undo(); go(hrefEntry(id)) })
}
</script>

<template>
  <article v-if="e" class="entry encounter-page">
    <InTopBar bar-only><h1><span class="icon"><TypeIcon type="encounter" /></span>{{ e.name }}</h1></InTopBar>
    <header class="enc-head">
      <span class="icon"><TypeIcon type="encounter" /></span>
      <input class="name-input" :value="e.name" aria-label="Name" @change="setName(($event.target as HTMLInputElement).value)" />
      <span class="muted small">changes save automatically</span>
      <!-- Delete small and apart: Run is what this page is for -->
      <button type="button" class="link-btn small edit-delete" @click="remove">Delete…</button>
      <span class="spacer" />
      <InTopBar tools><span class="enc-tools">
      <button class="fav-btn" :class="{ on: isFavourite(e.id) }" :title="isFavourite(e.id) ? 'Remove from favourites' : 'Add to favourites'" :aria-pressed="isFavourite(e.id)" @click="toggleFavourite(e.id)"><AppIcon ui="star" :class="{ off: !(isFavourite(e.id)) }" /></button>
      <button class="export-btn" title="Earlier versions of this encounter" @click="showHistory = true"><AppIcon ui="history" /><span class="bar-label"> History</span></button>
      <button class="primary" :disabled="!lines.length && !party.length" title="Load it into Combat, with this party" @click="run"><Ico n="play" /> Run</button>
      </span></InTopBar>
      <HistoryDialog v-if="showHistory" :entry="e" @close="showHistory = false" />
    </header>

    <div class="enc-grid">
      <section class="card enc-setup">
        <h3>Setting</h3>
        <label class="sheet-field"><span>Campaign</span><FieldInput :def="field('campaign')" :entry="e" /></label>
        <label class="sheet-field"><span>Session</span><FieldInput :def="field('session')" :entry="e" /></label>
        <label class="sheet-field"><span>Where</span><FieldInput :def="field('location')" :entry="e" /></label>

        <h3 class="enc-party-title">
          <span><AppIcon ui="shield" /> Party</span>
          <button v-if="campaignParty.length" type="button" class="chip-btn" :title="`Set the party to the ${campaignParty.length} player characters of the campaign`" @click="useCampaignParty">Replace with the campaign's party</button>
        </h3>
        <FieldInput :def="field('party')" :entry="e" />
        <p class="muted small">{{ party.length ? 'They join the fight when you run it.' : 'Empty: running it keeps whoever is already in the tracker.' }}</p>
      </section>

      <section class="card enc-creatures">
        <h3>
          <span><AppIcon ui="skull" /> Creatures</span>
          <span class="muted small">{{ count }} creature{{ count === 1 ? '' : 's' }} · {{ xp.toLocaleString() }} XP<template v-if="unknownXp"> · some without stats</template></span>
        </h3>
        <p v-if="hard && xp" class="small enc-difficulty" :class="hard.label.toLowerCase().replace(' ', '-')"
           :title="`XP budgets for ${partyPcs.map(p => `${p.name} (${levelOf(p)})`).join(', ')}: Low ${hard.low}, Moderate ${hard.moderate}, High ${hard.high} (2024)`">
          <b>{{ hard.label }}</b> for {{ partyPcs.length }} character{{ partyPcs.length === 1 ? '' : 's' }} (levels {{ partyPcs.map(p => levelOf(p)).join(', ') }}) · budgets {{ hard.low }} / {{ hard.moderate }} / {{ hard.high }}</p>
        <FieldInput :def="field('creatures')" :entry="e" />
      </section>
      <section class="card enc-music">
        <h3>Music <span class="muted small">also beside the fight in Combat</span></h3>
        <FieldInput :def="field('music')" :entry="e" />
      </section>
      <section class="card enc-notes">
        <h3>Notes <span class="muted small">tactics, terrain, read-aloud text, treasure</span></h3>
        <FieldInput :def="field('notes')" :entry="e" />
      </section>
    </div>
  </article>
  <p v-else class="muted pad">This encounter doesn't exist.</p>
</template>
