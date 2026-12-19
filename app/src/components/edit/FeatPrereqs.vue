<script setup lang="ts">
// A feat's prerequisites on its Edit page, step by step: first whether it has any; then whether they're only written
// (shown on the card, not checked) or checked by the app (level-up greys the feat out); then, when checked, each
// check added on its own (RequirementChecks) — a level and the feats it needs (fields of the feat's own), then minimum
// scores, spellcasting, a feature, a class, a race, a skill, armor training.
import { ask } from '../../app/ask'
import { computed, ref } from 'vue'
import type { Entry, Requirements } from '../../model/types'
import { TYPES } from '../../model/schema'
import { changed } from '../../data/edit'
import { describeRequirements } from '../../character/requirements'
import { FEAT_CHECKS } from '../../character/requirementChecks'
import { inputNumberOr } from '../../app/dom'
import FieldInput from './FieldInput.vue'
import RequirementChecks from './RequirementChecks.vue'
import SegButtons from '../ui/SegButtons.vue'

const props = defineProps<{ e: Entry }>()
const f = computed(() => props.e.fields)
const requiresDef = TYPES.feat.fields.find(x => x.key === 'requires')!

/** What's checked: a level, needed feats, or any requirement. */
const checks = computed(() => !!f.value.level || !!(f.value.requires as string[] | undefined)?.length || !!f.value.requirements)
const has = computed(() => checks.value || !!f.value.prerequisite || opened.value)
const opened = ref(false)
const mode = ref<'written' | 'checked'>(checks.value || !f.value.prerequisite ? 'checked' : 'written')

function clearChecks() { delete f.value.level; delete f.value.requires; delete f.value.requirements }
async function setOn(on: boolean) {
  if (on) { opened.value = true; return }
  const what = [f.value.prerequisite, describeRequirements(props.e), f.value.level && `level ${f.value.level}`].filter(Boolean).join(', ')
  if (what && !(await ask({ title: "Remove this feat's prerequisites?", text: `${what}.`, yes: 'Remove them', danger: true }))) return
  opened.value = false
  clearChecks(); delete f.value.prerequisite
  changed(props.e)
}
async function setMode(m: 'written' | 'checked') {
  if (m === mode.value) return
  if (m === 'written' && checks.value) {
    // keep what it said: the checks become the written line
    const text = [f.value.level && `Level ${f.value.level}+`, describeRequirements(props.e)].filter(Boolean).join(', ')
    if (!(await ask({ title: 'Stop checking these prerequisites?', text: 'They stay on the card as written text.', yes: 'Stop checking' }))) return
    if (!f.value.prerequisite && text) f.value.prerequisite = text
    clearChecks()
    changed(props.e)
  }
  mode.value = m
}
const MODES = [
  { value: 'written' as const, label: 'Written only', title: "Shown on the card; the app doesn't check them" },
  { value: 'checked' as const, label: 'Checked by the app', title: "Level-up greys the feat out for characters who don't meet them" },
]
function setText(v: string) { if (v.trim()) f.value.prerequisite = v.trim(); else delete f.value.prerequisite; changed(props.e) }

// ---- the feat's own checks, beside its Requirements: a level and the feats it needs ----
const extra = computed(() => [
  { id: 'level', label: 'Level', hint: 'a character level (General feats: 4, Epic Boons: 19)', has: !!f.value.level },
  { id: 'feats', label: 'Another feat', hint: 'feats the character must have first', has: !!(f.value.requires as string[] | undefined)?.length },
])
function openExtra(id: string) { if (id === 'level') { f.value.level = f.value.category === 'Epic Boon' ? 19 : 4; changed(props.e) } }
function closeExtra(id: string) {
  if (id === 'level') delete f.value.level
  else delete f.value.requires
  changed(props.e)
}
function setLevel(ev: Event) { const n = inputNumberOr(ev, undefined, { min: 1, max: 20, whole: true }); if (n) f.value.level = n; else delete f.value.level; changed(props.e) }
function setRequirements(r: Requirements | undefined) { if (r) f.value.requirements = r; else delete f.value.requirements; changed(props.e) }
</script>

<template>
  <div class="feat-prereqs">
    <label class="check-chip fp-switch"><input type="checkbox" role="switch" :checked="has" @change="setOn(($event.target as HTMLInputElement).checked)" /> <b>This feat has prerequisites</b></label>

    <template v-if="has">
      <SegButtons class="fp-mode" :model-value="mode" :options="MODES" label="Prerequisites" @update:model-value="setMode" />

      <label v-if="mode === 'written'" class="fp-text">Prerequisite <input :value="String(f.prerequisite ?? '')" placeholder="e.g. Level 4+, Strength 13+" @change="setText(($event.target as HTMLInputElement).value)" />
        <small class="muted">Shown on the card as written; not checked.</small></label>

      <template v-else>
        <RequirementChecks :model-value="f.requirements" :checks="FEAT_CHECKS" :extra="extra" :lead="['What does it need?', 'Add another check:']" @update:model-value="setRequirements" @open="openExtra" @close="closeExtra">
          <template #level><input type="number" min="1" max="20" class="effect-value" :value="f.level ?? ''" aria-label="Level" @change="setLevel" /> <span class="muted small">or higher</span></template>
          <template #feats><FieldInput :def="requiresDef" :entry="e" /></template>
        </RequirementChecks>
        <label class="fp-text">As written <small class="muted">(optional: shown on the card instead of the checks' own words)</small>
          <input :value="String(f.prerequisite ?? '')" :placeholder="[f.level && `Level ${f.level}+`, describeRequirements(e)].filter(Boolean).join(', ') || 'e.g. Strength or Dexterity 13+'" @change="setText(($event.target as HTMLInputElement).value)" /></label>
      </template>
    </template>
  </div>
</template>
