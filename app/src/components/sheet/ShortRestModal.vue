<script setup lang="ts">
// After a rest (taken when this opens): what came back; the Hit Dice to spend after a short rest, or a long one that
// heals no hit points by itself (the Ruleset's slow natural healing) - the player rolls, types how many dice and what
// they showed, and the sheet adds the CON modifier per die, heals and counts the dice; the features used during this
// rest (Song of Rest, Arcane Recovery) with their uses to spend; and, where the preset tracks them, a ration to eat on
// a long rest.
import { computed, ref } from 'vue'
import { useDialog } from '../../composables/useDialog'
import type { CharacterSheet, Entry } from '../../model/types'
import type { RegainRoll } from '../../items/items'
import { hitDiceOf, maxHpOf, score } from '../../character/sheet'
import { editSheet } from '../../character/sheetData'
import { hpChanged } from '../../character/conditions'
import { mod, signed } from '../../model/dnd'
import ArcaneRecovery from './ArcaneRecovery.vue'
import { longRestHeals, oneRest, restLengths, restWord, rule } from '../../rules/rules'
import { restFeatures, spendUse, usesLeft, usesMax } from '../../character/species'
import { renderInline } from '../../text/markdown'
import { get } from '../../data/store'

const props = defineProps<{ pc: Entry; s: CharacterSheet; /** What the rest gave back, in words. */ summary: string; kind?: 'short' | 'long'
  /** Item charges the rest gives back by a roll (a wand's 1d6 + 1 at dawn): the player rolls and types it. */ rolls?: RegainRoll[] }>()
const title = computed(() => `${oneRest(props.pc) ? 'Rest' : props.kind === 'long' ? 'Long rest' : 'Short rest'} (${props.kind === 'long' ? restLengths(props.pc).long : restLengths(props.pc).short})`)
const emit = defineEmits<{ close: []; charges: [r: RegainRoll, n: number] }>()
const typed = (ev: Event) => Number((ev.target as HTMLInputElement).value) || 0
const con = computed(() => mod(score(props.s, 'con')))
const pools = computed(() => hitDiceOf(props.pc, props.s).map(p => ({ ...p, left: p.total - p.spent })))
const max = computed(() => maxHpOf(props.s))
const hp = computed(() => props.s.hp ?? max.value ?? 0)
/** Per die size: how many to spend and what they rolled together. */
const count = ref<Record<string, number>>({})
const rolled = ref<Record<string, number | undefined>>({})
const healed = ref<string[]>([])
/** What spending these dice heals: the roll plus CON per die (each die at least 0). */
const gain = (die: string) => { const n = count.value[die] ?? 0, r = rolled.value[die]; return n && r != null ? Math.max(0, r + con.value * n) : null }
function spend(die: string) {
  const n = count.value[die] ?? 0, g = gain(die), p = pools.value.find(x => x.die === die)
  if (!n || g == null || !p || n > p.left) return
  const before = hp.value
  editSheet(props.pc, x => {
    const m = maxHpOf(x)
    x.hp = m != null ? Math.min(m, before + g) : before + g
    x.hitDiceSpent = { ...(x.hitDiceSpent ?? {}), [die]: (x.hitDiceSpent?.[die] ?? 0) + n }
    if (m) hpChanged(props.pc, x, before, x.hp, false)
  })
  healed.value.push(`${n} × ${die}: +${g} HP`)
  count.value = { ...count.value, [die]: 0 }
  rolled.value = { ...rolled.value, [die]: undefined }
}
/** Hit Dice: after a short rest, or a long one that heals nothing by itself. */
const hitDice = computed(() => !oneRest(props.pc) && (props.kind !== 'long' || !longRestHeals(props.pc)))
// ---- the features used during this rest: their text, and their uses to spend ----
const features = computed(() => restFeatures(props.pc, props.s, props.kind ?? 'short'))
const left = (a: (typeof features.value)[number]) => usesLeft(props.pc, props.s, a, score)
const most = (a: (typeof features.value)[number]) => usesMax(props.pc, a, props.s, score)
const used = ref<string[]>([])
function useIt(a: (typeof features.value)[number]) {
  if (!a.trait.uses || left(a) <= 0) return
  editSheet(props.pc, x => spendUse(x, props.pc, a, 1, score))
  used.value.push(a.trait.name)
}
// ---- a ration (the preset's "Rations on a long rest") ----
const rations = computed(() => props.kind === 'long' && rule('rations', props.pc) === 'on')
const RATION = /\bration/i
const rationLeft = computed(() => props.s.inventory.filter(l => RATION.test(get(l.item)?.name ?? l.name ?? '')).reduce((n, l) => n + (l.qty || 0), 0))
const ate = ref(false)
function eat() {
  editSheet(props.pc, x => {
    const i = x.inventory.findIndex(l => RATION.test(get(l.item)?.name ?? l.name ?? '') && (l.qty || 0) > 0)
    if (i < 0) return
    x.inventory[i].qty -= 1
    if (x.inventory[i].qty <= 0) x.inventory.splice(i, 1)
  })
  ate.value = true
}
// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { emit('close') }, { dirty: () => Object.values(rolled.value).some(v => v != null), ask: 'Close it? The Hit Dice rolls typed here aren\u2019t spent.' })
</script>

<template>
  <Teleport to="body">
    <div class="modal-back" @mousedown.self="requestClose">
      <div ref="dlg" class="modal short-rest" role="dialog" :aria-label="title">
        <header class="modal-head">
          <h2>{{ title }}</h2>
          <span class="spacer" />
          <button class="x" title="Close (Esc)" @click="emit('close')"><Ico n="close" /></button>
        </header>
        <p class="small">{{ summary }}</p>
        <p v-if="kind === 'long' && !longRestHeals(pc)" class="small muted">This world's rules: a long rest heals no hit points by itself; spend Hit Dice below.</p>
        <!-- a ration for the long rest -->
        <p v-if="rations" class="small sr-ration" :class="{ warn: !rationLeft && !ate }">
          <template v-if="ate">Ate a ration: {{ rationLeft }} left.</template>
          <template v-else-if="rationLeft">A {{ restWord('long', pc) }} takes a ration: {{ rationLeft }} carried. <button type="button" class="chip-btn primary" @click="eat">Eat one</button></template>
          <template v-else>A {{ restWord('long', pc) }} takes a ration, and none is carried.</template>
        </p>
        <!-- the features used during this rest: what they say, and their uses -->
        <template v-if="features.length">
          <h3>Used during the rest</h3>
          <div v-for="a in features" :key="a.key" class="sr-feature">
            <b>{{ a.trait.name }}</b> <span class="muted small">{{ a.race.name }}</span>
            <template v-if="a.trait.uses"> <span class="small" :class="{ muted: !left(a) }">{{ left(a) }} / {{ most(a) }}</span>
              <button type="button" class="chip-btn" :disabled="left(a) <= 0" :title="left(a) > 0 ? 'Spend a use' : 'No use left'" @click="useIt(a)">Use</button></template>
            <p v-if="a.trait.text" class="small muted sr-text" v-html="renderInline(String(a.trait.text).split(/\n\n/)[0])" />
          </div>
          <p v-if="used.length" class="small">Used: {{ used.join(' · ') }}</p>
        </template>
        <!-- item charges that come back by a roll -->
        <div v-if="rolls?.length" class="sr-charges">
          <p v-for="r in rolls" :key="r.i" class="small">{{ r.name }} regains <b>{{ r.dice }}</b> charges: roll and type it
            <input type="number" min="0" class="wz-small" placeholder="?" :aria-label="`${r.name}: charges rolled`" @keydown.enter="emit('charges', r, typed($event))" @change="emit('charges', r, typed($event))" /></p>
        </div>
        <template v-if="hitDice">
        <h3>Spend Hit Dice <span class="muted small">HP {{ hp }} / {{ max ?? '?' }}</span></h3>
        <p class="small muted">Roll the dice you spend and type what they show together; each die adds CON {{ signed(con) }}.</p>
        <div v-for="p in pools" :key="p.die" class="sr-pool">
          <b>{{ p.die }}</b> <span class="muted small">{{ p.left }} of {{ p.total }} left</span>
          <label class="small">Dice <input v-model.number="count[p.die]" type="number" min="0" :max="p.left" class="wz-small" :disabled="!p.left" /></label>
          <label class="small">Rolled <input v-model.number="rolled[p.die]" type="number" min="0" class="wz-small" :disabled="!count[p.die]" placeholder="?" @keydown.enter="spend(p.die)" /></label>
          <span v-if="gain(p.die) != null" class="small">= +{{ gain(p.die) }} HP</span>
          <button type="button" class="chip-btn" :class="{ primary: gain(p.die) != null }" :disabled="gain(p.die) == null || (count[p.die] ?? 0) > p.left" @click="spend(p.die)">Heal</button>
        </div>
        <p v-if="healed.length" class="small">Healed: {{ healed.join(' · ') }}</p>
        </template>
        <ArcaneRecovery v-if="kind !== 'long'" :pc="pc" :s="s" />
        <footer class="lu-foot"><span class="spacer" /><button class="primary" @click="emit('close')">Done</button></footer>
      </div>
    </div>
  </Teleport>
</template>
