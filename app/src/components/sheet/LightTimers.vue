<script setup lang="ts">
// Light sources on the Combat page, in real time (Shadowdark's torches: an hour each, whatever happens): add one, see
// the minutes left, pause it (snuffed), light it again, put it out. Kept with the tracker, so they go on burning while
// the app is closed. Each shows its clock and a bar that burns down, amber in its last ten minutes and red in its last;
// lights that are out fold into one chip that clears them. What burns is one of the world's items used as a light
// (their Used as, with their burn time) or the Light spell; who carries it can be said (the party's names offered).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { addLight, isParty, lightLeft, pauseLight, removeLight, resumeLight, tracker } from '../../combat/tracker'
import { burnMinutesOf, lightItems } from '../../items/items'
import { LIGHT_MINUTES } from '../../model/schema'
import Dropdown from '../ui/Dropdown.vue'
import SuggestInput from '../ui/SuggestInput.vue'
import { useReadOnly } from '../../composables/useReadOnly'

/** A read-only world (the TaleSpire panel) shows the lights burning, without their buttons. */
const ro = useReadOnly()

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 1000) })
onBeforeUnmount(() => clearInterval(timer))
const lights = computed(() => tracker().lights ?? [])
const burning = computed(() => lights.value.filter(l => lightLeft(l, now.value) > 0))
const spent = computed(() => lights.value.filter(l => !lightLeft(l, now.value)))
/** How much is left, 0–100, for the bar. */
const pct = (l: { minutes: number }, left: number) => Math.max(0, Math.min(100, (100 * left) / (l.minutes * 60_000)))
const stage = (left: number) => (left < 60_000 ? 'low' : left < 600_000 ? 'warn' : '')
function clearSpent() { for (const l of spent.value) removeLight(l.id) }
/** What can burn: the world's light items, then the Light spell (an hour). */
const kinds = computed(() => [...lightItems().map(e => ({ name: e.name, minutes: burnMinutesOf(e) })), { name: 'Light spell', minutes: LIGHT_MINUTES }])
const adding = ref(false), name = ref(''), minutes = ref(LIGHT_MINUTES), who = ref('')
/** Start adding one: the light picked last time, else the first there is. */
function startAdding() { pick(kinds.value.find(k => k.name === name.value)?.name ?? kinds.value[0].name); adding.value = true }
function pick(n: string) { name.value = n; minutes.value = kinds.value.find(k => k.name === n)?.minutes ?? minutes.value }
/** The party's names, offered for who carries a light. */
const party = computed(() => tracker().combatants.filter(isParty).map(c => c.name))
function add() { addLight(name.value, Math.max(1, Math.round(minutes.value) || LIGHT_MINUTES), who.value); adding.value = false; who.value = '' }
const clock = (ms: number) => { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}` }
</script>

<template>
  <div v-if="!ro || lights.length" class="light-timers small" :class="{ empty: !lights.length }">
    <span class="lt-title">Light</span>
    <span v-for="l in burning" :key="l.id" class="lt-chip" :class="[stage(lightLeft(l, now)), { paused: l.endsAt == null }]"
          :title="l.endsAt == null ? 'Snuffed: not burning' : `${l.name}: burns ${l.minutes} minutes in real time`">
      <span class="lt-name"><b>{{ l.name }}</b><template v-if="l.who"> · {{ l.who }}</template><template v-if="l.endsAt == null"> (snuffed)</template></span>
      <span class="lt-clock">{{ clock(lightLeft(l, now)) }}</span>
      <template v-if="!ro">
      <button v-if="l.endsAt != null" type="button" class="link-btn small" title="Snuff it: the time stops" @click="pauseLight(l.id)">❚❚</button>
      <button v-else type="button" class="link-btn small" title="Light it again" @click="resumeLight(l.id)"><Ico n="play" /></button>
      <button type="button" class="link-btn x" title="Take it away" @click="removeLight(l.id)"><Ico n="close" /></button>
      </template>
      <i class="lt-burn" :style="{ width: pct(l, lightLeft(l, now)) + '%' }" />
    </span>
    <span v-if="spent.length" class="lt-chip out" :title="spent.map(l => l.name + (l.who ? ` (${l.who})` : '')).join(', ') + ': burnt out'">
      {{ spent.length === 1 ? `${spent[0].name}${spent[0].who ? ' · ' + spent[0].who : ''} out` : `${spent.length} lights out` }}
      <button v-if="!ro" type="button" class="link-btn x" :title="spent.length === 1 ? 'Take it away' : 'Take them away'" @click="clearSpent"><Ico n="close" /></button>
    </span>
    <template v-if="ro" />
    <template v-else-if="adding">
      <Dropdown compact :value="name" aria-label="Kind of light" @change="pick(($event.target as HTMLSelectElement).value)"><option v-for="k in kinds" :key="k.name" :value="k.name">{{ k.name }}</option></Dropdown>
      <label>minutes <input v-model.number="minutes" type="number" min="1" class="wz-small" /></label>
      <label>carried by <SuggestInput v-model="who" :options="party" class="lt-who" placeholder="optional" /></label>
      <button type="button" class="chip-btn primary" @click="add">Light it</button>
      <button type="button" class="link-btn small" @click="adding = false">Cancel</button>
    </template>
    <button v-else type="button" class="chip-btn" title="A light source burning in real time (a torch: 1 hour)" @click="startAdding"><Ico n="plus" /> Torch or light</button>
  </div>
</template>
