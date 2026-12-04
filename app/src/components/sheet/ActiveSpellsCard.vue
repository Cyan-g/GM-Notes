<script setup lang="ts">
// On the play sheet, beside hit points and uses: the spells switched on in the Spellbook (Bless, Shield of Faith) and
// the features switched on in the features list (Rage), each with what it does and ✕ to end it. The sheet's numbers
// count them; a long rest ends them all.
import { useReadOnly } from '../../composables/useReadOnly'
import { computed } from 'vue'
import type { CharacterSheet, Entry } from '../../model/types'
import { editSheet } from '../../character/sheetData'
import { get } from '../../data/store'
import { endConcentration } from '../../character/conditions'
import { activeEffectsOf, activeSpells, toggleActive } from '../../spells/spells'
import { describeEffects } from '../../character/effects'
import { isOn, speciesTraits, toggleOn, withScale } from '../../character/species'
import EntryLink from '../entry/EntryLink.vue'

const props = defineProps<{ pc: Entry; s: CharacterSheet }>()
/** Nothing changes in a read-only world, nor on a character that's read-only here (a player's, at the GM's). */
const ro = useReadOnly()
const list = computed(() => activeSpells(props.s))
const features = computed(() => speciesTraits(props.pc, props.s).filter(a => a.active && a.trait.toggle && isOn(a, props.s)))
const endFeature = (key: string) => { if (!ro.value) editSheet(props.pc, x => toggleOn(x, key)) }
const end = (id: string) => { if (!ro.value) editSheet(props.pc, x => { if (x.concentrating === id) endConcentration(props.pc, x); else toggleActive(x, id) }) }
/** A concentration spell that isn't switched on (Hold Person): it shows here too, while it lasts. */
const conc = computed(() => { const id = props.s.concentrating; return id && !list.value.some(e => e.id === id) ? get(id) : undefined })
const endConc = () => { if (!ro.value) editSheet(props.pc, x => endConcentration(props.pc, x)) }
</script>

<template>
  <div v-if="list.length || features.length || conc" class="cs-hp cs-active">
    <span class="cs-label">Active</span>
    <div v-for="a in features" :key="a.key" class="cs-active-row">
      <b>{{ a.trait.name }}</b>
      <span class="muted small">{{ describeEffects((a.trait.effects ?? []).map(f => withScale(f, a))).join(' · ') }}</span>
      <button class="link-btn" :disabled="ro" title="End it" @click="endFeature(a.key)"><Ico n="close" /></button>
    </div>
    <div v-if="conc" class="cs-active-row">
      <b><EntryLink :id="conc.id" /></b>
      <span class="chip small">concentration</span>
      <button class="link-btn" :disabled="ro" title="Stop concentrating: the spell ends" @click="endConc"><Ico n="close" /></button>
    </div>
    <div v-for="e in list" :key="e.id" class="cs-active-row">
      <b><EntryLink :id="e.id" /></b>
      <span v-if="s.concentrating === e.id" class="chip small">concentration</span>
      <span class="muted small">{{ describeEffects(activeEffectsOf(e)).join(' · ') }}</span>
      <button class="link-btn" :disabled="ro" title="End it" @click="end(e.id)"><Ico n="close" /></button>
    </div>
  </div>
</template>
