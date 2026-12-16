<script setup lang="ts">
// The sheet's Edit page side: the casting ability (the class's, or one picked) with the spell numbers, and the
// proficiencies and languages picked by hand (what the classes, species, background and feats give is greyed).
// Split out of CharacterSheet.vue.
import { computed, ref } from 'vue'
import type { Ability, CharacterSheet, Entry, Proficiencies } from '../../model/types'
import { useReadOnly } from '../../composables/useReadOnly'
import { changed } from '../../data/edit'
import { hrefTab } from '../../app/router'
import { byType, listOptions, setList } from '../../data/store'
import { castingAbility, profsOf } from '../../character/sheet'
import { profsToEdit, sheetOrBlank, sheetToEdit } from '../../character/sheetData'
import { classesOf, totalLevel } from '../../model/classes'
import { ABILITIES, mod, signed } from '../../model/dnd'
import { breakdown, gearTotals, partsDown, scoreWith, sum, type Part } from '../../character/effects'
import { armorItemOptions } from '../../items/items'
import { casterOf, castsByCheck } from '../../character/classRules'
import { speciesGrants } from '../../character/species'
import { profFor, term } from '../../rules/rules'
import Dropdown from '../ui/Dropdown.vue'
import ProfChips from './ProfChips.vue'

const props = defineProps<{ pc: Entry }>()
// ---- attacks typed by hand (CustomAttack): name, to-hit and what it does, as written ----
function addAtk() { edit(x => { (x.customAttacks ??= []).push({ name: '' }) }) }
function removeAtk(i: number) { edit(x => { x.customAttacks?.splice(i, 1); if (!x.customAttacks?.length) delete x.customAttacks }) }
function setAtk(i: number, key: 'name' | 'hit' | 'text', ev: Event) {
  const v = (ev.target as HTMLInputElement).value.trim()
  edit(x => { const a = x.customAttacks?.[i]; if (!a) return; if (v || key === 'name') a[key] = v; else delete a[key] })
}
const ro = useReadOnly()
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const gt = computed(() => gearTotals(props.pc, s.value))
const prof = computed(() => profFor(totalLevel(props.pc), props.pc))
const classes = computed(() => classesOf(props.pc))
const cast = computed(() => castingAbility(props.pc, s.value))
/** Every casting class casts by checks (Shadowdark): a spellcasting check instead of a save DC and spell attack. */
const byChecks = computed(() => { const c = classes.value.filter(l => casterOf(l.class) !== 'none'); return c.length > 0 && c.every(l => castsByCheck(l.class)) })
const castMod = computed(() => (cast.value ? mod(scoreWith(s.value, cast.value, gt.value)) : 0))
const spellDC = computed(() => 8 + prof.value + castMod.value + sum(gt.value.spellDC))
const spellAtk = computed(() => prof.value + castMod.value + sum(gt.value.spellAttack))
/** A total's tooltip: what it is without gear, then each item's part. */
const tipOf = (total: number, parts: Part[], fmt = signed) => breakdown(`${fmt(total - sum(parts))} without gear`, parts)
// ---- proficiencies: picked from the lists items use, so attacks, armor and the Workbench can check them ----
// (only the typed ones here; the species' and the others' are shown greyed)
const profs = computed(() => profsOf(props.pc, s.value, true))
const armorTypes = computed(() => listOptions('item.armorType'))
const tools = computed(() => (byType.value.get('item') ?? []).filter(e => e.fields.kind === 'Tool').map(e => ({ id: e.id, label: e.name })).sort((a, b) => a.label.localeCompare(b.label)))
/** A language typed on the sheet that isn't in the list yet is added to it. */
function newLanguage(label: string) {
  const l = listOptions('language')
  if (!l.some(o => o.id === label)) setList('language', [...l, { id: label, label }])
  return label
}
const given = computed(() => speciesGrants(props.pc, s.value))
const givenOf = (k: 'armor' | 'weapon' | 'tool' | 'language') => given.value.filter(g => g.kind === k).map(g => ({ id: g.id, from: g.from }))
const otherOpen = ref(false)
const text = (ev: Event) => (ev.target as HTMLInputElement).value.trim() || undefined
function edit(fn: (s: CharacterSheet) => void) { if (ro.value) return; fn(sheetToEdit(props.pc)); changed(props.pc) }
const setProfs = (k: Exclude<keyof Proficiencies, 'other'>, v: string[]) => edit(x => { profsToEdit(x)[k] = v })
</script>

<template>
  <section class="cs-side">
    <!-- attacks of the character's own, typed as written (weapons and cantrips come by themselves) -->
    <h3>Attacks <span class="muted small">besides weapons and cantrips</span></h3>
    <div class="cs-custom-atks">
      <div v-for="(a, i) in s.customAttacks ?? []" :key="i" class="cs-custom-atk">
        <input :value="a.name" placeholder="Name" aria-label="Attack name" :disabled="ro" @change="setAtk(i, 'name', $event)" />
        <input :value="a.hit ?? ''" placeholder="+5" aria-label="To hit" class="cs-atk-hit" :disabled="ro" @change="setAtk(i, 'hit', $event)" />
        <input :value="a.text ?? ''" placeholder="1d6+3 piercing, the target is grappled" aria-label="What it does" :disabled="ro" @change="setAtk(i, 'text', $event)" />
        <button v-if="!ro" type="button" class="link-btn" title="Remove this attack" @click="removeAtk(i)"><Ico n="close" /></button>
      </div>
      <button v-if="!ro" type="button" class="link-btn small" @click="addAtk"><Ico n="plus" /> Attack</button>
    </div>

    <h3>Spellcasting</h3>
    <div class="cs-cast">
      <Dropdown :value="s.spellAbility ?? ''" @change="edit(x => x.spellAbility = (($event.target as HTMLSelectElement).value || undefined) as Ability | undefined)">
        <option value="">{{ cast && !s.spellAbility ? `${ABILITIES.find(a => a.key === cast)?.label ?? cast} (the class's)` : 'None' }}</option>
        <option v-for="a in ABILITIES" :key="a.key" :value="a.key">{{ a.label }}</option>
      </Dropdown>
      <template v-if="cast && byChecks"><span title="d20 + this against 10 + the spell's tier">Spellcasting check <b v-flash="spellAtk" :class="{ 'gear-mod tip': gt.spellAttack.length }" :data-tip="tipOf(spellAtk, gt.spellAttack)">{{ signed(spellAtk) }}</b></span></template>
      <template v-else-if="cast"><span>Save DC <b v-flash="spellDC" :class="{ 'gear-mod tip': gt.spellDC.length, 'gear-down': partsDown(gt.spellDC) }" :data-tip="tipOf(spellDC, gt.spellDC, String)">{{ spellDC }}</b></span><span>Attack <b v-flash="spellAtk" :class="{ 'gear-mod tip': gt.spellAttack.length }" :data-tip="tipOf(spellAtk, gt.spellAttack)">{{ signed(spellAtk) }}</b></span></template>
      <a :href="hrefTab(pc.id, 'spellbook')" class="small">Spellbook →</a>
    </div>

    <h3>Proficiencies &amp; languages</h3>
    <div class="cs-profs">
      <ProfChips label="Armor" :values="profs.armor" :given="givenOf('armor')" :toggles="armorTypes" :suggest="armorItemOptions()" placeholder="Add an armor…" @change="setProfs('armor', $event)" />
      <ProfChips label="Weapons" :values="profs.weapons" :given="givenOf('weapon')" :toggles="listOptions('item.weaponCategory')" :suggest="listOptions('item.baseWeapon')" placeholder="Add a weapon…" @change="setProfs('weapons', $event)" />
      <ProfChips label="Tools" :values="profs.tools" :given="givenOf('tool')" :suggest="tools" placeholder="Add a tool…" @change="setProfs('tools', $event)" />
      <ProfChips label="Languages" :values="profs.languages" :given="givenOf('language')" :suggest="listOptions('language')" :create="newLanguage" placeholder="Add a language…" @change="setProfs('languages', $event)" />
      <p v-if="given.some(g => g.kind !== 'skill')" class="muted small">Greyed: from the classes, {{ term('species', pc, 'lower') }}, {{ term('background', pc, 'lower') }} and {{ term('feat', pc, 'plural') }} (they come by themselves).</p>
      <textarea v-if="profs.other || otherOpen" rows="2" :value="profs.other ?? ''" placeholder="Other proficiencies, e.g. vehicles (land)" aria-label="Other proficiencies" @change="edit(x => profsToEdit(x).other = text($event))" />
      <button v-else type="button" class="link-btn small cs-other-add" @click="otherOpen = true"><Ico n="plus" /> Other proficiencies</button>
    </div>
  </section>
</template>
