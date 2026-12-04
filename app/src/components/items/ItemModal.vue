<script setup lang="ts">
// An item's card in a pop-up, so the character sheet stays where it is. Esc or a click outside closes it.
import TypeIcon from '../ui/TypeIcon.vue'
import { computed, ref } from 'vue'
import { useDialog } from '../../composables/useDialog'
import type { Id } from '../../model/types'
import { get } from '../../data/store'
import { mainCoin, formatMoney } from '../../rules/rules'
import { spellLevel } from '../../model/dnd'
import { hrefEntry } from '../../app/router'
import ItemCard from './ItemCard.vue'
import SpellCard from '../spells/SpellCard.vue'
import MarkdownView from '../entry/MarkdownView.vue'

const props = defineProps<{ id: Id }>()
const emit = defineEmits<{ close: [] }>()
const e = computed(() => get(props.id))
/** A scroll is its spell. */
const spell = computed(() => (e.value?.fields.kind === 'Scroll' ? get(e.value.fields.spell) : undefined))

// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { emit('close') })
</script>

<template>
  <div class="modal-back" @mousedown.self="requestClose">
    <div ref="dlg" v-if="e" class="modal spell-modal item-modal" role="dialog" :aria-label="e.name">
      <header class="modal-head">
        <h2><TypeIcon type="item" /> <span class="entry-name">{{ e.name }}</span></h2>
        <span class="spacer" />
        <slot name="actions" />
        <a class="button" :href="hrefEntry(e.id)" @click="emit('close')">Open page</a>
        <button class="x" title="Close (Esc)" @click="emit('close')"><Ico n="close" /></button>
      </header>
      <slot name="own" />
      <ItemCard :e="e" />
      <p v-if="e.fields.kind === 'Scroll' && spell" class="small muted">A Wizard can copy {{ spell.name }} into their spellbook: 2 hours and {{ formatMoney(50 * mainCoin()) }} per spell level ({{ spellLevel(spell) ? `${2 * spellLevel(spell)} hours, ${formatMoney(50 * mainCoin() * spellLevel(spell))}` : 'a cantrip: not copied' }}).</p>
      <SpellCard v-if="spell" :e="spell" />
      <MarkdownView v-if="e.body" :source="e.body" class="item-modal-text" />
    </div>
  </div>
</template>
