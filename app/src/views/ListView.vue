<script setup lang="ts">
import InTopBar from '../components/ui/InTopBar.vue'
import TypeIcon from '../components/ui/TypeIcon.vue'
import { computed } from 'vue'
import type { EntryType } from '../model/types'
import { TYPES, typeWord } from '../model/schema'
import { byType } from '../data/store'
import { column } from '../entries/columns'
import { newEntry } from '../app/ui'
import DataTable from '../components/ui/DataTable.vue'

const props = defineProps<{ type: EntryType }>()
const def = computed(() => TYPES[props.type])

// Which columns and filters each type's list shows.
const COLS: Partial<Record<EntryType, { cols: string[]; facets?: string[]; sort?: { key: string; dir: 1 | -1 }; tree?: string; groups?: string[] }>> = {
  npc: { cols: ['occupation', 'race', '@status', 'attitude', '@lives-in', '@member'], facets: ['race', '@status', 'attitude', '@lives-in', '@member'], groups: ['@lives-in', '@member', 'race', '@status'] },
  // the party at a glance: what the GM asks for at the table
  pc: { cols: ['player', 'race', '@classes', '@level', '@ac', '@maxHp', '@passives', '@spellDc', '@languages', 'campaigns'], facets: ['campaigns'] },
  // nested under the organization they're part of; grouping by seat or type flattens them
  organization: { cols: ['orgType', 'seat', '@leader', '@worships', 'attitude', '@members'], facets: ['orgType', 'attitude'], tree: 'parent', groups: ['seat', 'orgType'] },
  // nested by "Located in"; grouping by kind flattens it
  place: { cols: ['placeType', '@subplaces', '@residents'], facets: ['placeType'], tree: 'parent', groups: ['placeType'] },
  feat: { cols: ['category', 'level', '@prereq', 'repeatable', 'source', 'abilityIncrease'], facets: ['category', '@takeable', 'repeatable', 'source'] },
  background: { cols: ['originFeat', 'skillProfs', 'toolProfs', 'abilityIncrease'] },
  // Subraces under their main race.
  race: { cols: ['size', 'creatureType', '@speed', 'abilityIncrease'], tree: 'parent' },
  // the pantheon: what a deity table in a sourcebook shows
  deity: { cols: ['epithet', 'rank', 'domains', 'portfolio', 'alignment', 'plane', 'worshippers', 'symbol'], facets: ['rank', 'domains', 'alignment'], groups: ['rank', 'plane'] },
  creature: { cols: ['@creatureType', '@cr'], facets: ['@creatureType', '@cr'] },
  item: { cols: ['kind', 'subtype', 'rarity', 'magical', 'attunement', 'weight', 'value', '@where'], facets: ['kind', 'rarity', 'attunement', 'magical'], groups: ['kind', 'rarity'] },
  spell: { cols: ['level', 'school', 'castingTime', 'spellType', 'classes'], facets: ['@presets', 'level', 'school', 'classes'] },
  event: { cols: ['date', 'category', 'places'], facets: ['category'] },
  campaign: { cols: ['status', '@sessions', '@lastPlayed', '@party'] },
  session: { cols: ['campaign', '@sessionNo', 'date'], facets: ['campaign'], sort: { key: '@sessionNo', dir: -1 } },
  encounter: { cols: ['campaign', 'session', 'location', '@creatures', '@xp'], facets: ['campaign'] },
  writing: { cols: ['writingType', 'category', 'author'], facets: ['writingType'] },
  note: { cols: ['category', 'campaign'] },
  // the name is the class: what tells them apart is the die, the saves and the spellcasting
  class: { cols: ['@hitDie', '@saves', '@caster'] },
  subclass: { cols: ['class'], facets: ['class'] },
}
const rows = computed(() => byType.value.get(props.type) ?? [])
/** Columns left out when no row has a value (the passives and spell DC of a Shadowdark party). */
const OPTIONAL = new Set(['@passives', '@spellDc'])
const cfg = computed(() => {
  const c = COLS[props.type] ?? { cols: [] }
  return { ...c, cols: c.cols.filter(k => !OPTIONAL.has(k) || rows.value.some(e => column(k, props.type).value(e) !== '')) }
})
</script>

<template>
  <div class="list-view table-page">
    <header v-stick class="list-head">
      <InTopBar><h1><span class="icon"><TypeIcon :type="type" /></span>{{ def.plural }} <span class="count">{{ rows.length }}</span></h1></InTopBar>
      <InTopBar tools><button class="primary" :title="`New ${typeWord(type)}`" @click="newEntry(type)"><Ico n="plus" /><span class="bar-label">New {{ typeWord(type) }}</span></button></InTopBar>
    </header>
    <DataTable :key="type" :memory="`list:${type}`" :rows="rows" :cols="cfg.cols" :facets="cfg.facets" :sort="cfg.sort" :tree="cfg.tree" :groups="cfg.groups" :type="type" />
  </div>
</template>
