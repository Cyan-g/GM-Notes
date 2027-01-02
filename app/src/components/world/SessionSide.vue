<script setup lang="ts">
// A session's side column: its facts (in-world date, when it was played, who was there, the sessions before and
// after), its log, its encounters, its music, and everyone and everything its text links to, grouped by type in order of first mention.
import { computed } from 'vue'
import type { Entry, EntryType } from '../../model/types'
import { TYPES } from '../../model/schema'
import { byType, formatDate, get, hiddenFromPlayers, playerMode, state, touch } from '../../data/store'
import { dayNumber, weekday } from '../../world/calendar'
import { newEntry } from '../../app/ui'
import EntryLink from '../entry/EntryLink.vue'
import SessionLog from './SessionLog.vue'
import MusicLinks from '../entry/MusicLinks.vue'
import { sessionsOf } from '../../world/sessions'
import { stripSecrets, textWithLog } from '../../model/text'
import { isShared } from '../../sync/sync'
import { useReadOnly } from '../../composables/useReadOnly'

/** `inBook`: on a journal's page (the book turns the pages: no links to the sessions before and after). `writing`: its text is being written beside
 *  this: the log, for play, is put away. */
const props = defineProps<{ e: Entry; inBook?: boolean; writing?: boolean }>()

/** Nothing may be changed here (in TaleSpire's panel too, which doesn't save a session). */
const ro = useReadOnly()

// ---- facts ----
const date = computed(() => {
  const d = props.e.fields.date
  if (!d?.day || !d.month) return formatDate(d)
  const cal = state.db?.meta.calendar
  const wd = cal ? cal.weekdays[weekday(cal, d)] : ''
  return `${wd ? wd + ', ' : ''}${formatDate(d)}`
})
/** Whether the session is dated after today in the world. */
const later = computed(() => {
  const d = props.e.fields.date, t = state.db?.meta.today, cal = state.db?.meta.calendar
  return !!(d?.year != null && t && cal && dayNumber(cal, { year: d.year, month: d.month ?? 1, day: d.day ?? 1 }) > dayNumber(cal, t))
})
function setToday() { const d = props.e.fields.date; if (d && state.db) { state.db.meta.today = { year: d.year, month: d.month ?? 1, day: d.day ?? 1 }; touch() } }
const players = computed(() => ((props.e.fields.players ?? []) as string[]).filter(id => get(id)))
const pager = computed(() => {
  const c = props.e.fields.campaign
  if (!c) return null
  const list = sessionsOf(c)
  const i = list.findIndex(s => s.id === props.e.id)
  return { prev: list[i - 1], next: list[i + 1] }
})

// ---- what the text links to ----
const ORDER: EntryType[] = ['pc', 'npc', 'creature', 'place', 'organization', 'deity', 'item', 'spell']
const linked = computed(() => {
  // player mode never shows GM-only text, so nor what it links to
  const body = playerMode.value ? stripSecrets(props.e.body) : textWithLog(props.e, false)
  const seen = new Set<string>([props.e.id, String(props.e.fields.campaign ?? '')])
  const groups = new Map<EntryType, Entry[]>()
  for (const [, raw] of body.matchAll(/\[\[([^\]|#]+)/g)) {
    const id = raw.replace(/\\$/, '').trim()
    const x = get(id)
    if (!x || seen.has(id) || x.type === 'encounter' || x.type === 'session' || hiddenFromPlayers(x)) continue
    seen.add(id)
    if (!groups.has(x.type)) groups.set(x.type, [])
    groups.get(x.type)!.push(x)
  }
  const rank = (t: EntryType) => (ORDER.indexOf(t) + 1 || 99)
  return [...groups].sort((a, b) => rank(a[0]) - rank(b[0])).map(([t, list]) => ({ t, label: TYPES[t].plural, list }))
})

// ---- encounters: set to this session, or linked from its text ----
const encounters = computed(() => {
  if (playerMode.value) return []
  const own = (byType.value.get('encounter') ?? []).filter(x => x.fields.session === props.e.id)
  const inText = [...textWithLog(props.e, false).matchAll(/\[\[([^\]|#]+)/g)].map(([, raw]) => get(raw.replace(/\\$/, '').trim()))
    .filter((x): x is Entry => x?.type === 'encounter' && !own.includes(x))
  return [...own, ...inText]
})
// a new encounter for this session: its campaign, and the characters present as the party
const newEncounter = () => newEntry('encounter', { session: props.e.id, ...(props.e.fields.campaign ? { campaign: props.e.fields.campaign } : {}), ...(players.value.length ? { party: [...players.value] } : {}) })
</script>

<template>
  <div class="card session-facts">
    <dl>
      <template v-if="date"><dt>In the world</dt><dd>{{ date }}
        <!-- dated after today in the world: move today to it -->
        <button v-if="later && !state.readOnly && !playerMode" type="button" class="link-btn small" :title="`Today in the world is ${formatDate(state.db?.meta.today)}`" @click="setToday">Set today to this date</button></dd></template>
      <template v-if="e.fields.playedOn"><dt>Played on</dt><dd>{{ e.fields.playedOn }}</dd></template>
      <template v-if="players.length"><dt>Present</dt><dd><span class="chips"><EntryLink v-for="id in players" :key="id" :id="id" class="chip" /></span></dd></template>
    </dl>
    <p v-if="!date && !e.fields.playedOn && !players.length" class="muted small">No in-world date yet: <Ico n="edit" /> Edit to set one.</p>
    <div v-if="!inBook && pager && (pager.prev || pager.next)" class="pager session-pager">
      <EntryLink v-if="pager.prev" :id="pager.prev.id" :label="'← ' + pager.prev.name" />
      <span v-else />
      <EntryLink v-if="pager.next" :id="pager.next.id" :label="pager.next.name + ' →'" />
    </div>
  </div>

  <!-- noted while playing: the GM's -->
  <SessionLog v-if="!playerMode && !writing" :e="e" />

  <!-- encounters are the GM's: not in player mode -->
  <div v-if="!playerMode && (encounters.length || !state.readOnly)" class="card">
    <h3>Encounters <span v-if="encounters.length" class="muted small">{{ encounters.length }}</span>
      <button v-if="!state.readOnly" class="link-btn small push-right" title="A new encounter for this session" @click="newEncounter"><Ico n="plus" /> Encounter</button></h3>
    <ul v-if="encounters.length" class="plain"><li v-for="x in encounters" :key="x.id"><EntryLink :id="x.id" icon /></li></ul>
    <p v-else class="muted small">None yet.</p>
  </div>

  <!-- the GM's, like the encounters -->
  <div v-if="!playerMode && (e.fields.music?.length || !(ro || isShared(e)))" class="card">
    <h3>Music</h3>
    <MusicLinks :entry="e" />
  </div>

  <div v-if="linked.length" class="card session-linked">
    <h3>In this session</h3>
    <template v-for="g in linked" :key="g.t">
      <h4>{{ g.label }} <span class="muted small">{{ g.list.length }}</span></h4>
      <ul class="plain"><li v-for="x in g.list" :key="x.id"><EntryLink :id="x.id" icon /></li></ul>
    </template>
  </div>
</template>
