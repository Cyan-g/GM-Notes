<script setup lang="ts">
// A class's basics on its Edit page: hit die, spellcasting, saves, proficiencies, skills, cantrips and prepared spells
// by level, feat levels, the subclass level and multiclassing. Each shows the class's current value; the 12 SRD classes
// start from the app's built-in values (marked "standard"), and anything changed here is stored on the entry and wins.
// "Reset" puts one back to the standard value.
import EntryPicker from './EntryPicker.vue'
import { levelCap, presets } from '../../rules/rules'
import Dropdown from '../ui/Dropdown.vue'
import { computed } from 'vue'
import type { ClassBasics } from '../../model/types'
import { builtInBasics } from '../../character/classRules'
import { DICE } from '../../model/classes'
import { entries, get, listOptions } from '../../data/store'
import { itemNamed } from '../../entries/lookup'
import { isToolKind } from '../../character/species'
import ProfChips from '../sheet/ProfChips.vue'
import { armorItemOptions } from '../../items/items'
import ClassKitsInput from './ClassKitsInput.vue'
import { SKILLS, ABILITY_KEYS, ABILITY_NAME, ABILITY_UPPER } from '../../model/dnd'

type Key = keyof ClassBasics
const props = defineProps<{ cls: string }>()
const model = defineModel<ClassBasics | undefined>()
const own = computed<ClassBasics>(() => model.value ?? {})
const base = computed(() => builtInBasics(props.cls))
/** What the class has now: its own value where it sets one, else the standard one. */
const cur = computed<ClassBasics>(() => ({ ...base.value, ...own.value }))
const isOwn = (k: Key) => own.value[k] !== undefined

function set<K extends Key>(k: K, v: ClassBasics[K] | undefined) {
  const next: ClassBasics = { ...own.value }
  if (v === undefined || JSON.stringify(v) === JSON.stringify(base.value[k])) delete next[k]
  else next[k] = v
  model.value = Object.keys(next).length ? next : undefined
}
const reset = (k: Key) => set(k, undefined)
const toggle = <T,>(list: T[] | undefined, x: T) => (list ?? []).includes(x) ? (list ?? []).filter(y => y !== x) : [...(list ?? []), x]

const CASTERS: { id: NonNullable<ClassBasics['caster']>; label: string }[] = [
  { id: 'none', label: 'No spellcasting' }, { id: 'full', label: 'Full caster (Wizard, Cleric…)' }, { id: 'half', label: 'Half caster (Paladin, Ranger)' },
  { id: 'third', label: 'Third caster (Eldritch Knight)' }, { id: 'pact', label: 'Pact Magic (Warlock)' }, { id: 'artificer', label: 'Artificer (half, rounded up)' },
  { id: 'check', label: 'Spellcasting checks, no slots (Shadowdark)' },
]
// the world's armor types, weapon categories and weapons (the Lists page)
const ARMOR = computed(() => listOptions('item.armorType').map(o => o.id))
const ARMOR_TOGGLES = computed(() => listOptions('item.armorType'))
const WEAPONS = computed(() => listOptions('item.weaponCategory').map(o => o.id))
const WEAPON_TOGGLES = computed(() => listOptions('item.weaponCategory').map(o => ({ id: o.id, label: `${o.label} weapons` })))
/** Single weapons a class can be proficient with (a Rogue's Rapier), besides Simple and Martial ones. */
const SKILL_OPTIONS = SKILLS.map(s => ({ id: s.name, label: s.name }))
const WEAPON_NAMES = computed(() => [...listOptions('item.baseWeapon')].sort((a, b) => a.label.localeCompare(b.label)))
const LEVELS = Array.from({ length: 20 }, (_, i) => i + 1)
const casts = computed(() => (cur.value.caster ?? 'none') !== 'none')
/** A check caster (Shadowdark): spells known by level and tier, a natural 1's entry; no slots, cantrips or preparing. */
const byCheck = computed(() => cur.value.caster === 'check')
const TIERS = [1, 2, 3, 4, 5]
/** Its levels: up to the level cap of the presets the class is for (Shadowdark: 10), or the default's. */
const CHECK_LEVELS = computed(() => {
  const tags = get(props.cls)?.fields.presets ?? []
  const caps = tags.length ? tags.map(id => levelCap(presets.value.find(p => p.id === id))) : [levelCap()]
  return LEVELS.slice(0, Math.max(1, Math.min(20, Math.max(...caps))))
})
function setKnown(level: number, tier: number, v: string) {
  const t = (cur.value.knownByTier ?? []).map(r => [...r])
  while (t.length < level) t.push([...(t.at(-1) ?? [0, 0, 0, 0, 0])])
  const row = t[level - 1]
  while (row.length < 5) row.push(0)
  row[tier - 1] = Math.max(0, Number(v) || 0)
  set('knownByTier', t)
}
/** One number per level for a by-level table (cantrips, prepared spells). */
function setAt(k: 'cantrips' | 'prepared', i: number, v: string) {
  const list = [...(cur.value[k] ?? Array(20).fill(0))]
  while (list.length < 20) list.push(list.at(-1) ?? 0)
  list[i] = Math.max(0, Number(v) || 0)
  set(k, list)
}
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }
const mc = computed(() => cur.value.multiclass ?? { primary: [], armor: [], weapons: [], tools: [] })
const setMc = (patch: Partial<NonNullable<ClassBasics['multiclass']>>) => set('multiclass', { ...mc.value, ...patch })
/** The world's tools and instruments (its Tool items), offered as the class's tool proficiencies. */
const toolItems = computed(() => entries.value.filter(isToolKind).map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label)))
/** Tools stored by name (the built-in SRD values) shown as the world's item of that name, where it has one. */
const toolIds = (l?: string[]) => (l ?? []).map(t => (get(t)?.type === 'item' ? t : itemNamed(t)?.id ?? t))
// only a changed value is tagged ("standard" on every heading said nothing; the intro says where values come from)
const tag = (k: Key) => (isOwn(k) ? 'changed' : '')
</script>

<template>
  <div class="class-basics">
    <p class="muted small">What the class gives a character. <template v-if="Object.keys(builtInBasics(cls)).length > 4">The SRD's values are filled in; anything you change here wins.</template><template v-else>Fill these in so the wizard, level-up and spell slots know this class.</template></p>

    <div class="cb-grid">
      <label class="cb-row"><span>Hit die</span>
        <Dropdown :value="cur.hitDie" @change="set('hitDie', ($event.target as HTMLSelectElement).value)"><option v-for="d in DICE" :key="d" :value="d">{{ d }}</option></Dropdown>
        <span class="cb-tag" :class="tag('hitDie')">{{ tag('hitDie') }}</span><button v-if="isOwn('hitDie')" type="button" class="link-btn small" @click="reset('hitDie')">Reset</button></label>
      <label class="cb-row"><span>Subclass at level</span>
        <input type="number" min="1" max="20" :value="cur.subclassLevel" @change="set('subclassLevel', num($event))" />
        <span class="cb-tag" :class="tag('subclassLevel')">{{ tag('subclassLevel') }}</span><button v-if="isOwn('subclassLevel')" type="button" class="link-btn small" @click="reset('subclassLevel')">Reset</button></label>
    </div>

    <h4>Saving throws <span class="cb-tag" :class="tag('saves')">{{ tag('saves') }}</span><button v-if="isOwn('saves')" type="button" class="link-btn small" @click="reset('saves')">Reset</button></h4>
    <div class="chip-toggles"><button class="chip-toggle" v-for="a in ABILITY_KEYS" :key="a" type="button" :class="{ on: cur.saves?.includes(a) }" :aria-pressed="!!(cur.saves?.includes(a))" @click="set('saves', toggle(cur.saves, a))">{{ ABILITY_UPPER[a] }}</button></div>

    <h4>Proficiencies <span class="cb-tag" :class="isOwn('armor') || isOwn('weapons') || isOwn('tools') ? 'changed' : tag('armor')">{{ isOwn('armor') || isOwn('weapons') || isOwn('tools') ? 'changed' : tag('armor') }}</span>
      <button v-if="isOwn('armor') || isOwn('weapons') || isOwn('tools')" type="button" class="link-btn small" @click="reset('armor'); reset('weapons'); reset('tools')">Reset</button></h4>
    <!-- the armor types, or single armors (a Shadowdark thief: leather armor and mithral chainmail) -->
    <div class="cb-line"><span class="muted small">Armor</span><ProfChips :values="cur.armor ?? []" :toggles="ARMOR_TOGGLES" :suggest="armorItemOptions()" placeholder="Add an armor…" @change="v => set('armor', v)" /></div>
    <div class="cb-line"><span class="muted small">Weapons</span><ProfChips :values="cur.weapons ?? []" :toggles="WEAPON_TOGGLES" :suggest="WEAPON_NAMES" :create="(x: string) => x" placeholder="Add a weapon…" @change="v => set('weapons', v)" /></div>
    <div class="cb-line"><span class="muted small">Tools</span><ProfChips :values="toolIds(cur.tools)" :suggest="toolItems" :create="(x: string) => x" placeholder="Add a tool…" @change="v => set('tools', v)" /></div>

    <h4>Skills <span class="cb-tag" :class="tag('skills')">{{ tag('skills') }}</span><button v-if="isOwn('skills')" type="button" class="link-btn small" @click="reset('skills')">Reset</button></h4>
    <div class="cb-line"><span class="muted small">Pick</span><input class="cb-num" type="number" min="0" max="18" :value="cur.skills?.count ?? 2" @change="set('skills', { count: num($event) ?? 0, from: cur.skills?.from ?? [] })" />
      <span class="muted small">from {{ cur.skills?.from?.length ? '' : 'any skill (none ticked)' }}</span></div>
    <ProfChips :values="cur.skills?.from ?? []" :suggest="SKILL_OPTIONS" placeholder="Add a skill…" @change="v => set('skills', { count: cur.skills?.count ?? 2, from: v })" />

    <h4>Spellcasting <span class="cb-tag" :class="isOwn('caster') || isOwn('casting') ? 'changed' : tag('caster')">{{ isOwn('caster') || isOwn('casting') ? 'changed' : tag('caster') }}</span>
      <button v-if="isOwn('caster') || isOwn('casting')" type="button" class="link-btn small" @click="reset('caster'); reset('casting')">Reset</button></h4>
    <div class="cb-line">
      <Dropdown :value="cur.caster ?? 'none'" aria-label="Spell slots" @change="set('caster', ($event.target as HTMLSelectElement).value as ClassBasics['caster'])"><option v-for="c in CASTERS" :key="c.id" :value="c.id">{{ c.label }}</option></Dropdown>
      <Dropdown v-if="casts" :value="cur.casting ?? ''" aria-label="Casting ability" @change="set('casting', (($event.target as HTMLSelectElement).value || undefined) as ClassBasics['casting'])"><option value="">Casting ability…</option><option v-for="a in ABILITY_KEYS" :key="a" :value="a">{{ ABILITY_NAME[a] }}</option></Dropdown>
    </div>
    <label class="check-chip cb-deity"><input type="checkbox" role="switch" :checked="!!cur.deity" @change="set('deity', ($event.target as HTMLInputElement).checked || undefined)" /> <span class="small">Worships a deity <span class="muted">(picked in the creator, from the world's deities of the character's alignment)</span></span></label>
    <template v-if="byCheck">
      <p class="muted small">A spellcasting check per spell (d20 + the casting ability against 10 + the spell's tier); a failed one is lost until a rest. Spells known by level and tier:</p>
      <div class="cb-levels">
        <table class="grid cb-table">
          <thead><tr><th>Level</th><th v-for="t in TIERS" :key="t">Tier {{ t }}</th></tr></thead>
          <tbody>
            <tr v-for="l in CHECK_LEVELS" :key="l"><th>{{ l }}</th>
              <td v-for="t in TIERS" :key="t"><input type="number" min="0" :value="cur.knownByTier?.[l - 1]?.[t - 1] ?? 0" :aria-label="`Tier ${t} spells known at level ${l}`" @change="setKnown(l, t, ($event.target as HTMLInputElement).value)" /></td></tr>
          </tbody>
        </table>
      </div>
      <div class="cb-line"><span class="muted small">On a natural 1, roll on</span>
        <EntryPicker :model-value="cur.mishap" placeholder="an entry: the mishap table, the penance…" @update:model-value="v => set('mishap', v || undefined)" /></div>
    </template>
    <template v-else-if="casts">
      <div class="cb-levels">
        <table class="grid cb-table">
          <thead><tr><th>Level</th><th v-for="l in LEVELS" :key="l">{{ l }}</th></tr></thead>
          <tbody>
            <tr><th>Cantrips <button v-if="isOwn('cantrips')" type="button" class="link-btn small" @click="reset('cantrips')">Reset</button></th>
              <td v-for="(l, i) in LEVELS" :key="l"><input type="number" min="0" :value="cur.cantrips?.[i] ?? 0" :aria-label="`Cantrips at level ${l}`" @change="setAt('cantrips', i, ($event.target as HTMLInputElement).value)" /></td></tr>
            <tr><th>Prepared <button v-if="isOwn('prepared')" type="button" class="link-btn small" @click="reset('prepared')">Reset</button></th>
              <td v-for="(l, i) in LEVELS" :key="l"><input type="number" min="0" :value="cur.prepared?.[i] ?? 0" :aria-label="`Prepared spells at level ${l}`" @change="setAt('prepared', i, ($event.target as HTMLInputElement).value)" /></td></tr>
          </tbody>
        </table>
      </div>
      <label class="cb-line"><span class="muted small">Prepares its spells from</span>
        <Dropdown :value="cur.spellSource ?? (cur.spellbook ? 'book' : 'list')" aria-label="Where it prepares its spells from" @change="set('spellSource', ($event.target as HTMLSelectElement).value as ClassBasics['spellSource'])">
          <option value="list">its class list, changed after a long rest (Cleric, Druid, Paladin)</option>
          <option value="swap">its class list, one swapped when it gains a level (Bard, Sorcerer, Warlock)</option>
          <option value="book">a spellbook (Wizard)</option>
        </Dropdown></label>
      <label class="cb-line"><span class="muted small">Spellcasting focus</span>
        <Dropdown :value="cur.focus ?? ''" aria-label="The spellcasting focus it can use" @change="set('focus', (($event.target as HTMLSelectElement).value || undefined) as ClassBasics['focus'])">
          <option value="">none</option>
          <option value="Arcane focus">an arcane focus (Sorcerer, Warlock, Wizard)</option>
          <option value="Druidic focus">a druidic focus (Druid, Ranger)</option>
          <option value="Holy symbol">a holy symbol (Cleric, Paladin)</option>
          <option value="Instrument">a musical instrument (Bard)</option>
        </Dropdown></label>
      <label class="cb-line"><span class="muted small">Spellbook spells at level 1 (+2 a level)</span><input class="cb-num" type="number" min="0" :value="cur.spellbook ?? ''" placeholder="none" @change="set('spellbook', num($event) ?? 0)" /></label>
    </template>

    <h4>Feat levels <span class="cb-tag" :class="tag('featLevels')">{{ tag('featLevels') }}</span><button v-if="isOwn('featLevels')" type="button" class="link-btn small" @click="reset('featLevels')">Reset</button></h4>
    <div class="cb-skills"><button v-for="l in LEVELS" :key="l" type="button" class="chip-btn cb-lv" :class="{ on: cur.featLevels?.includes(l) }" @click="set('featLevels', toggle(cur.featLevels, l).sort((a, b) => a - b))">{{ l }}</button></div>

    <h4>Starting equipment <span class="cb-tag" :class="tag('equipment')">{{ tag('equipment') }}</span><button v-if="isOwn('equipment')" type="button" class="link-btn small" @click="reset('equipment')">Reset</button></h4>
    <p class="muted small">The options a new character picks one of in the wizard. Only your world's items are handed out.</p>
    <ClassKitsInput :kits="cur.equipment ?? []" @change="v => set('equipment', v.length ? v : undefined)" />

    <h4>Multiclassing <span class="cb-tag" :class="tag('multiclass')">{{ tag('multiclass') }}</span><button v-if="isOwn('multiclass')" type="button" class="link-btn small" @click="reset('multiclass')">Reset</button></h4>
    <div class="cb-line"><span class="muted small">Needs 13 in</span>
      <div class="chip-toggles"><button class="chip-toggle" v-for="a in ABILITY_KEYS" :key="a" type="button" :class="{ on: mc.primary.includes(a) }" :aria-pressed="!!(mc.primary.includes(a))" @click="setMc({ primary: toggle(mc.primary, a) })">{{ ABILITY_UPPER[a] }}</button></div>
      <label v-if="mc.primary.length > 1" class="check-chip small"><input type="checkbox" role="switch" :checked="!!mc.any" @change="setMc({ any: ($event.target as HTMLInputElement).checked || undefined })" /> one of them is enough</label></div>
    <div class="cb-line"><span class="muted small">Gives</span>
      <div class="chip-toggles"><button class="chip-toggle" v-for="x in [...ARMOR, ...WEAPONS]" :key="x" type="button" :class="{ on: [...mc.armor, ...mc.weapons].includes(x) }" :aria-pressed="!!([...mc.armor, ...mc.weapons].includes(x))" @click="ARMOR.includes(x) ? setMc({ armor: toggle(mc.armor, x) }) : setMc({ weapons: toggle(mc.weapons, x) })">{{ x }}</button></div></div>
    <div class="cb-line"><span class="muted small">Tools</span><ProfChips :values="toolIds(mc.tools)" :suggest="toolItems" :create="(x: string) => x" placeholder="Add a tool…" @change="v => setMc({ tools: v })" /></div>
    <div class="cb-line">
      <label class="small">Skills <input class="cb-num" type="number" min="0" :value="mc.skills ?? 0" @change="setMc({ skills: num($event) || undefined })" /></label>
      <label class="small">Instruments <input class="cb-num" type="number" min="0" :value="mc.instruments ?? 0" @change="setMc({ instruments: num($event) || undefined })" /></label></div>
  </div>
</template>
