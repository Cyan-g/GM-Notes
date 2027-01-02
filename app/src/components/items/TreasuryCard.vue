<script setup lang="ts">
// A character's treasury, below their inventory: what they keep elsewhere (at home, in a bank, on a ship) and coins
// of its own. Nothing in it is carried, weighed or worn (gear.ts). Items drag in from the inventory or the Equipped
// card and back out to the inventory (or straight onto an Equipped slot); the pop-up has "Take out" too. Of a stack, how
// many is asked (moveAmount.ts).
import { formatMoney } from '../../rules/rules'
import { useReadOnlyShared as useReadOnly } from '../../composables/useReadOnly'
import { computed, ref } from 'vue'
import type { CharacterSheet, Entry, InventoryLine } from '../../model/types'
import { get, optionLabel, playerMode } from '../../data/store'
import { dragged, draggedLine, endDrag, startDrag, takeDrop } from '../../items/drag'
import { editSheet, sheetOrBlank } from '../../character/sheetData'
import { fromTreasury, toTreasury } from '../../items/gear'
import { amountToMove, lineIndex } from '../../items/moveAmount'
import { noteUndo } from '../../app/undoNote'
import EntryPicker from '../edit/EntryPicker.vue'
import MoneyInput from '../edit/MoneyInput.vue'
import EntryPopup from '../entry/EntryPopup.vue'
import ItemRow from './ItemRow.vue'

const props = defineProps<{ pc: Entry }>()
const ro = useReadOnly()
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const edit = (fn: (s: CharacterSheet) => void) => editSheet(props.pc, fn)
const lines = computed(() => (s.value.treasury ?? []).map((l, i) => ({ l, i, e: get(l.item) })))
/** The container a treasury line is in (kept there with it), by name. */
const inOf = (l: InventoryLine) => { const c = l.inside ? s.value.treasury?.find(x => x.id === l.inside && x !== l) : undefined; return c ? c.label || get(c.item)?.name || c.name || 'a container' : '' }

/** A carried line into the treasury, of a stack as many as asked; false when cancelled. */
async function store(l: InventoryLine, one = false): Promise<boolean> {
  const n = await amountToMove(props.pc, l, 'treasury', one)
  if (n == null || ro.value) return false
  edit(x => { const i = lineIndex(x.inventory, l); if (i >= 0) toTreasury(x, i, n) })
  return true
}
/** Store an item: the character's carried one moves (a crowbar they have), else a new one is put in. */
async function add(id: string) {
  const carried = s.value.inventory.find(l => l.item === id && l.qty > 0 && !l.equipped && !l.attuned)
  if (carried) {
    if (await store(carried)) noteUndo(`${get(id)?.name ?? 'It'}: the carried one went to the treasury.`)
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
async function takeOut(i: number) {
  const l = s.value.treasury?.[i], n = l && !ro.value ? await amountToMove(props.pc, l, 'pack') : undefined
  if (!l || n == null || ro.value) return
  edit(x => { const j = lineIndex(x.treasury, l); if (j >= 0) fromTreasury(x, j, n) })
  shown.value = null
}

// ---- dragging in: from the inventory or the Equipped card (taken off, out of attunement) ----
const over = ref(false)
const droppable = computed(() => !ro.value && !!draggedLine(props.pc) && dragged.from !== 'treasury')
function onDragOver(ev: DragEvent) { if (droppable.value) { ev.preventDefault(); over.value = true } }
function onDragLeave(ev: DragEvent) { if (!(ev.currentTarget as Element).contains(ev.relatedTarget as Node | null)) over.value = false }
function onDrop(ev: DragEvent) {
  over.value = false
  if (!droppable.value) return
  ev.preventDefault()
  const d = takeDrop(props.pc)
  if (d) void store(d.line, d.one)
}

const shown = ref<number | null>(null)
const shownLine = computed(() => (shown.value != null ? s.value.treasury?.[shown.value] : undefined))
</script>

<template>
  <section class="cs-inventory cs-treasury card" :class="{ 'drop-over': over }" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
    <h3>Treasury <span class="muted small" title="Kept elsewhere: not carried, weighed or worn">not carried</span></h3>
    <table v-if="lines.length" class="cs-inv">
      <ItemRow v-for="{ l, i, e } in lines" :key="i" :line="l" :e="e" :ro="ro" :draggable="!ro && !!e" @dragstart="startDrag($event, pc, i, 'treasury')" @dragend="endDrag"
               @qty="n => setQty(i, n)" @open="shown = i" @remove="remove(i)">
        <template #extra>
          <span v-if="e?.fields.kind" class="muted small cs-kind">{{ optionLabel('item.kind', e.fields.kind) }}</span>
          <span v-if="inOf(l)" class="muted small cs-in">in {{ inOf(l) }}</span>
          <span v-if="l.money" class="muted small cs-in">{{ formatMoney(l.money) }} in it</span>
        </template>
        <td class="cs-toggles"><button v-if="!ro" class="chip-toggle" title="Into the inventory (carried)" @click="takeOut(i)">Take out</button></td>
      </ItemRow>
    </table>
    <p v-else-if="ro" class="muted small">Nothing kept elsewhere.</p>
    <p v-else class="muted small">Nothing kept elsewhere. Drag items here from the inventory or Equipped (press and hold on a touchscreen), or open an item and store it, to keep them here; they're not carried or weighed.</p>
    <div v-if="!ro" class="cs-inv-add">
      <EntryPicker add :types="['item']" :who="pc" :no-create="playerMode" free-text="as a line of its own" placeholder="Store an item (a carried one moves)…" @pick="add" @text="addText" />
    </div>
    <label class="cs-money"><span>Coins</span><MoneyInput :model-value="s.treasuryMoney" :disabled="ro" @update:model-value="v => edit(x => { if (v) x.treasuryMoney = v; else delete x.treasuryMoney })" /><span class="muted small">{{ formatMoney(s.treasuryMoney) }}</span></label>

    <EntryPopup v-if="shownLine?.item" :id="shownLine.item" page @close="shown = null">
      <template #actions>
        <span class="muted small">× {{ shownLine.qty }} in the treasury</span>
        <button v-if="!ro" class="chip-toggle" @click="takeOut(shown!)">Take out</button>
      </template>
    </EntryPopup>
  </section>
</template>
