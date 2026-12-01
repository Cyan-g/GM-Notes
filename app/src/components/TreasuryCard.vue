<script setup lang="ts">
// A character's treasury, below their inventory: what they keep elsewhere (at home, in a bank, on a ship) and coins
// of its own. Nothing in it is carried, weighed or worn (gear.ts). Items drag in from the inventory or the Equipped
// card and back out to the inventory (or straight onto an Equipped slot); the pop-up has "Take out" too.
import { formatMoney } from '../rules'
import { useReadOnlyShared as useReadOnly } from '../composables/useReadOnly'
import { computed, ref } from 'vue'
import type { CharacterSheet, Entry, InventoryLine } from '../model/types'
import { get, optionLabel, playerMode } from '../store'
import { dragged, draggedLine, endDrag, startDrag, draggedIndex } from '../drag'
import { editSheet, sheetOrBlank } from '../sheetData'
import { fromTreasury, toTreasury } from '../gear'
import { noteUndo } from '../undoNote'
import EntryPicker from './edit/EntryPicker.vue'
import MoneyInput from './edit/MoneyInput.vue'
import ItemModal from './ItemModal.vue'

const props = defineProps<{ pc: Entry }>()
const ro = useReadOnly()
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const edit = (fn: (s: CharacterSheet) => void) => editSheet(props.pc, fn)
const lines = computed(() => (s.value.treasury ?? []).map((l, i) => ({ l, i, e: get(l.item) })))
/** The container a treasury line is in (kept there with it), by name. */
const inOf = (l: InventoryLine) => { const c = l.inside ? s.value.treasury?.find(x => x.id === l.inside && x !== l) : undefined; return c ? c.label || get(c.item)?.name || c.name || 'a container' : '' }
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }

/** Store an item: the character's carried one moves (a crowbar they have), else a new one is put in. */
function add(id: string) {
  const carried = s.value.inventory.findIndex(l => l.item === id && l.qty > 0 && !l.equipped && !l.attuned)
  if (carried >= 0) {
    const name = get(id)?.name ?? 'It'
    edit(x => toTreasury(x, carried))
    noteUndo(`${name}: the carried one went to the treasury.`)
    return
  }
  edit(x => {
    const t = (x.treasury ??= []), same = t.find(l => l.item === id && !l.label && !l.note)
    if (same) same.qty += 1; else t.push({ item: id, qty: 1 })
  })
}
const addText = (name: string) => edit(x => { (x.treasury ??= []).push({ name, qty: 1 }) })
function remove(i: number) { edit(x => { x.treasury!.splice(i, 1); if (!x.treasury!.length) delete x.treasury }) }
function setQty(i: number, n: number | undefined) { edit(x => { x.treasury![i].qty = Math.max(0, n ?? 0) }) }
function takeOut(i: number) { if (!ro.value) edit(x => { fromTreasury(x, i) }); shown.value = null }

// ---- dragging in: from the inventory or the Equipped card (taken off, out of attunement) ----
const over = ref(false)
const droppable = computed(() => !ro.value && !!draggedLine(props.pc) && dragged.from !== 'treasury')
function onDragOver(ev: DragEvent) { if (droppable.value) { ev.preventDefault(); over.value = true } }
function onDragLeave(ev: DragEvent) { if (!(ev.currentTarget as Element).contains(ev.relatedTarget as Node | null)) over.value = false }
function onDrop(ev: DragEvent) {
  over.value = false
  if (!droppable.value) return
  ev.preventDefault()
  const i = draggedIndex(props.pc)
  if (i < 0) return
  edit(x => toTreasury(x, i))
  endDrag()
}

const shown = ref<number | null>(null)
const shownLine = computed(() => (shown.value != null ? s.value.treasury?.[shown.value] : undefined))
</script>

<template>
  <section class="cs-inventory cs-treasury card" :class="{ 'drop-over': over }" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
    <h3>Treasury <span class="muted small" title="Kept elsewhere: not carried, weighed or worn">not carried</span></h3>
    <table v-if="lines.length" class="cs-inv">
      <tr v-for="{ l, i, e } in lines" :key="i" :draggable="!ro && !!e" @dragstart="startDrag($event, pc, i, 'treasury')" @dragend="endDrag">
        <td class="cs-qty"><input type="number" min="0" :value="l.qty" :disabled="ro" aria-label="How many" @change="setQty(i, num($event))" /></td>
        <td class="cs-iname">
          <button v-if="e" class="link-btn cs-item" :title="l.note || undefined" @click="shown = i">{{ l.label || e.name }}<span v-if="l.label" class="muted small"> ({{ e.name }})</span></button>
          <span v-else>{{ l.name }}</span>
          <span v-if="e?.fields.kind" class="muted small cs-kind">{{ optionLabel('item.kind', e.fields.kind) }}</span>
          <span v-if="inOf(l)" class="muted small cs-in">in {{ inOf(l) }}</span>
          <span v-if="l.money" class="muted small cs-in">{{ formatMoney(l.money) }} in it</span>
        </td>
        <td class="cs-toggles"><button v-if="!ro" class="chip-toggle" title="Into the inventory (carried)" @click="takeOut(i)">Take out</button></td>
        <td><button class="link-btn" title="Remove" :disabled="ro" @click="remove(i)"><Ico n="close" /></button></td>
      </tr>
    </table>
    <p v-else class="muted small">Nothing kept elsewhere. Drag items here from the inventory or Equipped (press and hold on a touchscreen), or open an item and store it, to keep them here; they're not carried or weighed.</p>
    <div v-if="!ro" class="cs-inv-add">
      <EntryPicker add :types="['item']" :who="pc" :no-create="playerMode" free-text="as a line of its own" placeholder="Store an item (a carried one moves)…" @pick="add" @text="addText" />
    </div>
    <label class="cs-money"><span>Coins</span><MoneyInput :model-value="s.treasuryMoney" :disabled="ro" @update:model-value="v => edit(x => { if (v) x.treasuryMoney = v; else delete x.treasuryMoney })" /><span class="muted small">{{ formatMoney(s.treasuryMoney) }}</span></label>

    <ItemModal v-if="shownLine?.item" :id="shownLine.item" @close="shown = null">
      <template #actions>
        <span class="muted small">× {{ shownLine.qty }} in the treasury</span>
        <button v-if="!ro" class="chip-toggle" @click="takeOut(shown!)">Take out</button>
      </template>
    </ItemModal>
  </section>
</template>
