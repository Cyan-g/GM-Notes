<script setup lang="ts">
// At the top of the play sheet: the conditions the character has (the same list as their combatant's in the tracker),
// each with its icon and ✕, more from the menu, and the exhaustion level as the ruleset counts it. What each one does
// shows when the mouse is on its chip. The sheet's numbers already count what they change (conditions.ts).
import Dropdown from '../ui/Dropdown.vue'
import { useReadOnlyShared as useReadOnly } from '../../composables/useReadOnly'
import { computed } from 'vue'
import type { CharacterSheet, Entry } from '../../model/types'
import { editSheet } from '../../character/sheetData'
import { rule } from '../../rules/rules'
import { exhaustionText, setConditions } from '../../character/conditions'
import { conditionIdsFor, conditionName, conditionStyle, conditionText, conditionTone } from '../../rules/conditionList'
import ConditionIcon from '../ui/ConditionIcon.vue'

const props = defineProps<{ pc: Entry; s: CharacterSheet }>()
/** Nothing changes in a read-only world, nor on a character that's read-only here (a player's, at the GM's). */
const ro = useReadOnly()
const list = computed(() => props.s.conditions ?? [])
const missing = computed(() => conditionIdsFor(props.pc).filter(x => !list.value.includes(x)))
const level = computed(() => Math.max(1, Math.min(6, props.s.exhaustion ?? 1)))

function set(next: string[], exhaustion?: number) { if (!ro.value) editSheet(props.pc, x => setConditions(props.pc, x, next, exhaustion)) }
function add(ev: Event) {
  const sel = ev.target as HTMLSelectElement
  if (sel.value) set([...list.value, sel.value], sel.value === 'Exhaustion' ? 1 : undefined)
  sel.value = ''
}
const remove = (x: string) => set(list.value.filter(y => y !== x), x === 'Exhaustion' ? 0 : undefined)
const step = (d: number) => set(list.value, Math.max(1, Math.min(6, level.value + d)))

/** What a condition does (exhaustion: at its level, as the active ruleset has it), for its chip's tooltip. */
const what = (x: string) => (x === 'Exhaustion' ? `Level ${level.value} (${rule('exhaustion', props.pc)} rules): ${exhaustionText(level.value, props.pc)}` : conditionText(x, props.pc))
</script>

<template>
  <div class="cs-conds" :class="{ empty: !list.length }">
    <div class="conds">
      <span v-for="x in list" :key="x" class="cond-chip" :style="conditionStyle(x, pc)" :class="['tone-' + conditionTone(x, pc), { tip: !!what(x) }]" :data-tip="what(x) ? `${conditionName(x, pc)}: ${what(x)}` : undefined">
        <ConditionIcon :name="x" :who="pc" />{{ conditionName(x, pc) }}
        <span v-if="x === 'Exhaustion'" class="cs-exh">
          <button type="button" class="cond-x" :disabled="ro || level <= 1" title="One level less" @click="step(-1)">−</button>
          <b>{{ level }}</b>
          <button type="button" class="cond-x" :disabled="ro || level >= 6" title="One level more" @click="step(1)">+</button>
        </span>
        <button type="button" class="cond-x" :disabled="ro" :title="`Remove ${conditionName(x, pc)}`" @click="remove(x)"><Ico n="close" /></button>
      </span>
      <Dropdown v-if="!ro" class="cond-add" aria-label="Add a condition" @change="add">
        <option value="">+ Condition</option>
        <option v-for="x in missing" :key="x" :value="x">{{ conditionName(x, pc) }}</option>
      </Dropdown>
    </div>
  </div>
</template>
