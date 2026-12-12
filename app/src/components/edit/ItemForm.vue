<script setup lang="ts">
// An item's Edit form. On top, what it is: the basics (rarity with its usual price) and the stats of its kind — a
// weapon's showing its base weapon's damage, properties and mastery as defaults, armor's AC only for real armor.
// Below, side by side: what it gives (when it works, then its effects, spells & charges and features, each with
// what it's for; empty ones fold into + buttons) and what it needs (attunement, and who can use it, step by step).
import { clearOwn, editsBlock, entryFor, hasOwn, isOwnKey, unused, viewOf } from '../../composables/itemPresetView'
import { presets } from '../../rules/rules'
import Dropdown from '../ui/Dropdown.vue'
import { computed, reactive, watchEffect } from 'vue'
import type { Entry, Regain } from '../../model/types'
import { TYPES, MASTERY_OF, byKey, type FieldDef } from '../../model/schema'
import { changed, setField, toggleField } from '../../data/edit'
import { itemSubtypes, listOptions } from '../../data/store'
import { parseRegain, worksWhileOf } from '../../items/items'
import { mainCoin, formatMoney } from '../../rules/rules'
import { itemNamed } from '../../entries/lookup'
import { useParts } from '../../composables/useParts'
import FieldInput from './FieldInput.vue'
import BodyEditor from './BodyEditor.vue'
import ItemNeeds from './ItemNeeds.vue'
import AddPartsBar from './AddPartsBar.vue'
import { inputValue as val } from '../../app/dom'
import { openRecipe, recipeShown } from '../../composables/recipeOpen'

const props = defineProps<{ entry: Entry }>()
const f = computed(() => byKey(props.entry.fields))
const shown = (d: FieldDef) => !d.when || d.when.is.includes(String(f.value[d.when.field] ?? ''))

// ---- the rule preset shown (the Rules dropdown in the header, composables/itemPresetView) ----
const view = computed(() => viewOf(props.entry))
/** Editing that preset's own values (not the item's): its inputs write there, the item's show as hints. */
const own = computed(() => editsBlock(props.entry, view.value))
/** The item as the preset's own values (the preset's inputs), or the item itself. */
const target = computed(() => entryFor(props.entry, view.value))
const t = computed(() => byKey(target.value.fields))
/** The entry an input edits: a preset's own value, or the item's. */
const entryOf = (key: string) => (isOwnKey(key) ? target.value : props.entry)
/** What the preset's rules don't use (slots or weight, attunement, mastery…): left out. */
const hidden = computed(() => unused(view.value))
const hasOwnHere = computed(() => hasOwn(props.entry, view.value))
const viewName = computed(() => presets.value.find(p => p.id === view.value)?.name ?? '')
/** Under a preset's own values: the item's own one, as a hint, while the preset has none of its own. */
function baseHint(key: string): string {
  if (!own.value || !isOwnKey(key) || t.value[key] != null) return ''
  const d = TYPES.item.fields.find(x => x.key === key), v = f.value[key]
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return ''
  const shownV = d?.kind === 'money' ? formatMoney(v) : d?.kind === 'weight' ? `${v} lb` : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? 'yes' : String(v)
  return `as the item: ${shownV}`
}
/** A focus kind of its own (an orb, a holy symbol): its focus types are what it is, always shown. */
const isFocus = computed(() => f.value.kind === 'Spellcasting focus')
// armor is a focus only as a shield (an emblem on it)
const focusFits = (d: FieldDef) => d.key !== 'focus' || f.value.kind !== 'Armor' || f.value.armorType === 'Shield'
// the Subtype field only for a kind with subtypes (Lists → Item · Kind), or an item that has one written (it stays
// while the form is open, so clearing it to type another doesn't take the field away)
const hadSubtype = reactive(new Set<string>())
watchEffect(() => { if (f.value.subtype) hadSubtype.add(props.entry.id) })
const subtypeFits = (d: FieldDef) => d.key !== 'subtype' || itemSubtypes(f.value.kind).length > 0 || hadSubtype.has(props.entry.id)
const fields = computed(() => TYPES.item.fields.filter(d => shown(d) && focusFits(d) && subtypeFits(d) && d.key !== 'summary' && d.kind !== 'recipe' && !hidden.value.has(d.key)))
const fieldOf = (k: string) => fields.value.find(d => d.key === k)

/** What it gives, each with what it's for. */
const GIVES = [
  { id: 'effects', label: 'Effects', keys: ['effects'], hint: 'Always on while it works: +2 to saves, resistance, a speed' },
  { id: 'spells', label: 'Spells & charges', keys: ['charges', 'regain', 'recharge', 'spells'], hint: 'Spells cast from it, for charges or once per rest' },
  { id: 'features', label: 'Features', keys: ['speciesTraits'], hint: 'Named abilities with their own text, uses or choices (Sentience, Treantkin)' },
  { id: 'focus', label: 'Spellcasting focus', keys: ['focus'], hint: 'Cast with it instead of materials without a cost: which casters can' },
]
const GIVE_KEYS = GIVES.flatMap(x => x.keys)
/** The fields each "needs"/"gives" part takes, and the basics that move to the right (attunement). */
const NEED_KEYS = ['requirements', 'attunement']
const give = (id: string) => GIVES.find(x => x.id === id)!
const partFields = (id: string) => fields.value.filter(d => give(id).keys.includes(d.key))
const has = (id: string) => partFields(id).some(d => { const v = f.value[d.key]; return v != null && v !== '' && !(Array.isArray(v) && !v.length) })
const { shown: shownIds, addable, open, close } = useParts(() => GIVES.filter(x => partFields(x.id).length).map(x => x.id), has, {
  confirmClose: id => `Remove this item's ${give(id).label.toLowerCase()}?`,
  onClose: id => {
    if (!has(id)) return
    for (const d of partFields(id)) delete f.value[d.key]
    changed(props.entry)
  },
})
const visible = computed(() => [...shownIds.value, ...(isFocus.value && !shownIds.value.includes('focus') ? ['focus'] : [])].map(give).sort((a, b) => GIVES.indexOf(a) - GIVES.indexOf(b)))
const addableParts = computed(() => addable.value.filter(id => !(id === 'focus' && isFocus.value)))
const isGear = computed(() => !!fieldOf('effects'))

// ---- the basics and the kind's own stats ----
// (presetStats: edited through the Rules dropdown in the header, composables/itemPresetView)
const SPECIAL = ['worksWhile', 'regain', 'recharge', 'charges', 'damage', 'range', 'mastery', 'armorClass', 'stealthDis', 'rarity', 'presetStats', 'focus', 'slots', 'perSlot']
const basics = computed(() => fields.value.filter(d => !d.group && !GIVE_KEYS.includes(d.key) && !NEED_KEYS.includes(d.key) && !SPECIAL.includes(d.key)))
const groups = computed(() => {
  const out = new Map<string, FieldDef[]>()
  for (const d of fields.value) if (d.group && !SPECIAL.includes(d.key)) out.set(d.group, [...(out.get(d.group) ?? []), d])
  return [...out]
})
const WIDE = ['list', 'longtext', 'effects', 'itemSpells', 'requires', 'speciesTraits', 'equipment']
const short = (l: FieldDef[]) => l.filter(d => !WIDE.includes(d.kind) && d.kind !== 'bool')
const wide = (l: FieldDef[]) => l.filter(d => WIDE.includes(d.kind))
const bools = (l: FieldDef[]) => l.filter(d => d.kind === 'bool')
const toggleBool = (key: string) => toggleField(entryOf(key), key)
const setText = (k: string, v: string) => setField(entryOf(k), k, v.trim())
const setNumber = (k: string, v: string) => setField(entryOf(k), k, v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Number(v))
/** A preset without a weapon's properties (Shadowdark's longsword): an empty list, which setField would drop. */
const noProps = computed(() => own.value && Array.isArray(t.value.properties) && !(t.value.properties as unknown[]).length)
function setNoProps(on: boolean) { if (on) t.value.properties = []; else delete t.value.properties; changed(props.entry) }
// ---- inventory slots, in whole numbers: "[3] slots each" or "[20] per slot" (items.ts slotsOfItem) ----
const slotsShown = computed(() => !hidden.value.has('slots'))
/** The way the slots are given: how many one takes, or how many share one. */
const perMode = computed(() => t.value.perSlot != null || (own.value && t.value.slots == null && f.value.perSlot != null))
const slotsValue = computed(() => (perMode.value ? t.value.perSlot : t.value.slots) as number | undefined)
/** What it is without a number of its own: the item's (under a preset), else 1, or by its weight under a pound. */
const slotsHint = computed(() => {
  if (own.value && (f.value.perSlot != null || f.value.slots != null)) return f.value.perSlot != null ? `as the item: ${f.value.perSlot} per slot` : `as the item: ${f.value.slots}`
  const w = Number(f.value.weight)
  return w > 0 && w < 1 ? `empty: by its weight, ${Math.round(1 / w)} per slot` : 'empty: 1 slot'
})
function setSlots(v: string, per = perMode.value) {
  const n = v.trim() === '' ? undefined : Math.max(per ? 1 : 0, Math.round(Number(v)))
  const e = entryOf('slots')
  setField(e, per ? 'perSlot' : 'slots', n != null && Number.isFinite(n) ? n : undefined)
  setField(e, per ? 'slots' : 'perSlot', undefined)
}
/** Switching the way: the number typed moves over. */
const setMode = (per: boolean) => { if (per !== perMode.value) setSlots(String(slotsValue.value ?? (per ? 2 : 1)), per) }
/** What the armor type adds to the AC number. */
const armorType = computed(() => String(t.value.armorType ?? f.value.armorType ?? ''))
const acHint = computed(() => ({ Light: '+ Dex', Medium: '+ Dex (max 2)', Heavy: 'no Dex', Shield: 'added to AC' } as Record<string, string>)[armorType.value] ?? '')

// ---- rarity: the usual price (2024 rules; consumables half) ----
const PRICE: Record<string, number> = { Common: 100, Uncommon: 400, Rare: 4000, 'Very rare': 40000, Legendary: 200000 }
const consumable = computed(() => ['Potion', 'Scroll', 'Poison'].includes(String(f.value.kind ?? '')))
const usualPrice = computed(() => { const p = PRICE[String(f.value.rarity ?? '')]; return p ? (consumable.value ? p / 2 : p) * mainCoin() : undefined })
function setRarity(v: string) {
  if (v) f.value.rarity = v; else delete f.value.rarity
  const p = PRICE[v]
  if (p && f.value.value == null) f.value.value = (consumable.value ? p / 2 : p) * mainCoin()
  changed(props.entry)
}

// ---- a weapon: its base weapon's stats as defaults ----
const base = computed(() => (f.value.baseWeapon ? itemNamed(String(f.value.baseWeapon)) : undefined))
const baseMastery = computed(() => (f.value.baseWeapon ? MASTERY_OF[String(f.value.baseWeapon)] : undefined))
const ranged = computed(() => {
  const p = ((f.value.properties as string[] | undefined) ?? []).concat((base.value?.fields.properties as string[] | undefined) ?? []).map(x => x.toLowerCase())
  return !!f.value.range || !!t.value.range || p.some(x => x === 'ammunition' || x === 'thrown')
})
const realArmor = computed(() => ['Light', 'Medium', 'Heavy', 'Shield'].includes(armorType.value))
/** Heavy armor's Strength: its requirements' STR score (worn without it: −10 ft speed). */
const strNeeded = computed(() => (f.value.requirements as { scores?: { ability: string; min: number }[] } | undefined)?.scores?.find(x => x.ability === 'str')?.min)
function setStr(v: string) {
  const n = Number(v) || 0, r = { ...((f.value.requirements as Record<string, unknown> | undefined) ?? {}) } as { scores?: { ability: string; min: number }[] }
  const others = (r.scores ?? []).filter(x => x.ability !== 'str')
  r.scores = n ? [...others, { ability: 'str', min: n }] : others
  if (!r.scores.length) delete r.scores
  if (Object.keys(r).length) f.value.requirements = r; else delete f.value.requirements
  changed(props.entry)
}

// ---- when it works, and its charges coming back ----
const WHEN = [{ id: 'carried', label: 'carried' }, { id: 'equipped', label: 'equipped (worn or wielded)' }, { id: 'attuned', label: 'attuned' }]
const worksDefault = computed(() => worksWhileOf({ ...props.entry, fields: { ...props.entry.fields, worksWhile: undefined } } as Entry))
const regain = computed<Regain>(() => (f.value.regain as Regain | undefined) ?? {})
function setRegain(p: Partial<Regain>) {
  const n: Regain = { ...regain.value, ...p }
  if (!n.amount?.trim()) delete n.amount
  if (!n.when) delete n.when
  if (Object.keys(n).length) f.value.regain = n; else delete f.value.regain
  changed(props.entry)
}
function setCharges(v: string) { const n = Number(v); if (n > 0) f.value.charges = n; else delete f.value.charges; changed(props.entry) }
/** The written "regains" read as an amount and a time ("1d6 + 1 at dawn"), when it reads as one. */
const parsed = computed<Regain | undefined>(() => parseRegain(String(f.value.recharge ?? '')))
/** Spells cast for charges, while the item has none. */
const needsCharges = computed(() => ((f.value.spells as { how: string }[] | undefined) ?? []).some(x => x.how === 'charges'))
function useParsed() { if (parsed.value) { f.value.regain = parsed.value; delete f.value.recharge; changed(props.entry) } }
</script>

<template>
  <div class="item-form" :class="{ 'if-own': own }">
    <!-- another preset's own values: which inputs are its own, and the rest shared -->
    <p v-if="own" class="small if-own-note"><b>{{ viewName }}</b>: the marked fields are its own values (empty: as the item); the others are the same under every preset.
      <button v-if="hasOwnHere" type="button" class="link-btn small" :title="`Remove ${viewName}'s own values: it shows the item's again`" @click="clearOwn(entry, view)">Clear its own values</button></p>
    <section class="if-section">
      <h4>Basics</h4>
      <div class="if-grid">
        <label v-for="d in short(basics)" :key="d.key" class="sheet-field" :class="['k-' + d.kind, { 'own-field': own && isOwnKey(d.key) }]"><span>{{ d.label }}</span><FieldInput :def="d" :entry="entryOf(d.key)" /><small v-if="baseHint(d.key)" class="muted">{{ baseHint(d.key) }}</small>
          <!-- clothing: where it's worn decides its gear slot -->
          <small v-if="d.key === 'slot' && f.kind === 'Clothing'" class="muted">{{ f.slot === 'Chest' ? 'under the armor, in the clothes slot' : f.slot ? 'fills that gear slot' : 'none: worn over the rest, as many as one likes' }}</small></label>
        <!-- inventory slots: what one takes, or how many share one, whole numbers only -->
        <div v-if="slotsShown" class="sheet-field if-slots" :class="{ 'own-field': own }"><span>Inventory slots</span>
          <span class="if-slots-row">
            <input type="number" min="0" step="1" :value="slotsValue ?? ''" :placeholder="perMode ? '20' : '1'" :aria-label="perMode ? 'How many fit in one slot' : 'Slots one takes'" @change="setSlots(val($event))" />
            <!-- slots one takes (plate mail: 3), or how many share one (arrows: 20 per slot) -->
            <Dropdown compact :value="perMode ? 'per' : 'takes'" aria-label="Slots each, or how many per slot" @change="setMode(val($event) === 'per')">
              <option value="takes">{{ slotsValue === 1 ? 'slot' : 'slots' }} each</option><option value="per">per slot</option>
            </Dropdown>
          </span>
          <small v-if="slotsValue == null" class="muted">{{ slotsHint }}</small></div>
        <label class="sheet-field"><span>Rarity</span>
          <Dropdown :value="String(f.rarity ?? '')" @change="setRarity(val($event))">
            <option value="">—</option>
            <!-- the world's rarities (the Lists page) -->
            <option v-for="r in listOptions('item.rarity')" :key="r.id" :value="r.id">{{ r.label }}</option>
          </Dropdown>
          <small v-if="usualPrice" class="muted">usual price {{ formatMoney(usualPrice) }}{{ consumable ? ' (consumable: half)' : '' }}</small>
          <small v-else-if="f.rarity === 'Artifact'" class="muted">priceless</small></label>
      </div>
      <!-- a basic that's a list of options: the spellcasting focus types it is -->
      <template v-for="d in wide(basics)" :key="d.key">
        <label class="sheet-field if-wide" :class="'k-' + d.kind"><span>{{ d.label }}</span><FieldInput :def="d" :entry="entry" /></label>
      </template>
      <div v-if="bools(basics).length" class="if-bools">
        <label v-for="d in bools(basics)" :key="d.key" class="check-chip"><input type="checkbox" role="switch" :checked="!!(isOwnKey(d.key) ? t : f)[d.key]" @change="toggleBool(d.key)" />{{ d.label }}</label>
      </div>
    </section>

    <!-- an item that can be made but has no recipe yet: one button instead of an empty Crafting part and Recipe card -->
    <div v-if="groups.some(([g]) => g === 'Crafting') && !recipeShown(entry)" class="if-add">
      <button type="button" class="chip-btn" title="What it's made of, the tool it's made with, the crafting time and its effect" @click="openRecipe(entry)"><Ico n="plus" /> Recipe</button>
    </div>
    <section v-for="[g, ds] in groups.filter(([g]) => g !== 'Crafting' || recipeShown(entry))" :key="g" class="if-section">
      <h4>{{ g }}</h4>
      <div class="if-grid">
        <label v-for="d in short(ds)" :key="d.key" class="sheet-field" :class="['k-' + d.kind, { 'own-field': own && isOwnKey(d.key) }]"><span>{{ d.label }}</span><FieldInput :def="d" :entry="entryOf(d.key)" /><small v-if="baseHint(d.key)" class="muted">{{ baseHint(d.key) }}</small></label>
        <!-- a weapon: damage, range and mastery with its base weapon's as defaults -->
        <template v-if="g === 'Weapon'">
          <label class="sheet-field" :class="{ 'own-field': own }"><span>Damage</span><input :value="String(t.damage ?? '')" :placeholder="own ? String(f.damage ?? '') : base?.fields.damage ? `${base.fields.damage} (from ${base.name})` : 'e.g. 1d8'" @change="setText('damage', val($event))" /><small v-if="baseHint('damage')" class="muted">{{ baseHint('damage') }}</small></label>
          <label v-if="ranged" class="sheet-field" :class="{ 'own-field': own }"><span>Range</span><input :value="String(t.range ?? '')" :placeholder="own ? String(f.range ?? '') : base?.fields.range ? `${base.fields.range} (from ${base.name})` : 'e.g. 80/320'" @change="setText('range', val($event))" /><small v-if="baseHint('range')" class="muted">{{ baseHint('range') }}</small></label>
          <label v-if="!hidden.has('mastery')" class="sheet-field"><span>Mastery</span><FieldInput v-if="fieldOf('mastery')" :def="fieldOf('mastery')!" :entry="entry" />
            <small v-if="!f.mastery && baseMastery" class="muted">{{ baseMastery }} (from {{ f.baseWeapon }})</small></label>
        </template>
        <template v-if="g === 'Armor'">
          <label v-if="realArmor" class="sheet-field" :class="{ 'own-field': own }"><span>Armor class</span><input type="number" min="0" :value="t.armorClass ?? ''" :placeholder="own && f.armorClass != null ? String(f.armorClass) : armorType === 'Shield' ? 'e.g. 2' : 'e.g. 14'" @change="setNumber('armorClass', val($event))" /><small v-if="baseHint('armorClass') || acHint" class="muted">{{ [baseHint('armorClass'), acHint].filter(Boolean).join(' · ') }}</small></label>
          <label v-if="armorType === 'Heavy' && !hidden.has('strength')" class="sheet-field"><span>Strength needed</span><input type="number" min="0" max="30" :value="strNeeded ?? ''" placeholder="e.g. 15" @change="setStr(val($event))" /><small class="muted">worn without it: −10 ft speed</small></label>
        </template>
      </div>
      <div v-if="g === 'Armor' && !hidden.has('stealthDis') && (realArmor || t.stealthDis || f.stealthDis)" class="if-bools">
        <label class="check-chip" :class="{ 'own-field': own }" title="Disadvantage on Stealth checks while worn"><input type="checkbox" role="switch" :checked="!!t.stealthDis" @change="toggleBool('stealthDis')" />Stealth disadvantage<small v-if="baseHint('stealthDis')" class="muted"> ({{ baseHint('stealthDis') }})</small></label>
      </div>
      <template v-for="d in wide(ds)" :key="d.key">
        <label class="sheet-field if-wide" :class="['k-' + d.kind, { 'own-field': own && isOwnKey(d.key) }]"><span>{{ d.label }}</span>
          <FieldInput v-if="!(d.key === 'properties' && noProps)" :def="d" :entry="entryOf(d.key)" />
          <small v-if="baseHint(d.key) && !(d.key === 'properties' && noProps)" class="muted">{{ baseHint(d.key) }}</small>
          <!-- a weapon without properties under this preset (Shadowdark's longsword), where none would mean the item's -->
          <span v-if="d.key === 'properties' && own" class="small"><label class="check-chip"><input type="checkbox" role="switch" :checked="noProps" @change="setNoProps(($event.target as HTMLInputElement).checked)" />None under {{ viewName }}</label></span>
        </label>
      </template>
    </section>

    <!-- what it says: on its card, in pop-ups and printed cards; under another preset, that preset's own (empty: the item's) -->
    <div v-if="f.kind !== 'Scroll'" class="sheet-desc if-desc" :class="{ 'own-field': own }">
      <h4 class="field-label" title="What it says: shown on its card, in pop-ups and printed cards"><span>Description</span></h4>
      <BodyEditor :key="own ? view : 'item'" compact :model-value="String(t.summary ?? '')" :hint="entry.name" @update:model-value="v => setField(target, 'summary', v.trim() ? v : undefined)" />
      <p v-if="own && !t.summary && f.summary" class="muted small">Empty: {{ viewName }} shows the item's description.</p>
    </div>
    <div v-if="isGear" class="item-cols">
      <div class="ff-col ff-gives">
        <h4>What it gives</h4>
        <label class="cb-line small">Works while
          <Dropdown :value="String(f.worksWhile ?? '')" @change="setText('worksWhile', val($event))">
            <option value="">{{ WHEN.find(w => w.id === worksDefault)?.label }} (its kind's default)</option>
            <option v-for="w in WHEN" :key="w.id" :value="w.id">{{ w.label }}</option>
          </Dropdown></label>
        <section v-for="x in visible" :key="x.id" class="if-part">
          <h5>{{ x.label }} <span class="muted small">{{ x.hint }}</span> <button v-if="!(x.id === 'focus' && isFocus)" type="button" class="link-btn if-close" :title="has(x.id) ? `Remove the ${x.label.toLowerCase()}` : 'Hide this part'" @click="close(x.id)"><Ico n="close" /></button></h5>
          <template v-if="x.id === 'spells'">
            <!-- one line: how many charges, how many come back and when -->
            <div class="if-charges small">
              <label>Charges <input type="number" min="0" :value="f.charges ?? ''" placeholder="—" @change="setCharges(val($event))" /></label>
              <template v-if="f.charges">
                <span class="muted">·</span>
                <label>regains <input class="if-amount" :value="regain.amount ?? ''" placeholder="1d6+1, 3, all" @change="setRegain({ amount: val($event) })" /></label>
                <Dropdown compact :value="regain.when ?? ''" aria-label="When" @change="setRegain({ when: (val($event) || undefined) as Regain['when'] })">
                  <option value="">when…</option><option value="dawn">at dawn</option><option value="long">on a long rest</option><option value="short">on a short rest</option><option value="never">never</option>
                </Dropdown>
              </template>
            </div>
            <!-- an older item's regains as written, until it's turned into the line above -->
            <p v-if="f.recharge" class="small if-written"><span class="muted">Written as</span> “{{ f.recharge }}”
              <button v-if="parsed && !regain.amount" type="button" class="link-btn small" :title="`Regains ${parsed.amount}, ${parsed.when}: the sheet gives them back (or asks for the roll) on that rest`" @click="useParsed">use it as Regains</button>
              <button type="button" class="link-btn small" title="Remove the written version" @click="setText('recharge', '')"><Ico n="close" /></button></p>
            <p v-if="needsCharges && !f.charges" class="small warn-text">Some spells cost charges: give the item its Charges.</p>
            <FieldInput v-if="fieldOf('spells')" :def="fieldOf('spells')!" :entry="entry" />
          </template>
          <template v-else>
            <div v-for="d in wide(partFields(x.id))" :key="d.key" class="if-wide"><FieldInput :def="d" :entry="entry" /></div>
          </template>
        </section>
        <AddPartsBar class="if-add" :parts="addableParts" :label="id => give(id).label" :title="id => give(id).hint" @add="open" />
      </div>
      <div class="ff-col ff-needs">
        <h4>What it needs</h4>
        <ItemNeeds :e="entry" :no-attune="hidden.has('attunement')" />
      </div>
    </div>
  </div>
</template>
