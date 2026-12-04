<script setup lang="ts">
// The play sheet's conditions and Hit Dice card: the conditions bar, the Hit Dice as pips like Uses (not with one kind
// of rest), item charges to roll after a rest, and the rest screen. The rests themselves are asked for from the sheet
// header's menu (EntryHeader: ui.rest), and happen here, with their Undo note.
// Split out of CharacterSheet.vue.
import { computed, ref, watch } from 'vue'
import { ui } from '../../app/ui'
import type { CharacterSheet, Entry } from '../../model/types'
import { useReadOnly } from '../../composables/useReadOnly'
import { changed } from '../../data/edit'
import { hitDiceOf } from '../../character/sheet'
import { longRest, restSummary, shortRest } from '../../character/rest'
import { sheetOrBlank, sheetToEdit } from '../../character/sheetData'
import { noteUndo, restoreSheet, snapSheet } from '../../app/undoNote'
import { addRolledCharges, type RegainRoll } from '../../items/items'
import { oneRest } from '../../rules/rules'
import ConditionsBar from './ConditionsBar.vue'
import ShortRestModal from './ShortRestModal.vue'

const props = defineProps<{ pc: Entry }>()
const ro = useReadOnly()
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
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
// a rest from the header's menu (Short rest, Long rest, Rest): taken here, where the sheet and its rest screen are
watch(() => ui.rest, r => { if (r && r.id === props.pc.id) { ui.rest = null; restNow(oneRest(props.pc) ? 'long' : r.kind) } }, { immediate: true })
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
      <!-- one row per die size, a pip per die like Uses: filled while left; a click spends one or gives it back (the
           healing is rolled in the Short rest screen) -->
      <div v-for="p in pools" :key="p.die" class="cs-use cs-hd-row" :title="`${p.die}: ${p.total - p.spent} of ${p.total} left`">
        <b class="cs-use-name">{{ p.die }}</b>
        <span class="sp-uses">
          <button v-for="k in p.total" :key="k" type="button" class="pip" :class="{ on: k <= p.total - p.spent }" :disabled="ro" :title="k <= p.total - p.spent ? 'Spend one' : 'Get one back'" :aria-label="`${p.die} ${k}`" @click="setLeft(p.die, p.total, k <= p.total - p.spent ? p.total - p.spent - 1 : p.total - p.spent + 1)" />
        </span>
        <span v-flash="p.total - p.spent" class="small muted">{{ p.total - p.spent }}/{{ p.total }}</span>
      </div>
    </div>
    <div v-if="rolls.length" class="cs-rests">
      <div v-if="rolls.length" class="cs-regain">
        <div v-for="r in rolls" :key="r.i" class="cs-regain-row small">Roll <b>{{ r.dice }}</b> for {{ r.name }}'s charges:
          <input type="number" min="0" class="effect-value" placeholder="?" :aria-label="`${r.name}: charges rolled`" @keydown.enter="addCharges(r, ($event.target as HTMLInputElement).value)" @change="addCharges(r, ($event.target as HTMLInputElement).value)" />
          <button type="button" class="link-btn" title="Skip" @click="rolls = rolls.filter(x => x !== r)"><Ico n="close" /></button></div>
      </div>
    </div>
    <ShortRestModal v-if="resting" :pc="pc" :s="s" :summary="resting" :kind="restKind" :rolls="rolls" @charges="addCharges" @close="resting = ''" />
  </div>
</template>
