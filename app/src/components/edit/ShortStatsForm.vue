<script setup lang="ts">
// An NPC's or creature's Shadowdark-style stat block for one rule preset (fields.stats[presetId], StatsCard), edited in
// the block itself as read mode prints it (Statblock.vue): type and alignment, AC (and what it's from), HP, speed as
// written, the six modifiers, level and morale, the traits, the attacks (name and text) and the description. Values are
// inputs where their text is; styles: styles/app/inplace.css.
import { computed } from 'vue'
import type { Entry, Feature, Statblock } from '../../model/types'
import { creatureTypeOptions, typeIdOf, typeLine, typeParts } from '../../combat/creatureType'
import { statBlocks } from '../../combat/encounter'
import { putBlock } from '../../combat/blockEdit'
import { ABILITY_KEYS, ABILITY_NAME, ABILITY_UPPER, signed, type Ability } from '../../model/dnd'
import { bonusOrNone, inputNumberOrNone } from '../../app/dom'
import Dropdown from '../ui/Dropdown.vue'
import LinkTextarea from './LinkTextarea.vue'

const props = defineProps<{ e: Entry; presetId: string }>()
const b = computed<Statblock>(() => statBlocks(props.e)[props.presetId] ?? {})
function put(patch: Partial<Statblock>) {
  const next: Statblock = { ...b.value, ...patch }
  for (const k of Object.keys(next) as (keyof Statblock)[]) if (next[k] === undefined || next[k] === '') delete next[k]
  putBlock(props.e, props.presetId, next)
}
const text = (ev: Event) => (ev.target as HTMLInputElement).value.trim() || undefined
/** The type list's option (combat/creatureType.ts); tags a 5e block wrote after it stay. */
const TYPES = computed(() => creatureTypeOptions())
const typeValue = computed(() => typeIdOf(b.value.creatureType))
const setType = (ev: Event) => put({ creatureType: typeLine((ev.target as HTMLSelectElement).value, typeParts(b.value.creatureType).tags) })
const setMod = (a: Ability, ev: Event) => {
  const mods = { ...(b.value.mods ?? {}) }
  const el = ev.target as HTMLInputElement, v = bonusOrNone(el.value)
  // not a number: the box shows the old modifier again
  if (v === undefined) { el.value = mods[a] == null ? '' : signed(mods[a]!, '-'); return }
  if (v == null) delete mods[a]; else mods[a] = v
  put({ mods: Object.keys(mods).length ? mods : undefined })
}
/** Traits and attacks: a list of names and texts each. */
type ListKey = 'traits' | 'actions'
const list = (k: ListKey): Feature[] => b.value[k] ?? []
const setItem = (k: ListKey, i: number, patch: Partial<Feature>) => put({ [k]: list(k).map((t, j) => (j === i ? { ...t, ...patch } : t)) })
const addItem = (k: ListKey) => put({ [k]: [...list(k), { name: '', text: '' }] })
const dropItem = (k: ListKey, i: number) => { const l = list(k).filter((_, j) => j !== i); put({ [k]: l.length ? l : undefined }) }
</script>

<template>
  <div class="statblock sb-edit">
    <div class="sb-sub">
      <Dropdown compact class="ip-dd" :value="typeValue" aria-label="Type" @change="setType">
        <option value="">type…</option>
        <option v-for="o in TYPES" :key="o.id" :value="o.id">{{ o.label }}</option>
        <option v-if="typeValue && !TYPES.some(o => o.id === typeValue)" :value="typeValue">{{ typeValue }}</option>
      </Dropdown>,
      <input class="ip-in" :value="b.alignment ?? ''" placeholder="L, N or C" aria-label="Alignment" @change="put({ alignment: text($event) })" />
    </div>
    <hr />
    <div class="sb-line"><b>Armor Class</b> <input type="number" min="0" class="ip-in ip-num" :value="b.ac ?? ''" placeholder="—" aria-label="Armor class" @change="put({ ac: inputNumberOrNone($event) })" />
      (<input class="ip-in" :value="b.acNote ?? ''" placeholder="leather + shield" aria-label="What the armor class is from" @change="put({ acNote: text($event) })" />)</div>
    <div class="sb-line"><b>Hit Points</b> <input type="number" min="0" class="ip-in ip-num" :value="b.hp ?? ''" placeholder="—" aria-label="Hit points" @change="put({ hp: inputNumberOrNone($event) })" /></div>
    <div class="sb-line"><b>Speed</b> <input class="ip-in" :value="b.speed ?? ''" placeholder="near (climb)" aria-label="Speed" @change="put({ speed: text($event) })" /></div>
    <hr />
    <div class="sb-abilities ip-abilities">
      <div v-for="a in ABILITY_KEYS" :key="a" :title="ABILITY_NAME[a]">
        <b>{{ ABILITY_UPPER[a] }}</b>
        <span><input inputmode="numeric" class="ip-in ip-num" :value="b.mods?.[a] == null ? '' : signed(b.mods[a]!, '-')" placeholder="+0" :aria-label="`${ABILITY_NAME[a]} modifier`" @change="setMod(a, $event)" /></span>
      </div>
    </div>
    <hr />
    <div class="sb-line"><b>Level</b> <input type="number" min="0" class="ip-in ip-num" :value="b.level ?? ''" placeholder="—" aria-label="Level" @change="put({ level: inputNumberOrNone($event) })" />
      <label class="ip-check" title="It never checks morale (undead, constructs): the Combat tracker asks for no morale check"><input type="checkbox" :checked="!!b.noMorale" @change="put({ noMorale: ($event.target as HTMLInputElement).checked || undefined })" /> never checks morale</label></div>
    <div v-for="(t, i) in list('traits')" :key="'t' + i" class="sb-feat ip-feat ip-feat-inline">
      <input class="ip-in ip-feat-name" :value="t.name" placeholder="Name" aria-label="The trait's name" @change="setItem('traits', i, { name: ($event.target as HTMLInputElement).value })" />
      <LinkTextarea grow class="ip-text" :value="t.text" rows="1" placeholder="What it does" aria-label="What the trait does" @change="setItem('traits', i, { text: ($event.target as HTMLTextAreaElement).value })" />
      <button type="button" class="ip-x" title="Remove this trait" @click="dropItem('traits', i)"><Ico n="close" /></button>
    </div>
    <p class="ip-add"><button type="button" class="link-btn" @click="addItem('traits')"><Ico n="plus" /> trait</button></p>
    <h4>Actions</h4>
    <div v-for="(t, i) in list('actions')" :key="'a' + i" class="sb-feat ip-feat ip-feat-inline">
      <input class="ip-in ip-feat-name" :value="t.name" placeholder="2 claw" aria-label="The attack's name" @change="setItem('actions', i, { name: ($event.target as HTMLInputElement).value })" />
      <LinkTextarea grow class="ip-text" :value="t.text" rows="1" placeholder="+3 (1d6) or (near) +2 (1d6)" aria-label="What the attack does" @change="setItem('actions', i, { text: ($event.target as HTMLTextAreaElement).value })" />
      <button type="button" class="ip-x" title="Remove this attack" @click="dropItem('actions', i)"><Ico n="close" /></button>
    </div>
    <p class="ip-add"><button type="button" class="link-btn" @click="addItem('actions')"><Ico n="plus" /> attack</button></p>
    <LinkTextarea grow class="ip-text sb-desc" :value="b.description ?? ''" rows="1" placeholder="What it looks like, in a sentence or two" aria-label="Description" @change="put({ description: text($event) })" />
  </div>
</template>
