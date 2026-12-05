<script setup lang="ts">
import SegButtons from '../components/ui/SegButtons.vue'
import ShortStatblockView from '../components/combat/ShortStatblock.vue'
import { abilitiesBeside, presets } from '../rules/rules'
import type { ShortStatblock } from '../model/types'
import AppIcon from '../components/ui/AppIcon.vue'
import TypeIcon from '../components/ui/TypeIcon.vue'
import { NOTE_TYPES, fromPlayer, isShared } from '../sync/sync'
import PlayerNotes from '../components/entry/PlayerNotes.vue'
import { computed } from 'vue'
import type { Entry } from '../model/types'
import { TYPES, byKey, type FieldDef } from '../model/schema'
import { childrenOf, get, hiddenFromPlayers, placePath, playerMode, state } from '../data/store'
import { hrefDashboard, hrefEntry, hrefFamily, hrefList, hrefTab, type EntryTab } from '../app/router'
import type { UiIcon } from '../icons/ui'
import SpellbookView from './SpellbookView.vue'
import InventoryTab from '../components/items/InventoryTab.vue'
import ClassOverview from '../components/world/ClassOverview.vue'
import SubclassInfo from '../components/world/SubclassInfo.vue'
import SubclassProgression from '../components/world/SubclassProgression.vue'
import RaceGlance from '../components/world/RaceGlance.vue'
import BackgroundGlance from '../components/world/BackgroundGlance.vue'
import FeatInfo from '../components/world/FeatInfo.vue'
import { statsOf } from '../combat/encounter'
import CompanionsTab from '../components/sheet/CompanionsTab.vue'
import CraftingView from './CraftingView.vue'
import FamilyTree from '../components/world/FamilyTree.vue'
import { familySize } from '../world/family'
import MapView from '../components/world/MapView.vue'
import SubTree from '../components/world/SubTree.vue'
import Sunburst from '../components/world/Sunburst.vue'
import { ui } from '../app/ui'
import { isEmpty } from '../data/edit'
import EntryLink from '../components/entry/EntryLink.vue'
import EntryHeader from '../components/entry/EntryHeader.vue'
import MarkdownView from '../components/entry/MarkdownView.vue'
import FieldValue from '../components/entry/FieldValue.vue'
import FieldGroupCard from '../components/entry/FieldGroupCard.vue'
import StatblockView from '../components/combat/Statblock.vue'
import MembersCard from '../components/world/MembersCard.vue'
import SessionSide from '../components/world/SessionSide.vue'
import JournalBook from '../components/journal/JournalBook.vue'
import RaceMembers from '../components/world/RaceMembers.vue'
import RelationCards from '../components/entry/RelationCards.vue'
import AddToTracker from '../components/combat/AddToTracker.vue'
import ItemCard from '../components/items/ItemCard.vue'
import SpellCard from '../components/spells/SpellCard.vue'
import CharacterSheet from '../components/sheet/CharacterSheet.vue'
import PcNotes from '../components/sheet/PcNotes.vue'
import AttacksCard from '../components/sheet/AttacksCard.vue'
import AbilityCard from '../components/sheet/AbilityCard.vue'
import FeatCard from '../components/world/FeatCard.vue'
import TraitList from '../components/sheet/TraitList.vue'
import { traitsOf } from '../model/traits'
import TimelineChart from '../components/world/TimelineChart.vue'
import TimelineList from '../components/world/TimelineList.vue'
import { allItems, filterItems } from '../world/timeline'
import SubraceCards from '../components/world/SubraceCards.vue'
import NpcRoleplay from '../components/world/NpcRoleplay.vue'
import DeityGlance from '../components/world/DeityGlance.vue'
import TextLinks from '../components/entry/TextLinks.vue'
import OrgCards from '../components/world/OrgCards.vue'
import PartyRenown from '../components/world/PartyRenown.vue'
import StandingCard from '../components/world/StandingCard.vue'
import OrgsHere from '../components/world/OrgsHere.vue'
import PlaceCards from '../components/world/PlaceCards.vue'
import ShopSection from '../components/items/ShopSection.vue'
import PartyHere from '../components/world/PartyHere.vue'
import OutlineCard from '../components/entry/OutlineCard.vue'
import { featsGrantedBy } from '../entries/lookup'
import { bodyParts as cutBody, setBodyPart, type BodyPart } from '../entries/bodyParts'
import { provideLocked, provideSharedEditable } from '../composables/useReadOnly'

const props = defineProps<{ id: string; tab?: EntryTab }>()
const e = computed(() => get(props.id))
/** People have a second tab with their family tree. */
const hasFamily = computed(() => e.value?.type === 'npc' || e.value?.type === 'pc')
const onFamily = computed(() => hasFamily.value && props.tab === 'family')
const onInv = computed(() => e.value?.type === 'pc' && props.tab === 'inventory')
const onBook = computed(() => e.value?.type === 'pc' && props.tab === 'spellbook')
const onBench = computed(() => e.value?.type === 'pc' && props.tab === 'crafting')
const onPals = computed(() => e.value?.type === 'pc' && props.tab === 'companions')
const onOverview = computed(() => !onFamily.value && !onInv.value && !onBook.value && !onBench.value && !onPals.value)
const def = computed(() => e.value ? TYPES[e.value.type] : undefined)
/** The tabs after Overview: a player character's gear, spells and crafting first; the family tree last. */
const tabs = computed(() => {
  const x = e.value
  if (!x) return []
  const family = { href: hrefFamily(x.id), on: onFamily.value, icon: 'family' as UiIcon, label: 'Family tree', count: familySize(x.id) }
  // an empty family tree is where family is added; where nothing can be added (the GM's entries in a player's
  // world, a party member's copy) it's left out
  const fam = family.count || (!state.readOnly && !isShared(x)) ? [family] : []
  if (x.type !== 'pc') return fam
  const s = x.fields.sheet
  return [
    { href: hrefTab(x.id, 'inventory'), on: onInv.value, icon: 'otherItems' as UiIcon, label: 'Inventory', count: s?.inventory?.length },
    { href: hrefTab(x.id, 'spellbook'), on: onBook.value, icon: 'spellbook' as UiIcon, label: 'Spellbook', count: s?.spellbook?.prepared?.filter(id => get(id)?.fields.level !== 'Cantrip').length },
    { href: hrefTab(x.id, 'crafting'), on: onBench.value, icon: 'workbench' as UiIcon, label: 'Workbench', count: s?.crafting?.known?.length },
    { href: hrefTab(x.id, 'companions'), on: onPals.value, icon: 'link' as UiIcon, label: 'Companions', count: s?.companions?.length },
    ...fam,
  ]
})

const shown = (f: FieldDef, x: Entry) => !f.when || f.when.is.includes(String(byKey(x.fields)[f.when.field] ?? ''))

const NPC_ELSEWHERE = ['race', 'gender', 'age', 'occupation', 'attitude', 'status', 'statusSince']
/** Simple fields grouped for the side card; big ones (statblock, recipe, stock) go elsewhere. */
const groups = computed(() => {
  const x = e.value
  if (!x || !def.value) return []
  if (x.type === 'item' || x.type === 'spell' || x.type === 'feat') return []
  // (a Shadowdark short block shows as its own stat block, not in the side card)
  const big = ['statblock', 'shortStats', 'recipe', 'stock', 'combatants', 'ranks', 'sheet', 'classes', 'classBasics', 'speciesTraits']
  const out = new Map<string, { def: FieldDef; value: unknown }[]>()
  for (const f of def.value.fields) {
    // an NPC's race, gender and age are in the line under its name; status and attitude by the name; how to play them in their own card
    if (x.type === 'npc' && (NPC_ELSEWHERE.includes(f.key) || f.group === 'Roleplay')) continue
    // a deity's facts are in its glance card above the text (the rank and epithet under its name)
    if (x.type === 'deity') continue
    // a shop is its own section (ShopSection)
    if (f.group === 'Shop') continue
    if (x.type === 'campaign' && f.key === 'partyAt') continue
    // an organization's attitude is by its name, its aims and offers in their own cards
    if (x.type === 'organization' && ['attitude', 'goals', 'secret', 'teaches'].includes(f.key)) continue
    if (big.includes(f.kind) || (x.type === 'pc' && f.key === 'level') || (x.type === 'creature' && f.key === 'creatureType') || (x.type === 'session' && ['campaign', 'number', 'date', 'playedOn', 'players'].includes(f.key)) || f.key === 'parent' || (x.type === 'subclass' && ['class', 'tagline'].includes(f.key)) || (x.type === 'race' && ['size', 'otherSizes', 'creatureType', 'speeds', 'abilityIncrease', 'languages', 'languageChoices', 'notPlayable'].includes(f.key)) || (x.type === 'background' && ['abilityIncrease', 'originFeat', 'originFeatNote', 'skillProfs', 'toolProfs', 'toolsAll', 'equipment'].includes(f.key)) || f.key === 'map' || f.key === 'pins' || f.kind === 'mapData' || !shown(f, x) || isEmpty(byKey(x.fields)[f.key])) continue
    const g = f.group ?? 'Details'
    if (!out.has(g)) out.set(g, [])
    out.get(g)!.push({ def: f, value: byKey(x.fields)[f.key] })
  }
  return [...out]
})
const bigFields = computed(() => {
  const x = e.value
  if (!x || !def.value) return []
  return def.value.fields.filter(f => ['recipe', 'combatants', 'ranks', 'speciesTraits'].includes(f.kind) && shown(f, x) && !isEmpty(byKey(x.fields)[f.key]))
})
/** On a subrace's page: the traits of the races it's a subrace of, which its characters have too (nearest first). */
const inherited = computed(() => {
  const out: Entry[] = []
  let r = e.value?.type === 'race' ? get(e.value.fields.parent as string | undefined) : undefined
  while (r && r.type === 'race' && !out.includes(r) && r.id !== e.value!.id) { out.push(r); r = get(r.fields.parent as string | undefined) }
  return out.filter(x => traitsOf(x).length)
})
/** The main races' traits this subrace (or a race between) replaces with its own. */
const replacedHere = computed(() => new Set([e.value, ...inherited.value].flatMap(x => (x ? traitsOf(x).map(t => t.replaces).filter(Boolean) : [])) as string[]))
/** The feats an entry grants (an organization's fighting styles and the like). */
const grantedFeats = computed(() => (e.value ? featsGrantedBy(e.value.id) : []))
const ranksDef = computed(() => def.value?.fields.find(f => f.kind === 'ranks'))
/** The text cut where its ranks and granted feats go (bodyParts.ts). */
const bodyParts = computed(() => (e.value ? cutBody(e.value, grantedFeats.value.length > 0) : { parts: [] as BodyPart[], placed: new Set<string>() }))
/** Checklist boxes in the text can be ticked in read mode, except on a read-only or a shared entry (players tick their own notes). */
const canTick = computed(() => !state.readOnly && !shared.value)
const setPart = (p: BodyPart, md: string) => { if (e.value) setBodyPart(e.value, p, md) }
const scrollSpell = computed(() => (e.value?.type === 'item' && e.value.fields.kind === 'Scroll' ? get(e.value.fields.spell) : undefined))
const statblock = computed(() => statsOf(e.value))
/** Its short stat blocks (Shadowdark's), by rule preset. */
const shortBlocks = computed(() => Object.entries((e.value?.fields.shortStats ?? {}) as Record<string, ShortStatblock>).filter(([, b]) => Object.keys(b).length))
const presetName = (id: string) => presets.value.find(p => p.id === id)?.name ?? id

/** An item's breadcrumb follows the top-bar menu its table is in: "Crafting › Potions & poisons", "Archive › Weapons". */
const ITEM_HOME: Record<string, [string, string, string]> = {
  Ingredient: ['Crafting', 'crafting', 'Ingredients'], Potion: ['Crafting', 'crafting', 'Potions & poisons'], Poison: ['Crafting', 'crafting', 'Potions & poisons'],
  Scroll: ['Crafting', 'crafting', 'Scrolls'], Weapon: ['Archive', 'armory', 'Weapons'], Armor: ['Archive', 'armory', 'Armor'], Tool: ['Archive', 'armory', 'Tools'],
}
const itemHome = computed(() => {
  const x = e.value
  if (x?.type !== 'item') return undefined
  const [menu, dash, view] = ITEM_HOME[String(x.fields.kind ?? '')] ?? ['Archive', 'armory', 'Other items']
  return { menu, view, href: hrefDashboard(dash, view) }
})
const crumbs = computed(() => {
  const x = e.value
  if (!x) return []
  if (x.type === 'place') return placePath(x.id).slice(0, -1)
  const chain: Entry[] = []
  let p = get(x.fields.parent)
  while (p && chain.length < 10) { chain.unshift(p); p = get(p.fields.parent) }
  return chain
})

/** Timeline items involving this entry (not the entry itself when it's an event). */
const history = computed(() => {
  const x = e.value
  if (!x || ['event', 'session', 'item', 'spell', 'creature'].includes(x.type)) return []
  return filterItems(allItems.value, { focus: x.id }).filter(it => it.entry !== x.id)
})

const children = computed(() => (e.value ? childrenOf.value.get(e.value.id) ?? [] : []))

/** Shared by the GM's world this one follows: read-only here. */
const shared = computed(() => isShared(e.value))
// every card on the page (the character sheet's too) is read-only on a shared entry
provideLocked(shared)
// a player's character at the GM's: its HP, conditions and inventory are the GM's to change too
provideSharedEditable(computed(() => e.value?.type === 'pc' && !!fromPlayer(e.value)))
/** A campaign opens as its journal (JournalBook), and so does a session of one, at its page (not one of a campaign
 * the players don't know of, in player mode: that session shows as a page of its own). */
const journalOf = computed(() => {
  const x = e.value
  if (!x || hiddenFromPlayers(x)) return undefined
  if (x.type === 'campaign') return x
  const c = x.type === 'session' ? get(x.fields.campaign) : undefined
  return c?.type === 'campaign' && !hiddenFromPlayers(c) ? c : undefined
})
</script>

<template>
  <div v-if="e && hiddenFromPlayers(e)" class="empty-state">
    <h1>Not known to players</h1>
    <p>Player mode shows what the players know, and this {{ def?.label.toLowerCase() ?? 'entry' }} isn't marked Known to players{{ e.type === 'encounter' ? ' (encounters are the GM\'s)' : '' }}.</p>
  </div>
  <!-- a campaign, and its sessions: the journal, with the party and the campaign's notes under it -->
  <article v-else-if="e && journalOf" class="entry journal-entry">
    <JournalBook :campaign="journalOf" :at="e.type === 'session' ? e.id : undefined" />
  </article>
  <article v-else-if="e && def" class="entry">
    <!-- a character's way there, name and tabs stay in view under the menu bar on every tab -->
    <div v-stick="e.type === 'pc'">
      <nav class="crumbs">
        <template v-if="itemHome"><span class="crumb-root muted">{{ itemHome.menu }}</span><span class="sep">›</span><a :href="itemHome.href"><TypeIcon :type="e.type" /> {{ itemHome.view }}</a></template>
        <a v-else class="crumb-root" :href="hrefList(e.type)"><TypeIcon :type="e.type" /> {{ def.plural }}</a>
        <template v-for="c in crumbs" :key="c.id"><span class="sep">›</span><EntryLink :id="c.id" /></template>
      </nav>
      <EntryHeader :e="e" />

      <MapView v-if="e.fields.map" :place="e" banner />
      <nav v-if="hasFamily && tabs.length" class="tabs entry-tabs">
        <a :href="hrefEntry(e.id)" :class="{ on: onOverview }">Overview</a>
        <a v-for="t in tabs" :key="t.label" :href="t.href" :class="{ on: t.on }"><AppIcon :ui="t.icon" /> {{ t.label }} <span v-if="t.count" class="muted small">{{ t.count }}</span></a>
      </nav>
    </div>
    <FamilyTree v-if="onFamily" :id="e.id" />
    <InventoryTab v-else-if="onInv" :pc="e" />
    <SpellbookView v-else-if="onBook" :pc="e" />
    <CraftingView v-else-if="onBench" :pc="e" />
    <CompanionsTab v-else-if="onPals" :pc="e" />
    <div v-else class="entry-grid">
      <div class="entry-main">
        <!-- An item's card takes the main two thirds; its recipe is the first card on the right (as when editing). -->
        <div v-if="e.type === 'item'" class="item-top">
          <ItemCard :e="e" in-page />
        </div>
        <!-- A scroll shows the spell it holds. -->
        <section v-if="scrollSpell" class="scroll-spell">
          <h2><TypeIcon type="spell" /> <EntryLink :id="scrollSpell.id" /></h2>
          <SpellCard :e="scrollSpell" />
        </section>
        <SpellCard v-if="e.type === 'spell'" :e="e" upcast />

        <CharacterSheet v-if="e.type === 'pc'" :pc="e" />
        <!-- a creature with only a short block (one of Shadowdark's) goes into fights too; above its stats, where it's seen -->
        <AddToTracker v-if="(statblock || shortBlocks.length) && e.type === 'creature' && !state.readOnly && !playerMode" :id="e.id" />
        <StatblockView v-if="statblock && e.type === 'creature'" :sb="statblock" :name="e.name" no-title class="wide" />
        <template v-if="e.type === 'creature'"><ShortStatblockView v-for="[id, b] in shortBlocks" :key="id" :sb="b" :name="e.name" :preset="presetName(id)" class="wide" /></template>
        <p v-if="!statblock && !shortBlocks.length && e.type === 'creature'" class="muted">No stats yet<template v-if="!state.readOnly && !playerMode"> — <a :href="hrefEntry(e.id) + '/edit'"><Ico n="edit" /> Edit</a> to fill in the statblock</template>.</p>
        <FeatCard v-if="e.type === 'feat'" :e="e" source />
        <FeatInfo v-if="e.type === 'feat'" :e="e" />
        <SubclassInfo v-if="e.type === 'subclass'" :e="e" />
        <RaceGlance v-if="e.type === 'race'" :e="e" />
        <DeityGlance v-if="e.type === 'deity'" :e="e" />
        <BackgroundGlance v-if="e.type === 'background'" :e="e" />
        <template v-for="(p, i) in e.type === 'pc' ? [] : bodyParts.parts" :key="i">
          <MarkdownView v-if="p.md" :source="p.md" :tasks="canTick" :keep-end="i < bodyParts.parts.length - 1" @update:source="v => setPart(p, v)" />
          <FieldValue v-else-if="p.insert === 'ranks' && ranksDef" :def="ranksDef" :value="e.fields.ranks" :entry="e" />
          <div v-else-if="p.insert === 'feats'" class="feat-list"><FeatCard v-for="f in grantedFeats" :key="f.id" :e="f" title /></div>
        </template>
        <!-- not on a campaign (its party and sessions are the page) nor on what comes from the GM (it can't be edited here) -->
        <p v-if="!e.body && !shared && !['item', 'spell', 'feat', 'creature', 'encounter', 'pc', 'campaign'].includes(e.type)" class="muted">No text yet<template v-if="!state.readOnly"> — <a :href="hrefEntry(e.id) + '/edit'"><Ico n="edit" /> Edit</a> to write some</template>.</p>
        <PlayerNotes v-if="shared && NOTE_TYPES.includes(e.type)" :entry="e" />

        <ClassOverview v-if="e.type === 'class'" :e="e" />
        <SubclassProgression v-if="e.type === 'subclass'" :e="e" />
        <section v-for="f in e.type === 'item' ? [] : bigFields.filter(f => f.kind !== 'classBasics' && !(bodyParts.placed.has('ranks') && f.kind === 'ranks'))" :key="f.key">
          <h2>{{ e.type === 'feat' && f.kind === 'speciesTraits' ? 'On the sheet' : f.label }}</h2>
          <FieldValue :def="f" :value="byKey(e.fields)[f.key]" :entry="e" />
        </section>

        <ShopSection v-if="e.type === 'place' || e.type === 'npc'" :e="e" />

        <section v-for="r in inherited" :key="'from-' + r.id">
          <h2>From <EntryLink :id="r.id" /></h2>
          <TraitList :traits="traitsOf(r).filter(t => !replacedHere.has(t.id))" :lineage="e.name" :parent="r.name" />
          <p v-if="traitsOf(r).some(t => replacedHere.has(t.id))" class="muted small">{{ e.name }} replaces: {{ traitsOf(r).filter(t => replacedHere.has(t.id)).map(t => `${t.name} (by ${traitsOf(e).find(x => x.replaces === t.id)?.name})`).join(', ') }}</p>
        </section>

        <section v-if="grantedFeats.length && !bodyParts.placed.has('feats')">
          <h2>Feats</h2>
          <div class="feat-list"><FeatCard v-for="f in grantedFeats" :key="f.id" :e="f" title /></div>
        </section>

        <section v-if="history.length" class="history">
          <h2>Timeline</h2>
          <!-- a chart only once there's a stretch to see; one or two events read fine as the list -->
          <TimelineChart v-if="history.length > 2" :items="history" :focus="e.id" />
          <TimelineList :items="history" />
        </section>

        <RaceMembers v-if="e.type === 'race'" :race="e" />
      </div>

      <aside class="entry-side">
        <PartyHere v-if="e.type === 'place'" :place="e" />
        <OutlineCard v-if="e.type !== 'pc'" :e="e" />
        <SessionSide v-if="e.type === 'session'" :e="e" />
        <div v-for="f in e.type === 'item' ? bigFields.filter(x => x.kind !== 'speciesTraits') : []" :key="f.key" class="card side-big">
          <h3>{{ f.label }}</h3>
          <FieldValue :def="f" :value="byKey(e.fields)[f.key]" :entry="e" />
        </div>
        <SubraceCards v-if="e.type === 'race'" :race="e" />
        <div v-if="children.length && e.type !== 'race'" class="card subregions">
          <h3>{{ e.type === 'place' ? 'Subregions' : 'Part of this' }}
            <SegButtons class="small-seg" :model-value="!!ui.treeAsList" :options="[{ value: false, label: '◎ Rings' }, { value: true, label: '☰ List' }]" label="Show as" @update:model-value="v => (ui.treeAsList = v)" /></h3>
          <SubTree v-if="ui.treeAsList" :id="e.id" />
          <Sunburst v-else :id="e.id" :key="'sb-' + e.id" />
        </div>

        <FieldGroupCard v-for="[g, fs] in e.type === 'pc' ? [] : groups" :key="g" :title="g" :fields="fs" :entry="e" />

        <NpcRoleplay v-if="e.type === 'npc'" :e="e" />
        <TextLinks v-if="e.type === 'deity' || e.type === 'organization'" :e="e" />
        <StatblockView v-if="statblock && e.type !== 'creature'" :sb="statblock" :name="e.name" />
        <template v-if="e.type !== 'creature'"><ShortStatblockView v-for="[id, b] in shortBlocks" :key="id" :sb="b" :name="e.name" :preset="presetName(id)" /></template>
        <AddToTracker v-if="statblock && e.type === 'npc' && !state.readOnly && !playerMode" :id="e.id" />

        <MembersCard v-if="e.type === 'organization'" :org="e" />
        <PartyRenown v-if="e.type === 'organization' && !playerMode" :org="e" />
        <OrgCards v-if="e.type === 'organization'" :e="e" />
        <PlaceCards v-if="e.type === 'place'" :e="e" />
        <OrgsHere v-if="e.type === 'place'" :place="e" />
        <!-- A character's attacks and proficiencies instead of the relation cards (Equipped and the inventory are under the sheet). -->
        <!-- no skills and no saves in its preset (Shadowdark): the abilities sit above the attacks -->
        <AbilityCard v-if="e.type === 'pc' && abilitiesBeside(e)" class="ab-wide" :pc="e" />
        <AttacksCard v-if="e.type === 'pc'" class="atk-wide" :pc="e" />
        <StandingCard v-if="e.type === 'pc'" :pc="e" />
        <!-- A character's details and appearance come after what they carry. -->
        <FieldGroupCard v-for="[g, fs] in e.type === 'pc' ? groups : []" :key="'pc-' + g" :title="g" :fields="fs" :entry="e" />

        <RelationCards :e="e" />
        <!-- a player character's notes beside the sheet, where other pages list what mentions them -->
        <PcNotes v-if="e.type === 'pc'" :pc="e" />
      </aside>
    </div>
  </article>
  <div v-else class="empty-state">
    <h1>Not found</h1>
    <p>There's no entry with the id <code>{{ id }}</code>.</p>
  </div>
</template>
