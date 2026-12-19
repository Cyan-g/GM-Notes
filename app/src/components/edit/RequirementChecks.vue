<script setup lang="ts">
// The checks of a Requirements field (requirementChecks.ts), each a part added on its own (useParts: its "＋" button,
// its × asks before clearing what it held): minimum scores (all of them or one is enough), spellcasting, a feature, a
// class, a species, a skill, armor training, a note. A feat's prerequisites, an item's "who can use it" and the field in
// any other form all use it. `extra`: parts the form keeps outside the field (a feat's level and needed feats), drawn in
// the slot named after each and opened or closed by the form; `shownScore` hides scores set elsewhere (heavy armor's
// Strength), which stay when the scores are cleared.
import { computed } from 'vue'
import { useParts } from '../../composables/useParts'
import { classOptions } from '../../character/classRules'
import { featureNames } from '../../character/species'
import { ARMOR_TRAINING, checkHas, checkLabel, tidyRequirements, type Check, type Req, type Score } from '../../character/requirementChecks'
import { ABILITIES, SKILLS } from '../../model/dnd'
import type { Requirements } from '../../model/types'
import { inputNumberOr, inputValue as val } from '../../app/dom'
import Dropdown from '../ui/Dropdown.vue'
import SegButtons from '../ui/SegButtons.vue'
import ProfChips from '../sheet/ProfChips.vue'
import EntryRefChips from './EntryRefChips.vue'
import PartRow from './PartRow.vue'
import AddPartsBar from './AddPartsBar.vue'

interface Extra { id: string; label: string; hint: string; has: boolean }
const model = defineModel<Requirements | undefined>()
const props = defineProps<{
  checks: readonly Check[]
  extra?: Extra[]
  shownScore?: (s: Score) => boolean
  /** The Add row's lead: before any part shows, and after. */
  lead?: [string, string]
}>()
const emit = defineEmits<{ open: [id: string]; close: [id: string] }>()

const r = computed<Req>(() => model.value ?? {})
const put = (p: Partial<Req>) => { model.value = tidyRequirements({ ...r.value, ...p }) }
const shown = (s: Score) => props.shownScore?.(s) ?? true
const extraOf = (k: string) => props.extra?.find(x => x.id === k)
const labelOf = (k: string) => extraOf(k) ?? checkLabel(k as Check)

const keys = computed(() => [...(props.extra ?? []).map(x => x.id), ...props.checks])
const has = (k: string) => extraOf(k)?.has ?? checkHas(r.value, k as Check, shown)
const { shown: parts, addable, open, close } = useParts(keys, has, {
  confirmClose: k => `Remove the ${labelOf(k).label.toLowerCase()} check?`,
  onClose: k => {
    if (extraOf(k)) emit('close', k)
    else if (k === 'scores') put({ scores: (r.value.scores ?? []).filter(s => !shown(s)) })
    else put({ [k]: undefined })
  },
})
function add(k: string) {
  open(k)
  if (extraOf(k)) emit('open', k)
  else if (k === 'scores') addScore()
  else if (k === 'spellcaster') put({ spellcaster: true })
}

// ---- minimum scores ----
const scores = computed(() => (r.value.scores ?? []).map((x, i) => ({ x, i })).filter(({ x }) => shown(x)))
/** The first ability no score asks for yet; none left, no "+ Score". */
const nextAbility = computed(() => ABILITIES.find(a => !(r.value.scores ?? []).some(s => s.ability === a.key))?.key)
const addScore = () => { if (nextAbility.value) put({ scores: [...(r.value.scores ?? []), { ability: nextAbility.value, min: 13 }] }) }
const setScore = (i: number, p: Partial<Score>) => put({ scores: (r.value.scores ?? []).map((x, k) => (k === i ? { ...x, ...p } : x)) })
const ANY_SCORE = [{ value: false, label: 'all of them' }, { value: true, label: 'one of them is enough' }]
const skillOptions = SKILLS.map(s => ({ id: s.name, label: s.name }))
</script>

<template>
  <div class="req-checks">
    <PartRow v-for="k in parts" :key="k" :label="labelOf(k).label" :label-title="labelOf(k).hint" @remove="close(k)">
      <div class="rc-value">
        <slot v-if="extraOf(k)" :name="k" />
        <template v-else-if="k === 'scores'">
          <span v-for="{ x, i } in scores" :key="i" class="req-score">
            <Dropdown :value="x.ability" aria-label="Ability" @change="setScore(i, { ability: val($event) as Score['ability'] })"><option v-for="a in ABILITIES" :key="a.key" :value="a.key">{{ a.label }}</option></Dropdown>
            <input type="number" min="1" max="30" class="effect-value" :value="x.min" aria-label="Minimum" @change="setScore(i, { min: inputNumberOr($event, 13, { min: 1, max: 30, whole: true }) })" />+
            <button type="button" class="x" :title="`Remove ${x.ability.toUpperCase()}`" @click="put({ scores: (r.scores ?? []).filter((_, n) => n !== i) })"><Ico n="close" /></button>
          </span>
          <button v-if="nextAbility" type="button" class="chip-btn" @click="addScore"><Ico n="plus" /> Score</button>
          <SegButtons v-if="(r.scores?.length ?? 0) > 1" :model-value="!!r.anyScore" :options="ANY_SCORE" label="Which scores" @update:model-value="v => put({ anyScore: v || undefined })" />
        </template>
        <span v-else-if="k === 'spellcaster'" class="small">The character can cast spells (a Spellcasting or Pact Magic feature){{ r.classes?.length ? ', or has one of the classes' : '' }}.</span>
        <ProfChips v-else-if="k === 'features'" :values="r.features ?? []" :suggest="featureNames()" :create="(x: string) => x" placeholder="e.g. Fighting Style…" @change="v => put({ features: v })" />
        <ProfChips v-else-if="k === 'classes'" :values="r.classes ?? []" :suggest="classOptions" placeholder="Add a class…" @change="v => put({ classes: v })" />
        <EntryRefChips v-else-if="k === 'races'" :ids="r.races ?? []" :types="['race']" placeholder="Add a race (subraces count)…" @change="v => put({ races: v })" />
        <ProfChips v-else-if="k === 'skills'" :values="r.skills ?? []" :suggest="skillOptions" placeholder="Add a skill…" @change="v => put({ skills: v })" />
        <ProfChips v-else-if="k === 'armor'" :values="r.armor ?? []" :toggles="ARMOR_TRAINING" @change="v => put({ armor: v })" />
        <input v-else-if="k === 'note'" class="effect-text" :value="r.note ?? ''" placeholder="e.g. only its rightful owner (not checked)" @change="put({ note: val($event).trim() })" />
      </div>
    </PartRow>
    <AddPartsBar class="npc-add" :parts="addable" :lead="lead?.[parts.length ? 1 : 0]" :label="k => labelOf(k).label" :title="k => labelOf(k).hint" @add="add" />
  </div>
</template>
