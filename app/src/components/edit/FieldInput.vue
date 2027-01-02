<script setup lang="ts">
import { dayText } from '../../app/dates'
import { forPreset } from '../../rules/rules'
import LinkTextarea from './LinkTextarea.vue'
import { campaignColor } from '../../world/sessions'
import Dropdown from '../ui/Dropdown.vue'
import TraitsInput from './TraitsInput.vue'
import ClassBasicsInput from './ClassBasicsInput.vue'
import CasterInput from './CasterInput.vue'
import SpeedsInput from './SpeedsInput.vue'
import FeatBonusInput from './FeatBonusInput.vue'
import { parentRaces } from '../../character/species'
import { classLabel, expectedSubclassLevels } from '../../character/classRules'
import { traitsOf } from '../../model/traits'
import AbilityBonusInput from './AbilityBonusInput.vue'
import EquipmentInput from './EquipmentInput.vue'
import { SKILLS } from '../../model/dnd'
// Edits one schema field of an entry in place.
import EntryRefChips from './EntryRefChips.vue'
import { computed } from 'vue'
import { byKey, dropStaleItemFields, SRD_CLASSES, type FieldDef } from '../../model/schema'
import { noteUndo } from '../../app/undoNote'
import { changed } from '../../data/edit'
import { listKeyOf } from '../../model/lists'
import { byType, fieldOptions, get, itemSubtypes } from '../../data/store'
import SuggestInput from '../ui/SuggestInput.vue'
import ProfChips from '../sheet/ProfChips.vue'
import type { ClassBasics, Entry, Speeds } from '../../model/types'
import { setField } from '../../data/edit'
import EntryPicker from './EntryPicker.vue'
import DateInput from './DateInput.vue'
import ListInput from './ListInput.vue'
import MoneyInput from './MoneyInput.vue'
import RecipeTable from '../items/RecipeTable.vue'
import { DEFAULT_MARKUP } from '../../items/shopPrices'
import EncounterInput from './EncounterInput.vue'
import RanksInput from './RanksInput.vue'
import EffectsInput from './EffectsInput.vue'
import ItemSpellsInput from './ItemSpellsInput.vue'
import RequirementChecks from './RequirementChecks.vue'
import ImageInput from './ImageInput.vue'
import MusicLinks from '../entry/MusicLinks.vue'
import { inputNumberOrNone } from '../../app/dom'
import { ALL_CHECKS, ITEM_CHECKS } from '../../character/requirementChecks'
const SKILL_OPTIONS = SKILLS.map(x => ({ id: x.name, label: x.name }))

const props = defineProps<{ def: FieldDef; entry: Entry }>()
/** A subrace's empty field: what its main race has, said in the empty choice ("Medium from Elf"). */
const fromParent = computed(() => {
  const p = props.entry.type === 'race' ? get(props.entry.fields.parent) : undefined
  const v = p ? byKey(p.fields)[props.def.key] : undefined
  return v != null && v !== '' ? `${fieldOptions(props.def).find(o => o.id === v)?.label ?? v} from ${p!.name}` : ''
})

const value = computed({
  get: () => byKey(props.entry.fields)[props.def.key] as any,
  set: (v: unknown) => {
    const f = byKey(props.entry.fields)
    // a feat's kind sets the level it needs (Epic Boon 19, General Feat 4) where the level was the old kind's or empty
    if (props.entry.type === 'feat' && props.def.key === 'category') {
      const AT: Record<string, number> = { 'Epic Boon': 19, 'General Feat': 4 }
      const was = AT[String(f.category ?? '')], now = AT[String(v ?? '')]
      const writtenOnly = !!f.prerequisite && f.level == null && !(f.requires as string[] | undefined)?.length && !f.requirements
      if (!writtenOnly && (f.level == null || f.level === was)) { if (now) f.level = now; else delete f.level }
    }
    // an item's new kind: what it doesn't use goes (a crafting Effect, a weapon's damage), with an undo for a slip
    const before = props.entry.type === 'item' && props.def.key === 'kind' ? JSON.parse(JSON.stringify(props.entry.fields)) : undefined
    setField(props.entry, props.def.key, v)
    // a shop that starts buying gets a markup if it has none, so it never pays what it charges (items/shopPrices.ts)
    if (props.def.key === 'buys' && props.def.group === 'Shop' && Array.isArray(v) && v.length && f.markup == null) setField(props.entry, 'markup', DEFAULT_MARKUP)
    if (before) {
      const gone = dropStaleItemFields(props.entry.fields)
      if (gone.length) {
        changed(props.entry)
        const e = props.entry
        // the undo puts back the kind and only what was removed: what's been typed since stays
        const after = JSON.parse(JSON.stringify(e.fields)) as Record<string, unknown>
        noteUndo(`Removed what ${v ? `a ${String(v).toLowerCase()}` : 'it'} doesn't use: ${gone.join(', ')}`, () => { restoreRemoved(e, before, after); changed(e) })
      }
    }
  },
})
/** A subclass's spellcasting (its basics: how it casts, with which ability); nothing kept when it doesn't cast. */
function setCasting(p: Pick<ClassBasics, 'caster' | 'casting'>) {
  const b: ClassBasics = { ...(value.value ?? {}), ...p }
  value.value = b.caster && b.caster !== 'none' ? { caster: b.caster, ...(b.casting ? { casting: b.casting } : {}) } : undefined
}
/** Back to the kind before, with the fields its change removed (in `before`, gone from `after`), its presets' own too. */
function restoreRemoved(e: Entry, before: Record<string, unknown>, after: Record<string, unknown>) {
  const f = e.fields as Record<string, unknown>
  if (before.kind == null) delete f.kind; else f.kind = before.kind
  for (const k of Object.keys(before)) if (k !== 'presetStats' && !(k in after)) f[k] = before[k]
  const was = (before.presetStats ?? {}) as Record<string, Record<string, unknown>>, now = (after.presetStats ?? {}) as Record<string, Record<string, unknown>>
  for (const [id, b] of Object.entries(was)) for (const [k, v] of Object.entries(b)) {
    if (now[id] && k in now[id]) continue
    const all = ((f.presetStats ??= {}) as Record<string, Record<string, unknown>>)
    ;(all[id] ??= {})[k] = v
  }
}
/** The field's list (Archive → Lists): ids stored, labels shown. A value no longer in the list stays pickable. */
const options = computed(() => fieldOptions(props.def))
const selectOptions = computed(() => {
  const o = options.value
  const v = value.value
  return v && !o.some(x => x.id === v) ? [{ id: String(v), label: String(v) }, ...o] : o
})
const hasList = computed(() => !!listKeyOf(props.def))
/** For a ref with `pick`: only the entries that fit (e.g. Tool items for "Crafted with"). */
const only = computed(() => {
  const p = props.def.pick
  // a character's race and background: only those of its rule preset
  if (!p && props.entry.type === 'pc' && props.def.kind === 'ref' && props.def.to?.some(t => t === 'race' || t === 'background')) return forPreset((props.def.to ?? []).flatMap(t => byType.value.get(t) ?? []), props.entry).map(e => e.id)
  // a subrace's main race: only main races (a strict two-step hierarchy, no subraces of subraces)
  if (props.entry.type === 'race' && props.def.key === 'parent') return (byType.value.get('race') ?? []).filter(e => !e.fields.parent && e.id !== props.entry.id).map(e => e.id)
  if (!p) return undefined
  return (props.def.to ?? []).flatMap(t => byType.value.get(t) ?? []).filter(e => p.is.includes(String(byKey(e.fields)[p.field] ?? ''))).map(e => e.id)
})
/** A race's subraces: a race that has some is a main race, so it can't be a subrace itself. */
const subraceCount = computed(() => props.entry.type === 'race' && props.def.key === 'parent' ? (byType.value.get('race') ?? []).filter(e => e.fields.parent === props.entry.id).length : 0)
const refs = computed(() => (value.value as string[] | undefined) ?? [])
/** The world's campaigns, for a character's Campaigns. */
const campaignOptions = computed(() => (byType.value.get('campaign') ?? []).map(c => ({ id: c.id, label: c.name })).sort((a, b) => a.label.localeCompare(b.label)))
</script>

<template>
  <!-- the session's real-world date: typed, or today's with one click -->
  <span v-if="def.kind === 'text' && def.key === 'playedOn'" class="played-on">
    <input :value="value ?? ''" :placeholder="def.placeholder" @input="value = ($event.target as HTMLInputElement).value" />
    <button type="button" class="link-btn small" title="Today's date" @click="value = dayText(new Date())">Today</button>
  </span>
  <!-- a campaign's colour on the calendar: picked; empty, it's one of the palette's -->
  <span v-else-if="def.kind === 'text' && def.key === 'color' && entry.type === 'campaign'" class="color-field">
    <input type="color" :value="/^#[0-9a-f]{6}$/i.test(String(value ?? '')) ? value : (campaignColor(entry.id) ?? '#888888')" aria-label="Colour on the calendar" @input="value = ($event.target as HTMLInputElement).value" />
    <button v-if="value" type="button" class="link-btn small" title="Use a colour from the palette again" @click="value = undefined">from the palette</button>
    <span v-else class="muted small">from the palette</span>
  </span>
  <!-- an item's subtype: one of its kind's (Lists → Item · Kind), or anything typed -->
  <SuggestInput v-else-if="def.kind === 'text' && def.key === 'subtype' && entry.type === 'item'" :options="itemSubtypes(entry.fields.kind)" :value="value ?? ''" @input="value = ($event.target as HTMLInputElement).value" />
  <input v-else-if="def.kind === 'text'" :value="value ?? ''" :placeholder="def.placeholder" @input="value = ($event.target as HTMLInputElement).value" />
  <LinkTextarea v-else-if="def.kind === 'longtext'" rows="3" :value="value ?? ''" @input="value = ($event.target as HTMLTextAreaElement).value" />
  <input v-else-if="def.kind === 'number'" type="number" :value="value ?? ''" @change="value = inputNumberOrNone($event)" />
  <input v-else-if="def.kind === 'weight'" type="number" step="0.1" min="0" :value="value ?? ''" placeholder="lb" @change="value = inputNumberOrNone($event)" />
  <label v-else-if="def.kind === 'bool'" class="check-chip"><input type="checkbox" role="switch" :checked="!!value" @change="value = ($event.target as HTMLInputElement).checked || undefined" /> {{ def.label }}</label>
  <Dropdown v-else-if="def.kind === 'select'" :value="value ?? ''" @change="value = ($event.target as HTMLSelectElement).value">
    <option value="">{{ fromParent ? `— (${fromParent})` : '—' }}</option>
    <option v-for="o in selectOptions" :key="o.id" :value="o.id">{{ o.label }}</option>
  </Dropdown>
  <!-- several picks: up to 6 options as toggle chips, more as the picked ones plus a box to add (the forms' rule); an
       option's note (a weapon property's description) is its chip's tip -->
  <ProfChips v-else-if="def.kind === 'list' && hasList && options.length <= 6" :values="value ?? []" :toggles="options" @change="value = $event" />
  <ProfChips v-else-if="def.kind === 'list' && hasList" :values="value ?? []" :suggest="options" :placeholder="`Add ${def.label.toLowerCase()}…`" @change="value = $event" />
  <ListInput v-else-if="def.kind === 'list'" v-model="value" />
  <MoneyInput v-else-if="def.kind === 'money'" v-model="value" />
  <DateInput v-else-if="def.kind === 'date'" v-model="value" />
  <span v-else-if="def.kind === 'ref' && subraceCount && !value" class="muted small">A main race: it has {{ subraceCount }} subrace{{ subraceCount === 1 ? '' : 's' }} of its own, so it can't be a subrace too.</span>
  <EntryPicker v-else-if="def.kind === 'ref'" v-model="value" :types="def.to" :exclude="[entry.id]" :only="only" />
  <!-- a character's campaigns: few to pick from, so as the forms' several-picks rule (as in the character wizard) -->
  <ProfChips v-else-if="def.kind === 'refs' && entry.type === 'pc' && def.key === 'campaigns' && campaignOptions.length <= 6" :values="refs" :toggles="campaignOptions" @change="value = $event.length ? $event : undefined" />
  <ProfChips v-else-if="def.kind === 'refs' && entry.type === 'pc' && def.key === 'campaigns'" :values="refs" :suggest="campaignOptions" placeholder="Add a campaign…" @change="value = $event.length ? $event : undefined" />
  <EntryRefChips v-else-if="def.kind === 'refs'" :ids="refs" :types="def.to" :exclude="[entry.id]" :only="only" @change="value = $event" />
  <RanksInput v-else-if="def.kind === 'ranks'" v-model="value" />
  <EffectsInput v-else-if="def.kind === 'effects'" v-model="value" />
  <ItemSpellsInput v-else-if="def.kind === 'itemSpells'" v-model="value" />
  <!-- which of the app's built-in SRD class tables a class starts from (none: everything from its own basics) -->
  <Dropdown v-else-if="def.kind === 'srdClass'" :value="value ?? ''" title="The app's built-in rules this class starts from: hit die, saves, proficiencies, spells, multiclassing" @change="value = ($event.target as HTMLSelectElement).value || undefined">
    <option value="">None (its own basics only)</option>
    <option v-for="c in SRD_CLASSES" :key="c" :value="c">{{ c }} (SRD 5.2.1)</option>
  </Dropdown>
  <CasterInput v-else-if="def.kind === 'classBasics' && entry.type === 'subclass'" :caster="value?.caster" :casting="value?.casting" :kinds="['none', 'third']" @update:caster="v => setCasting({ caster: v })" @update:casting="v => setCasting({ casting: v })" />
  <ClassBasicsInput v-else-if="def.kind === 'classBasics'" v-model="value" :cls="entry.id" />
  <TraitsInput v-else-if="def.kind === 'speciesTraits'" v-model="value" :entry-type="entry.type" :class-name="entry.type === 'class' || entry.type === 'subclass' ? classLabel(entry) : undefined" :expected-levels="entry.type === 'subclass' && entry.fields.class ? expectedSubclassLevels(String(entry.fields.class), entry.id) : undefined" :entry-name="entry.name" :entry-presets="entry.fields.presets" :parent-traits="entry.type === 'race' ? parentRaces(entry).flatMap(r => traitsOf(r).map(t => ({ id: t.id, name: `${t.name} (${r.name})` }))) : undefined" />
  <FeatBonusInput v-else-if="def.kind === 'abilityBonus' && entry.type === 'feat'" v-model="value" />
  <AbilityBonusInput v-else-if="def.kind === 'abilityBonus'" v-model="value" />
  <SpeedsInput v-else-if="def.kind === 'speeds'" v-model="value" :inherited="entry.type === 'race' ? (get(entry.fields.parent)?.fields.speeds as Speeds | undefined) : undefined" />
  <ProfChips v-else-if="def.kind === 'skills'" :values="value ?? []" :suggest="SKILL_OPTIONS" placeholder="Add a skill…" @change="value = $event.length ? $event : undefined" />
  <EquipmentInput v-else-if="def.kind === 'equipment'" v-model="value" :items-only="entry.type === 'item'" />
  <RequirementChecks v-else-if="def.kind === 'requires'" v-model="value" :checks="entry.type === 'feat' ? ALL_CHECKS : ITEM_CHECKS" />
  <RecipeTable v-else-if="def.kind === 'recipe'" v-model="value" editable :item-value="entry.fields.value" />
  <EncounterInput v-else-if="def.kind === 'combatants'" v-model="value" :encounter="entry" />
  <MusicLinks v-else-if="def.kind === 'music'" :entry="entry" />
  <ImageInput v-else-if="def.kind === 'image'" :model-value="value" :hint="`${entry.name} ${def.label.toLowerCase()}`" @update:model-value="v => (value = v)" />
  <input v-else :value="value ?? ''" @input="value = ($event.target as HTMLInputElement).value" />
</template>
