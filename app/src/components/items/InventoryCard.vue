<script setup lang="ts">
// A character's inventory: gear, the ingredient pouch (what the Workbench crafts with) and money.
// Items open in a pop-up; they can be dragged onto the Equipped card, and dropping one back here unequips it.
// `side`: the narrow version beside the sheet (player mode), with equip and attune left to the pop-up and dragging.
// With the Ruleset's inventory slots (Shadowdark's gear slots) the gear is a grid of slots instead (SlotGrid): each item
// a box over the slots it takes; a box opens the pop-up, which holds the quantity the rows had.
import ToggleChip from '../ui/ToggleChip.vue'
import AppIcon from '../ui/AppIcon.vue'
import { ask } from '../../app/ask'
import Dropdown from '../ui/Dropdown.vue'
import { useReadOnlyShared as useReadOnly } from '../../composables/useReadOnly'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { optionLabel } from '../../data/store'
import type { CharacterSheet, Entry, InventoryLine } from '../../model/types'
import { get, playerMode } from '../../data/store'
import { currency, formatMoney } from '../../rules/rules'
import { purseOf, purseWorth } from '../../rules/money'
import { draggedLine, dragged, endDrag, startDrag, takeDrop } from '../../items/drag'
import { addToInventory, editSheet, lineKey, sheetOrBlank } from '../../character/sheetData'
import { fromTreasury, moveLine, putInto, toTreasury, unequip, wornFree } from '../../items/gear'
import { amountToMove, lineIndex } from '../../items/moveAmount'
import EntryPicker from '../edit/EntryPicker.vue'
import { capacityOf, gearTotals, loadOf } from '../../character/effects'
import { changeMoney, containerLoad, containerOf, contentsOf, focusText, holdRefusal, holdsLbOf, holdsOf, isContainer, itemFor, lineSlots, slotsOfItem, weightOf } from '../../items/items'
import ContainerModal from './ContainerModal.vue'
import MoneyInput from '../edit/MoneyInput.vue'
import EntryPopup from '../entry/EntryPopup.vue'
import SellButton from '../board/SellButton.vue'
import ItemOwnFields from './ItemOwnFields.vue'
import { noteUndo, restoreSheet, snapSheet } from '../../app/undoNote'
import GearToggles from './GearToggles.vue'
import ItemRow from './ItemRow.vue'
import SlotGrid from '../sheet/SlotGrid.vue'
import { inputNumberOrNone } from '../../app/dom'

/** `sell`: a shop is buying (the board): what it pays for one of a line, or why not; each line gets a Sell button
 * (a cell of its row by weight, the item's pop-up in the slot grid) that sends `sell`. `selling`: one being sold now. */
const props = defineProps<{ pc: Entry; side?: boolean; sell?: (i: number) => { price?: number; why?: string }; selling?: (i: number) => boolean }>()
const emit = defineEmits<{ sell: [i: number] }>()
/** Nothing changes in a read-only world, nor on a character that's read-only here (a player's, at the GM's). */
const ro = useReadOnly()
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const edit = (fn: (s: CharacterSheet) => void) => editSheet(props.pc, fn)
/** The purse's coins, largest first: the world's, and any it holds that the world's currency no longer has. */
const purseCoins = computed(() => {
  const c = currency(), p = s.value.coins ?? {}, held = Object.keys(p).filter(k => !c.coins.some(x => x.abbr === k) && p[k] > 0)
  return [...[...c.coins].reverse().map(x => ({ abbr: x.abbr, name: x.name, known: true })), ...held.map(k => ({ abbr: k, name: '', known: false }))]
})
function setCoin(abbr: string, n: number | undefined) {
  edit(x => {
    const p = { ...(x.coins ?? {}) }
    if (n != null && n > 0) p[abbr] = Math.floor(n); else delete p[abbr]
    x.coins = p
    x.money = purseWorth(p, currency())
    if (!x.money) delete x.money
  })
}
/** Count coins on: the money as the fewest coins, to correct by hand. Off: only what they're worth stays (with an undo). */
function countCoins(on: boolean) {
  const before = snapSheet(props.pc)
  edit(x => { if (on) x.coins = purseOf(x.money ?? 0, currency()); else delete x.coins })
  if (!on && before?.coins) noteUndo(`Coins no longer counted: ${formatMoney(before.money ?? 0)} kept as an amount`, restoreSheet(props.pc, before))
}
const text = (ev: Event) => (ev.target as HTMLInputElement).value.trim() || undefined

const weight = computed(() => weightOf(s.value))
/** Items carried that have no weight on their page: the total leaves them out. */
const noWeight = computed(() => [...new Set(s.value.inventory.map(l => get(l.item)).filter(e => e && e.fields.weight == null && e.fields.kind !== 'Ingredient').map(e => e!.name))])
/** The Carrying capacity rule's view (rules.ts): carried against capacity, while the rule is on. */
const load = computed(() => loadOf(props.pc, s.value, gearTotals(props.pc, s.value)))
const round = (n: number) => Math.round(n * 10) / 10
/** The grid of gear slots instead of the rows (the Ruleset counts inventory slots). */
const slotMode = computed(() => load.value?.unit === 'slots')
const loadTip = computed(() => (load.value?.unit === 'slots' ? 'Inventory slots: as many as the Strength score, at least 10; each item takes 1 unless its page says otherwise' : load.value?.light != null ? `Encumbered over ${round(load.value.light)} lb, heavily over ${round(load.value.heavy!)} lb (Strength × 5 and × 10)` : 'Carrying capacity: Strength × 15 lb'))
// Ingredients are the crafting pouch: listed apart, under the gear.
const lines = computed(() => s.value.inventory.map((l, i) => ({ l, i, e: get(l.item) })))
// What's equipped or attuned is on the Equipped card instead, so it's never listed twice.
// What's in a container is in it (its Open pop-up), not in the list.
const gear = computed(() => lines.value.filter(x => x.e?.fields.kind !== 'Ingredient' && !x.l.equipped && !x.l.attuned && !containerOf(s.value, x.l)))
const pouch = computed(() => lines.value.filter(x => x.e?.fields.kind === 'Ingredient' && !containerOf(s.value, x.l)))

const addItem = (id: string) => addToInventory(props.pc, id)
// "＋ Other": a line of its own, its name field focused; left without a name, it goes again
const root = ref<HTMLElement | null>(null)
async function addNamed() {
  edit(x => { x.inventory.push({ qty: 1 }) })
  if (slotMode.value) typed.value = s.value.inventory.length - 1
  await nextTick()
  root.value?.querySelector<HTMLInputElement>(`input[data-line="${s.value.inventory.length - 1}"]`)?.focus()
}
function nameOther(i: number, ev: Event) { const v = text(ev); if (v) edit(x => { x.inventory[i].name = v }); else dropEmpty(i) }
function dropEmpty(i: number) { const l = s.value.inventory[i]; if (l && !l.item && !l.name?.trim()) edit(x => { x.inventory.splice(i, 1) }) }
/** Potions, poisons, scrolls and flasks are used up: Use takes one off the stack. */
const usedUp = (e: Entry | undefined) => ['Potion', 'Poison', 'Scroll', 'Flask'].includes(String(e?.fields.kind ?? ''))
function useOne(i: number) {
  const l = s.value.inventory[i], e = get(l?.item)
  if (ro.value || !l || !e || !l.qty) return
  const before = snapSheet(props.pc)
  edit(x => { x.inventory[i].qty -= 1 })
  if (shown.value === i && !s.value.inventory[i]?.qty) shown.value = null
  const what = String(e.fields.summary ?? e.fields.effect ?? '').replace(/[*_`#>]/g, '').trim().match(/^[^.!?]*[.!?]/)?.[0]
  noteUndo(`${l.label || e.name} used${what ? `: ${what}` : ''}`, restoreSheet(props.pc, before))
}
/** Something the world has no item for, on a line of its own (a bundle of letters). */
const addText = (name: string) => edit(x => { x.inventory.push({ name, qty: 1 }) })

// ---- the pop-up ----
/** The line whose pop-up is open, held as the line itself: equipping splits and merges lines, so its place in the
 * list changes; a line merged away closes the pop-up instead of showing (and editing) another one. */
const shownObj = shallowRef<InventoryLine | null>(null)
const shown = computed<number | null>({
  get: () => { const i = shownObj.value ? s.value.inventory.indexOf(shownObj.value) : -1; return i >= 0 ? i : null },
  set: i => { shownObj.value = i != null ? s.value.inventory[i] ?? null : null },
})
const shownLine = computed(() => (shown.value != null ? s.value.inventory[shown.value] : undefined))
/** The character's own name or note for the item shown (empty: none). */
function setOwn(key: 'label' | 'note', v: string) { const i = shown.value; if (i != null) edit(x => { if (v) x.inventory[i][key] = v; else delete x.inventory[i][key] }) }
// ---- the pop-up's moves in slot mode, for the keyboard (the grid's drag and drop does the same) ----
/** The containers the shown line can go in (its own id as the value; why not, for one that refuses it). */
const putTargets = computed(() => {
  const l = shownLine.value
  if (!l) return []
  return s.value.inventory.filter(c => c !== l && isContainer(s.value, c))
    .map(c => ({ key: c.id ?? `new:${s.value.inventory.indexOf(c)}`, name: c.label || get(c.item)?.name || c.name || 'Container', why: holdRefusal(s.value, c, l) }))
})
async function putIn(key: string, box: HTMLSelectElement) {
  const l = shownLine.value, c = !key ? undefined : key.startsWith('new:') ? s.value.inventory[Number(key.slice(4))] : s.value.inventory.find(y => y.id === key)
  const n = l && (!key || c) ? await amountToMove(props.pc, l, c ?? 'pack') : undefined
  if (l && n != null && !ro.value) edit(x => {
    const i = lineIndex(x.inventory, l), into = c && x.inventory[lineIndex(x.inventory, c)]
    if (i >= 0 && (!c || into)) putInto(x, i, into, n)
  })
  // where the line shown is now: cancelled, or only a part of it moved, the list still says the other place
  await nextTick()
  box.value = shownLine.value?.inside ?? ''
}
/** The line shown into the treasury, of a stack as many as asked. */
async function storeShown() {
  const l = shownLine.value, n = l ? await amountToMove(props.pc, l, 'treasury') : undefined
  if (!l || n == null || ro.value) return
  edit(x => { const i = lineIndex(x.inventory, l); if (i >= 0) toTreasury(x, i, n) })
  shown.value = null
}
/** The lines in the same grid as the shown one (the pack, or its container), in order. */
const sameGrid = () => { const l = shownLine.value; return l ? s.value.inventory.map((x, i) => ({ x, i })).filter(y => containerOf(s.value, y.x) === containerOf(s.value, l) && lineSlots(y.x, s.value) > 0).map(y => y.i) : [] }
const canMove = (d: number) => { const g = sameGrid(), p = g.indexOf(shown.value ?? -1); return p >= 0 && p + d >= 0 && p + d < g.length }
function moveBy(d: number) {
  const g = sameGrid(), p = g.indexOf(shown.value ?? -1)
  if (p < 0 || !canMove(d)) return
  const i = g[p], before = d < 0 ? g[p - 1] : g[p + 1] + 1
  edit(x => { moveLine(x, i, before) })
}
// ---- the slot grid: a box opens its item; a line of its own (no item) opens a small editor under the grid ----
const typed = ref<number | null>(null)
const typedLine = computed(() => (typed.value != null && !s.value.inventory[typed.value]?.item ? s.value.inventory[typed.value] : undefined))
function openLine(i: number) { if (s.value.inventory[i]?.item) { shown.value = i; typed.value = null } else typed.value = i }
async function removeLine(i: number) {
  const l = s.value.inventory[i], inside = l ? contentsOf(s.value, l) : []
  // a container's contents go back to the pack
  if (inside.length && !(await ask({ title: `Remove ${l!.label || get(l!.item)?.name || l!.name || 'this container'}?`, text: `The ${inside.length} item${inside.length === 1 ? '' : 's'} in it go back to the pack.`, yes: 'Remove it' }))) return
  edit(x => { if (!x.inventory[i]) return; for (const c of contentsOf(x, x.inventory[i])) delete c.inside; if (x.inventory[i].money) changeMoney(x, x.inventory[i].money!); x.inventory.splice(i, 1) })
  shown.value = null; typed.value = null
}
/** Containers in the pack (a Bag of Holding, a mule): each with its own grid under the character's. */
const containers = computed(() => s.value.inventory.map((l, i) => ({ l, i })).filter(x => holdsOf(x.l, s.value) > 0 && !containerOf(s.value, x.l)).map(x => x.i))

// ---- a weight inventory's containers: a row takes what's dropped on it; Open shows what's in it ----
/** The container whose contents are open (ContainerModal). */
const bagOpen = shallowRef<InventoryLine | null>(null)
/** That container's line now: found again by its id after an undo puts the sheet back. */
const bagLine = computed(() => { const b = bagOpen.value; return b ? s.value.inventory.find(x => x === b || (!!b.id && x.id === b.id)) : undefined })
const round1 = (n: number) => Math.round(n * 10) / 10
/** A container row's fill: "23 / 500 lb", or how many lines are in one without a pound limit. */
function bagFill(l: InventoryLine) {
  const lb = holdsLbOf(l, s.value), load = containerLoad(s.value, l), n = contentsOf(s.value, l).length
  return { text: lb ? `${round1(load)} / ${lb} lb` : `${n} in it`, over: !!lb && load > lb }
}
const bagOver = shallowRef<InventoryLine | null>(null)
/** What's dragged, when it can go in container `c`: from the list, off Equipped, or out of the treasury (checked before
 * it leaves the treasury, so a refused one stays there). */
function canPutIn(c: InventoryLine) {
  const l = draggedLine(props.pc)
  return !!l && l !== c && !holdRefusal(s.value, c, l)
}
function overBag(ev: DragEvent, c: InventoryLine) { if (canPutIn(c)) { ev.preventDefault(); ev.stopPropagation(); bagOver.value = c } }
async function dropInBag(ev: DragEvent, c: InventoryLine) {
  bagOver.value = null
  if (!canPutIn(c)) return
  ev.preventDefault(); ev.stopPropagation()
  const d = takeDrop(props.pc), n = d && await amountToMove(props.pc, d.line, c, d.one)
  if (!d || n == null || ro.value) return
  let why = ''
  edit(x => {
    const into = x.inventory[lineIndex(x.inventory, c)], stored = d.from === 'treasury', i = lineIndex(stored ? x.treasury : x.inventory, d.line)
    if (into && i >= 0) why = putInto(x, stored ? fromTreasury(x, i, n) : i, into, n)
  })
  if (why) noteUndo(why)
}

// ---- dropping something from the Equipped card back here takes it off; from the treasury, takes it out ----
const over = ref(false)
watch(() => dragged.pc, pc => { if (!pc) over.value = false })
const droppable = computed(() => { const l = draggedLine(props.pc); return !!l && dragged.from !== 'inventory' })
function onDragOver(ev: DragEvent) { if (droppable.value) { ev.preventDefault(); over.value = true } }
/** Left the card itself (not just moved onto one of its rows). */
function onDragLeave(ev: DragEvent) { if (!(ev.currentTarget as Element).contains(ev.relatedTarget as Node | null)) over.value = false }
async function onDrop(ev: DragEvent) {
  over.value = false
  if (!droppable.value) return
  ev.preventDefault()
  // back in the bag: no longer worn, wielded or attuned; or out of the treasury
  const d = takeDrop(props.pc), stored = d?.from === 'treasury'
  const n = d && (stored ? await amountToMove(props.pc, d.line, 'pack') : d.line.qty)
  if (!d || n == null || ro.value) return
  edit(x => {
    const i = lineIndex(stored ? x.treasury : x.inventory, d.line)
    if (i < 0) return
    if (stored) fromTreasury(x, i, n); else unequip(x, i, true)
  })
}
</script>

<template>
  <section ref="root" class="cs-inventory card" :class="{ 'cs-inv-side': side, 'drop-over': over }"
           @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
    <h3>Inventory <span v-flash.neutral="weight" class="muted small" :title="load ? loadTip : 'Carrying capacity: Strength × 15 lb (the Ruleset does not check it)'">{{ load ? `${round(load.carried)} / ${round(load.capacity)} ${load.unit}` : `${round(weight)} of ${round(capacityOf(pc, s, gearTotals(pc, s)))} lb, ${wornFree(s) ? 'not counting what’s in gear slots' : 'with what’s equipped'}` }}</span>
      <span v-if="noWeight.length && !slotMode" class="muted small tip" :data-tip="`No weight given for ${noWeight.join(', ')}: they count as 0 lb`"> · {{ noWeight.length }} without a weight</span></h3>
    <p v-if="load && load.state !== 'ok'" class="warn-note small">{{ load.state === 'over' ? (load.unit === 'slots' ? `More than ${load.capacity} slots: something has to be left behind.` : `Over the carrying capacity (${round(load.capacity)} lb): the GM decides what that means.`) : load.state === 'encumbered' ? `Encumbered (over ${round(load.light!)} lb): −10 ft speed.` : `Heavily encumbered (over ${round(load.heavy!)} lb): −20 ft speed, disadvantage on ability checks, attack rolls and STR, DEX and CON saves.` }}</p>
    <template v-if="slotMode">
      <SlotGrid :pc="pc" :s="s" :side="side" @open="openLine" @remove="removeLine" />
      <SlotGrid v-for="c in containers" :key="`container-${s.inventory[c].id ?? c}`" :pc="pc" :s="s" :side="side" :container="c" @open="openLine" @remove="removeLine" />
      <!-- a line of its own (a bundle of letters): its name and how many, here -->
      <div v-if="typedLine" class="sg-typed small">
        <input :data-line="typed" :value="typedLine.name ?? ''" placeholder="Name" aria-label="The line's name" :disabled="ro" @change="nameOther(typed!, $event)" />
        <label>× <input type="number" min="0" :value="typedLine.qty" :disabled="ro" @change="edit(x => x.inventory[typed!].qty = inputNumberOrNone($event) ?? 0)" /></label>
        <!-- a mule or a floating disk: room of its own, taking none of the character's -->
        <label title="A container of its own (a mule, a floating disk): what's dragged into it takes these slots">holds <input type="number" min="0" :value="typedLine.holds ?? ''" placeholder="0" :disabled="ro" @change="edit(x => { const v = inputNumberOrNone($event); if (v) x.inventory[typed!].holds = v; else delete x.inventory[typed!].holds })" /> slots</label>
        <button v-if="!ro" type="button" class="link-btn" @click="removeLine(typed!)">Remove</button>
        <button type="button" class="link-btn" @click="dropEmpty(typed!); typed = null">Done</button>
      </div>
    </template>
    <table v-else class="cs-inv">
      <ItemRow v-for="{ l, i, e } in gear" :key="lineKey(l)" :line="l" :e="e" :ro="ro" flash :draggable="!ro && !!e" :class="{ 'drop-into': bagOver === l }"
               @dragstart="startDrag($event, pc, i, 'inventory')" @dragend="endDrag"
               @dragover="isContainer(s, l) && !ro && overBag($event, l)" @dragleave="bagOver = null" @drop="isContainer(s, l) && !ro && dropInBag($event, l)"
               @qty="n => edit(x => x.inventory[i].qty = n ?? 0)" @open="shown = i" @remove="removeLine(i)">
        <template #free><input :data-line="i" :value="l.name ?? ''" placeholder="Name" aria-label="The line's name" :disabled="ro" @change="nameOther(i, $event)" @blur="dropEmpty(i)" /></template>
        <template #extra>
          <span v-if="e?.fields.kind && !side" class="muted small cs-kind">{{ optionLabel('item.kind', e.fields.kind) }}<template v-if="focusText(e)"> · {{ focusText(e) }}</template></span>
          <!-- a container: what it holds, and its contents in a pop-up (drag a row onto it to put that in) -->
          <button v-if="isContainer(s, l)" type="button" class="chip-toggle small cs-bag" :class="{ over: bagFill(l).over }" :title="`What's in it; drag an item onto this row to put it in${bagFill(l).over ? ' (more than it holds)' : ''}`" @click="bagOpen = l"><AppIcon ui="otherItems" /> {{ bagFill(l).text }}</button>
          <!-- a line of its own as a container (a mule's saddlebags): its room in pounds -->
          <label v-if="!e && !side" class="small muted cs-holds" title="A container of its own (a mule, saddlebags): what's put in it is listed in it">holds <input type="number" min="0" :value="l.holdsLb ?? ''" placeholder="–" :disabled="ro" @change="edit(x => { const v = inputNumberOrNone($event); if (v) x.inventory[i].holdsLb = v; else delete x.inventory[i].holdsLb })" /> lb</label>
        </template>
        <td v-if="!side" class="cs-toggles"><GearToggles :pc="pc" :i="i" /><button v-if="e && usedUp(e)" class="chip-toggle" :disabled="ro || !l.qty" :title="`Use one (drink, read, throw): one less`" @click="useOne(i)">Use</button></td>
        <td v-if="sell" class="cs-sell"><SellButton :offer="sell(i)" :busy="!!selling?.(i)" @sell="emit('sell', i)" /></td>
      </ItemRow>
    </table>
    <p v-if="ro && !s.inventory.length" class="muted small">Nothing carried.</p>
    <p v-else-if="slotMode && !s.inventory.length" class="muted small">Nothing carried yet: add items below. Each takes its slots in the grid; open a weapon or armor for its Equip button, or drag it onto Equipped.</p>
    <p v-else-if="!slotMode && !gear.length && !pouch.length" class="muted small">Nothing carried yet: add items below. Weapons, armor and other gear go onto Equipped with their Equip and Attune buttons, or by dragging.</p>
    <template v-if="pouch.length">
      <h5 class="cs-sub">Ingredient pouch</h5>
      <table class="cs-inv">
        <ItemRow v-for="{ l, i, e } in pouch" :key="lineKey(l)" :line="l" :e="e" :ro="ro" flash
                 @qty="n => edit(x => x.inventory[i].qty = n ?? 0)" @open="shown = i" @remove="edit(x => x.inventory.splice(i, 1))">
          <td v-if="sell" class="cs-sell"><SellButton :offer="sell(i)" :busy="!!selling?.(i)" @sell="emit('sell', i)" /></td>
        </ItemRow>
      </table>
    </template>
    <div v-if="!ro" class="cs-inv-add">
      <EntryPicker add :types="['item']" :who="pc" :no-create="playerMode" free-text="as a line of its own" placeholder="Add an item…" @pick="addItem" @text="addText" />
      <button class="link-btn" @click="addNamed"><Ico n="plus" /> Other</button>
    </div>
    <!-- the purse: what it's worth, or (Count coins) each coin on its own, for a table that keeps the coins themselves -->
    <div class="cs-money">
      <span>Money</span>
      <template v-if="s.coins">
        <label v-for="c in purseCoins" :key="c.abbr" class="cs-coin" :class="{ odd: !c.known }" :title="c.known ? `${c.name || c.abbr}: how many` : `${c.abbr}: not one of this world's coins (Ruleset → Currency), so worth nothing here`">
          <input type="number" min="0" step="1" :value="s.coins[c.abbr] || ''" placeholder="0" :aria-label="`${c.name || c.abbr} coins`" :disabled="ro" @change="setCoin(c.abbr, inputNumberOrNone($event))" /><span>{{ c.abbr }}</span>
        </label>
        <span class="muted small" title="What the coins are worth">= {{ formatMoney(s.money ?? 0) }}</span>
      </template>
      <template v-else>
        <MoneyInput :model-value="s.money" :disabled="ro" @update:model-value="v => edit(x => x.money = v)" /><span v-if="formatMoney(s.money).split(' ').length > 2" class="muted small" title="In the world's coins">{{ formatMoney(s.money) }}</span>
      </template>
      <ToggleChip class="small cs-count-coins" :on="!!s.coins" :disabled="ro" title="Keep each coin's count, as the physical coins at the table, instead of only what the money is worth. Buying from a shop pays with the smallest coins first and gives the change back." @toggle="countCoins(!s.coins)">Count coins</ToggleChip>
    </div>
    <p v-if="side && !ro" class="muted small">Drag an item onto Equipped to wear or attune it, and back here to take it off (press and hold on a touchscreen; or open the item).</p>

    <!-- a container's contents (weight inventory), under an item opened from it -->
    <ContainerModal v-if="bagOpen && !slotMode && bagLine" :pc="pc" :s="s" :line="bagLine" :ro="ro" @close="bagOpen = null" @open="i => shown = i" />
    <EntryPopup v-if="shownLine?.item" :id="shownLine.item" page @close="shown = null">
      <!-- by weight, the row has the count, equip, use and remove, and drags into a container or the treasury: the
           pop-up is the item, its own name and note; the slot grid's boxes have nowhere else for these yet -->
      <template #actions>
        <SellButton v-if="sell" :offer="sell(shown!)" :busy="!!selling?.(shown!)" @sell="emit('sell', shown!)" />
        <!-- the count only for what takes no slot: a stack that shares slots has it in its box, and each of what takes whole
             slots is a box of its own -->
        <label v-if="slotMode && !slotsOfItem(itemFor(get(shownLine.item), s))" class="inv-qty small" title="How many">× <input type="number" min="0" :value="shownLine.qty" :disabled="ro" @change="edit(x => x.inventory[shown!].qty = inputNumberOrNone($event) ?? 0)" /></label>
        <GearToggles v-if="slotMode" :pc="pc" :i="shown!" />
        <button v-if="slotMode && usedUp(get(shownLine.item)) && !ro" class="chip-toggle" :disabled="!shownLine.qty" @click="useOne(shown!)">Use</button>
        <button v-if="!ro" class="chip-toggle" title="Keep it elsewhere: not carried, weighed or worn" @click="storeShown">Store in the treasury</button>
        <!-- in or out of a container (a Bag of Holding, a mule) -->
        <label v-if="!ro && putTargets.length" class="small inv-put">Put in
          <Dropdown compact :value="shownLine.inside ?? ''" aria-label="Put it in" @change="putIn(($event.target as HTMLSelectElement).value, $event.target as HTMLSelectElement)">
            <option value="">the pack</option>
            <option v-for="c in putTargets" :key="c.key" :value="c.key" :disabled="!!c.why" :title="c.why || undefined">{{ c.name }}{{ c.why ? ' (no)' : '' }}</option>
          </Dropdown></label>
        <template v-if="!ro && slotMode">
          <button type="button" class="chip-toggle" :disabled="!canMove(-1)" title="Earlier in the slot grid (what's last is left behind first)" @click="moveBy(-1)">↑ Earlier</button>
          <button type="button" class="chip-toggle" :disabled="!canMove(1)" title="Later in the slot grid" @click="moveBy(1)">↓ Later</button>
        </template>
      </template>
      <!-- the character's own copy: a name and a note of theirs (the world's item stays as it is) -->
      <template #own><ItemOwnFields :line="shownLine" :ro="ro" @set="setOwn" /></template>
    </EntryPopup>
  </section>
</template>
