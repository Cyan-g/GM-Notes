<script setup lang="ts">
import { android } from '../../app/shell'
// A character's side card: what they wear and wield, and their attunement slots (three, or as the Ruleset says).
// Each item has a button to take it off (or end the attunement); it also opens in a pop-up. With the Ruleset's gear
// slots, what's worn and wielded is a board of slots (two hands, body, head, cloak, hands, feet; gear.ts): an item
// dragged onto the card goes into a free slot it fits, or exactly where it's dropped (the slots it fits light up while
// it's dragged); what's there swaps to where it came from, or goes back to the pack. Rings and other accessories are
// "other gear", unlimited.
import SegButtons from '../ui/SegButtons.vue'
import { ask } from '../../app/ask'
import { ruleNumber } from '../../rules/rules'
import { useReadOnlyShared as useReadOnly } from '../../composables/useReadOnly'
import { printCards } from '../../app/ui'
import AppIcon from '../ui/AppIcon.vue'
import { computed, ref, shallowRef } from 'vue'
import type { Entry, InventoryLine } from '../../model/types'
import { get } from '../../data/store'
import { blockedFor, canAttune, canEquip, proficientWith, untrainedText } from '../../character/sheet'
import { draggedLine, dragged, endDrag, startDrag, draggedIndex } from '../../items/drag'
import { setInUse as rawSetInUse } from '../../character/sheetData'
import { editSheet, lineKey, sheetOf } from '../../character/sheetData'
import { canTwoHand, equipInto, fitsOf, fromTreasury, gearPlacement, setInUse, setTwoHands, slotsOn, toTreasury } from '../../items/gear'
import { amountToMove, lineIndex } from '../../items/moveAmount'
import { GEAR_SLOTS, isShield, isTwoHanded, isVersatile, slotLabel, type GearSlot } from '../../items/gearSlots'
import EntryPopup from '../entry/EntryPopup.vue'
import ItemOwnFields from '../items/ItemOwnFields.vue'
import GearToggles from '../items/GearToggles.vue'
import { chargesLeft, effectsOf, focusText, itemsInUse, regainText, setCharges, spellsOf } from '../../items/items'
import { itemFor } from '../../items/itemBasics'
import { describeEffect } from '../../character/effects'
/** A versatile weapon's grip. */
const GRIP = [
  { value: false, label: '1 hand', title: 'Held in one hand: its one-handed damage, the off hand free' },
  { value: true, label: '2 hands', title: "Held in both hands: its two-handed damage; what's in the off hand goes back to the pack" },
]

const props = defineProps<{ pc: Entry }>()
const ATTUNE_SLOTS = computed(() => ruleNumber('attunementSlots', props.pc))
/** Nothing changes in a read-only world, nor on a character that's read-only here (a player's, at the GM's). */
const ro = useReadOnly()
const lines = computed(() => (sheetOf(props.pc)?.inventory ?? []).map((l, i) => ({ l, i, e: get(l.item) })).filter(x => !!x.e))
const label = (x: { e?: Entry }) => (x.e!.fields.kind === 'Armor' ? String(x.e!.fields.slot ?? 'Armor') : String(x.e!.fields.kind ?? '')) + (focusText(x.e) ? ` · ${focusText(x.e)}` : '')
const worn = computed(() => lines.value.filter(x => x.l.equipped && x.e!.fields.kind === 'Armor'))
const wielded = computed(() => lines.value.filter(x => x.l.equipped && x.e!.fields.kind === 'Weapon'))
/** Other things worn for their effects: a cloak, boots, a ring that needs no attunement. */
const other = computed(() => lines.value.filter(x => x.l.equipped && !['Armor', 'Weapon'].includes(String(x.e!.fields.kind))))
/** What each item in use does right now (items.ts, effects.ts), with its charges. */
const active = computed(() => itemsInUse(sheetOf(props.pc))
  .map(({ l, i, item }) => ({
    i, id: item.id, name: item.name, max: Number(item.fields.charges) || 0, left: chargesLeft(l, item), recharge: regainText(item) || undefined,
    says: [...effectsOf(item).map(describeEffect), spellsOf(item).length ? `${spellsOf(item).length} spell${spellsOf(item).length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · '),
  }))
  .filter(g => g.says || g.max))
const charge = (i: number, n: number) => { if (!ro.value) editSheet(props.pc, x => setCharges(x, i, n)) }
const attuned = computed(() => lines.value.filter(x => x.l.attuned))
/** The items as cards: those in use (equipped or attuned), or everything carried. */
function printItems() {
  const ids = (l: typeof lines.value) => [...new Set(l.map(x => x.e!.id))]
  printCards(`${props.pc.name} items`, [{ label: 'Equipped & attuned', ids: ids(lines.value.filter(x => x.l.equipped || x.l.attuned)) }, { label: 'Everything carried', ids: ids(lines.value) }])
}
/** Worn or wielded without the proficiency for it. */
const untrained = (x: { e?: Entry }) => proficientWith(props.pc, sheetOf(props.pc), x.e!) === false
/** An item in use whose requirements the character doesn't meet (e.g. a score dropped since). */
const unfit = (x: { l: InventoryLine; e?: Entry }) => blockedFor(props.pc, { ...x.l, equipped: undefined, attuned: undefined }, x.e?.fields.attunement ? 'attuned' : 'equipped')
const slots = computed(() => Array.from({ length: Math.max(ATTUNE_SLOTS.value, attuned.value.length) }, (_, i) => attuned.value[i]))

// ---- dragging: an item from the inventory dropped anywhere on this card is put to use ----
const over = ref(false)
/** Whether the dragged line can be put to use: worn or wielded, or attuned (an item that needs it). From a slot it
 * can only move to another slot. */
const fits = () => {
  const l = draggedLine(props.pc)
  if (!l) return false
  if (dragged.from === 'equipped') return slotsOn(props.pc) && fitsOf(l, props.pc).length > 0
  return (dragged.from === 'inventory' || dragged.from === 'treasury') && (canEquip(l, props.pc) || canAttune(l, props.pc))
}
function onDragOver(ev: DragEvent) { if (fits()) { ev.preventDefault(); over.value = true } }
/** Left the card itself (not just moved onto one of its children). */
function onDragLeave(ev: DragEvent) { if (!(ev.currentTarget as Element).contains(ev.relatedTarget as Node | null)) over.value = false }
/** Why the last drop was refused (the item's requirements), shown for a few seconds. */
const refused = ref('')
let refusedTimer: ReturnType<typeof setTimeout> | undefined
/** Something that happened beside what was asked ("equipped but not attuned: all slots taken"), for a few seconds. */
const told = ref('')
let toldTimer: ReturnType<typeof setTimeout> | undefined
const tell = (m: string) => { if (!m) return; told.value = m; clearTimeout(toldTimer); toldTimer = setTimeout(() => (told.value = ''), 6000) }
function refuse(why: string) {
  refused.value = why
  clearTimeout(refusedTimer); refusedTimer = setTimeout(() => (refused.value = ''), 5000)
  endDrag()
}
/** Put the dragged line to use: into `slot` (or the first free one it fits), attuned too if it needs it. */
async function putToUse(slot?: GearSlot) {
  const i = draggedIndex(props.pc), from = dragged.from
  if (i < 0) return
  const l = draggedLine(props.pc)
  const why = l && from !== 'equipped' && ((canEquip(l, props.pc) && blockedFor(props.pc, l, 'equipped')) || (canAttune(l, props.pc) && blockedFor(props.pc, l, 'attuned')))
  // requirements not met: asked, not refused
  if (why && !(await ask({ title: 'Put it to use anyway?', text: `${why}.`, yes: 'Use it anyway' }))) return
  let msg = ''
  editSheet(props.pc, x => {
    // out of the treasury first: one of it
    const k = from === 'treasury' ? fromTreasury(x, i, 1) : i
    const line = x.inventory[k]
    if (!line) return
    // worn or wielded if it can be (attuned too if it needs it: magic armor, a staff); else only attuned (a ring)
    if (canEquip(line, props.pc)) msg = equipInto(x, k, slot)
    else if (canAttune(line, props.pc)) rawSetInUse(x, k, 'attuned', true)
  })
  tell(msg)
}
function onDrop(ev: DragEvent) {
  over.value = false
  if (!fits()) return
  ev.preventDefault()
  putToUse()
  endDrag()
}

/** Take an item off, or end its attunement: it stays in the inventory. */
const moveToSlot = (i: number, sl: GearSlot) => { let said = ''; editSheet(props.pc, y => { said = equipInto(y, i, sl) }); tell(said); shown.value = null }
async function storeIt(i: number) {
  const l = sheetOf(props.pc)?.inventory[i], n = l && await amountToMove(props.pc, l, 'treasury')
  if (!l || n == null || ro.value) return
  editSheet(props.pc, y => { const j = lineIndex(y.inventory, l); if (j >= 0) toTreasury(y, j, n) })
  shown.value = null
}
const equipToo = (i: number) => { let said = ''; editSheet(props.pc, y => { said = setInUse(y, i, 'equipped', true) }); tell(said) }
const off = (i: number, key: 'equipped' | 'attuned') => { if (!ro.value) editSheet(props.pc, x => { setInUse(x, i, key, false) }) }

// ---- the slot board (gear slots on) ----
const place = computed(() => gearPlacement(sheetOf(props.pc)))
const lineAt = (i: number | undefined) => (i == null ? undefined : lines.value.find(x => x.i === i))
/** The slots in board order, with what's in each; the off hand of a weapon held in both hands says so. The clothes
 * worn under the armor (gearSlots' clothes slot) are the Body box's second row, not a box of their own. */
const board = computed(() => GEAR_SLOTS.filter(g => g.id !== 'clothes').map(g => {
  const i = place.value.at[g.id]
  return { ...g, x: lineAt(i), both: g.id === 'off' && i != null && i === place.value.at.main, under: g.id === 'body' ? lineAt(place.value.at.clothes) : undefined }
}))
/** The slot a box takes what's dragged into: the Body box takes clothing into the clothes under the armor. */
const slotOfBox = (box: GearSlot): GearSlot | undefined => (dragFits.value?.includes(box) ? box : box === 'body' && dragFits.value?.includes('clothes') ? 'clothes' : undefined)
const otherGear = computed(() => place.value.other.map(lineAt).filter((x): x is NonNullable<typeof x> => !!x))
const overflowed = computed(() => place.value.overflow.map(lineAt).filter((x): x is NonNullable<typeof x> => !!x))
/** While an item of this character is dragged: the slots it fits (lit), the others dimmed. */
const dragFits = computed<GearSlot[] | null>(() => {
  const l = draggedLine(props.pc)
  return l && fits() ? fitsOf(l, props.pc) : null
})
const overSlot = ref<GearSlot | null>(null)
function onSlotOver(ev: DragEvent, box: GearSlot) {
  if (!slotOfBox(box)) return
  ev.preventDefault(); ev.stopPropagation()
  overSlot.value = box; over.value = false
}
function onSlotDrop(ev: DragEvent, box: GearSlot) {
  overSlot.value = null; over.value = false
  const slot = slotOfBox(box)
  if (!slot) return
  ev.preventDefault(); ev.stopPropagation()
  putToUse(slot)
  endDrag()
}
const twoHandsOf = (x: { l: InventoryLine; e?: Entry }) => isTwoHanded(x.e?.fields) ? 'two-handed' : x.l.twoHands ? 'in two hands' : ''
const canHoldTwo = (x: { i: number; e?: Entry }) => isVersatile(x.e?.fields) && !!sheetOf(props.pc) && canTwoHand(sheetOf(props.pc)!, x.i)
const holdTwo = (x: { i: number; l: InventoryLine }) => { if (ro.value) return; let said = ''; editSheet(props.pc, y => { said = setTwoHands(y, x.i, !x.l.twoHands) }); tell(said) }
/** Equipped, but it needs attunement it doesn't have: its magic doesn't work. Why, for its warning (empty: fine). */
function notAttuned(x: { l: InventoryLine; e?: Entry }): string {
  if (!x.e?.fields.attunement || x.l.attuned) return ''
  const full = attuned.value.length >= ATTUNE_SLOTS.value
  return `${nameOf(x)} needs attunement: until it's attuned, its magic doesn't work.${full ? ` All ${ATTUNE_SLOTS.value} attunement slots are taken.` : ro.value ? '' : ' Click to attune.'}`
}
/** Attune an equipped item from its warning, while a slot is free and its requirements are met. */
function attuneNow(x: { i: number; l: InventoryLine; e?: Entry }) {
  if (ro.value || attuned.value.length >= ATTUNE_SLOTS.value) return
  const why = blockedFor(props.pc, x.l, 'attuned')
  if (why) return refuse(why)
  editSheet(props.pc, y => { rawSetInUse(y, x.i, 'attuned', true) })
}
/** A two-handed weapon held with a shield: one of them can't be used. */
const handsFull = computed(() => {
  const twoHanded = wielded.value.find(x => isTwoHanded(itemFor(x.e, props.pc)?.fields))
  const shield = worn.value.find(x => isShield(itemFor(x.e, props.pc)?.fields))
  return twoHanded && shield ? `${twoHanded.e!.name} needs both hands: with ${shield.e!.name} on, only one of them can be used at a time.` : ''
})
/** The name the character gave their copy, else the item's. */
const nameOf = (x: { l: InventoryLine; e?: Entry }) => x.l.label || x.e!.name

/** The line whose pop-up is open, held as the line itself: equipping splits and merges lines, so its place in the
 * list changes; a line merged away closes the pop-up instead of showing (and editing) another one. */
const shownObj = shallowRef<InventoryLine | null>(null)
const invLines = () => sheetOf(props.pc)?.inventory ?? []
const shown = computed<number | null>({
  get: () => { const i = shownObj.value ? invLines().indexOf(shownObj.value) : -1; return i >= 0 ? i : null },
  set: i => { shownObj.value = i != null ? invLines()[i] ?? null : null },
})
/** The character's own name or note for the item shown (empty: none). */
function setOwn(key: 'label' | 'note', v: string) {
  const i = shown.value
  if (i == null || ro.value) return
  editSheet(props.pc, x => { if (v) x.inventory[i][key] = v; else delete x.inventory[i][key] })
}
const shownLine = computed<InventoryLine | undefined>(() => (shown.value != null ? sheetOf(props.pc)?.inventory[shown.value] : undefined))
</script>

<template>
  <div class="card equipped-card drop-zone" :class="{ 'drop-over': over }" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
    <h3>Equipped <button v-if="lines.length && !android" type="button" class="link-btn small push-right" title="Print these items as cards (PDF, poker size)" @click="printItems"><AppIcon ui="cards" /> Cards</button></h3>
    <template v-if="slotsOn(pc)">
      <div class="gear-board" :class="{ dragging: !!dragFits }">
        <div v-for="g in board" :key="g.id" class="gslot" :class="[`gslot-${g.id}`, { filled: !!g.x || !!g.under, covered: g.both, lit: !!dragFits && !!slotOfBox(g.id), dim: dragFits && !slotOfBox(g.id), over: overSlot === g.id }]"
             :draggable="!ro && !!g.x" @dragstart="g.x && startDrag($event, pc, g.x.i, 'equipped')" @dragend="endDrag(); overSlot = null"
             @dragover="onSlotOver($event, g.id)" @dragleave="overSlot = null" @drop="onSlotDrop($event, g.id)">
          <span class="gslot-name">{{ g.label }}</span>
          <!-- the off hand of a weapon held in both hands: the same item, greyed out, the slot taken -->
          <template v-if="g.both && g.x">
            <span class="gslot-item"><button class="link-btn cs-item" :title="`${nameOf(g.x)} is held in both hands`" @click="shown = g.x.i">{{ nameOf(g.x) }}</button></span>
            <span class="gslot-foot"><span class="muted small">held in both hands</span></span>
          </template>
          <template v-else-if="g.x">
            <span class="gslot-item">
              <button class="link-btn cs-item" @click="shown = g.x.i">{{ nameOf(g.x) }}</button>
              <span v-if="untrained(g.x)" class="cs-untrained" :title="untrainedText(g.x.e!.fields.kind === 'Weapon' ? 'weapon' : 'armor', pc)"><AppIcon ui="warning" /></span>
              <span v-if="unfit(g.x)" class="cs-untrained tip" tabindex="0" :data-tip="unfit(g.x)"><AppIcon ui="warning" /></span>
              <button v-if="notAttuned(g.x)" type="button" class="link-btn cs-untrained tip" :data-tip="notAttuned(g.x)" aria-label="Not attuned" @click="attuneNow(g.x)"><AppIcon ui="warning" /></button>
            </span>
            <span class="gslot-foot">
              <!-- a versatile weapon's grip: one hand or both (the off hand empties), the one held lit -->
              <SegButtons v-if="canHoldTwo(g.x)" class="grip" :model-value="!!g.x.l.twoHands" :options="GRIP" :disabled="ro" label="Grip" @update:model-value="v => v !== !!g.x!.l.twoHands && holdTwo(g.x!)" />
              <span v-else-if="twoHandsOf(g.x)" class="muted small">{{ twoHandsOf(g.x) }}</span>
              <button v-if="!ro" type="button" class="link-btn eq-off" :title="`Take off ${g.x.e!.name} (it stays in the inventory)`" :aria-label="`Take off ${g.x.e!.name}`" @click="off(g.x.i, 'equipped')"><Ico n="close" /></button>
            </span>
          </template>
          <span v-else-if="!g.under" class="muted small">empty</span>
          <!-- the Body box's second row: the clothes worn under the armor (traveler's clothes under leather armor) -->
          <span v-if="g.under" class="gslot-item gslot-under" :draggable="!ro" title="Worn under the armor" @dragstart.stop="startDrag($event, pc, g.under.i, 'equipped')" @dragend="endDrag(); overSlot = null">
            <button class="link-btn cs-item" @click="shown = g.under.i">{{ nameOf(g.under) }}</button>
            <span v-if="unfit(g.under)" class="cs-untrained tip" tabindex="0" :data-tip="unfit(g.under)"><AppIcon ui="warning" /></span>
            <button v-if="notAttuned(g.under)" type="button" class="link-btn cs-untrained tip" :data-tip="notAttuned(g.under)" aria-label="Not attuned" @click="attuneNow(g.under)"><AppIcon ui="warning" /></button>
            <button v-if="!ro" type="button" class="link-btn eq-off" :title="`Take off ${g.under.e!.name} (it stays in the inventory)`" :aria-label="`Take off ${g.under.e!.name}`" @click="off(g.under.i, 'equipped')"><Ico n="close" /></button>
          </span>
        </div>
      </div>
      <p v-if="overflowed.length" class="warn-note small">No free slot for {{ overflowed.map(nameOf).join(', ') }}: worn but not counted. Drag {{ overflowed.length > 1 ? 'them' : 'it' }} onto a slot (press and hold on a touchscreen), or open {{ overflowed.length > 1 ? 'one' : 'it' }} and move it to a slot, or take {{ overflowed.length > 1 ? 'them' : 'it' }} off.</p>
      <template v-if="otherGear.length || overflowed.length">
        <h4>Other gear</h4>
        <ul class="rel">
          <li v-for="x in [...otherGear, ...overflowed]" :key="lineKey(x.l)" :draggable="!ro" @dragstart="startDrag($event, pc, x.i, 'equipped')" @dragend="endDrag">
            <button class="link-btn cs-item" @click="shown = x.i">{{ nameOf(x) }}</button>
            <span v-if="unfit(x)" class="cs-untrained tip" tabindex="0" :data-tip="unfit(x)"><AppIcon ui="warning" /></span>
            <button v-if="notAttuned(x)" type="button" class="link-btn cs-untrained tip" :data-tip="notAttuned(x)" aria-label="Not attuned" @click="attuneNow(x)"><AppIcon ui="warning" /></button>
            <span class="role">{{ label(x) }}</span>
            <button v-if="!ro" class="link-btn eq-off" :title="`Take off ${x.e!.name} (it stays in the inventory)`" @click="off(x.i, 'equipped')">Take off</button>
          </li>
        </ul>
      </template>
    </template>
    <ul v-else-if="worn.length || wielded.length || other.length" class="rel">
      <li v-for="x in [...worn, ...wielded, ...other]" :key="lineKey(x.l)" :draggable="!ro" @dragstart="startDrag($event, pc, x.i, 'equipped')" @dragend="endDrag">
        <button class="link-btn cs-item" @click="shown = x.i">{{ nameOf(x) }}</button>
        <span v-if="untrained(x)" class="cs-untrained" :title="untrainedText(x.e!.fields.kind === 'Weapon' ? 'weapon' : 'armor', pc)"><AppIcon ui="warning" /></span>
        <span v-if="unfit(x)" class="cs-untrained tip" tabindex="0" :data-tip="unfit(x)"><AppIcon ui="warning" /></span>
            <button v-if="notAttuned(x)" type="button" class="link-btn cs-untrained tip" :data-tip="notAttuned(x)" aria-label="Not attuned" @click="attuneNow(x)"><AppIcon ui="warning" /></button>
        <span class="role">{{ label(x) }}</span>
        <button v-if="!ro" class="link-btn eq-off" :title="`Take off ${x.e!.name} (it stays in the inventory)`" @click="off(x.i, 'equipped')">Take off</button>
      </li>
    </ul>
    <p v-else-if="!slotsOn(pc) && ro" class="muted small">Nothing worn or wielded.</p>
    <p v-else-if="!slotsOn(pc)" class="muted small">Nothing worn or wielded. Drag weapons, armor and other gear onto this card from the inventory (press and hold on a touchscreen), or open an item there and wear it.</p>

    <p v-if="handsFull && !slotsOn(pc)" class="warn-note small">{{ handsFull }}</p>
    <p v-if="refused" class="error small">Can't: {{ refused }}.</p>
    <p v-if="told" class="warn-note small">{{ told }}</p>
    <h4 v-if="ATTUNE_SLOTS || attuned.length">Attunement <span v-flash.neutral="attuned.length" class="muted small">{{ attuned.length }} / {{ ATTUNE_SLOTS }}</span></h4>
    <!-- the empty slots only once something carried needs attunement (they're where it's dragged to) -->
    <ol v-if="attuned.length || (ATTUNE_SLOTS && lines.some(x => x.e?.fields.attunement))" class="attune-slots">
      <li v-for="(x, n) in slots" :key="n" :class="{ empty: !x, over: n >= ATTUNE_SLOTS }" :draggable="!ro && !!x" @dragstart="x && startDrag($event, pc, x.i, 'attuned')" @dragend="endDrag">
        <button v-if="x" class="link-btn cs-item" @click="shown = x.i">{{ nameOf(x) }}</button>
        <span v-else class="muted small">empty</span>
        <span v-if="x && unfit(x)" class="cs-untrained tip" tabindex="0" :data-tip="unfit(x)"><AppIcon ui="warning" /></span>
        <!-- an attuned weapon or armor still has to be wielded or worn to attack or protect -->
        <span v-if="x && canEquip(x.l, pc) && !x.l.equipped" class="muted small">not {{ ['Weapon', 'Spellcasting focus'].includes(String(x.e!.fields.kind)) ? 'held' : 'worn' }}</span>
        <button v-if="x && !ro && canEquip(x.l, pc) && !x.l.equipped" class="link-btn" :title="`Equip ${x.e!.name} too`" @click="equipToo(x.i)">Equip</button>
        <button v-if="x && !ro" class="link-btn eq-off" :title="`End the attunement to ${x.e!.name} (it stays in the inventory)`" @click="off(x.i, 'attuned')">Unattune</button>
      </li>
    </ol>

    <template v-if="active.length">
      <h4>Active gear</h4>
      <ul class="active-gear">
        <li v-for="g in active" :key="g.i"><b>{{ g.name }}</b> <span class="muted">{{ g.says }}</span>
          <span v-if="g.max" class="eq-charges tip" :data-tip="`Charges left${g.recharge ? '; regains ' + g.recharge : ''}`">
            <button class="link-btn" :disabled="ro || !g.left" title="Spend a charge" @click="charge(g.i, (g.left ?? 0) - 1)">−</button>
            <span v-flash="g.left"><AppIcon ui="charges" /> {{ g.left }} / {{ g.max }}</span>
            <button class="link-btn" :disabled="ro || g.left === g.max" title="Get a charge back" @click="charge(g.i, (g.left ?? 0) + 1)"><Ico n="plus" /></button>
          </span>
        </li>
      </ul>
    </template>

    <EntryPopup v-if="shownLine?.item" :id="shownLine.item" page @close="shown = null">
      <template #actions>
        <GearToggles :pc="pc" :i="shown!" />
        <button v-if="!ro" type="button" class="chip-toggle" title="Keep it elsewhere: not carried, weighed or worn" @click="storeIt(shown!)">Store in the treasury</button>
        <!-- another slot it fits: the choice a drag makes by where it lands -->
        <template v-if="!ro && slotsOn(pc) && fitsOf(shownLine, pc).length > 1">
          <button v-for="sl in fitsOf(shownLine, pc).filter(x => x !== shownLine!.slot || !shownLine!.equipped)" :key="sl" type="button" class="chip-toggle" @click="moveToSlot(shown!, sl)">{{ shownLine!.equipped ? 'Move to' : 'Wear in' }} {{ slotLabel(sl).toLowerCase() }}</button>
        </template>
      </template>
      <!-- the character's own copy: a name and a note of theirs -->
      <template #own><ItemOwnFields :line="shownLine" :ro="ro" @set="setOwn" /></template>
    </EntryPopup>
  </div>
</template>
