<script setup lang="ts">
// Light sources on the Combat page, in real time (Shadowdark's torches: an hour each, whatever happens): add one, see
// the minutes left, pause it (snuffed), light it again, put it out. Kept with the tracker, so they go on burning while
// the app is closed. A light at its last minute is marked, one that's out says so until it's taken away. Who carries
// it can be said (the party's names offered).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { addLight, isParty, lightLeft, pauseLight, removeLight, resumeLight, tracker } from '../tracker'

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 1000) })
onBeforeUnmount(() => clearInterval(timer))
const lights = computed(() => tracker().lights ?? [])
const KINDS = [{ name: 'Torch', minutes: 60 }, { name: 'Lantern', minutes: 60 }, { name: 'Candle', minutes: 60 }, { name: 'Light spell', minutes: 60 }]
const adding = ref(false), name = ref('Torch'), minutes = ref(60), who = ref('')
/** The party's names, offered for who carries a light. */
const party = computed(() => tracker().combatants.filter(isParty).map(c => c.name))
function add() { addLight(name.value, Math.max(1, Math.round(minutes.value) || 60), who.value); adding.value = false; who.value = '' }
const clock = (ms: number) => { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}` }
</script>

<template>
  <div class="light-timers small" :class="{ empty: !lights.length }">
    <span class="lt-title">Light</span>
    <span v-for="l in lights" :key="l.id" class="lt-chip" :class="{ out: !lightLeft(l, now), low: lightLeft(l, now) > 0 && lightLeft(l, now) < 60_000, paused: l.endsAt == null }"
          :title="l.endsAt == null ? 'Snuffed: not burning' : `${l.name}: burns ${l.minutes} minutes in real time`">
      <b>{{ l.name }}</b><template v-if="l.who"> ({{ l.who }})</template> {{ lightLeft(l, now) ? clock(lightLeft(l, now)) : 'out' }}<template v-if="l.endsAt == null && lightLeft(l, now)"> (snuffed)</template>
      <button v-if="lightLeft(l, now) && l.endsAt != null" type="button" class="link-btn small" title="Snuff it: the time stops" @click="pauseLight(l.id)">❚❚</button>
      <button v-else-if="lightLeft(l, now)" type="button" class="link-btn small" title="Light it again" @click="resumeLight(l.id)">▶</button>
      <button type="button" class="link-btn x" title="Take it away" @click="removeLight(l.id)">✕</button>
    </span>
    <template v-if="adding">
      <select v-model="name" aria-label="Kind of light" @change="minutes = KINDS.find(k => k.name === name)?.minutes ?? minutes"><option v-for="k in KINDS" :key="k.name" :value="k.name">{{ k.name }}</option></select>
      <label>minutes <input v-model.number="minutes" type="number" min="1" class="wz-small" /></label>
      <label>carried by <input v-model="who" list="lt-party" class="lt-who" placeholder="optional" /></label>
      <datalist id="lt-party"><option v-for="n in party" :key="n" :value="n" /></datalist>
      <button type="button" class="chip-btn primary" @click="add">Light it</button>
      <button type="button" class="link-btn small" @click="adding = false">Cancel</button>
    </template>
    <button v-else type="button" class="chip-btn" title="A light source burning in real time (a torch: 1 hour)" @click="adding = true">＋ Light</button>
  </div>
</template>
