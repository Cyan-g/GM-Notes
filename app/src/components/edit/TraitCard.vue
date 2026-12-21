<script setup lang="ts">
// One feature on its Edit page, opened (TraitsInput folds it): a header (the level it comes at, its name, moving,
// copying and removing it), its text and the parts every feature and option share (TraitOptionFields: effects,
// proficiencies, spells), then the parts only a feature has, each shown only when used — the player's choice
// (TraitChoiceSection), limited uses (TraitUsesSection), a scaling value, a switch, how it's listed on the sheet, its
// casting ability, extra spell lists — and an Add chip for each one it doesn't use (useParts and AddPartsBar, as the
// parts every feature shares).
import { classOptions } from '../../character/classRules'
import { computed } from 'vue'
import { useParts } from '../../composables/useParts'
import AddPartsBar from './AddPartsBar.vue'
import Dropdown from '../ui/Dropdown.vue'
import PresetToggles from './PresetToggles.vue'
import StepsInput from './StepsInput.vue'
import ProfChips from '../sheet/ProfChips.vue'
import TraitChoiceSection from './TraitChoiceSection.vue'
import TraitOptionFields from './TraitOptionFields.vue'
import TraitSection from './TraitSection.vue'
import TraitUsesSection from './TraitUsesSection.vue'
import type { Trait } from '../../model/types'
import { cleanTrait, hasSpells, newChoice, scaleSummary } from '../../character/traitEditing'
import AbilityPicker from '../ui/AbilityPicker.vue'
import MoveButtons from '../ui/MoveButtons.vue'
import { inputNumberOr, inputValue as val } from '../../app/dom'
import { presets, taggedPreset } from '../../rules/rules'

const props = defineProps<{
  trait: Trait
  /** "Warlock level" (a class's), else "Character level". */ levelWord: string
  /** "Warlock lv" in the header (a class's), else "Lv". */ shortLevelWord: string
  /** "feature" or "trait". */ word: string
  /** A class's or subclass's feature (extra spell lists, levels of its class). */ forClass: boolean
  /** Moving keeps it within its level (a class's). */ grouped: boolean
  canUp: boolean
  canDown: boolean
  /** A subrace's: its main races' traits, one of which this may replace. */ parentTraits?: { id: string; name: string }[]
  /** The entry's other features (casting "as another feature"). */ others: { id: string; name: string }[]
  /** The presets the entry is tagged for (the feature's own tags come first). */ entryPresets?: string[]
}>()
const emit = defineEmits<{ update: [Trait]; up: []; down: []; copy: []; remove: [] }>()
const t = computed(() => props.trait)
const lv = computed(() => t.value.level ?? 1)
const patch = (p: Partial<Trait>) => emit('update', cleanTrait({ ...t.value, ...p }))

// ---- a scaling value ----
const setScale = (label: string, steps: [number, string][] | undefined) =>
  patch({ scale: label.trim() ? { label: label.trim(), steps: steps ?? [[lv.value, '']] } : undefined })

// ---- the ability its spells are cast with ----
const castMode = computed(() => (t.value.castWith?.sameAs != null ? 'same' : t.value.castWith ? 'pick' : ''))
const setCastMode = (mode: string) => patch({ castWith: mode === 'pick' ? { among: ['int', 'wis', 'cha'] } : mode === 'same' ? { sameAs: props.others[0]?.id ?? '' } : undefined })
const castSummary = computed(() => (t.value.castWith?.sameAs != null ? `as ${props.others.find(x => x.id === t.value.castWith!.sameAs)?.name ?? 'another'}` : `the player picks: ${(t.value.castWith?.among ?? []).map(a => a.toUpperCase()).join(', ')}`))

/** Which rests a feature is shown on, in words. */
const REST_USE = { short: 'on a short rest', long: 'on a long rest', both: 'on every rest', never: 'never' } as const

// ---- the parts only a feature has: shown when used, else a "+" in the Add row ----
type Part = 'choice' | 'uses' | 'scale' | 'toggle' | 'restUse' | 'onSheet' | 'castWith' | 'spellLists'
const PARTS: Record<Part, { label: string; hint: string }> = {
  choice: { label: 'Player’s choice', hint: 'The player picks skills, a language, feats, spells or one of several options' },
  uses: { label: 'Limited uses', hint: 'Used a number of times, back on a rest' },
  scale: { label: 'Scaling value', hint: 'A value that grows with the level (Rage Damage, Sneak Attack)' },
  toggle: { label: 'On/off switch', hint: "Switched on and off in play (Rage): its effects only count while it's on" },
  restUse: { label: 'Rest screen', hint: "Shown on the rest screen to read and spend its uses then (by default: when its text says it's used during a rest)" },
  onSheet: { label: 'On the sheet', hint: "Listed on the sheet always, or never (by default: when there's something to use or read there)" },
  castWith: { label: 'Casting ability', hint: "The ability its spells are cast with: the player's pick, or as another feature" },
  spellLists: { label: 'Extra spell lists', hint: 'Its class can also take spells from other lists (Magical Secrets)' },
}
/** A part that's only a setting (nothing typed in it) goes without a question. */
const SETTING: Part[] = ['toggle', 'restUse', 'onSheet']
const { shown: parts, addable, open, close } = useParts(Object.keys(PARTS) as Part[], k => (k === 'spellLists' ? !!t.value.spellLists?.length : !!t.value[k]), {
  hidden: k => (k === 'castWith' && !hasSpells(t.value)) || (k === 'spellLists' && !props.forClass),
  confirmClose: k => (SETTING.includes(k) ? undefined : `Take the ${PARTS[k].label.toLowerCase()} off “${t.value.name || 'this'}”?`),
  onClose: k => patch({ [k]: undefined }),
})
function addPart(k: Part) {
  open(k)
  if (k === 'choice') patch({ choice: newChoice('skill') })
  else if (k === 'uses') patch({ uses: { count: 1, recharge: 'long' } })
  else if (k === 'scale') setScale('Value', undefined)
  else if (k === 'toggle') patch({ toggle: true })
  else if (k === 'restUse') patch({ restUse: 'short' })
  else if (k === 'onSheet') patch({ onSheet: 'show' })
  else if (k === 'castWith') setCastMode('pick')
}
</script>

<template>
  <!-- header: the level it comes at, its name, and moving, copying and removing it -->
  <div class="fhead">
    <label class="fhead-lv" :title="forClass ? `A character gets it when their ${levelWord.toLowerCase()} reaches this` : `From this ${levelWord.toLowerCase()} on`">{{ shortLevelWord }} <input type="number" min="1" max="20" :value="lv" :aria-label="levelWord" @change="patch({ level: inputNumberOr($event, 1, { min: 1, max: 20, whole: true }) })" /></label>
    <input class="fhead-name" :value="t.name" :placeholder="`Name of the ${word}`" :aria-label="`Name of the ${word}`" @input="patch({ name: val($event) })" />
    <label v-if="parentTraits?.length" class="small" title="This trait takes the place of the main race's: characters of this subrace don't get that one">Replaces
      <Dropdown :value="t.replaces ?? ''" @change="patch({ replaces: val($event) || undefined })">
        <option value="">nothing (adds to them)</option>
        <option v-for="p in parentTraits" :key="p.id" :value="p.id">{{ p.name }}</option>
      </Dropdown></label>
    <span v-if="presets.length > 1 || t.presets?.length" class="fhead-presets small" :title="`The rule presets this ${word} counts under: characters of other presets don't get it. None picked: every preset.`">For <PresetToggles :model-value="t.presets" :label="t.name" @update:model-value="v => patch({ presets: v })" /></span>
    <span class="fhead-actions">
      <MoveButtons :up="canUp" :down="canDown" :up-title="`Move up${grouped ? ' (within its level)' : ''}`" :down-title="`Move down${grouped ? ' (within its level)' : ''}`" @move="by => by < 0 ? emit('up') : emit('down')" />
      <button type="button" class="link-btn" :title="`A copy of this ${word}, right after it`" :aria-label="`Copy this ${word}`" @click="emit('copy')"><Ico n="copy" /></button>
      <button type="button" class="link-btn danger" :title="`Remove this ${word}`" :aria-label="`Remove this ${word}`" @click="emit('remove')"><Ico n="close" /></button>
    </span>
  </div>

  <TraitOptionFields no-name :model-value="t" :trait-level="lv" :by-level="levelWord" @update:model-value="v => emit('update', v as Trait)">
    <template #sections>
      <TraitChoiceSection v-if="t.choice && parts.includes('choice')" :choice="t.choice" :trait-level="lv" :level-word="levelWord" :option-level-word="forClass ? levelWord : 'level'" @update="c => patch({ choice: c })" @remove="close('choice')" />
      <TraitUsesSection v-if="t.uses && parts.includes('uses')" :uses="t.uses" :trait-level="lv" :level-label="forClass ? levelWord : 'character level'" :spells="[...(t.spells ?? []), ...(t.choice?.options ?? []).flatMap(o => o.spells ?? [])].map(x => x.spell)" :free-cast="t.freeCast" :rules="taggedPreset(t.presets) ?? taggedPreset(entryPresets)" @update="u => patch({ uses: u })" @remove="close('uses')" @free="l => patch({ freeCast: l })" />

      <!-- a value that grows with the level -->
      <TraitSection v-if="t.scale && parts.includes('scale')" title="Scaling value" :summary="scaleSummary(t.scale)" @remove="close('scale')">
        <div class="trait-row">
          <label class="small">Called <input class="steps-label" :value="t.scale.label" placeholder="e.g. Sneak Attack" @change="setScale(val($event) || t.scale!.label, t.scale!.steps)" /></label>
        </div>
        <StepsInput :label="t.scale.label" placeholder="+2 or 1d6" :model-value="t.scale.steps" @update:model-value="v => setScale(t.scale!.label, v as [number, string][] | undefined)" />
      </TraitSection>

      <!-- switched on and off in play -->
      <TraitSection v-if="t.toggle" title="On/off switch" summary="switched on and off in play; its effects count only while it’s on (Rage)" @remove="close('toggle')" />

      <!-- on the rest screen (Song of Rest): read and spend its uses there -->
      <TraitSection v-if="t.restUse" title="Rest screen" :summary="REST_USE[t.restUse]" @remove="close('restUse')">
        <div class="trait-row">
          <Dropdown :value="t.restUse" aria-label="Shown on the rest screen" @change="patch({ restUse: val($event) as Trait['restUse'] })">
            <option v-for="(label, k) in REST_USE" :key="k" :value="k">{{ label }}</option>
          </Dropdown>
          <span class="small muted">Without this, it's shown when its text says it's used during or at the end of a rest.</span>
        </div>
      </TraitSection>
      <!-- listed on the sheet -->
      <TraitSection v-if="t.onSheet" title="On the sheet" :summary="t.onSheet === 'show' ? 'always listed in play' : 'never listed in play'" @remove="close('onSheet')">
        <div class="trait-row">
          <Dropdown :value="t.onSheet" aria-label="Listed on the sheet" @change="patch({ onSheet: val($event) as Trait['onSheet'] })">
            <option value="show">always listed in play</option><option value="hide">never listed in play</option>
          </Dropdown>
          <span class="small muted">Without this, it's listed when there's something to use or read there.</span>
        </div>
      </TraitSection>

      <!-- the ability its spells are cast with -->
      <TraitSection v-if="t.castWith" title="Casting ability" :summary="castSummary" @remove="close('castWith')">
        <div class="trait-row">
          <Dropdown :value="castMode" aria-label="Its spells are cast with" title="The ability its spells (and its picked option's) are cast with, where a spell doesn't name one" @change="setCastMode(val($event))">
            <option value="pick">the player's pick</option><option value="same">the same as another {{ word }}</option>
          </Dropdown>
          <AbilityPicker v-if="castMode === 'pick'" :model-value="t.castWith?.among" sorted label="Cast with one of" @update:model-value="v => patch({ castWith: { among: v } })" />
          <Dropdown v-else-if="castMode === 'same'" :value="t.castWith?.sameAs" aria-label="As which" @change="patch({ castWith: { sameAs: val($event) } })">
            <option v-for="o in others" :key="o.id" :value="o.id">{{ o.name }}</option>
          </Dropdown>
        </div>
      </TraitSection>

      <!-- more spell lists for its class (Magical Secrets) -->
      <TraitSection v-if="parts.includes('spellLists')" title="Extra spell lists" :summary="(t.spellLists ?? []).join(', ') || 'none picked yet'" @remove="close('spellLists')">
        <p class="small muted">Its class can also take spells from these lists (Magical Secrets).</p>
        <ProfChips :values="t.spellLists ?? []" :suggest="classOptions" placeholder="Add a class's list…" @change="v => patch({ spellLists: v.length ? v : undefined })" />
      </TraitSection>
    </template>

    <template #add>
      <AddPartsBar class="fadd-parts" :parts="addable" :label="k => PARTS[k].label" :title="k => PARTS[k].hint" @add="addPart" />
    </template>
  </TraitOptionFields>
</template>
