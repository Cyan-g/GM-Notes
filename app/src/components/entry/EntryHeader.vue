<script setup lang="ts">
import InTopBar from '../ui/InTopBar.vue'
import { android } from '../../app/shell'
// The head of an entry's page: its actions (favourite, card, and Edit with a menu: level up, history, export, copy
// to another world), its picture, and under its name
// the badges (kind, status, attitude, GM only), its other names, its one-line description and the facts that belong
// right there (entryFacts.ts).
import ToggleChip from '../ui/ToggleChip.vue'
import { ask } from '../../app/ask'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Entry } from '../../model/types'
import { playerMode, state } from '../../data/store'
import { printable } from '../../entries/cards'
import { fromPlayer, isShared, sharedBy } from '../../sync/sync'
import { removePlayerCharacter, removedFrom } from '../../sync/playerCharacters'
import { currentPc, levelOf, setCurrent, xpForNext } from '../../character/sheet'
import { currentCampaign, setCurrentCampaign } from '../../world/sessions'
import { levelCap, oneRest, presetFor, presetNames, presets, restLengths } from '../../rules/rules'
import { go, hrefEntry, route } from '../../app/router'
import { printCards, ui } from '../../app/ui'
import { changed, createEntry, isFavourite, toggleFavourite } from '../../data/edit'
import { canExport } from '../../data/transfer'
import { describe, isPartyMember, typeLabel } from '../../entries/describe'
import { statusText } from '../../world/npc'
import { factsOf } from '../../entries/entryFacts'
import { isPlayable } from '../../character/species'
import AppIcon from '../ui/AppIcon.vue'
import EntryIcon from '../ui/EntryIcon.vue'
import EntryLink from './EntryLink.vue'
import ExportDialog from '../dialogs/ExportDialog.vue'
import CopyDialog from '../dialogs/CopyDialog.vue'
import { desktop } from '../../storage/desktop'
import HistoryDialog from '../dialogs/HistoryDialog.vue'
import DataImage from '../ui/DataImage.vue'
import AttitudeBadge from '../ui/AttitudeBadge.vue'
import GmOnlyBadge from '../ui/GmOnlyBadge.vue'
import { focusText } from '../../items/items'

const props = defineProps<{ e: Entry }>()
/** Shared by the GM's world this one follows, or sent by a player: read-only here. */
const shared = computed(() => isShared(props.e))
const by = computed(() => sharedBy(props.e))
/** A player's character the GM has (sent from the player's app). */
const player = computed(() => fromPlayer(props.e))
/** The campaigns the GM took this player's character out of. */
const removed = computed(() => (player.value ? removedFrom(props.e.id) : []))
async function removeIt() {
  if (!(await ask({ title: `Remove ${props.e.name} from your world?`, text: player.value?.gone ? 'Its player no longer shares it.' : "While its player shares it, it comes back the next time they're connected.", yes: 'Remove', danger: true }))) return
  removePlayerCharacter(props.e.id)
  go('#/')
}
const exporting = ref(false)
/** Copying it to another of your worlds (desktop app). */
const copying = ref(false)
const showHistory = ref(false)
/** "Dead since 86 AC", by the name. */
const status = computed(() => (props.e.type === 'npc' ? statusText(props.e) : ''))
// Places show their kind as the badge, so a place has no lead line of its own; items and spells show their line
// inside their card.
const lead = computed(() => (!['place', 'item', 'spell', 'feat'].includes(props.e.type) ? describe(props.e, { parent: false }) : ''))
const facts = computed(() => factsOf(props.e))

// ---- the Edit button's menu ----
const menu = ref(false)
const menuEl = ref<HTMLElement | null>(null)
/** A character of one's own can level up (not a shared one, not past 20, not in a read-only world). */
const canLevel = computed(() => props.e.type === 'pc' && !shared.value && !player.value && !state.readOnly && levelOf(props.e) < levelCap(props.e))
/** Enough XP for the next level (XP rule): the menu says so, and the button shows a dot. */
const ready = computed(() => { const need = canLevel.value ? xpForNext(props.e) : undefined; return need != null && (props.e.fields.sheet?.xp ?? 0) >= need })
function pick(job: () => void) { menu.value = false; job() }
/** An item or spell to make a variant of (a +2 version, a cursed one): a copy, opened in its editor. */
const canVariant = computed(() => (props.e.type === 'item' || props.e.type === 'spell') && !state.readOnly && !playerMode.value)
function variant() {
  const x = props.e
  const n = createEntry(x.type, `${x.name} (copy)`, JSON.parse(JSON.stringify(x.fields)))
  n.body = String(x.body ?? '')
  changed(n)
  go(hrefEntry(n.id) + '/edit')
}
/** A character of one's own can rest (as it can level up, at any level). */
const canRest = computed(() => props.e.type === 'pc' && !shared.value && !player.value && !state.readOnly)
/** A rest happens on the character's sheet (its Overview), which shows what came back. */
function rest(kind: 'short' | 'long') { pick(() => { go(hrefEntry(props.e.id)); ui.rest = { id: props.e.id, kind } }) }
/** Level up opens on the character's sheet: on its Overview, where the sheet is. */
function levelUp() { pick(() => { go(hrefEntry(props.e.id)); ui.levelUp = props.e.id }) }
const outside = (ev: PointerEvent) => { if (!menuEl.value?.contains(ev.target as Node)) menu.value = false }
const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.stopPropagation(); menu.value = false } }
watch(menu, on => {
  if (on) { document.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', onKey, true) }
  else { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', onKey, true) }
})
onBeforeUnmount(() => { menu.value = false })
// another page or tab: the menu closes
watch(() => route.current, () => { menu.value = false })
</script>

<template>
  <header class="entry-head" :class="{ 'has-portrait': e.image && e.type !== 'pc' && e.type !== 'item' }">
    <!-- (on a short screen its buttons go into the top bar; its badges, and Remove, stay here) -->
    <div class="head-actions">
      <InTopBar tools><span class="head-tools">
      <button class="fav-btn" :class="{ on: isFavourite(e.id) }" :title="isFavourite(e.id) ? 'Remove from favourites (F)' : 'Add to favourites (F)'" :aria-pressed="isFavourite(e.id)" @click="toggleFavourite(e.id)"><AppIcon ui="star" :class="{ off: !(isFavourite(e.id)) }" /></button>
      <button v-if="printable(e) && !android" class="export-btn" title="Print this as a card (PDF, poker size)" @click="printCards(e.name, [{ label: 'This one', ids: [e.id] }])"><AppIcon ui="cards" /><span class="bar-label"> Card</span></button>
      </span></InTopBar>
      <span v-if="shared" class="badge shared-badge" :title="by?.title"><AppIcon ui="download" /> {{ by?.label }}</span>
      <!-- Edit, and beside it a menu: level up, history, export, copy to another world -->
      <InTopBar tools><span class="head-tools">
      <div ref="menuEl" class="split-btn">
        <a v-if="!shared" class="button edit-btn" :href="hrefEntry(e.id, true)" title="Edit (E)"><Ico n="edit" /> Edit</a>
        <button type="button" class="split-more" :class="{ alone: shared, ready }" aria-haspopup="menu" :aria-expanded="menu"
                :title="ready ? 'More (enough XP to level up)' : canLevel ? 'Level up, history, export…' : 'History, export…'" @click="menu = !menu">{{ shared ? 'More' : '' }}<span class="split-arrow"><Ico n="caret" /></span></button>
        <div v-if="menu" class="menu-panel head-menu" role="menu">
          <button v-if="canLevel" type="button" class="menu-row" role="menuitem" title="Class, hit points, new features, feat and spells" @click="levelUp"><AppIcon ui="upgrade" /><span class="menu-label">Level up</span><span v-if="ready" class="menu-hint">ready</span></button>
          <template v-if="canRest">
            <button v-if="oneRest(e)" type="button" class="menu-row" role="menuitem" :title="`A rest (${restLengths(e).long}): full HP and everything that recharges on a rest back`" @click="rest('long')"><AppIcon ui="longRest" /><span class="menu-label">Rest</span></button>
            <template v-else>
              <button type="button" class="menu-row" role="menuitem" :title="`A short rest (${restLengths(e).short}): what recharges on a short rest comes back; then spend Hit Dice`" @click="rest('short')"><AppIcon ui="shortRest" /><span class="menu-label">Short rest</span></button>
              <button type="button" class="menu-row" role="menuitem" :title="`A long rest (${restLengths(e).long}): HP, spell slots, Hit Dice and what recharges on a long rest`" @click="rest('long')"><AppIcon ui="longRest" /><span class="menu-label">Long rest</span></button>
            </template>
            <hr />
          </template>
          <!-- what the open tab adds (the spellbook: Class spells…, Spells as cards…, New spell) -->
          <template v-if="ui.pageActions.length">
            <button v-for="x in ui.pageActions" :key="x.label" type="button" class="menu-row" role="menuitem" :title="x.title" :disabled="x.disabled" @click="pick(x.run)"><AppIcon v-if="x.icon" :ui="x.icon" /><span class="menu-label">{{ x.label }}</span></button>
            <hr />
          </template>
          <button type="button" class="menu-row" role="menuitem" title="Earlier versions of this entry" @click="pick(() => showHistory = true)"><AppIcon ui="history" /><span class="menu-label">History</span></button>
          <button v-if="canExport(e)" type="button" class="menu-row" role="menuitem" title="Save as a file to share (someone else can import it)" @click="pick(() => exporting = true)"><AppIcon ui="exportFile" /><span class="menu-label">Export…</span></button>
          <button v-if="desktop && canExport(e)" type="button" class="menu-row" role="menuitem" title="Copy it, with what it uses, to another of your worlds" @click="pick(() => copying = true)"><AppIcon ui="share" /><span class="menu-label">Copy to…</span></button>
          <button v-if="canVariant" type="button" class="menu-row" role="menuitem" :title="e.type === 'item' ? 'A new item with the same fields, effects, spells and features: a +2 version, a cursed one' : 'A new spell with the same stats, rolls and text, to make a variant of it'" @click="pick(variant)"><AppIcon ui="scrolls" /><span class="menu-label">Copy as new {{ e.type }}</span></button>
          <!-- a player's character the GM has: taken out of this world (it comes back while its player shares it) -->
          <template v-if="player && e.type === 'pc'">
            <hr />
            <button type="button" class="menu-row danger" role="menuitem" title="Remove this character from your world" @click="pick(removeIt)"><Ico n="close" /><span class="menu-label">Remove from this world…</span></button>
          </template>
        </div>
      </div>
      </span></InTopBar>
      <span v-for="c in removed" :key="c" class="badge" title="You took it out of this campaign. Its player's app takes it out too; they can link it again, and then it comes back">removed from {{ state.db?.entries[c]?.name ?? 'a campaign' }}</span>
      <span v-if="player?.gone" class="badge" title="Its player unlinked it from your campaign or deleted it; this is the last version they sent">no longer shared</span>
    </div>
    <ExportDialog v-if="canExport(e)" v-model="exporting" :id="e.id" />
    <CopyDialog v-if="copying" v-model="copying" :id="e.id" />
    <HistoryDialog v-if="showHistory" :entry="e" @close="showHistory = false" />
    <!-- an item's picture is on its card -->
    <DataImage v-if="e.image && e.type !== 'pc' && e.type !== 'item'" :path="e.image" :alt="e.name" class="portrait head-portrait" />
    <div class="head-text">
    <div class="title-line">
      <InTopBar><h1><span class="icon"><EntryIcon :e="e" /></span><span class="entry-name">{{ e.name }}</span></h1></InTopBar>
      <div class="sub">
        <!-- the kind (a place's, an item's) or "Player character" for a party member; the type itself is in the crumbs
             above and the icon, so no badge repeats it -->
        <span v-if="(e.type === 'place' && e.fields.placeType) || (e.type === 'item' && e.fields.kind) || isPartyMember(e)" class="badge">{{ (e.type === 'place' && e.fields.placeType) || (e.type === 'item' && e.fields.kind) || typeLabel(e) }}</span>
        <!-- A rules entry's presets (it's offered to characters of those only) -->
        <a v-if="e.type !== 'pc' && e.fields.presets?.length" class="badge" href="#/rules" title="Offered only to characters of these rule presets">{{ presetNames(e.fields.presets) }}</a>
        <!-- A character's rule preset (fixed when it was made), once the world has more than one -->
        <a v-if="e.type === 'pc' && presets.length > 1" class="badge" href="#/rules" :title="`Plays by the ${presetFor(e).name} rules (set when the character was made)`">{{ presetFor(e).name }}</a>
        <span v-if="e.type === 'item' && focusText(e)" class="badge" title="A spellcasting focus: a caster of a class that uses it can hold it instead of materials without a cost">{{ focusText(e) }}</span>
        <!-- A character: whether the Spellbook, Workbench and Character menu use them. -->
        <ToggleChip v-if="e.type === 'pc' && !player" class="current-toggle" :on="currentPc?.id === e.id" :disabled="!!state.readOnly"
                :title="currentPc?.id === e.id ? 'The Spellbook, Workbench and Character menu use this character' : 'Use this character in the Spellbook, Workbench and Character menu'"
                @toggle="setCurrent(currentPc?.id === e.id ? undefined : e.id)">{{ currentPc?.id === e.id ? 'Current character' : 'Make current' }}</ToggleChip>
        <!-- A campaign: whether Home, the Campaign menu and new characters follow it. -->
        <ToggleChip v-if="e.type === 'campaign' && !playerMode" class="current-toggle" :on="currentCampaign?.id === e.id && !!state.db?.meta.currentCampaign" :disabled="!!state.readOnly"
                :title="currentCampaign?.id === e.id && state.db?.meta.currentCampaign ? 'Home, the Campaign menu, new characters and the combat tracker follow this campaign' : 'Make this the campaign being played: Home, the Campaign menu, new characters and the combat tracker follow it'"
                @toggle="setCurrentCampaign(state.db?.meta.currentCampaign === e.id ? undefined : e.id)">{{ state.db?.meta.currentCampaign === e.id ? 'Current campaign' : 'Make current' }}</ToggleChip>
        <span v-if="status" class="badge npc-status-badge" :class="'st-' + String(e.fields.status).toLowerCase()">{{ status }}</span>
        <AttitudeBadge :e="e" title="How they stand with the party" />
        <span v-if="e.type === 'race' && !isPlayable(e)" class="badge" :title="e.fields.notPlayable ? 'Left out of the character wizard' : 'Its main race is marked not playable, so the character wizard leaves it out'">not playable</span>
        <GmOnlyBadge v-if="e.visibility === 'secret' && !playerMode && e.type !== 'pc'" title="Players don't know this entry yet" />
        <span v-if="e.aliases.length" class="aliases">also: {{ e.aliases.join(' · ') }}</span>
      </div>
    </div>
    <p v-if="lead" class="lead">{{ lead }}</p>
    <div v-if="facts.length" class="facts">
      <span v-for="f in facts" :key="f.label" class="fact">
        <span class="fact-label">{{ f.label }}</span>
        <template v-for="(it, i) in f.items" :key="it.id"><template v-if="i">, </template><EntryLink :id="it.id" /><span v-if="it.note" class="role"> ({{ it.note }})</span></template>
      </span>
    </div>
    </div>
  </header>
</template>
