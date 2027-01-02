<script setup lang="ts">
// Combat: initiative order, HP, conditions, and the statblock of whoever is acting.
import InTopBar from '../components/ui/InTopBar.vue'
import { ask } from '../app/ask'
import Dropdown from '../components/ui/Dropdown.vue'
import InitConditions from '../components/combat/InitConditions.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Combatant, Id, Statblock } from '../model/types'
import { byType, get, playerMode, state, touch } from '../data/store'
import { creatureCombatant } from '../combat/encounter'
import { combatantStats } from '../combat/summons'
import { currentCampaign } from '../world/sessions'
import { rule } from '../rules/rules'
import { signed } from '../model/dnd'
import { addCombatant, addEntryToTracker, addPlayers, clearTracker, isParty, loadEncounter, nextTurn, partyOf, rollInitiative, sortByInitiative, fighterStats, fightPreset, fightSource, setFightRules, tracker } from '../combat/tracker'
import { hrefEntry } from '../app/router'
import EntryLink from '../components/entry/EntryLink.vue'
import MusicLinks from '../components/entry/MusicLinks.vue'
import EntryPicker from '../components/edit/EntryPicker.vue'
import FighterStatblock from '../components/combat/FighterStatblock.vue'
import EntryPopup from '../components/entry/EntryPopup.vue'
import LightTimers from '../components/sheet/LightTimers.vue'
import { presets } from '../rules/rules'
import CombatantCard from '../components/combat/CombatantCard.vue'
import { provideLocked, useReadOnly } from '../composables/useReadOnly'
import { inPanel, panelFight } from '../app/shell'
import { tsLive } from '../combat/talespire'

const t = computed(() => tracker())
/** Nothing changes the fight in a read-only world: it's shown, without its controls. In the TaleSpire panel the fight
 * changes only in the GM's (saved through GM Notes), though the rest of the panel is locked. */
const locked = useReadOnly()
const ro = inPanel ? computed(() => !!state.readOnly || !panelFight.value) : locked
if (inPanel) provideLocked(ro)
/** What Roll for monsters does, by the Ruleset's initiative. */
const ROLL_TIP: Record<string, string> = {
  each: 'Roll d20 + Dex for every monster without an initiative',
  kind: 'Roll one d20 per kind of monster (each adds its Dex) for those without an initiative',
  side: 'Roll one d20 for the enemies (plus their best Dex): they act together',
}
const selected = ref<string | null>(null)
const encounter = computed(() => get(t.value.encounter))
const campaigns = computed(() => byType.value.get('campaign') ?? [])
const partyCampaign = ref<string>((encounter.value?.fields.campaign) ?? currentCampaign.value?.id ?? '')

async function load(id: string | null) {
  if (!id) return
  if (t.value.round && t.value.combatants.length && !(await ask({ title: `Replace the fight with ${get(id)?.name ?? 'this encounter'}?`, text: `The fight in round ${t.value.round} ends: its monsters go, player characters stay.`, yes: 'Replace the fight', no: 'Keep this fight', danger: true }))) return
  loadEncounter(id)
  const c = get(id)?.fields.campaign
  if (c) partyCampaign.value = c
  selected.value = null
}
function addParty() { addPlayers(partyOf(partyCampaign.value || undefined)) }
const addEntry = (id: Id) => addEntryToTracker(id)
/** An enemy by name only (no entry): typed in the enemy picker. */
function addFree(name: string) {
  const n = name.trim()
  if (n) addCombatant(creatureCombatant(n, undefined, { initMod: 0 }))
}
function addAlly(id: Id) {
  addEntry(id)
  const c = t.value.combatants.at(-1)
  if (c && c.entry === id) { c.side = 'party'; touch() }
}

// ---- the two sides and the order of play ----
const party = computed(() => t.value.combatants.filter(isParty))
const enemies = computed(() => t.value.combatants.filter(c => !isParty(c)))
// ---- the enemy side as shown: copies of one creature together in one card (a compact row each, so six mephits
// don't push the golem off the screen), the defeated at the end as one-line rows (a click shows one in full again) ----
const openDown = ref(new Set<string>())
const groupKey = (c: Combatant) => c.entry ?? c.name.replace(/\s*\d+$/, '').trim()
const enemyLayout = computed(() => {
  const isDown = (c: Combatant) => stripState(c) === 'down' && !openDown.value.has(c.id)
  const groups: { key: string; list: Combatant[] }[] = [], byKey = new Map<string, { key: string; list: Combatant[] }>()
  for (const c of enemies.value.filter(c => !isDown(c))) {
    const k = groupKey(c)
    let g = byKey.get(k)
    if (!g) { g = { key: k, list: [] }; byKey.set(k, g); groups.push(g) }
    g.list.push(c)
  }
  return { groups, down: enemies.value.filter(isDown) }
})
const groupName = (g: { list: Combatant[] }) => (g.list[0].entry ? get(g.list[0].entry)?.name : undefined) ?? groupKey(g.list[0])
/** A copy's row in its group: what sets it apart from the group's name ("Goblin 3" → "3"; the first, unnumbered: "1"). */
const memberLabel = (c: Combatant, g: { list: Combatant[] }) => { const n = groupName(g); return (c.name.startsWith(n) ? c.name.slice(n.length).trim() : c.name) || '1' }
/** What every copy in a group shares, said once on its header: AC and the initiative bonus. */
function groupShared(g: { list: Combatant[] }) {
  const sts = g.list.map(fighterStats), one = <T,>(xs: T[]) => (xs.every(x => x === xs[0]) ? xs[0] : undefined)
  const ac = one(sts.map(s => s.ac)), init = one(sts.map(s => s.initMod))
  return [ac != null && `AC ${ac}`, init != null && `Init d20${signed(init, '-')}`].filter(Boolean).join(' · ')
}
function toggleDown(id: string) { const s = new Set(openDown.value); if (s.has(id)) s.delete(id); else s.add(id); openDown.value = s }
/** The first creature without stats (allies, then enemies): only its card says how to give them. */
const firstBare = computed(() => [...party.value, ...enemies.value].find(c => !c.isPlayer && !combatantStats(c) && c.maxHp == null && c.ac == null)?.id)
/**
 * The initiative order around whoever is acting: they stand in the middle, those who went before them to the
 * left (oldest at the far left), those still to come to the right. "↻" marks where a new round begins.
 * Before combat starts, the first in line takes the middle.
 */
type StripItem = { kind: 'chip'; c: Combatant } | { kind: 'wrap'; round: number }
const order = computed(() => {
  const list = t.value.combatants
  const n = list.length
  if (!n) return { left: [] as StripItem[], centre: null as Combatant | null, right: [] as StripItem[] }
  const at = Math.max(0, t.value.turn)
  // Before combat nobody has gone yet: everyone after the first waits on the right.
  // On the left only turns that were really taken: none before combat, and in round 1 only this round's.
  const half = Math.floor((n - 1) / 2)
  const L = t.value.turn < 0 ? 0 : t.value.round <= 1 ? Math.min(half, at) : half, R = n - 1 - L
  const idx = (k: number) => ((k % n) + n) % n
  const round = t.value.round
  const leftIdx = Array.from({ length: L }, (_, k) => idx(at - L + k))
  const rightIdx = Array.from({ length: R }, (_, k) => idx(at + 1 + k))
  const build = (ids: number[], side: 'left' | 'right') => {
    const out: StripItem[] = []
    ids.forEach((i, k) => {
      // The first in initiative starts a round: the current one on the left, the next one on the right.
      if (i === 0 && (side === 'right' || k > 0)) out.push({ kind: 'wrap', round: side === 'right' ? round + 1 : round })
      out.push({ kind: 'chip', c: list[i] })
    })
    return out
  }
  const left = build(leftIdx, 'left')
  // The current turn holder opens a round: the marker sits just left of them.
  if (at === 0 && L > 0 && round > 0) left.push({ kind: 'wrap', round })
  return { left, centre: list[at], right: build(rightIdx, 'right') }
})
const current = (c: Combatant) => t.value.combatants[t.value.turn]?.id === c.id
/** The strip's columns: each side as wide as its share of the chips (an empty left side leaves its room to the right). */
const stripCols = computed(() => {
  const n = (l: StripItem[]) => Math.max(0.01, l.filter(x => x.kind === 'chip').length)
  return `minmax(0, ${n(order.value.left)}fr) auto minmax(0, ${n(order.value.right)}fr)`
})
// ---- the statblock beside the cards: the acting creature's, else the one looked at, else the last creature that
// acted (or the next to act), so the column stays for the whole fight and the cards don't jump on a player's turn ----
/** Whether a fighter has a statblock to show (needed by the watcher just below, so it comes first). */
const hasStats = (c: Combatant) => !!combatantStats(c)
const pinned = ref<string | null>(null)
const lastActed = ref<string | null>(null)
watch(() => t.value.combatants[t.value.turn]?.id, id => {
  const c = t.value.combatants.find(x => x.id === id)
  if (c && !isParty(c) && hasStats(c)) lastActed.value = c.id
}, { immediate: true })
const byId = (id: string | null) => (id ? t.value.combatants.find(c => c.id === id) : undefined)
/** The next creature with a statblock to act after the current turn. */
const nextCreature = computed(() => {
  const list = t.value.combatants
  for (let k = 1; k <= list.length; k++) { const c = list[(t.value.turn + k) % list.length]; if (c && !isParty(c) && hasStats(c)) return c }
  return undefined
})
const panelC = computed(() => {
  const now = t.value.combatants[t.value.turn]
  if (now && !isParty(now) && hasStats(now)) return now
  return byId(pinned.value) ?? byId(lastActed.value) ?? nextCreature.value ?? null
})
/** Why the panel shows who it shows, when it's not the one acting. */
const panelWhy = computed(() => {
  const c = panelC.value
  if (!c || current(c) || c.id === pinned.value) return ''
  return c.id === lastActed.value ? 'last turn' : 'acts next'
})
const panelStats = computed(() => combatantStats(panelC.value) as Statblock | undefined)
// ---- the fight's rules: its preset (the encounter's, the party's or the default unless picked), whose stat blocks the
// creatures show and fight by ----
const fight = computed(() => fightPreset(t.value))
/** The Rules picker's first line: what the fight follows by itself, and why. */
const autoRules = computed(() => ({ encounter: `${fight.value.name} (the encounter's)`, party: `${fight.value.name} (as the party)`, default: `${fight.value.name} (the default: the party mixes rules)`, pick: `${fight.value.name}` })[fightSource(t.value)])
/** The same, short, for the picker (the reason is in its tooltip). */
const autoShort = computed(() => `${fight.value.name} (auto)`)
/** A card's name: its statblock beside the cards on a wide screen, in a pop-up on a narrow one. */
function showStats(c: Combatant) {
  if (window.matchMedia('(min-width: 1200px)').matches && hasStats(c)) pinned.value = c.id
  else shown.value = c.id
}
// a new turn: the acting one's card comes into view
watch(() => t.value.turn, async () => { await nextTick(); document.querySelector('.fighter.current')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) })
// ---- picking a fighter opens its card (a second click closes it) ----
function pick(c: Combatant) { selected.value = selected.value === c.id ? null : c.id; if (selected.value && !isParty(c) && hasStats(c)) pinned.value = c.id }
const stripState = (c: Combatant) => { const s = fighterStats(c); return s.hp == null || !s.maxHp ? '' : s.hp <= 0 ? 'down' : s.hp <= s.maxHp / 2 ? 'bloodied' : '' }
const hpPct = (c: Combatant) => { const s = fighterStats(c); return s.maxHp ? Math.max(0, Math.min(100, ((s.hp ?? 0) / s.maxHp) * 100)) : null }
// Typing an initiative re-sorts the order straight away.
watch(() => t.value.combatants.map(c => c.init).join(','), () => sortByInitiative())

// ---- statblock pop-up ----
const shown = ref<string | null>(null)
const shownC = computed(() => t.value.combatants.find(c => c.id === shown.value))

function onKey(ev: KeyboardEvent) {
  if (playerMode.value || ev.ctrlKey || ev.altKey || ev.metaKey || shown.value || document.querySelector('.modal-back, .qs-backdrop')) return
  const el = ev.target as HTMLElement
  // a field, a button or a link keeps its own keys (Space presses the button, it doesn't end the turn)
  if (ro.value || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(el.tagName) || el.isContentEditable) return
  if (ev.key === 'n' || ev.key === ' ') { ev.preventDefault(); nextTurn() }
  if (ev.key === 'p') nextTurn(-1)
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
// ---- a fight left from before: its player characters aren't the current campaign's party ----
/** The fight's player characters that aren't in the current campaign (all of them, for a fight from another campaign). */
const strangers = computed(() => {
  const cur = currentCampaign.value
  if (!cur || !t.value.combatants.length) return []
  const members = new Set(partyOf(cur.id).map(p => p.id))
  return t.value.combatants.filter(c => c.isPlayer && c.entry && !members.has(c.entry))
})
/** Shown until "Keep it" for this visit, when most of the fight's characters aren't in the current party. */
const keptOld = ref(false)
const oldFight = computed(() => !keptOld.value && strangers.value.length * 2 > t.value.combatants.filter(c => c.isPlayer && c.entry).length)
/** Start over: the old fight goes entirely, and the current campaign's party is put in. */
function startFresh() {
  clearTracker(false)
  if (currentCampaign.value) { addPlayers(partyOf(currentCampaign.value.id)); partyCampaign.value = currentCampaign.value.id }
}
async function clearAll() { if (await ask({ title: 'Clear the tracker?', text: 'The monsters go; player characters stay, keeping the HP on their sheets.', yes: 'Clear it', danger: true })) clearTracker() }
</script>

<template>
  <div v-if="playerMode" class="empty-state">
    <h1>Combat is the GM's</h1>
    <p>Player mode shows what the players see; the combat tracker is in GM mode.</p>
  </div>
  <div v-else class="tracker-view">
    <header v-stick class="list-head">
      <InTopBar><h1><span class="icon"><AppIcon ui="combat" /></span>Combat <span v-if="t.round" class="round-badge" :title="`Round ${t.round}`">round <b>{{ t.round }}</b></span></h1></InTopBar>
      <span v-if="encounter" class="muted"><EntryLink :id="encounter.id" icon /></span>
      <!-- TaleSpire's panel is open: the turn moves with TaleSpire's (combat/talespire.ts) -->
      <span v-if="!ro && tsLive()" class="muted small" title="TaleSpire's panel is open: when TaleSpire's turn moves, so does this one (link a fighter to its mini: select the mini in TaleSpire, then right-click the fighter)"><AppIcon ui="map" /> follows TaleSpire</span>
      <span class="spacer" />
      <!-- the rules the fight goes by: a small picker at the right, its reason in the tooltip -->
      <label v-if="presets.length > 1 && !ro" class="small tr-rules" :title="`The rules this fight goes by (stat blocks, morale, dying): ${t.rules ? 'picked here' : autoRules}. Unpicked, it follows the encounter's, else the party's, else the default`"><AppIcon ui="scales" />
        <Dropdown class="compact" :value="t.rules ?? ''" aria-label="Rules for this fight" @change="setFightRules(($event.target as HTMLSelectElement).value || undefined)">
          <option value="">{{ t.rules ? 'Follow by itself' : autoShort }}</option>
          <option v-for="p in presets" :key="p.id" :value="p.id">{{ p.name }}</option>
        </Dropdown></label>
            <button v-if="!ro && t.combatants.length && rule('monsterInitiative', fight) === 'rolled'" :title="ROLL_TIP[rule('initiative', fight)] ?? ROLL_TIP.each" @click="rollInitiative()"><AppIcon ui="dice" /> Roll for monsters</button>
      <button v-if="!ro && t.combatants.length" class="danger" title="End the fight: monsters go, player characters stay, keeping the HP on their sheets" @click="clearAll">Clear</button>
      <div v-if="!ro" class="cal-nav">
        <button title="Previous turn (P)" :disabled="t.turn < 0" @click="nextTurn(-1)"><Ico n="back" /></button>
        <button class="primary" :title="t.combatants.length ? 'Next turn (N or Space)' : 'Add fighters first: the party, an encounter or a creature (below)'" :disabled="!t.combatants.length" @click="nextTurn()"><template v-if="t.turn < 0"><AppIcon ui="combat" /> Start combat</template><template v-else>Next <Ico n="play" /></template></button>
      </div>
    </header>

    <LightTimers />
    <!-- a fight left from before, with characters from outside the current campaign: said, with a way to start over -->
    <div v-if="oldFight && !ro" class="card old-fight small">
      <span>This fight is left from earlier<template v-if="encounter"> ({{ encounter.name }})</template><template v-if="t.round">, round {{ t.round }}</template>,
        with {{ strangers.map(c => c.name).join(', ') }}, who {{ strangers.length === 1 ? "isn't" : "aren't" }} in the party of {{ currentCampaign?.name }}.</span>
      <span class="spacer" />
      <button class="primary" @click="startFresh">Start fresh with {{ currentCampaign?.name }}</button>
      <button @click="keptOld = true">Keep it</button>
    </div>

    <!-- The order of play: whoever is acting in the middle, earlier turns to the left, upcoming to the right. -->
    <div class="init-strip card" :class="{ empty: !t.combatants.length }" :style="t.combatants.length ? { gridTemplateColumns: stripCols } : undefined">
      <span v-if="!t.combatants.length" class="muted small">The initiative order shows up here once there's someone in the fight.</span>
      <template v-else>
        <div class="init-side left">
          <template v-for="(it, k) in order.left" :key="it.kind === 'chip' ? it.c.id : 'w' + k">
            <span v-if="it.kind === 'wrap'" class="init-wrap" :title="`Round ${it.round} starts`"><Ico n="round" /> {{ it.round || '' }}</span>
            <button v-else type="button" class="init-chip done" :class="[stripState(it.c), { party: isParty(it.c), sel: selected === it.c.id }]"
                    :title="`${it.c.name}${it.c.init != null ? ' · initiative ' + it.c.init : ''} · already went`" @click="selected = it.c.id">
              <span v-if="it.c.init != null" class="init-num">{{ it.c.init }}</span><span class="init-name">{{ it.c.name }}</span>
              <InitConditions :c="it.c" />
              <span v-if="hpPct(it.c) != null" class="init-hp"><span :style="{ width: hpPct(it.c) + '%' }" /></span>
            </button>
          </template>
        </div>
        <button v-if="order.centre" type="button" class="init-chip centre" :class="[stripState(order.centre), { now: t.turn >= 0, party: isParty(order.centre), sel: selected === order.centre.id }]"
                :title="t.turn >= 0 ? `${order.centre.name}'s turn` : `${order.centre.name} goes first`" @click="selected = order.centre!.id">
          <span v-if="order.centre.init != null" class="init-num">{{ order.centre.init }}</span><span class="init-name">{{ order.centre.name }}</span>
          <InitConditions :c="order.centre" />
          <span v-if="hpPct(order.centre) != null" class="init-hp"><span :style="{ width: hpPct(order.centre) + '%' }" /></span>
        </button>
        <div class="init-side right">
          <template v-for="(it, k) in order.right" :key="it.kind === 'chip' ? it.c.id : 'w' + k">
            <span v-if="it.kind === 'wrap'" class="init-wrap" :title="`Round ${it.round} starts`"><Ico n="round" /> {{ it.round || '' }}</span>
            <button v-else type="button" class="init-chip" :class="[stripState(it.c), { party: isParty(it.c), sel: selected === it.c.id }]"
                    :title="`${it.c.name}${it.c.init != null ? ' · initiative ' + it.c.init : ''}`" @click="selected = it.c.id">
              <span v-if="it.c.init != null" class="init-num">{{ it.c.init }}</span><span class="init-name">{{ it.c.name }}</span>
              <InitConditions :c="it.c" />
              <span v-if="hpPct(it.c) != null" class="init-hp"><span :style="{ width: hpPct(it.c) + '%' }" /></span>
            </button>
          </template>
        </div>
      </template>
    </div>

    <div class="sides" :class="{ 'with-panel': !!panelStats && !!panelC }">
      <section class="side-col">
        <h2 class="side-title"><AppIcon ui="shield" /> Party &amp; allies <span class="muted small">{{ party.length }}</span></h2>
        <div v-if="party.length" class="fr-cols" aria-hidden="true"><span /><span>AC</span><span>Init</span><span>HP</span><span /></div>
        <CombatantCard v-for="c in party" :key="c.id" :c="c" :hint="c.id === firstBare" :current="current(c)" :selected="selected === c.id" @select="pick(c)" @stats="showStats(c)" />
        <!-- Adding: a big card while the side is empty, a slim one under the fighters after. -->
        <div v-if="!ro" class="card side-add" :class="{ slim: party.length }">
          <label><span>Party</span>
            <span class="row">
              <Dropdown v-model="partyCampaign"><option value="">All player characters ({{ partyOf().length }})</option><option v-for="c in campaigns" :key="c.id" :value="c.id">{{ c.name }} ({{ partyOf(c.id).length }})</option></Dropdown>
              <button @click="addParty">Add</button>
            </span>
          </label>
          <label><span>Ally</span><EntryPicker add :types="['npc', 'creature', 'pc']" placeholder="Add an ally by name…" @pick="addAlly" /></label>
        </div>
      </section>
      <section class="side-col enemies">
        <h2 class="side-title"><AppIcon ui="skull" /> Enemies <span v-if="enemies.length" class="muted small">{{ enemies.filter(c => stripState(c) !== 'down').length }} / {{ enemies.length }} standing</span></h2>
        <div v-if="enemyLayout.groups.length" class="fr-cols" aria-hidden="true"><span /><span>AC</span><span>Init</span><span>HP</span><span /></div>
        <template v-for="g in enemyLayout.groups" :key="g.key">
          <CombatantCard v-if="g.list.length === 1" :c="g.list[0]" :hint="g.list[0].id === firstBare" :current="current(g.list[0])" :selected="selected === g.list[0].id" @select="pick(g.list[0])" @stats="showStats(g.list[0])" />
          <div v-else class="card fighter-group" :class="{ current: g.list.some(current) }">
            <header class="fg-head"><button type="button" class="link-btn fighter-name" :title="`Show ${groupName(g)}'s statblock`" @click="showStats(g.list[0])">{{ groupName(g) }}</button><span class="muted small">× {{ g.list.length }}<template v-if="groupShared(g)"> · {{ groupShared(g) }}</template></span></header>
            <CombatantCard v-for="c in g.list" :key="c.id" :c="c" :label="memberLabel(c, g)" :hint="c.id === firstBare" :current="current(c)" :selected="selected === c.id" @select="pick(c)" @stats="showStats(c)" />
          </div>
        </template>
        <div v-if="enemyLayout.down.length" class="down-list">
          <button v-for="c in enemyLayout.down" :key="c.id" type="button" class="down-row" :class="{ current: current(c) }" :title="`${c.name} is down. Click to show the card again`" @click="toggleDown(c.id)">
            <AppIcon ui="skull" /> <s>{{ c.name }}</s> <span class="muted small">defeated</span>
          </button>
        </div>
        <div v-if="!ro" class="card side-add" :class="{ slim: enemies.length }">
          <label><span>Encounter</span><EntryPicker :model-value="t.encounter ?? null" :types="['encounter']" placeholder="Load an encounter…" @update:model-value="load" /></label>
          <!-- a creature or NPC of the world, or any name typed (as in an encounter) -->
          <label><span>Enemy</span><EntryPicker add :types="['creature', 'npc']" placeholder="Add a creature, or type any name…" free-text="by name only" @pick="addEntry" @text="addFree" /></label>
        </div>
        <!-- the loaded encounter's music (kept on its page) -->
        <div v-if="!inPanel && !playerMode && get(t.encounter)?.fields.music?.length" class="card fight-music">
          <h3>Music</h3>
          <MusicLinks :entry="get(t.encounter)!" readonly />
        </div>
      </section>
      <!-- the statblock of whoever's acting (or was looked at last), beside the cards -->
      <aside v-if="panelStats && panelC" class="side-col stat-panel card">
        <header class="stat-panel-head">
          <h2 class="side-title">{{ panelC.name }} <span v-if="current(panelC)" class="muted small">acting</span><span v-else-if="panelWhy" class="muted small">{{ panelWhy }}</span></h2>
          <a v-if="panelC.entry" class="small" :href="hrefEntry(panelC.entry)">Open page</a>
          <button v-if="!current(panelC) && panelC.id === pinned" type="button" class="x" title="Close" @click="pinned = null"><Ico n="close" /></button>
        </header>
        <FighterStatblock :c="panelC" />
      </aside>
    </div>

    <EntryPopup v-if="shownC" :fighter="shownC" page @close="shown = null" />
  </div>
</template>
