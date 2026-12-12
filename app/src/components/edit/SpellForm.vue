<script setup lang="ts">
// Editing a spell the way you'd fill in a spell card, in three parts: how it's cast (level, school, casting time,
// range and area, duration, components, concentration and ritual), what it does (attack or save, its rolls, the
// conditions it causes, its effects while active) and who learns it (classes). Casting time, range and duration take
// any text, with the usual wordings one click away.
import { usesTiers } from '../../rules/rules'
import { classOptions } from '../../character/classRules'
import Dropdown from '../ui/Dropdown.vue'
import { computed, ref } from 'vue'
import { fieldOptions } from '../../data/store'
import type { Entry, SpellArea } from '../../model/types'
import { TYPES, type FieldKey } from '../../model/schema'
import { setField, toggleField } from '../../data/edit'
import { conditionIds, conditionName, conditionStyle, conditionText, conditionTone } from '../../rules/conditionList'
import { areaText } from '../../spells/spells'
import SpellRollsInput from './SpellRollsInput.vue'
import EffectsInput from './EffectsInput.vue'
import ConditionIcon from '../ui/ConditionIcon.vue'
import SuggestInput from '../ui/SuggestInput.vue'
import ChipPicker from '../ui/ChipPicker.vue'
import ProfChips from '../sheet/ProfChips.vue'
import { inputValue as val } from '../../app/dom'
import FieldInput from './FieldInput.vue'

const props = defineProps<{ entry: Entry }>()
/** A spell of presets that count tiers (Shadowdark): its Level is called Tier, 1 to 5. */
const tiers = computed(() => usesTiers(props.entry))
const f = computed(() => props.entry.fields)
/** A field's options from the world's lists (ids stored, labels shown). */
const opts = (key: string) => fieldOptions(TYPES.spell.fields.find(x => x.key === key))

const set = (key: FieldKey, value: unknown) => setField(props.entry, key, value)
const toggle = (key: FieldKey) => toggleField(props.entry, key)
function toggleIn(key: FieldKey, v: string) {
  const list = (f.value[key] ?? []) as string[]
  set(key, list.includes(v) ? list.filter(x => x !== v) : [...list, v])
}

const LEVELS = computed(() => opts('level'))
const SCHOOLS = computed(() => opts('school'))
const KINDS = computed(() => opts('spellType'))
const ABILITIES = computed(() => opts('savingThrow'))
/** A Summoning spell's creatures (summons.ts), and how many come: the schema's Summoning fields. */
const summoning = computed(() => f.value.spellType === 'Summoning' || !!(f.value.summons as unknown[] | undefined)?.length)
const summonsDef = TYPES.spell.fields.find(x => x.key === 'summons')!
const count = (key: 'summonCount' | 'summonCountUp', ev: Event) => { const n = Math.round(Number(val(ev))); set(key, val(ev).trim() === '' || !(n > 0) ? undefined : n) }
const CLASSES = classOptions
/** The usual wordings, one click away. */
const QUICK = {
  castingTime: ['Action', 'Bonus Action', 'Reaction', '1 minute', '10 minutes', '1 hour', '8 hours'],
  range: ['Self', 'Touch', 'Sight', 'Unlimited', '30 feet', '60 feet', '90 feet', '120 feet', '150 feet'],
  duration: ['Instantaneous', '1 round', '1 minute', '10 minutes', '1 hour', '8 hours', '24 hours', 'Until dispelled'],
}
type Quick = keyof typeof QUICK
const LABELS: Record<Quick, string> = { castingTime: 'Casting time', range: 'Range', duration: 'Duration' }
const PLACEHOLDER: Record<Quick, string> = { castingTime: 'Action', range: '60 feet', duration: 'Instantaneous' }
/** A casting time with its trigger in it ("Reaction, which you take when …"): that goes in the Description. */
const hasTrigger = computed(() => /,|which you take/i.test(String(f.value.castingTime ?? '')))
// "up to" only once: a duration typed as "up to 1 minute" keeps its own
const durationText = computed(() => [f.value.concentration && (/^\s*up to/i.test(String(f.value.duration ?? '')) ? 'Concentration,' : 'Concentration, up to'), f.value.duration].filter(Boolean).join(' '))

// Material: 'yes' means "needs materials" without saying which.
const hasM = computed(() => !!f.value.material)
const materialText = computed(() => (f.value.material === 'yes' ? '' : f.value.material ?? ''))
const lastMaterial = ref('yes')
/** The components it has (V, S, M), each a field of its own. */
const COMPONENTS = [{ value: 'V', label: 'V', title: 'Verbal' }, { value: 'S', label: 'S', title: 'Somatic' }, { value: 'M', label: 'M', title: 'Material' }]
const components = computed(() => [f.value.verbal && 'V', f.value.somatic && 'S', hasM.value && 'M'].filter((x): x is string => !!x))
function toggleComponent(x: string) { if (x === 'M') toggleM(); else toggle(x === 'V' ? 'verbal' : 'somatic') }
function toggleM() {
  if (hasM.value) { lastMaterial.value = f.value.material ?? 'yes'; set('material', undefined) }
  else set('material', lastMaterial.value)
}
const setMaterial = (v: string) => set('material', v.trim() || 'yes')

// ---- area of effect ----
const SHAPES: { id: SpellArea['shape']; label: string; size: string }[] = [
  { id: 'sphere', label: 'Sphere', size: 'radius' }, { id: 'cone', label: 'Cone', size: 'length' }, { id: 'cube', label: 'Cube', size: 'side' },
  { id: 'line', label: 'Line', size: 'length' }, { id: 'cylinder', label: 'Cylinder', size: 'radius' }, { id: 'emanation', label: 'Emanation', size: 'distance' },
]
const area = computed<SpellArea | undefined>(() => f.value.area)
function setArea(p: Partial<SpellArea> | null) {
  if (p === null) return set('area', undefined)
  const a = { shape: 'sphere', size: 20, ...(area.value ?? {}), ...p } as SpellArea
  if (a.shape !== 'line') delete a.width
  if (a.shape !== 'cylinder') delete a.height
  set('area', a)
}
const num = (ev: Event) => Number((ev.target as HTMLInputElement).value) || undefined

// ---- conditions: the ones it causes, more from the menu ----
const missing = computed(() => conditionIds.value.filter(c => !(f.value.conditions ?? []).includes(c)))
const missingOpts = computed(() => missing.value.map(c => ({ value: c, label: conditionName(c) })))
/** A condition typed or picked in the box: added when it's one of the list's (any case), and the box empties. */
function addCondition(ev: Event) {
  const el = ev.target as HTMLInputElement, w = el.value.trim().toLowerCase(), c = missing.value.find(x => x.toLowerCase() === w || conditionName(x).toLowerCase() === w)
  if (c) { toggleIn('conditions', c); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })) }
}
</script>

<template>
  <div class="spell-form-sections">
    <section class="sf-part">
      <h4>Casting</h4>
      <div class="spell-form">
        <div class="sf-cell full">
          <span class="sf-label" :title="tiers ? 'Its presets count spells in tiers (1 to 5)' : undefined">{{ tiers ? 'Tier' : 'Level' }}</span>
          <Dropdown class="sf-level" :value="f.level ?? ''" :aria-label="tiers ? 'Spell tier' : 'Spell level'" @change="set('level', val($event) || undefined)">
            <option value="">—</option>
            <option v-for="l in (tiers ? LEVELS.filter(x => ['1', '2', '3', '4', '5'].includes(x.id) || x.id === f.level) : LEVELS)" :key="l.id" :value="l.id">{{ tiers && l.id !== 'Cantrip' ? `Tier ${l.id}` : l.label }}</option>
          </Dropdown>
        </div>
        <label class="sf-cell">
          <span class="sf-label">School</span>
          <Dropdown :value="f.school ?? ''" @change="set('school', ($event.target as HTMLSelectElement).value || undefined)">
            <option value="">—</option>
            <option v-for="o in SCHOOLS" :key="o.id" :value="o.id">{{ o.label }}</option>
          </Dropdown>
        </label>
        <div class="sf-cell">
          <span class="sf-label">Components</span>
          <div class="sf-inline">
            <ChipPicker :model-value="components" :options="COMPONENTS" label="Components" @toggle="toggleComponent" />
            <input v-if="hasM" class="sf-material" :value="materialText" placeholder="Which materials (optional)" @change="setMaterial(($event.target as HTMLInputElement).value)" />
          </div>
        </div>
        <!-- free text, with the usual wordings as one-click picks -->
        <div v-for="key in (Object.keys(QUICK) as Quick[])" :key="key" class="sf-cell">
          <span class="sf-label">{{ LABELS[key] }}</span>
          <!-- typed, or one of the usual wordings from the box's list; only the time (a reaction's trigger goes in the
               Description) -->
          <SuggestInput :value="f[key] ?? ''" :options="QUICK[key].map(q => ({ value: q, label: q }))" :placeholder="PLACEHOLDER[key]" @change="set(key, ($event.target as HTMLInputElement).value.trim())" />
          <small v-if="key === 'castingTime' && hasTrigger" class="muted">Only the time here ("Reaction"): when it's taken goes at the start of the Description ("Cast as a reaction when …").</small>
          <small v-if="key === 'duration' && f.concentration && f.duration" class="muted">Reads: {{ durationText }}</small>
        </div>
        <div class="sf-cell">
          <span class="sf-label">Area</span>
          <div class="sf-inline">
            <Dropdown :value="area?.shape ?? ''" aria-label="Shape" @change="($event.target as HTMLSelectElement).value ? setArea({ shape: ($event.target as HTMLSelectElement).value as SpellArea['shape'] }) : setArea(null)">
              <option value="">none (one target)</option>
              <option v-for="s in SHAPES" :key="s.id" :value="s.id">{{ s.label }}</option>
            </Dropdown>
            <template v-if="area">
              <label class="small">{{ SHAPES.find(s => s.id === area!.shape)?.size }} <input type="number" min="5" step="5" class="effect-value" :value="area.size" @change="setArea({ size: num($event) ?? 5 })" /> ft</label>
              <label v-if="area.shape === 'line'" class="small">wide <input type="number" min="5" step="5" class="effect-value" :value="area.width ?? 5" @change="setArea({ width: num($event) })" /> ft</label>
              <label v-if="area.shape === 'cylinder'" class="small">high <input type="number" min="5" step="5" class="effect-value" :value="area.height ?? area.size" @change="setArea({ height: num($event) })" /> ft</label>
            </template>
          </div>
          <small v-if="area" class="muted">{{ areaText(area) }}</small>
        </div>
        <div class="sf-cell">
          <span class="sf-label">Casting</span>
          <div class="if-bools">
            <label class="check-chip"><input type="checkbox" role="switch" :checked="!!f.concentration" @change="toggle('concentration')" />Concentration</label>
            <label class="check-chip"><input type="checkbox" role="switch" :checked="!!f.ritual" @change="toggle('ritual')" />Ritual</label>
          </div>
        </div>
      </div>
    </section>

    <section class="sf-part">
      <h4>What it does</h4>
      <div class="spell-form">
        <div class="sf-cell full">
          <span class="sf-label">Attack or save</span>
          <div class="sf-inline">
            <Dropdown :value="f.spellType ?? ''" @change="set('spellType', ($event.target as HTMLSelectElement).value || undefined)">
              <option value="">—</option>
              <option v-for="o in KINDS" :key="o.id" :value="o.id">{{ o.label }}</option>
            </Dropdown>
            <Dropdown v-if="f.spellType === 'Saving throw' || f.savingThrow" :value="f.savingThrow ?? ''" aria-label="Saving throw" @change="set('savingThrow', ($event.target as HTMLSelectElement).value || undefined)">
              <option value="">which save?</option>
              <option v-for="o in ABILITIES" :key="o.id" :value="o.id">{{ o.label }}</option>
            </Dropdown>
            <span v-if="f.savingThrow" class="muted small">save</span>
          </div>
        </div>
        <!-- a Summoning spell: the creatures it calls (a choice of them asks when cast), how many, and their turn -->
        <div v-if="summoning" class="sf-cell full sf-summons">
          <span class="sf-label" title="Casting it adds them to the caster's Companions and, in a fight, to their side; with several, the player picks one">Summons</span>
          <FieldInput :def="summonsDef" :entry="entry" />
          <div class="sf-inline small">
            <label>How many <input type="number" min="1" :value="f.summonCount ?? ''" placeholder="1" @change="count('summonCount', $event)" /></label>
            <label title="More creatures for each slot level above the spell's own (Animate Dead)">more per level above <input type="number" min="0" :value="f.summonCountUp ?? ''" placeholder="0" @change="count('summonCountUp', $event)" /></label>
            <label class="check-chip" title="A familiar rolls its own initiative; other summons act right after their caster"><input type="checkbox" role="switch" :checked="!!f.summonOwnTurn" @change="toggle('summonOwnTurn')" />Rolls its own initiative</label>
          </div>
          <span class="muted small">A creature's AC and HP that grow with the slot are set on its own page (Summoned by a spell).</span>
        </div>
        <div class="sf-cell full">
          <span class="sf-label">Damage &amp; healing</span>
          <SpellRollsInput :model-value="f.rolls" :cantrip="f.level === 'Cantrip'" :spell="entry" @update:model-value="v => set('rolls', v)" />
        </div>
        <div class="sf-cell full">
          <span class="sf-label">Conditions it can cause</span>
          <div class="conds">
            <span v-for="c in f.conditions ?? []" :key="c" class="cond-chip" :class="'tone-' + conditionTone(c)" :style="conditionStyle(c)" :title="conditionText(c)"><ConditionIcon :name="c" />{{ conditionName(c) }}<button type="button" class="cond-x" :title="`Remove ${conditionName(c)}`" @click="toggleIn('conditions', c)"><Ico n="close" /></button></span>
            <SuggestInput class="cond-add-box" :options="missingOpts" placeholder="Add a condition…" aria-label="Add a condition" @change="addCondition" />
          </div>
        </div>
        <div class="sf-cell full">
          <span class="sf-label" title="What it does to a character while it lasts; switched on in their Spellbook, the sheet counts it until a long rest">While active <span class="muted small">(counted on a character's sheet while switched on)</span></span>
          <EffectsInput :model-value="f.active" @update:model-value="v => set('active', v)" />
        </div>
      </div>
    </section>

    <section class="sf-part">
      <h4>Who learns it</h4>
      <ProfChips :values="f.classes ?? []" :suggest="CLASSES" placeholder="Add a class…" @change="v => set('classes', v.length ? v : undefined)" />
    </section>
  </div>
</template>
