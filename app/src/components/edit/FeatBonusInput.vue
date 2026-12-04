<script setup lang="ts">
// A feat's ability score increase: most are "+1 to one of these" (Grappler: Strength or Dexterity; an Epic Boon: any,
// up to 30), set here in one row; anything else in the full editor. A preview shows the player's + buttons.
import Dropdown from '../ui/Dropdown.vue'
import { computed, ref } from 'vue'
import type { AbilityBonus } from '../../model/types'
import type { BonusChoice } from '../../character/abilityBonus'
import { ABILITY_KEYS, type Ability } from '../../model/dnd'
import AbilityBonusInput from './AbilityBonusInput.vue'
import SpreadPicker from '../ui/SpreadPicker.vue'
import SegButtons from '../ui/SegButtons.vue'
import AbilityPicker from '../ui/AbilityPicker.vue'

const model = defineModel<AbilityBonus | undefined>()
/** "+1 to one of these": its abilities (empty: any), if the increase is that. */
const simple = computed<Ability[] | undefined>(() => {
  const b = model.value
  if (!b) return undefined
  const p = b.pick ?? []
  const ok = p.length === 1 && p[0].amount === 1 && (p[0].count ?? 1) === 1 && !b.orPick?.length && !(b.fixed && Object.values(b.fixed).some(Boolean))
  return ok ? ((p[0].among ?? []) as Ability[]) : undefined
})
const mode = ref<'one' | 'custom' | 'none'>(!model.value ? 'none' : simple.value ? 'one' : 'custom')
const among = ref<Ability[]>(simple.value ?? [])
const max = ref<number>(model.value?.max ?? 20)
function save() {
  model.value = { pick: [{ amount: 1, ...(among.value.length && among.value.length < 6 ? { among: [...among.value] } : {}) }], max: max.value }
}
function setMode(m: 'one' | 'custom' | 'none') {
  mode.value = m
  if (m === 'none') model.value = undefined
  else if (m === 'one' && !simple.value) save()
}
function setAmong(l: Ability[]) { among.value = l; save() }
const MODES = [{ value: 'none' as const, label: 'None' }, { value: 'one' as const, label: '+1 to one of these' }, { value: 'custom' as const, label: 'Custom' }]
const TEN = Object.fromEntries(ABILITY_KEYS.map(a => [a, 10])) as Record<Ability, number>
const preview = ref<BonusChoice>({ picks: [] })
</script>

<template>
  <div class="feat-bonus">
    <SegButtons :model-value="mode" :options="MODES" label="Ability score increase" @update:model-value="setMode" />
    <div v-if="mode === 'one'" class="cb-line">
      <AbilityPicker :model-value="among" sorted label="The abilities" @update:model-value="setAmong" />
      <span class="muted small">{{ among.length ? '' : 'none ticked: any ability' }}</span>
      <label class="small">max <Dropdown :value="max" @change="max = Number(($event.target as HTMLSelectElement).value); save()"><option :value="20">20</option><option :value="30">30 (Epic Boon)</option></Dropdown></label>
    </div>
    <AbilityBonusInput v-else-if="mode === 'custom'" v-model="model" />
    <div v-if="model?.pick?.length || model?.orPick?.length" class="rb-preview">
      <span class="muted small">What the player sees (on scores of 10):</span>
      <SpreadPicker :key="JSON.stringify(model)" v-model="preview" :bonus="model!" :scores="TEN" />
    </div>
  </div>
</template>
