<script setup lang="ts">
// The inventory as gear slots (the Ruleset's "Carrying capacity: Inventory slots", Shadowdark's): each line is a box
// over the slots its stack takes (inventorySlots.ts), in the inventory's order, in two columns filled one after the
// other (10 slots: 1–5 down the left, 6–10 down the right); a box of 2 or 3 slots runs down its column, one that
// reaches its foot goes on at the top of the next, and its last part has the × that takes it out of the inventory. The coins are a box of their own, what takes no
// slot is listed under the grid, and what doesn't fit goes in an "over capacity" band. Worn and wielded gear is in the
// grid while it takes slots (Worn gear weight: counts, as in Shadowdark), marked, and stays on the Equipped card too.
// A box opens its item (the Inventory card's pop-up). Dragging: a box dropped on another goes just before it, on a free
// cell or the over band to the end (gear.ts moveLine); from the Equipped card it comes off, from the treasury out, at
// the spot it's dropped. Into or out of a container, a box that is one of several moves just that one; of a stack, how
// many is asked (moveAmount.ts). While dragging, the cells it would cover light up (red when it wouldn't fit).
// `container`: a container's own grid instead (a Bag of Holding's 10 slots, a mule's): its contents, dropped in and
// dragged out like any box; what's in it takes its slots, not the character's. A container in it shows its own grid
// inside; a magic container refuses another (items.ts holdRefusal), and says why while one is dragged. Coins: typed
// into a container's head, or the coin box dragged onto a grid (into a container: what fits, the character keeping the
// 100 that take no slot). The coin box fills the free cells first; only the rest is over capacity.
import { computed, ref, watch } from 'vue'
import type { CharacterSheet, Entry, InventoryLine } from '../../model/types'
import { get } from '../../data/store'
import { anyContainer, boxCoinSlots, changeMoney, coinsCarried, coinSlotsOf, containerOf, holdRefusal, holdsOf, itemFor, lineSlots, slotsOfItem, takeCoins } from '../../items/items'
import { coinCount, coinsWorth } from '../../rules/money'
import MoneyInput from '../edit/MoneyInput.vue'
import { fromTreasury, gearPlacement, moveLine, newLineId, splitLine, unequip, wornFree } from '../../items/gear'
import { layoutSlots, type SlotPiece } from '../../items/inventorySlots'
import { isShield } from '../../items/gearSlots'
import { gearTotals, loadOf } from '../../character/effects'
import { dragged, draggedIndex, draggedLine, endDrag, startDrag, takeDrop } from '../../items/drag'
import { amountToMove, lineIndex } from '../../items/moveAmount'
import { editSheet, restack } from '../../character/sheetData'
import { currency, rule } from '../../rules/rules'
import { useReadOnlyShared as useReadOnly } from '../../composables/useReadOnly'

const props = defineProps<{ pc: Entry; s: CharacterSheet; side?: boolean; /** A container line's grid (its index). */ container?: number }>()
const emit = defineEmits<{ open: [i: number]; remove: [i: number] }>()
const ro = useReadOnly()

// two slots to a row, wide enough for a name and its ×
const cols = computed(() => 2)

/** The container this grid is (none: the character's own slots). */
const box = computed(() => (props.container != null ? props.s.inventory[props.container] : undefined))
const capacity = computed(() => (box.value ? holdsOf(box.value, props.s) : loadOf(props.pc, props.s, gearTotals(props.pc, props.s))?.capacity ?? 10))
/** The lines the grid is about: those in this container (or in the pack), not the ingredient pouch, nor what sits in
 * a gear slot while worn gear is free. */
const lines = computed(() => {
  const worn = !box.value && wornFree(props.s) ? gearPlacement(props.s).slotOf : new Set<number>()
  return props.s.inventory.map((l, i) => ({ l, i, e: get(l.item), size: lineSlots(l, props.s), piece: piece(l) }))
    .filter(x => x.e?.fields.kind !== 'Ingredient' && !worn.has(x.i) && containerOf(props.s, x.l) === box.value)
})
/** The slots one of a line takes: a typed line's 1 (a container of its own: none); an item's own (items.ts). */
function piece(l: InventoryLine) { return !l.item ? (holdsOf(l) > 0 ? 0 : 1) : slotsOfItem(itemFor(get(l.item), props.s)) }
/** A box's line (its key: the line's index; one of several of an item that takes whole slots: "index#n"). */
const lineKeyOf = (key: string) => key.split('#')[0]
const boxName = computed(() => (box.value ? box.value.label || get(box.value.item)?.name || box.value.name || 'Container' : ''))
const usedHere = computed(() => lines.value.reduce((n, x) => n + x.size, 0) + (box.value ? coins.value : 0))
/** The containers in this one (a bag on a mule): each shows its own grid inside this one's. */
const inner = computed(() => (box.value ? lines.value.filter(x => holdsOf(x.l, props.s) > 0).map(x => x.i) : []))
const setBoxMoney = (v: number | null | undefined) => editSheet(props.pc, x => { const c = x.inventory[props.container!]; if (!c) return; if (v) c.money = v; else delete c.money })
/** Each box's line, by the box's key (several boxes for a line of items that each take whole slots). */
const byKey = computed(() => { const m = new Map<string, Line>(); for (const b of boxList.value) if (b.key !== 'coins') m.set(b.key, lines.value.find(x => String(x.i) === lineKeyOf(b.key))!); return m })
/** The coins here: the character's (while they count), or the container's (100 to a slot). */
const coinsHere = computed(() => (box.value ? coinCount(box.value.money ?? 0, currency()) : coinsCarried(props.s)))
const coins = computed(() => (box.value ? boxCoinSlots(box.value) : coinSlotsOf(props.s)))
/** The boxes in order: the lines that take slots, then the coins (so they're the first to be left behind; what fits of
 * them fills the free cells). */
// An item that takes whole slots (a dagger: 1, armor: 2) is a box each, as each one needs its own; what shares a slot
// (arrows, 20 to one) is one box for the stack.
const boxList = computed(() => [
  ...lines.value.filter(x => x.size > 0).flatMap(x => (x.piece >= 1 && x.l.qty > 1
    ? Array.from({ length: x.l.qty }, (_, n) => ({ key: n ? `${x.i}#${n}` : String(x.i), size: x.piece }))
    : [{ key: String(x.i), size: x.size }])),
  ...(coins.value ? [{ key: 'coins', size: coins.value, split: true }] : []),
])
const grid = computed(() => layoutSlots(boxList.value, capacity.value, cols.value, true))
/** What takes no slot (the first backpack, a holy symbol, clothing), and empty stacks. */
const noSlot = computed(() => lines.value.filter(x => x.size === 0))
const over = computed(() => grid.value.over.map(k => (k === 'coins' ? { key: k, name: grid.value.cut.coins ? 'Coins (the rest)' : 'Coins', size: grid.value.cut.coins ?? coins.value } : { key: k, name: nameOf(byKey.value.get(k)!), size: byKey.value.get(k)!.piece >= 1 ? byKey.value.get(k)!.piece : byKey.value.get(k)!.size })))

type Line = { l: InventoryLine; i: number; e: Entry | undefined; size: number; piece: number }
/** A stack that shares slots (arrows): how many its slots hold (20 to a slot over 2 slots: 40). */
const holdsHere = (x: Line) => (x.piece > 0 && x.piece < 1 ? Math.max(1, x.size) * Math.round(1 / x.piece) : 0)
/** A stack's count, typed in its box. */
function setQty(i: number, ev: Event) {
  const v = Number((ev.target as HTMLInputElement).value)
  if (Number.isFinite(v) && v >= 0) editSheet(props.pc, x => { if (x.inventory[i]) x.inventory[i].qty = Math.floor(v) })
}
/** A box's ×: one of several takes one away; the last (or a stack) the line, through the card (it asks for a full container). */
function removeOne(x: Line) {
  if (x.piece >= 1 && x.l.qty > 1) editSheet(props.pc, s => { const l = s.inventory[x.i]; if (l && l.qty > 1) l.qty -= 1 })
  else emit('remove', x.i)
}
const nameOf = (x: Line) => x.l.label || x.e?.name || x.l.name || 'Unnamed'
/** What an equipped or attuned line is doing: held, worn or attuned. */
function markOf(x: Line): string {
  const f = x.e?.fields
  if (x.l.equipped) return f?.kind === 'Weapon' || f?.kind === 'Spellcasting focus' || isShield(f) ? 'in hand' : 'worn'
  return x.l.attuned ? 'attuned' : ''
}
const tipOf = (x: Line) => (x.piece >= 1 ? `${nameOf(x)}: ${x.piece} slot${x.piece === 1 ? '' : 's'} each${x.l.qty > 1 ? ` (${x.l.qty} carried)` : ''}` : `${nameOf(x)} ×${x.l.qty}: ${x.size} slot${x.size === 1 ? '' : 's'}`) + (markOf(x) ? `, ${markOf(x)}` : '')
const coinTip = computed(() => `Coins: ${coinsHere.value} in ${coins.value} slot${coins.value === 1 ? '' : 's'} (100 to a slot${box.value ? '' : '; the first 100 are free'}). Drag onto ${box.value ? 'the character\u2019s grid to take them out' : 'a container\u2019s grid to put them in'}`)
const at = (p: SlotPiece) => (p.down ? { gridRow: `${p.row + 1} / span ${p.span}`, gridColumn: p.col + 1 } : { gridRow: p.row + 1, gridColumn: `${p.col + 1} / span ${p.span}` })
/** A box's piece that goes on in the next column (or row) is open on that side. */
const openOf = (p: SlotPiece) => (p.down ? { 'open-b': !p.last, 'open-t': !p.first } : { 'open-r': !p.last, 'open-l': !p.first })
const freeCoins = computed(() => !box.value && rule('coinWeight', props.s) === 'on' && coinsHere.value > 0)

// ---- drag and drop ----
/** Where a drop would put the dragged line: before this box's line, or at the end; none while not over the grid. */
const target = ref<string | null>(null)
/** A coin box being dragged (from another grid than this one: the character's, or a container's). */
const coinDrag = computed(() => dragged.pc === props.pc.id && dragged.from === 'coins')
const draggingHere = computed(() => {
  if (ro.value) return false
  if (coinDrag.value) return dragged.i !== (props.container ?? -1)
  const l = draggedLine(props.pc)
  return !!l && (!box.value || !holdRefusal(props.s, box.value, l))
})
/** Why the line being dragged can't go in this container (a magic container into another), shown while it's dragged. */
const refusal = computed(() => {
  const l = !ro.value && box.value && !coinDrag.value ? draggedLine(props.pc) : undefined
  return l ? holdRefusal(props.s, box.value!, l) : ''
})
/** The dragged line's box: its own while it's an inventory line (also one dragged from the Equipped card). */
const dragKey = computed(() => (dragged.from === 'treasury' ? 'drag' : String(draggedIndex(props.pc))))
watch(() => dragged.pc, pc => { if (!pc) target.value = null })
/** Whether the dragged line comes from elsewhere: the treasury, or another grid (the pack's, a container's). */
const comesIn = (l: InventoryLine) => dragged.from === 'treasury' || (dragged.from === 'inventory' && containerOf(props.s, l) !== box.value)
/** The grid as it would be after the drop, for the cells to light up. */
const preview = computed(() => {
  if (!draggingHere.value || target.value == null || coinDrag.value) return undefined
  const l = draggedLine(props.pc)!
  // a stack coming in: how many is asked on the drop, so at least one of it has to fit
  const size = lineSlots(comesIn(l) && l.qty > 1 ? { ...l, qty: 1 } : l, props.s)
  if (!size) return undefined
  const list = boxList.value.filter(b => lineKeyOf(b.key) !== dragKey.value)
  const at = list.findIndex(b => b.key === (target.value === 'end' ? 'coins' : target.value))
  list.splice(at < 0 ? list.length : at, 0, { key: dragKey.value, size })
  return layoutSlots(list, capacity.value, cols.value, true)
})
const lit = computed(() => preview.value?.pieces.filter(p => p.key === dragKey.value) ?? [])
const wontFit = computed(() => !!preview.value?.over.includes(dragKey.value))
/** Over a box, a free cell or the over band: where it would go (over its own box: where it is). */
function overAt(ev: DragEvent, key: string) {
  if (!draggingHere.value) return
  ev.preventDefault(); ev.stopPropagation()
  target.value = lineKeyOf(key) === dragKey.value && dragged.from === 'inventory' ? null : lineKeyOf(key)
}
/** Over the grid's gaps: still droppable, where it was going. */
function overGrid(ev: DragEvent) { if (draggingHere.value) { ev.preventDefault(); ev.stopPropagation() } }
function leave(ev: DragEvent) { if (!(ev.currentTarget as Element).contains(ev.relatedTarget as Node | null)) target.value = null }
/** Coins dropped here: into a container what fits in its free room (the character keeps the 100 that take no slot),
 * out of one all of them. */
function dropCoins(from: number) {
  editSheet(props.pc, x => {
    const c = currency(), src = from >= 0 ? x.inventory[from] : undefined
    const amount = (src ? src.money : x.money) ?? 0
    if (!amount) return
    let worth = amount
    if (props.container != null) {
      const into = x.inventory[props.container]
      if (!into) return
      const room = Math.max(0, capacity.value - usedHere.value) * 100 + (coins.value * 100 - coinsHere.value)
      const keep = !src && rule('coinWeight', x) === 'on' ? 100 : 0
      const n = Math.min((src ? coinCount(amount, c) : coinsCarried(x)) - keep, room)
      if (n <= 0) return
      // out of the purse: its smallest coins (the counted ones, when it counts them)
      if (!src) { into.money = (into.money ?? 0) + takeCoins(x, n, (a, k) => coinsWorth(a, k, c)); return }
      worth = coinsWorth(amount, n, c)
      into.money = (into.money ?? 0) + worth
    } else if (src) changeMoney(x, worth) // out of a container into the purse: all of them
    if (!src) return
    src.money = amount - worth; if (!src.money) delete src.money
  })
}
/** Without dragging: all of a container's coins back into the purse. */
function takeAllCoins() {
  editSheet(props.pc, x => { const src = props.container != null ? x.inventory[props.container] : undefined; const amount = src?.money; if (!src || !amount) return; changeMoney(x, amount); delete src.money })
}
async function drop(ev: DragEvent) {
  if (!draggingHere.value) return
  ev.preventDefault(); ev.stopPropagation()
  if (coinDrag.value) { dropCoins(dragged.i); target.value = null; endDrag(); return }
  const from = dragged.from, i = draggedIndex(props.pc), to = target.value, comes = i >= 0 && comesIn(draggedLine(props.pc)!)
  // the box it goes before, as a line (asking how many, or taking it off, can move every place after it)
  const beforeLine = !to || to === 'end' || to === 'coins' || to === 'drag' ? undefined : props.s.inventory[Number(to)]
  const d = takeDrop(props.pc), c = box.value
  target.value = null
  if (!d) return
  const line = d.line, n = comes ? await amountToMove(props.pc, line, c ?? 'pack', d.one) : line.qty
  if (n == null || ro.value) return
  // into or out of a container
  const moves = from === 'inventory' && comes
  // onto its own box (or back where it was): only what coming off the Equipped card or out of the treasury does
  if (from !== 'inventory' || moves || (to && to !== String(i))) editSheet(props.pc, x => {
    const into = c && x.inventory[lineIndex(x.inventory, c)], k = lineIndex(from === 'treasury' ? x.treasury : x.inventory, line)
    if (k < 0 || (c && !into)) return
    let at = from === 'treasury' ? fromTreasury(x, k, n) : k
    // only the ones moved (out of the treasury they may have joined a stack in the pack)
    if (into || moves) at = splitLine(x, at, n)
    const l = x.inventory[at]
    // its place first, so taking it off puts it onto the stack of the same item there
    if (into) { into.id ??= newLineId(); l.inside = into.id } else delete l.inside
    if (from === 'equipped' || from === 'attuned' || (into && (l.equipped || l.attuned))) at = unequip(x, at, true)
    else if (comes && !anyContainer(l)) at = restack(x, at)
    const b = beforeLine ? lineIndex(x.inventory, beforeLine) : -1
    if (to || from === 'treasury' || moves) moveLine(x, at, b >= 0 ? b : undefined)
  })
}
</script>

<template>
  <div class="slot-grid-wrap" :class="{ 'sg-container': box }" @dragleave="leave">
    <h5 v-if="box" class="sg-head">{{ boxName }} <span class="muted small">{{ usedHere }} / {{ capacity }} slots</span>
      <label class="sg-money small" title="Coins in it (100 to a slot)"><span class="muted">Coins</span><MoneyInput :model-value="box.money" :disabled="ro" placeholder="none" @update:model-value="setBoxMoney" /></label>
      <span v-if="!ro" class="sg-coin-moves small"><button type="button" class="link-btn" title="Move coins from the purse into this container, as many as fit" @click="dropCoins(-1)">Put purse coins in</button> <button type="button" class="link-btn" :disabled="!box.money" title="Move all its coins back into the purse" @click="takeAllCoins">Take all out</button></span></h5>
    <p v-if="refusal" class="sg-refuse small warn-text">{{ refusal }}</p>
    <div class="slot-grid" :style="{ '--cols': cols }" @dragover="overGrid" @drop="drop">
      <template v-for="(p, n) in grid.pieces" :key="`${p.key}-${n}`">
        <div v-if="p.key === 'coins'" class="sg-box sg-coins tip" :class="openOf(p)" :style="at(p)" :data-tip="coinTip" :draggable="!ro"
             @dragstart="startDrag($event, pc, container ?? -1, 'coins')" @dragend="endDrag" @dragover="overAt($event, 'end')" @drop="drop">
          <span class="sg-name">Coins</span><small v-if="p.first" class="muted">{{ coins }} slot{{ coins === 1 ? '' : 's' }}</small>
        </div>
        <!-- a box (a div: its × is a button of its own); its last part has the × that takes it out of the inventory -->
        <div v-else role="button" class="sg-box sg-item" :class="[openOf(p), { 'sg-eq': !!markOf(byKey.get(p.key)!) }]" :style="at(p)" :tabindex="p.first ? 0 : -1"
             :title="tipOf(byKey.get(p.key)!)" :draggable="!ro && !!byKey.get(p.key)!.e"
             @dragstart="startDrag($event, pc, byKey.get(p.key)!.i, 'inventory', byKey.get(p.key)!.piece >= 1 && byKey.get(p.key)!.l.qty > 1)" @dragend="endDrag" @click="emit('open', byKey.get(p.key)!.i)"
             @keydown.enter.self.prevent="emit('open', byKey.get(p.key)!.i)" @keydown.space.self.prevent="emit('open', byKey.get(p.key)!.i)"
             @dragover="overAt($event, p.key)" @drop="drop">
          <span class="sg-text">
            <span class="sg-name">{{ nameOf(byKey.get(p.key)!) }}</span>
            <small v-if="p.first && markOf(byKey.get(p.key)!)" class="sg-mark">{{ markOf(byKey.get(p.key)!) }}</small>
          </span>
          <!-- a stack that shares slots (arrows): its count against what its slots hold -->
          <label v-if="p.first && holdsHere(byKey.get(p.key)!)" class="sg-count" :title="`How many: its ${byKey.get(p.key)!.size} slot${byKey.get(p.key)!.size === 1 ? '' : 's'} hold ${holdsHere(byKey.get(p.key)!)}`" @click.stop @dragstart.stop.prevent @mousedown.stop>
            <input type="number" min="0" :value="byKey.get(p.key)!.l.qty" :disabled="ro" :aria-label="`How many ${nameOf(byKey.get(p.key)!)}`" @change="setQty(byKey.get(p.key)!.i, $event)" /><span class="muted">/ {{ holdsHere(byKey.get(p.key)!) }}</span>
          </label>
          <button v-if="p.last && !ro" type="button" class="link-btn sg-x" :title="byKey.get(p.key)!.piece >= 1 && byKey.get(p.key)!.l.qty > 1 ? `Take one ${nameOf(byKey.get(p.key)!)} out of the inventory` : `Take ${nameOf(byKey.get(p.key)!)} out of the inventory`" :aria-label="`Remove ${nameOf(byKey.get(p.key)!)}`" @click.stop="removeOne(byKey.get(p.key)!)"><Ico n="close" /></button>
        </div>
      </template>
      <div v-for="c in grid.free" :key="`free-${c.row}-${c.col}`" class="sg-free" :style="{ gridRow: c.row + 1, gridColumn: c.col + 1 }" @dragover="overAt($event, 'end')" @drop="drop" />
      <!-- where the dragged box would go -->
      <div v-for="(p, n) in lit" :key="`lit-${n}`" class="sg-lit" :class="openOf(p)" :style="at(p)" />
    </div>
    <!-- what the slots can't hold: the order says what's left behind -->
    <div v-if="over.length || wontFit" class="sg-over" :class="{ lit: wontFit }" @dragover="overAt($event, 'end')" @drop="drop">
      <span v-if="wontFit" class="small"><b>It won't fit.</b></span>
      <span v-if="over.length" class="small">{{ box ? 'Doesn’t fit in it:' : 'Over capacity, leave behind:' }}</span>
      <button v-for="x in over" :key="x.key" type="button" class="sg-box sg-over-box" :disabled="x.key === 'coins'" @click="x.key !== 'coins' && emit('open', Number(lineKeyOf(x.key)))">{{ x.name }} <small class="muted">{{ x.size }}</small></button>
    </div>
    <p v-if="noSlot.length || freeCoins" class="sg-noslot muted small">No slot:
      <template v-for="(x, n) in noSlot" :key="x.i"><button type="button" class="link-btn" :draggable="!ro && !!x.e" @dragstart="startDrag($event, pc, x.i, 'inventory')" @dragend="endDrag" @click="emit('open', x.i)">{{ nameOf(x) }}<template v-if="x.l.qty !== 1"> ×{{ x.l.qty }}</template></button>{{ n < noSlot.length - 1 || freeCoins ? ' · ' : '' }}</template>
      <template v-if="freeCoins">the first 100 coins</template>
    </p>
    <!-- the containers in this one, each with its own grid -->
    <SlotGrid v-for="c in inner" :key="`inner-${s.inventory[c].id ?? c}`" class="sg-inner" :pc="pc" :s="s" side :container="c" @open="i => emit('open', i)" @remove="i => emit('remove', i)" />
  </div>
</template>
