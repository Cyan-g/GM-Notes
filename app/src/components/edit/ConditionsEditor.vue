<script setup lang="ts">
// Archive → Ruleset → Conditions: the active preset's conditions (conditionList.ts), one row each with its icon, name
// and what it does on the sheet; open a row to change its name, rule text, icon and effects. New ones are added at the
// end; the ones the app itself works with (exhaustion, 0 HP, concentration) can be changed but not removed. A removed
// condition stays on whoever has it, as plain text.
import { ask, tell } from '../../app/ask'
import Dropdown from '../ui/Dropdown.vue'
import ConditionIcon from '../ui/ConditionIcon.vue'
import SegButtons from '../ui/SegButtons.vue'
import AbilityPicker from '../ui/AbilityPicker.vue'
import { computed, nextTick, ref } from 'vue'
import { CONDITION_SVG } from '../../icons/conditions'
import type { Ability } from '../../model/dnd'
import { CONDITION_TONES, FIXED_CONDITIONS, STANDARD_CONDITIONS, conditionDefs, conditionsChanged, saveConditions, toneOf, type ConditionDef } from '../../rules/conditionList'
import { inputValue as val } from '../../app/dom'

const props = defineProps<{ ro: boolean; q?: string }>()
const open = ref<string | null>(null)
const ICONS = Object.keys(CONDITION_SVG).map(key => ({ key, title: key }))
const MODE = { adv: 'advantage', dis: 'disadvantage' } as const

/** The rows the search finds (all while it's empty). */
const rows = computed(() => {
  const words = (props.q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  return conditionDefs.value.filter(c => words.every(w => `${c.name} ${c.text}`.toLowerCase().includes(w)))
})

/** What a condition does on the sheet, in a few words. */
function summary(c: ConditionDef): string {
  if (c.id === 'Exhaustion') return 'levels as the Exhaustion rule says'
  const out: string[] = []
  if (c.attack) out.push(`attacks at ${MODE[c.attack]}`)
  if (c.against) out.push(`attacked at ${MODE[c.against]}`)
  if (c.checks) out.push('checks at disadvantage')
  if (c.saves) out.push(`${c.saves.abilities.map(a => a.toUpperCase()).join(', ')} saves ${c.saves.mode === 'fail' ? 'fail' : 'at disadvantage'}`)
  if (c.speed0) out.push('speed 0')
  if (c.incapacitating) out.push('incapacitating')
  if (c.longRest) out.push('ends on a long rest')
  return out.join(' · ')
}

function change(id: string, patch: Partial<ConditionDef>) {
  saveConditions(conditionDefs.value.map(c => {
    if (c.id !== id) return c
    const next = { ...c, ...patch }
    for (const k of Object.keys(patch) as (keyof ConditionDef)[]) if (patch[k] === undefined) delete next[k]
    return next
  }))
}
const nameTaken = (name: string, id?: string) => conditionDefs.value.some(c => c.id !== id && (c.name.toLowerCase() === name.toLowerCase() || c.id.toLowerCase() === name.toLowerCase()))
function rename(c: ConditionDef, ev: Event) {
  const el = ev.target as HTMLInputElement, name = el.value.trim()
  if (!name || nameTaken(name, c.id)) { if (name) void tell(`There's already a condition called “${name}”.`); el.value = c.name; return }
  change(c.id, { name })
}
function setSaves(c: ConditionDef, abilities: Ability[]) {
  change(c.id, { saves: abilities.length ? { abilities, mode: c.saves?.mode ?? 'dis' } : undefined })
}
/** The colours a condition's chips can have: Auto (from what it does) first. */
const toneOptions = (c: ConditionDef) => [
  { value: undefined as ConditionDef['tone'], label: 'Auto', title: `From what it does: ${CONDITION_TONES.find(t => t.id === toneOf({ ...c, tone: undefined }))?.label.toLowerCase()}` },
  ...CONDITION_TONES.map(t => ({ value: t.id as ConditionDef['tone'], label: t.label, title: t.note, class: 'tone-' + t.id })),
  { value: 'custom' as ConditionDef['tone'], label: 'Custom', title: 'A colour of your own', class: 'tone-custom' },
]
// a colour of one's own: Custom opens the colour picker; any other tone drops the colour
const DEFAULT_COLOR = '#9b6ad6'
const picker = ref<HTMLInputElement>()
function setTone(c: ConditionDef, tone: ConditionDef['tone']) {
  if (tone !== 'custom') return change(c.id, { tone, color: undefined })
  change(c.id, { tone, color: c.color ?? DEFAULT_COLOR })
  void nextTick(() => { try { picker.value?.showPicker() } catch { picker.value?.click() } })
}
// a new one: named in a box first (its name is its id from then on)
const adding = ref(false)
const newName = ref('')
function add() {
  const name = newName.value.trim()
  if (!name) return
  if (nameTaken(name)) { void tell(`There's already a condition called “${name}”.`); return }
  saveConditions([...conditionDefs.value, { id: name, name, text: '' }])
  open.value = name
  newName.value = ''
  adding.value = false
}
async function remove(c: ConditionDef) {
  if (await ask({ title: `Remove the condition “${c.name}” from this preset?`, text: 'Whoever has it keeps it, as plain text.', yes: 'Remove it', danger: true })) saveConditions(conditionDefs.value.filter(x => x.id !== c.id))
}
const standardOf = (id: string) => STANDARD_CONDITIONS.find(c => c.id === id)
const isStandard = (c: ConditionDef) => JSON.stringify(c) === JSON.stringify(standardOf(c.id))
function reset(c: ConditionDef) { const s = standardOf(c.id); if (s) saveConditions(conditionDefs.value.map(x => (x.id === c.id ? s : x))) }
async function resetAll() {
  if (await ask({ title: 'Put back the standard conditions?', text: 'Changed and added conditions in this preset are lost.', yes: 'Put them back', danger: true })) saveConditions(STANDARD_CONDITIONS)
}
</script>

<template>
  <div class="card rs-rule cd-editor" :class="{ changed: conditionsChanged }">
    <div class="rs-head"><b>Conditions</b><span v-if="conditionsChanged" class="rs-mark small" title="Not as in the Standard preset">changed</span>
      <span v-if="!ro" class="rs-actions">
        <span v-if="adding" class="cd-add"><input v-model="newName" placeholder="Name of the new condition" aria-label="Name of the new condition" @keydown.enter="add" @keydown.escape="adding = false" /><button type="button" class="chip-btn" :disabled="!newName.trim()" @click="add">Add</button><button type="button" class="link-btn small" @click="adding = false">Cancel</button></span>
        <button v-else type="button" class="chip-btn" @click="adding = true; newName = ''"><Ico n="plus" /> Condition</button>
        <button v-if="conditionsChanged" type="button" class="link-btn small" @click="resetAll">Back to standard</button>
      </span>
    </div>
    <p class="muted small">What each condition is called and does in this preset. The character sheet counts its effects; the combat tracker, spells, creatures and items pick from this list.</p>
    <ul class="cd-list">
      <li v-for="c in rows" :key="c.id" class="cd-row" :class="{ open: open === c.id }">
        <button type="button" class="cd-head" :aria-expanded="open === c.id" @click="open = open === c.id ? null : c.id">
          <ConditionIcon :name="c.id" />
          <b>{{ c.name }}</b>
          <span v-if="c.name !== c.id" class="muted small">({{ c.id }})</span>
          <span class="muted small cd-sum">{{ summary(c) }}</span>
          <span v-if="!standardOf(c.id)" class="rs-mark small">added</span>
          <span v-else-if="!isStandard(c)" class="rs-mark small">changed</span>
        </button>
        <div v-if="open === c.id" class="cd-body">
          <label class="cd-field">Name <input :value="c.name" :disabled="ro" @change="rename(c, $event)" /></label>
          <label class="cd-field">What it does <textarea rows="2" :value="c.text" :disabled="ro" placeholder="In a sentence, shown on its chips" @change="change(c.id, { text: val($event).trim() })" /></label>
          <div class="cd-field">Icon
            <div class="cd-icons" role="radiogroup" aria-label="Icon">
              <button type="button" class="cd-icon" :class="{ on: !c.icon }" :disabled="ro" title="As its name suggests" @click="change(c.id, { icon: undefined })">auto</button>
              <button v-for="i in ICONS" :key="i.key" type="button" class="cd-icon" :class="{ on: c.icon === i.key }" :disabled="ro" :title="i.title" @click="change(c.id, { icon: i.key })">
                <svg class="gi" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true" v-html="CONDITION_SVG[i.key].body" />
              </button>
            </div>
          </div>
          <!-- its colour on chips: worked out from what it does (auto), or picked -->
          <div class="cd-field">Colour
            <span class="cd-tone-row">
              <SegButtons class="cd-tones" :model-value="c.tone" :options="toneOptions(c)" :disabled="ro" label="Colour on its chips" @update:model-value="v => setTone(c, v)">
                <template #default="{ option }"><i v-if="option.value" class="cd-tone-dot" :style="option.value === 'custom' && c.color ? { background: c.color } : undefined" />{{ option.label }}</template>
              </SegButtons>
              <input v-if="c.tone === 'custom'" :ref="el => { picker = el as HTMLInputElement }" type="color" class="cd-color" :value="c.color ?? DEFAULT_COLOR" :disabled="ro" aria-label="Its colour" title="Pick its colour" @change="change(c.id, { color: val($event) })" />
            </span>
          </div>
          <p v-if="c.id === 'Exhaustion'" class="muted small">Its levels work as the Ruleset's Exhaustion rule says.</p>
          <div v-else class="cd-effects">
            <label>Its attack rolls
              <Dropdown compact :value="c.attack ?? ''" :disabled="ro" @change="change(c.id, { attack: (val($event) || undefined) as ConditionDef['attack'] })">
                <option value="">normal</option><option value="adv">advantage</option><option value="dis">disadvantage</option>
              </Dropdown>
            </label>
            <label title="For the table: the app rolls nothing for attackers">Attacks against it
              <Dropdown compact :value="c.against ?? ''" :disabled="ro" @change="change(c.id, { against: (val($event) || undefined) as ConditionDef['against'] })">
                <option value="">normal</option><option value="adv">advantage</option><option value="dis">disadvantage</option>
              </Dropdown>
            </label>
            <label>Ability checks
              <Dropdown compact :value="c.checks ?? ''" :disabled="ro" @change="change(c.id, { checks: val($event) ? 'dis' : undefined })">
                <option value="">normal</option><option value="dis">disadvantage</option>
              </Dropdown>
            </label>
            <div class="cd-saves">Saving throws
              <AbilityPicker :model-value="c.saves?.abilities" sorted :disabled="ro" label="Saving throws" @update:model-value="v => setSaves(c, v)" />
              <Dropdown v-if="c.saves" compact :value="c.saves.mode" :disabled="ro" aria-label="How those saves go" @change="change(c.id, { saves: { abilities: c.saves!.abilities, mode: val($event) === 'fail' ? 'fail' : 'dis' } })">
                <option value="dis">at disadvantage</option><option value="fail">fail outright</option>
              </Dropdown>
            </div>
            <span class="cd-flags">
              <label class="check-chip small"><input type="checkbox" role="switch" :checked="!!c.speed0" :disabled="ro" @change="change(c.id, { speed0: c.speed0 ? undefined : true })" />Speed 0</label>
              <label class="check-chip small" title="Ends concentration, and features like Rage"><input type="checkbox" role="switch" :checked="!!c.incapacitating" :disabled="ro" @change="change(c.id, { incapacitating: c.incapacitating ? undefined : true })" />Incapacitating</label>
              <label class="check-chip small" title="A character's long rest takes it away"><input type="checkbox" role="switch" :checked="!!c.longRest" :disabled="ro" @change="change(c.id, { longRest: c.longRest ? undefined : true })" />Ends on a long rest</label>
            </span>
          </div>
          <div v-if="!ro" class="cd-foot">
            <button v-if="standardOf(c.id) && !isStandard(c)" type="button" class="link-btn small" @click="reset(c)">Back to standard</button>
            <button v-if="!FIXED_CONDITIONS.includes(c.id)" type="button" class="link-btn small danger" @click="remove(c)">Remove</button>
            <span v-else class="muted small">The app works with this one (it can't be removed).</span>
          </div>
        </div>
      </li>
    </ul>
    <p v-if="!rows.length" class="muted small">No condition matches.</p>
  </div>
</template>
