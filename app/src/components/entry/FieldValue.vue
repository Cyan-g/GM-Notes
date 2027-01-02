<script setup lang="ts">
import TraitList from '../sheet/TraitList.vue'
import { classLabel, classTagName } from '../../character/classRules'
import { presetNames, formatMoney } from '../../rules/rules'
import { presetStatsText } from '../../items/items'
import type { PresetStats } from '../../model/types'
import { abilityBonusText } from '../../character/abilityBonus'
// Shows one schema field of an entry, read-only.
import { computed } from 'vue'
import type { FieldDef } from '../../model/schema'
import type { AbilityBonus, Equipment, Entry, RecipeLine, WorldDate, Trait } from '../../model/types'
import { fieldLabel, formatDate, state } from '../../data/store'
import { listKeyOf, noteIn } from '../../model/lists'
import EntryLink from './EntryLink.vue'
import DataImage from '../ui/DataImage.vue'
import MusicLinks from './MusicLinks.vue'
import ShopTable from '../items/ShopTable.vue'
import { stockRows } from '../../items/shop'
import RecipeTable from '../items/RecipeTable.vue'
import EncounterTable from '../combat/EncounterTable.vue'
import RanksTable from '../world/RanksTable.vue'
import { renderInline, renderMarkdown } from '../../text/markdown'
import { hasSecrets } from '../../model/text'
import { describeEffect } from '../../character/effects'
import { howCast } from '../../items/items'
import type { GearEffect, ItemSpell } from '../../model/types'

const props = defineProps<{ def: FieldDef; value: unknown; entry: Entry }>()

const eq = computed(() => (props.value ?? {}) as Equipment)
const listed = computed(() => !!listKeyOf(props.def))

</script>

<template>
  <template v-if="def.kind === 'ref'"><EntryLink :id="value as string" /></template>
  <template v-else-if="def.kind === 'refs'">
    <span class="chips"><EntryLink v-for="id in (value as string[])" :key="id" :id="id" class="chip" /></span>
  </template>
  <template v-else-if="def.kind === 'money'">{{ formatMoney(value) }}</template>
  <template v-else-if="def.kind === 'weight'">{{ value }} lb</template>
  <template v-else-if="def.kind === 'bool'">{{ value ? 'Yes' : 'No' }}</template>
  <template v-else-if="def.kind === 'date'">{{ formatDate(value as WorldDate) }}</template>
  <template v-else-if="def.kind === 'select'">{{ fieldLabel(def, value) }}</template>
  <template v-else-if="def.kind === 'srdClass'">{{ value }} (SRD 5.2.1)</template>
  <template v-else-if="def.kind === 'presets'">{{ presetNames(value as string[]) }}</template>
  <template v-else-if="def.kind === 'presetStats'">{{ presetStatsText(value as Record<string, PresetStats>) }}</template>
  <template v-else-if="def.kind === 'list' && listed">
    <span class="chips"><span v-for="(v, i) in (def.key === 'classes' ? [...(value as string[])].sort((a, b) => fieldLabel(def, a).localeCompare(fieldLabel(def, b))) : (value as string[]))" :key="i" class="chip" :class="{ tip: noteIn(state.db?.meta, listKeyOf(def), v) }" :data-tip="noteIn(state.db?.meta, listKeyOf(def), v)"><template v-if="def.key === 'classes'">{{ classTagName(String(v)) }}</template><span v-else-if="String(fieldLabel(def, v)).includes('[[')" v-html="renderInline(fieldLabel(def, v))" /><template v-else>{{ fieldLabel(def, v) }}</template></span></span>
  </template>
  <template v-else-if="def.kind === 'list'">
    <span class="chips"><span v-for="(v, i) in (value as string[])" :key="i" class="chip" v-html="renderInline(String(v))" /></span>
  </template>
  <!-- a GM-only part (:::secret) is a block of its own, as in the entry's text (and left out for players) -->
  <div v-else-if="def.kind === 'longtext' && hasSecrets(String(value))" class="field-md" v-html="renderMarkdown(String(value))" />
  <template v-else-if="def.kind === 'longtext'"><span v-html="renderInline(String(value))" /></template>
  <template v-else-if="def.kind === 'effects'">
    <span class="chips"><span v-for="(x, i) in (value as GearEffect[])" :key="i" class="chip">{{ describeEffect(x) }}</span></span>
  </template>
  <span v-else-if="def.kind === 'skills'" class="chips"><span v-for="x in (value as string[])" :key="x" class="chip">{{ x }}</span></span>
  <span v-else-if="def.kind === 'equipment'" class="equipment-value">
    <template v-for="(l, i) in eq.items ?? []" :key="i"><template v-if="i">, </template><template v-if="(l.amount ?? 1) > 1">{{ l.amount }} × </template><EntryLink v-if="l.item" :id="l.item" /><template v-else>{{ l.name }}</template></template>
    <template v-if="eq.money">{{ eq.items?.length ? ' and ' : '' }}{{ formatMoney(eq.money) }}</template>
    <template v-if="eq.instead">{{ eq.items?.length || eq.money ? '; or ' : '' }}{{ formatMoney(eq.instead) }} instead</template>
  </span>
  <template v-else-if="def.kind === 'abilityBonus'">{{ abilityBonusText(value as AbilityBonus) }}</template>
  <TraitList v-else-if="def.kind === 'speciesTraits'" :traits="(value as Trait[])" :by-level="entry.type === 'class' || entry.type === 'subclass' ? classLabel(entry) : undefined" :known="`${entry.fields.summary ?? ''}
${entry.body ?? ''}`" />
  <template v-else-if="def.kind === 'itemSpells'">
    <span class="chips"><span v-for="(x, i) in (value as ItemSpell[])" :key="i" class="chip"><EntryLink :id="x.spell" /> <span class="muted small">{{ howCast(x) }}</span></span></span>
  </template>
  <RanksTable v-else-if="def.kind === 'ranks'" :ranks="(value as any[]) ?? []" :org="entry" />
  <RecipeTable v-else-if="def.kind === 'recipe'" :model-value="(value as RecipeLine[])" :item-value="entry.fields.value" />
  <EncounterTable v-else-if="def.kind === 'combatants'" :lines="(value as any[]) ?? []" :encounter="entry" />
  <MusicLinks v-else-if="def.kind === 'music'" :entry="entry" readonly />
  <DataImage v-else-if="def.kind === 'image'" :path="String(value)" :alt="`${entry.name}: ${def.label}`" />
  <ShopTable v-else-if="def.kind === 'stock'" :rows="stockRows(entry)" />
  <template v-else>{{ value }}</template>
</template>
