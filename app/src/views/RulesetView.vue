<script setup lang="ts">
// Archive → Ruleset: how the world's rules work (rules.ts). The GM keeps presets ("5e", "Shadowdark"…); every character
// plays by one (fixed when it's made), and one is the default for new characters and wherever no character is
// involved. The page shows and changes one preset at a time (picking it here changes nobody's rules); each rule shows
// its choices with what they do, and the search finds rules by name, text or keyword. A rule changed from the standard
// is marked. The currency belongs to the world, the same for every preset. Players see the presets, read-only; a world
// that follows a shared one has the GM's ruleset (sync.ts). The preset's conditions have a tab (#/rules/conditions).
import InTopBar from '../components/ui/InTopBar.vue'
import { errorText } from '../app/errors'
import { ask, tell } from '../app/ask'
import Dropdown from '../components/ui/Dropdown.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import FilterBar from '../components/ui/FilterBar.vue'
import CurrencyInput from '../components/edit/CurrencyInput.vue'
import ConditionsEditor from '../components/edit/ConditionsEditor.vue'
import { conditionDefs, conditionsChanged } from '../rules/conditionList'
import { computed, nextTick, onMounted, ref } from 'vue'
import { playerMode, state, touch } from '../data/store'
import { buildExport, download, planPresetExport } from '../data/transfer'
import { withProgress } from '../app/progress'
import { busy, isBusy } from '../app/busy'
import { pickImport } from '../app/ui'
import {
  RULES, activePreset, addPreset, cannotDelete, presetRefs, changedFromDefault, charactersOn, deletePreset, editPreset, editedPreset, presets, renamePreset,
  rule, setActivePreset, setRule, type RuleDef,
} from '../rules/rules'

const props = defineProps<{ tab?: 'conditions' }>()
const ro = computed(() => !!state.readOnly || playerMode.value || !!state.db?.follow)
const q = ref('')
const CURRENCY = RULES.find(r => r.currency)!
/** The preset's rules matching the search, by group (the currency is the world's: shown on its own). */
const groups = computed(() => {
  const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const hit = (r: RuleDef) => words.every(w => [r.label, r.text, r.group, r.keywords ?? '', ...r.options.map(o => `${o.label} ${o.text ?? ''}`)].join(' ').toLowerCase().includes(w))
  const out = new Map<string, RuleDef[]>()
  for (const r of RULES.filter(x => !x.currency && hit(x))) out.set(r.group, [...(out.get(r.group) ?? []), r])
  return [...out]
})
const currencyShown = computed(() => { const w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean); return w.every(x => `${CURRENCY.label} ${CURRENCY.text} ${CURRENCY.keywords}`.toLowerCase().includes(x)) })
const p = editedPreset
const changed = computed(() => RULES.filter(r => !r.currency && changedFromDefault(p.value, r.id)).length + (conditionsChanged.value ? 1 : 0))
const players = computed(() => charactersOn(p.value.id))
/** On the rules tab: how many conditions the search finds (by name or rule text), to point at their tab. */
const condHits = computed(() => {
  const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return 0
  return conditionDefs.value.filter(c => words.every(w => `${c.name} ${c.text}`.toLowerCase().includes(w))).length
})

// naming a new preset or renaming this one, in a box on the page
const naming = ref<'new' | 'rename' | null>(null)
const nameText = ref('')
const nameBox = ref<HTMLInputElement | null>(null)
function startNaming(kind: 'new' | 'rename') {
  naming.value = kind
  nameText.value = kind === 'new' ? `${p.value.name} (copy)` : p.value.name
  nextTick(() => { nameBox.value?.focus(); nameBox.value?.select() })
}
function saveName() {
  const n = nameText.value.trim()
  if (n && naming.value === 'new') {
    // a copy: the entries tagged for the preset, items' numbers and short blocks come along (rules.ts addPreset)
    addPreset(n)
  } else if (n) renamePreset(p.value.id, n)
  naming.value = null
}
const whyNot = computed(() => cannotDelete(p.value.id))
/** How many rules entries are tagged with the shown preset (they go into its export). */
const tagged = computed(() => Object.values(state.db?.entries ?? {}).filter(e => Array.isArray(e.fields.presets) && e.fields.presets.includes(p.value.id)).length)
/** The preset as a file: its rules, conditions, and the entries tagged with it (and what they point at). */
const exportPreset = () => busy('export-preset', 'Exporting the preset', async () => {
  try {
    const { blob, name } = await withProgress('Exporting the preset', () => buildExport(planPresetExport(p.value)))
    download(blob, name)
  } catch (e) { void tell("The preset couldn't be exported", errorText(e)) }
})
async function remove() {
  if (whyNot.value) return
  const r = presetRefs(p.value.id)
  const also = [r.tagged ? `${r.tagged} entr${r.tagged === 1 ? 'y is' : 'ies are'} tagged for it (an entry tagged only for it is then for every preset)` : '', r.blocks ? `${r.blocks} entr${r.blocks === 1 ? 'y holds' : 'ies hold'} numbers or a stat block for it (removed)` : ''].filter(Boolean)
  if (await ask({ title: `Remove the preset “${p.value.name}”?`, text: `Its settings are lost; no character plays by it.${also.length ? `\n\n${also.join('; ')}.` : ''}`, yes: 'Remove preset', danger: true })) deletePreset(p.value.id)
}
/** A typed number, kept in the rule's range; 0 counts (Attunement slots: 0), an empty or unreadable box is the standard. */
function setNumber(r: { id: string; default: string; number?: { min: number; max: number } }, typed: string) {
  const n = typed.trim() === '' ? NaN : Number(typed)
  const v = Number.isFinite(n) ? Math.min(r.number!.max, Math.max(r.number!.min, Math.round(n))) : Number(r.default)
  setRule(r.id, String(v))
}
// a new world's First steps card (Home): "Look at the rules" ticks once this page has been opened
onMounted(() => {
  const m = state.db?.meta
  if (m && !m.rulesSeen && !m.firstStepsDone && !playerMode.value && !state.readOnly && !state.db?.follow) { m.rulesSeen = true; touch() }
})
</script>

<template>
  <div class="ruleset-page">
    <!-- the title and the tabs stay in view; the preset (it holds both the rules and the conditions) scrolls away -->
    <div v-stick>
    <header class="list-head">
      <InTopBar><h1><span class="icon"><AppIcon ui="scales" /></span>Ruleset</h1></InTopBar>
      <span class="muted small">How the rules work in this world. Every character plays by one preset; the default is what new characters get.</span>
    </header>
    <nav class="tabs">
      <a href="#/rules" :class="{ on: props.tab !== 'conditions' }"><AppIcon ui="scales" /> Rules</a>
      <a href="#/rules/conditions" :class="{ on: props.tab === 'conditions' }"><AppIcon ui="skull" /> Conditions <span v-if="conditionsChanged" class="rs-mark small">changed</span></a>
      <a href="#/lists"><AppIcon ui="lists" /> Lists</a>
    </nav>
    </div>

    <div class="card rs-presets">
      <label>Preset
        <Dropdown :value="p.id" aria-label="The preset shown here" @change="editPreset(($event.target as HTMLSelectElement).value)">
          <option v-for="x in presets" :key="x.id" :value="x.id">{{ x.name }}{{ x.id === activePreset.id ? ' (default)' : '' }}</option>
        </Dropdown>
      </label>
      <span class="muted small">{{ changed ? `${changed} rule${changed === 1 ? '' : 's'} changed from the standard` : 'all rules as standard' }}
        · {{ players.length ? `${players.length} character${players.length === 1 ? '' : 's'} play${players.length === 1 ? 's' : ''} by it` : 'no character plays by it' }}</span>
      <div v-if="!ro" class="rs-bar-actions">
      <span class="rs-actions">
        <button v-if="p.id !== activePreset.id" class="link-btn small" title="New characters get this preset; pages without a character use it" @click="setActivePreset(p.id)">Make default</button>
        <button class="chip-btn" title="A new preset, starting as a copy of this one" @click="startNaming('new')"><Ico n="plus" /> New preset</button>
        <button class="link-btn small" @click="startNaming('rename')">Rename</button>
        <button v-if="presets.length > 1" class="link-btn small danger" :disabled="!!whyNot" :title="whyNot ?? 'Remove this preset'" @click="remove">Remove</button>
      </span>
      <span class="rs-actions rs-files">
        <button class="link-btn small" :title="`A file with this preset's rules and conditions${tagged ? ` and the ${tagged} entries tagged with it (with what they point at)` : ''}, for another world`" :class="{ 'is-busy': isBusy('export-preset') }" :disabled="isBusy('export-preset')" @click="exportPreset">Export preset</button>
        <button class="link-btn small" title="A preset's file from another world: the preset is added if this world doesn't have it, and its entries this world lacks" @click="pickImport">Import preset…</button>
      </span>
      </div>
      <form v-if="naming" class="rs-naming" @submit.prevent="saveName">
        <label>{{ naming === 'new' ? `New preset (a copy of “${p.name}”)` : 'New name' }}
          <input ref="nameBox" v-model="nameText" maxlength="60" @keydown.escape="naming = null" /></label>
        <button class="chip-btn" type="submit" :disabled="!nameText.trim()">{{ naming === 'new' ? 'Create' : 'Rename' }}</button>
        <button class="link-btn small" type="button" @click="naming = null">Cancel</button>
      </form>
      <p v-if="!ro && whyNot && presets.length > 1" class="muted small rs-why">Can't be removed: {{ whyNot }}</p>
    </div>

    <FilterBar v-model="q" input-class="rs-search" :placeholder="props.tab === 'conditions' ? 'Find a condition… (e.g. prone, speed)' : 'Find a rule… (e.g. weight, XP, exhaustion)'" :label="props.tab === 'conditions' ? 'Find a condition' : 'Find a rule'" />

    <ConditionsEditor v-if="props.tab === 'conditions'" :ro="ro" :q="q" />
    <template v-else>
    <section v-if="currencyShown" class="rs-group">
      <h2>The world</h2>
      <div class="card rs-rule" :class="{ changed: changedFromDefault(p, 'currency') }">
        <div class="rs-head"><b>{{ CURRENCY.label }}</b><span class="muted small">the same for every preset</span><span v-if="changedFromDefault(p, 'currency')" class="rs-mark small" title="Not as standard">changed</span></div>
        <p class="muted small">{{ CURRENCY.text }}</p>
        <CurrencyInput :disabled="ro" />
      </div>
    </section>
    <section v-for="[g, list] in groups" :key="g" class="rs-group">
      <h2>{{ g }}</h2>
      <div v-for="r in list" :key="r.id" class="card rs-rule" :class="{ changed: changedFromDefault(p, r.id) }">
        <div class="rs-head"><b>{{ r.label }}</b><span v-if="changedFromDefault(p, r.id)" class="rs-mark small" title="Not as standard">changed</span></div>
        <p class="muted small">{{ r.text }}</p>
        <label v-if="r.textInput" class="rs-number"><input type="text" :value="rule(r.id, p)" :placeholder="r.textInput.placeholder" :disabled="ro" :aria-label="r.label" maxlength="200"
          @change="setRule(r.id, ($event.target as HTMLInputElement).value.trim())" /></label>
        <label v-else-if="r.number" class="rs-number"><input type="number" :min="r.number.min" :max="r.number.max" :value="rule(r.id, p)" :disabled="ro" :aria-label="r.label"
          @change="setNumber(r, ($event.target as HTMLInputElement).value)" />
          <span class="muted small">{{ r.number.unit }} · standard {{ r.default }}</span></label>
        <div v-else class="rs-options" role="radiogroup" :aria-label="r.label">
          <label v-for="o in r.options" :key="o.id" class="rs-option" :class="{ on: rule(r.id, p) === o.id }">
            <input type="radio" :name="r.id" :checked="rule(r.id, p) === o.id" :disabled="ro" @change="setRule(r.id, o.id)" />
            <span><b>{{ o.label }}</b><span v-if="o.id === r.default" class="muted small"> · standard</span><br /><span v-if="o.text" class="muted small">{{ o.text }}</span></span>
          </label>
        </div>
      </div>
    </section>
    <p v-if="!groups.length && !currencyShown" class="muted">No rule matches “{{ q }}”.</p>
    <p v-if="condHits" class="muted small">{{ condHits }} condition{{ condHits === 1 ? '' : 's' }} match{{ condHits === 1 ? 'es' : '' }} too: <a href="#/rules/conditions">see the Conditions tab</a>.</p>
    </template>
  </div>
</template>
