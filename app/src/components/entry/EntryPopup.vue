<script setup lang="ts">
// An entry in a pop-up, so the page behind it stays where it is: a spell, item or feat as its card (an item with its
// text, a scroll with its spell), a class, species or background as the character creator shows them (WizardPage), a
// fighter in the tracker with its statblock, anything else as its summary and text. `page` adds "Open page", `edit`
// the GM's Edit; with `follow` a link in it opens its entry in the same pop-up (the character creator). The `actions`
// slot goes in the head, `own` above the card (a character's own name and note for an item).
import { stripSecrets } from '../../model/text'
import TypeIcon from '../ui/TypeIcon.vue'
import ModalFrame from '../ui/ModalFrame.vue'
import { computed, ref, watch } from 'vue'
import type { Combatant, Id } from '../../model/types'
import { get, playerMode } from '../../data/store'
import { hrefEntry } from '../../app/router'
import { mainCoin, formatMoney } from '../../rules/rules'
import { spellLevel } from '../../model/dnd'
import SpellCard from '../spells/SpellCard.vue'
import ItemCard from '../items/ItemCard.vue'
import FeatCard from '../world/FeatCard.vue'
import WizardPage from '../world/WizardPage.vue'
import FighterStatblock from '../combat/FighterStatblock.vue'
import MarkdownView from './MarkdownView.vue'

const props = defineProps<{
  id?: Id
  /** A fighter in the tracker: its name and statblock (as summoned, under the fight's rules), its entry if it has one. */
  fighter?: Combatant
  /** "Open page": the entry's own page. */
  page?: boolean
  /** The GM's Edit, beside it. */
  edit?: boolean
  /** A link in it shows its entry here, in the pop-up. */
  follow?: boolean
  teleport?: boolean
}>()
const emit = defineEmits<{ close: [] }>()
/** What it shows: the entry asked for, or one a link in it led to (it stays a pop-up). */
const shown = ref(props.id ?? props.fighter?.entry)
watch(() => props.id ?? props.fighter?.entry, id => { shown.value = id })
const e = computed(() => get(shown.value))
const name = computed(() => props.fighter?.name ?? e.value?.name ?? '')
/** A scroll is its spell. */
const spell = computed(() => (e.value?.type === 'item' && e.value.fields.kind === 'Scroll' ? get(e.value.fields.spell) : undefined))
/** The size and look of the frame, by what it shows. */
const kind = computed(() => (props.fighter ? '' : e.value?.type === 'spell' ? 'spell-modal' : e.value?.type === 'item' ? 'spell-modal item-modal' : ''))
const PAGE = ['class', 'subclass', 'race', 'background']
function inner(ev: MouseEvent) {
  if (!props.follow || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey) return
  const a = (ev.target as HTMLElement).closest?.('a[href^="#/e/"]') as HTMLAnchorElement | null
  const id = a ? decodeURIComponent(a.getAttribute('href')!.split('/')[2] ?? '') : ''
  if (id && get(id)) { ev.preventDefault(); shown.value = id }
}
</script>

<template>
  <ModalFrame v-if="e || fighter" :teleport="teleport" :class="kind" :aria-label="name" @close="emit('close')" @click="inner">
    <template #title><TypeIcon v-if="e" :type="e.type" /> <span class="entry-name">{{ name }}</span></template>
    <template #actions>
      <slot name="actions" />
      <a v-if="page && e" class="button" :href="hrefEntry(e.id)" @click="emit('close')">Open page</a>
      <a v-if="edit && e && !playerMode" class="button" :href="hrefEntry(e.id, true)" title="Edit" @click="emit('close')"><Ico n="edit" /></a>
    </template>
    <slot name="own" />
    <FighterStatblock v-if="fighter" :c="fighter" />
    <template v-else-if="e">
      <SpellCard v-if="e.type === 'spell'" :e="e" />
      <template v-else-if="e.type === 'item'">
        <ItemCard :e="e" />
        <p v-if="spell" class="small muted">A Wizard can copy {{ spell.name }} into their spellbook: 2 hours and {{ formatMoney(50 * mainCoin()) }} per spell level ({{ spellLevel(spell) ? `${2 * spellLevel(spell)} hours, ${formatMoney(50 * mainCoin() * spellLevel(spell))}` : 'a cantrip: not copied' }}).</p>
        <SpellCard v-if="spell" :e="spell" />
        <MarkdownView v-if="e.body" :source="e.body" :fold-key="`${e.id}:0`" class="item-modal-text" />
      </template>
      <FeatCard v-else-if="e.type === 'feat'" :e="e" />
      <WizardPage v-else-if="PAGE.includes(e.type)" :e="e" bare />
      <template v-else>
        <p v-if="e.fields.summary" class="small">{{ stripSecrets(String(e.fields.summary)).trim() }}</p>
        <MarkdownView :source="e.body" :fold-key="`${e.id}:0`" />
      </template>
    </template>
  </ModalFrame>
</template>
