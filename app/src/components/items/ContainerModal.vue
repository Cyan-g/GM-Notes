<script setup lang="ts">
// A container's contents in a weight inventory (a Bag of Holding, a backpack), in a small pop-up from its row on the
// Inventory card: each line's count and weight, what it holds against its Holds (lb), and whether its contents weigh
// (an ordinary container's do, a magic one's don't). A row drags out onto the dimmed page beside the pop-up to take it
// out (into the pack), or onto a container in the list to put it in that one; "Take out" does the same by click.
// A container inside opens in place, with a way back.
import { computed, ref } from 'vue'
import type { CharacterSheet, Entry, InventoryLine } from '../../model/types'
import { get } from '../../data/store'
import ModalFrame from '../ui/ModalFrame.vue'
import ItemRow from './ItemRow.vue'
import { containerLoad, contentsOf, holdsLbOf, isContainer, lineWeight } from '../../items/items'
import { putInto } from '../../items/gear'
import { editSheet, lineKey } from '../../character/sheetData'
import { dragged, draggedIndex, endDrag, startDrag } from '../../items/drag'
import { noteUndo } from '../../app/undoNote'

const props = defineProps<{ pc: Entry; s: CharacterSheet; line: InventoryLine; ro?: boolean }>()
const emit = defineEmits<{ close: []; open: [i: number] }>()

/** The container shown: the one opened from the card, or one inside it (with the way back). */
const path = ref<InventoryLine[]>([props.line])
/** A line found again in the sheet (by itself, or its id after the sheet was put back by an undo). */
const find = (l: InventoryLine) => props.s.inventory.find(x => x === l || (!!l.id && x.id === l.id)) ?? l
const here = computed(() => find(path.value[path.value.length - 1]))
const nameOf = (l: InventoryLine) => l.label || get(l.item)?.name || l.name || 'Container'
const rows = computed(() => contentsOf(props.s, here.value).map(l => ({ l, i: props.s.inventory.indexOf(l), e: get(l.item) })))
const limit = computed(() => holdsLbOf(here.value, props.s))
const load = computed(() => containerLoad(props.s, here.value))
const round = (n: number) => Math.round(n * 10) / 10
const magic = computed(() => !!get(here.value.item)?.fields.magical)

const edit = (fn: (s: CharacterSheet) => void) => editSheet(props.pc, fn)
/** A row's weight: its stack, and a container's contents with it. */
function weightText(l: InventoryLine) { const w = lineWeight(props.s, l) + (isContainer(props.s, l) ? containerLoad(props.s, l) : 0); return w ? `${round(w)} lb` : '' }
function takeOut(i: number) { edit(x => { putInto(x, i, undefined) }) }

// ---- dragging: out onto the page beside the pop-up (into the pack), or onto a container row here ----
/** The dragged line, when it's one of this character's inventory lines. */
const fromHere = () => (dragged.from === 'inventory' ? draggedIndex(props.pc) : -1)
const outOver = ref(false)
function overOut(ev: DragEvent) { if (fromHere() >= 0) { ev.preventDefault(); outOver.value = true } }
/** The dimmed page beside the pop-up: a line dragged over it, off it or dropped on it. */
function onBackDrag(ev: DragEvent) { if (ev.type === 'dragover') overOut(ev); else if (ev.type === 'drop') dropOut(ev); else outOver.value = false }
function dropOut(ev: DragEvent) {
  outOver.value = false
  const i = fromHere()
  if (i < 0) return
  ev.preventDefault()
  edit(x => { putInto(x, i, undefined) })
  endDrag()
}
const intoOver = ref<InventoryLine | null>(null)
function overInto(ev: DragEvent, c: InventoryLine) {
  const i = fromHere()
  if (i < 0 || props.s.inventory[i] === c) return
  ev.preventDefault(); ev.stopPropagation()
  intoOver.value = c
}
function dropInto(ev: DragEvent, c: InventoryLine) {
  intoOver.value = null
  const i = fromHere()
  if (i < 0) return
  ev.preventDefault(); ev.stopPropagation()
  let why = ''
  edit(x => { why = putInto(x, i, x.inventory.find(y => y.id === c.id) ?? c) })
  if (why) noteUndo(why)
  endDrag()
}
</script>

<template>
  <ModalFrame :back-class="{ 'bag-out-over': outOver }" class="bag-modal" :aria-label="nameOf(here)" @close="emit('close')" @drag="onBackDrag">
    <template #title>
      <template v-for="(c, k) in path" :key="lineKey(c)"><button v-if="k < path.length - 1" type="button" class="link-btn" @click="path = path.slice(0, k + 1)">{{ nameOf(c) }}</button><span v-else>{{ nameOf(c) }}</span><span v-if="k < path.length - 1" class="muted"> › </span></template>
    </template>
    <p class="small bag-fill">
      <b :class="{ over: limit && load > limit }">{{ round(load) }}<template v-if="limit"> / {{ limit }}</template> lb</b>
      <span class="muted"> · {{ rows.length }} {{ rows.length === 1 ? 'item' : 'items' }} · </span>
      <span class="muted" v-if="magic">magic: what's in it weighs nothing for {{ pc.name }}, only the {{ nameOf(here) }} itself</span>
      <span class="muted" v-else>what's in it counts toward what {{ pc.name }} carries</span>
      <span v-if="limit && load > limit" class="bad"> · {{ round(load - limit) }} lb over what it holds</span>
    </p>
    <table v-if="rows.length" class="cs-inv bag-list">
      <ItemRow v-for="{ l, i, e } in rows" :key="lineKey(l)" :line="l" :e="e" :ro="ro" :draggable="!ro" :class="{ 'drop-into': intoOver === l }"
               @dragstart="startDrag($event, pc, i, 'inventory')" @dragend="endDrag"
               @dragover="isContainer(s, l) && overInto($event, l)" @dragleave="intoOver = null" @drop="isContainer(s, l) && dropInto($event, l)"
               @qty="n => edit(x => x.inventory[i].qty = n ?? 0)" @open="emit('open', i)">
        <template #extra><button v-if="isContainer(s, l)" type="button" class="chip-toggle small" title="What's in it" @click="path = [...path, l]">Open</button></template>
        <td class="num muted small">{{ weightText(l) }}</td>
        <template #end><td><button v-if="!ro" type="button" class="link-btn small" title="Into the pack" @click="takeOut(i)">Take out</button></td></template>
      </ItemRow>
    </table>
    <p v-else class="muted small">Empty. Drag an item onto the {{ nameOf(path[0]) }} on the Inventory card to put it in, or open it and pick Put in.</p>
    <p v-if="rows.length && !ro" class="muted small">Drag a line out onto the page beside this window to take it out, or onto a container here to move it there. On a phone, open the line and use Put in.</p>
  </ModalFrame>
</template>
