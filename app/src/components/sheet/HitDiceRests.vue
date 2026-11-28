<script setup lang="ts">
// The play sheet's conditions, Hit Dice and rests card: the conditions bar, the Hit Dice left (not with one kind of
// rest), the rest buttons with their Undo note, item charges to roll after a rest, and the rest screen.
// Split out of CharacterSheet.vue.
import { computed, ref } from 'vue'
import type { CharacterSheet, Entry } from '../../model/types'
import { useReadOnly } from '../../composables/useReadOnly'
import { changed } from '../../edit'
import { hitDiceOf } from '../../sheet'
import { longRest, restSummary, shortRest } from '../../rest'
import { sheetOrBlank, sheetToEdit } from '../../sheetData'
import { noteUndo, restoreSheet, snapSheet } from '../../undoNote'
import { addRolledCharges, type RegainRoll } from '../../items'
import { longRestHeals, oneRest, restLengths, rule } from '../../rules'
import ConditionsBar from '../ConditionsBar.vue'
import ShortRestModal from '../ShortRestModal.vue'

const props = defineProps<{ pc: Entry }>()
const ro = useReadOnly()
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }
function edit(fn: (s: CharacterSheet) => void) { if (ro.value) return; fn(sheetToEdit(props.pc)); changed(props.pc) }

// ---- hit dice: one pool per die size ----
const pools = computed(() => hitDiceOf(props.pc, s.value))
function setLeft(die: string, total: number, v: number | undefined) {
  edit(x => {
    const spent = Math.min(total, Math.max(0, total - (v ?? total)))
    const m = { ...(x.hitDiceSpent ?? {}) }
    if (spent) m[die] = spent; else delete m[die]
    if (Object.keys(m).length) x.hitDiceSpent = m; else delete x.hitDiceSpent
  })
}

// ---- rests: what came back, with Undo (a stray click at the table), then the rest screen ----
function restNow(kind: 'short' | 'long') {
  if (ro.value) return
  const before = snapSheet(props.pc)
  rolls.value = kind === 'long' ? longRest(props.pc) : shortRest(props.pc)
  const what = restSummary(props.pc, before, kind)
  noteUndo(what, () => { restoreSheet(props.pc, before)(); rolls.value = []; resting.value = '' })
  restKind.value = kind
  // the rest screen, after any rest: what came back, Hit Dice to spend, the features used now, a ration
  resting.value = what
}
const restKind = ref<'short' | 'long'>('short')
/** The rest screen, open with what the rest gave back. */
const resting = ref('')
/** Item charges a rest gives back by a dice roll: the player rolls and types the number. */
const rolls = ref<RegainRoll[]>([])
function addCharges(r: RegainRoll, v: string | number) {
  if (!rolls.value.includes(r)) return
  const n = Math.max(0, Number(v) || 0)
  if (n) edit(x => addRolledCharges(x, r, n))
  rolls.value = rolls.value.filter(x => x !== r)
}
</script>

<template>
  <div class="cs-hp cs-dice">
    <!-- the character's conditions (shared with the combat tracker), with what they do -->
    <ConditionsBar class="cs-dice-conds" :pc="pc" :s="s" />
    <!-- Hit Dice: not with one kind of rest (Shadowdark) -->
    <div v-if="!oneRest(pc)" class="cs-hitdice">
      <span class="cs-label">Hit dice</span>
      <div v-for="p in pools" :key="p.die" class="cs-hp-row">
        <input v-flash="p.total - p.spent" type="number" min="0" :max="p.total" :value="p.total - p.spent" :disabled="ro" :title="`${p.die} left`" :aria-label="`${p.die} left`" @change="setLeft(p.die, p.total, num($event))" />
        <span class="muted">/ {{ p.total }}</span>
        <b class="cs-die-label">{{ p.die }}</b>
      </div>
    </div>
    <div class="cs-rests">
      <button v-if="!oneRest(pc)" class="cs-rest" :disabled="ro" :title="`A short rest (${restLengths(pc).short}): features, pact slots and item spells that recharge on a short rest come back; then spend Hit Dice`" @click="restNow('short')">Short rest</button>
      <div v-if="rolls.length" class="cs-regain">
        <div v-for="r in rolls" :key="r.i" class="cs-regain-row small">Roll <b>{{ r.dice }}</b> for {{ r.name }}'s charges:
          <input type="number" min="0" class="effect-value" placeholder="?" :aria-label="`${r.name}: charges rolled`" @keydown.enter="addCharges(r, ($event.target as HTMLInputElement).value)" @change="addCharges(r, ($event.target as HTMLInputElement).value)" />
          <button type="button" class="link-btn" title="Skip" @click="rolls = rolls.filter(x => x !== r)"><Ico n="close" /></button></div>
      </div>
      <button v-if="oneRest(pc)" class="cs-rest" :disabled="ro" :title="`A rest (${restLengths(pc).long}): full HP, no temp HP, lost spells and everything that recharges on a rest back`" @click="restNow('long')">Rest</button>
      <button v-else class="cs-rest" :disabled="ro" :title="`A long rest (${restLengths(pc).long}): ${longRestHeals(pc) ? 'full HP' : 'no HP by itself (spend Hit Dice)'}, no temp HP, every spell slot, ${rule('hitDiceLongRest', pc) === 'half' ? 'half your' : 'all'} Hit Dice back, and one level of exhaustion off`" @click="restNow('long')">Long rest</button>
    </div>
    <ShortRestModal v-if="resting" :pc="pc" :s="s" :summary="resting" :kind="restKind" :rolls="rolls" @charges="addCharges" @close="resting = ''" />
  </div>
</template>
