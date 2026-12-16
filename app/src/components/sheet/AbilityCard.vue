<script setup lang="ts">
// The six abilities of a character whose preset has no skills and no saving throws (Shadowdark, rules.ts
// abilitiesBeside): name, modifier and score in a small card above the attacks, where the sheet would have six big
// cards. On the Edit page (`build`) the scores are typed here. On a narrow window the side column drops below the
// sheet, so the sheet puts a second copy in its own column (`.ab-narrow`) and the side's (`.ab-wide`) hides.
import { computed } from 'vue'
import type { CharacterSheet, Entry } from '../../model/types'
import { ABILITIES, mod, signed, type Ability } from '../../model/dnd'
import { gearTotals, scoreBreakdown, scoreWith } from '../../character/effects'
import { sheetOrBlank, sheetToEdit } from '../../character/sheetData'
import { changed } from '../../data/edit'
import { useReadOnly } from '../../composables/useReadOnly'

const props = defineProps<{ pc: Entry; build?: boolean }>()
const ro = useReadOnly()
const typed = computed(() => !!props.build && !ro.value)
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const gt = computed(() => gearTotals(props.pc, s.value))
const scoreOf = (a: Ability) => scoreWith(s.value, a, gt.value)
/** What raises or lowers a score beyond the one set (gear, an ancestry, a talent), for the modifier's tooltip. */
const scoreTip = (a: Ability) => scoreBreakdown(s.value, a, gt.value)
function setScore(a: Ability, ev: Event) {
  if (!typed.value) return
  const v = (ev.target as HTMLInputElement).value.trim()
  sheetToEdit(props.pc).abilities[a] = v === '' ? 10 : Number(v)
  changed(props.pc)
}
</script>

<template>
  <div class="card ab-card">
    <h3>Abilities</h3>
    <div class="ab-grid">
      <div v-for="a in ABILITIES" :key="a.key" class="ab-cell">
        <span class="cs-short" :title="a.label">{{ a.short }}</span>
        <b v-flash="mod(scoreOf(a.key))" class="cs-mod" :class="{ 'gear-mod': scoreTip(a.key), 'gear-down': scoreOf(a.key) < (s.abilities[a.key] ?? 10), tip: scoreTip(a.key) }" :data-tip="scoreTip(a.key)">{{ signed(mod(scoreOf(a.key))) }}</b>
        <input v-if="typed" class="ab-score" type="number" min="1" max="30" :value="s.abilities[a.key]" :title="`${a.label} score`" @change="setScore(a.key, $event)" />
        <span v-else v-flash="scoreOf(a.key)" class="ab-score" :title="`${a.label} score`">{{ scoreOf(a.key) }}</span>
      </div>
    </div>
  </div>
</template>
