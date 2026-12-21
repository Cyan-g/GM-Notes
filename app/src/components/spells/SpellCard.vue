<script setup lang="ts">
// A spell as it reads in a spellbook.
import { className } from '../../character/classRules'
import { computed } from 'vue'
import { optionLabel } from '../../data/store'
import type { Entry } from '../../model/types'
import { describe } from '../../entries/describe'
import MarkdownView from '../entry/MarkdownView.vue'
import { activeEffectsOf, areaOf, areaText, growthText, rollText, rollsOf, saveText } from '../../spells/spells'
import { describeEffects } from '../../character/effects'
import UpcastTable from './UpcastTable.vue'
import EntryLink from '../entry/EntryLink.vue'
import { summonCount, summonsOf } from '../../combat/summons'
import TsRuler from './TsRuler.vue'

/** `upcast`: the rolls at each slot level (or character level, a cantrip) under them, on the spell's own page. */
const props = defineProps<{ e: Entry; upcast?: boolean }>()
const rolls = computed(() => rollsOf(props.e))
const active = computed(() => describeEffects(activeEffectsOf(props.e)))
const f = computed(() => props.e.fields)
/** Its area of effect, set or as its text says it (for measuring it in TaleSpire). */
const area = computed(() => areaOf(props.e))
/** The creatures it calls, and how many at its own level (Animate Dead's 1, +2 per level above). */
const calls = computed(() => summonsOf(props.e))
const callCount = computed(() => summonCount(props.e, Number(f.value.level) || 0))
const components = computed(() => [f.value.verbal && 'V', f.value.somatic && 'S', f.value.material && `M (${f.value.material === 'yes' ? 'material' : f.value.material})`].filter(Boolean).join(', '))
const grid = computed(() => ([
  ['Casting time', [f.value.castingTime, f.value.ritual && '(ritual)'].filter(Boolean).join(' ')],
  ['Range', [f.value.range, areaText(f.value.area) && `(${areaText(f.value.area)})`].filter(Boolean).join(' ')],
  ['Components', components.value],
  ['Duration', [f.value.concentration && 'Concentration,', f.value.duration].filter(Boolean).join(' ')],
] as [string, string][]))
import { conditionName } from '../../rules/conditionList'
</script>

<template>
  <div class="spell-card">
    <div class="sc-line">{{ describe(e) }}<template v-if="f.spellType"> · {{ optionLabel('spell.spellType', f.spellType) }}</template><template v-if="f.savingThrow"> · {{ saveText(e) }}</template></div>
    <div class="sc-grid">
      <div v-for="[k, v] in grid" :key="k"><b>{{ k }}</b><span>{{ v || '—' }}</span></div>
    </div>
    <TsRuler v-if="area" :area="area" />
    <MarkdownView v-if="f.summary" class="sc-text" :source="String(f.summary)" />
    <!-- what it rolls, causes and does while active, as data -->
    <div v-if="rolls.length || f.conditions?.length || active.length || calls.length" class="sc-data">
      <div v-if="calls.length" class="small"><span class="muted">{{ callCount ? `Summons ${callCount}${f.summonCountUp ? ` (+${f.summonCountUp} per level above)` : ''}, any of` : calls.length > 1 ? 'Summons one of' : 'Summons' }}:</span> <template v-for="(c, i) in calls" :key="c.id"><template v-if="i">, </template><EntryLink :id="c.id" /></template></div>
      <div v-for="(r, i) in rolls" :key="i"><b>{{ rollText(e, r) }}</b><span v-if="r.note" class="muted">, {{ r.note }}</span><span v-if="growthText(e, r)" class="muted small"> ({{ growthText(e, r) }})</span></div>
      <div v-if="f.conditions?.length" class="small"><span class="muted">Can cause:</span> <span class="chips"><span v-for="c in f.conditions" :key="c" class="chip">{{ conditionName(c) }}</span></span></div>
      <div v-if="active.length" class="small"><span class="muted">While active:</span> <span class="chips"><span v-for="(x, i) in active" :key="i" class="chip">{{ x }}</span></span></div>
      <UpcastTable v-if="upcast" :e="e" />
    </div>
    <div v-if="f.classes?.length" class="sc-classes"><span class="muted small">Classes:</span> <span class="chips"><span v-for="c in f.classes" :key="c" class="chip">{{ className(c) }}</span></span></div>
  </div>
</template>
