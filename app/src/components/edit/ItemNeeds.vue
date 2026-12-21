<script setup lang="ts">
// What an item needs, on its Edit form (right column): whether it requires attunement, then who can use it — anyone,
// or only some characters, each check added on its own (RequirementChecks: a class or any spellcaster, a species,
// minimum scores, a skill, a note for anything else). A character who doesn't fit can't equip it, or attune to it if it
// needs attunement (requirements.ts); heavy armor's Strength only slows (it's set with the armor, so it isn't shown here).
import { ask } from '../../app/ask'
import { computed, ref } from 'vue'
import type { Entry, Requirements } from '../../model/types'
import { changed } from '../../data/edit'
import { describeRequirements } from '../../character/requirements'
import { ITEM_CHECKS, checkHas, tidyRequirements, type Score } from '../../character/requirementChecks'
import RequirementChecks from './RequirementChecks.vue'
import SegButtons from '../ui/SegButtons.vue'

// noAttune: the shown rule preset has no attunement (Shadowdark): its switch isn't shown
const props = defineProps<{ e: Entry; noAttune?: boolean }>()
const f = computed(() => props.e.fields)
const req = computed<Requirements>(() => f.value.requirements ?? {})
/** A score that's not heavy armor's Strength (set with the armor). */
const shownScore = (x: Score) => !(f.value.armorType === 'Heavy' && x.ability === 'str')
/** Checks other than heavy armor's Strength. */
const someone = computed(() => ITEM_CHECKS.some(c => checkHas(req.value, c, shownScore)))
const restricted = ref(someone.value)
/** At its defaults (anyone, no attunement) it's one line until "change" opens the controls. */
const editing = ref(!!f.value.attunement || someone.value)

function setRequirements(r: Requirements | undefined) { if (r) f.value.requirements = r; else delete f.value.requirements; changed(props.e) }
async function setRestricted(on: boolean) {
  if (!on && someone.value) {
    if (!(await ask({ title: 'Let anyone use it?', text: `What it needs is removed: ${describeRequirements(props.e)}.`, yes: 'Let anyone use it', danger: true }))) return
    setRequirements(tidyRequirements({ scores: (req.value.scores ?? []).filter(x => !shownScore(x)) }))
  }
  restricted.value = on
}
const WHO = [{ value: false, label: 'Anyone' }, { value: true, label: 'Only some characters' }]
function toggleAttune() { if (f.value.attunement) delete f.value.attunement; else f.value.attunement = true; changed(props.e) }
</script>

<template>
  <p v-if="!editing" class="small item-needs-line">Anyone can use it{{ noAttune ? '' : ', no attunement' }} · <button type="button" class="link-btn" @click="editing = true">change</button></p>
  <div v-else class="feat-prereqs item-needs">
    <label v-if="!noAttune" class="check-chip fp-switch"><input type="checkbox" role="switch" :checked="!!f.attunement" @change="toggleAttune" /> <b>Requires attunement</b></label>
    <span class="muted small">Who can use it{{ f.attunement && !noAttune ? ' (attune to it)' : ' (equip it)' }}:</span>
    <SegButtons class="fp-mode" :model-value="restricted" :options="WHO" label="Who can use it" @update:model-value="setRestricted" />
    <RequirementChecks v-if="restricted" :model-value="f.requirements" :checks="ITEM_CHECKS" :shown-score="shownScore" :lead="['Who may use it?', 'Add another:']" @update:model-value="setRequirements" />
  </div>
</template>
