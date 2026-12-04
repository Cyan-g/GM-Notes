<script setup lang="ts">
// A spell's card in a pop-up, so the spellbook stays where it is. Esc or a click outside closes it.
import TypeIcon from '../ui/TypeIcon.vue'
import { computed, ref } from 'vue'
import { useDialog } from '../../composables/useDialog'
import type { Id } from '../../model/types'
import { get, playerMode } from '../../data/store'
import { hrefEntry } from '../../app/router'
import SpellCard from './SpellCard.vue'

const props = defineProps<{ id: Id }>()
const emit = defineEmits<{ close: [] }>()
const e = computed(() => get(props.id))

// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { emit('close') })
</script>

<template>
  <div class="modal-back" @mousedown.self="requestClose">
    <div ref="dlg" v-if="e" class="modal spell-modal" role="dialog" :aria-label="e.name">
      <header class="modal-head">
        <h2><TypeIcon type="spell" /> <span class="entry-name">{{ e.name }}</span></h2>
        <span class="spacer" />
        <slot name="actions" />
        <a class="button" :href="hrefEntry(e.id)" @click="emit('close')">Open page</a>
        <a v-if="!playerMode" class="button" :href="hrefEntry(e.id, true)" title="Edit" @click="emit('close')"><Ico n="edit" /></a>
        <button class="x" title="Close (Esc)" @click="emit('close')"><Ico n="close" /></button>
      </header>
      <SpellCard :e="e" />
    </div>
  </div>
</template>
