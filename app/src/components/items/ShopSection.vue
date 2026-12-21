<script setup lang="ts">
// A place's or an NPC's shop on its page: what it sells (ShopTable, changed right in the table), its prices, the item
// kinds it buys from the party and its budget for that (a till: what it sells fills it), a place's keeper, "Sell to …" the current character (items/shop.ts: bookkeeping for a
// sale the players agreed to), and "On the board" while the GM hosts a live session (board/board.ts). The GM changes
// it here with Edit (a new, empty shop starts so). Without a shop, the GM gets "Add a shop" here; "Remove shop" takes
// the shop off again, stock and all. "Add a shop" is in the page's Edit menu (EntryHeader's page actions).
// `form`: on the edit page (EditView), always being changed, without the board, the sale or the Edit menu's entry.
import { computed, onUnmounted, ref, watch, watchEffect } from 'vue'
import type { Entry } from '../../model/types'
import { TYPES } from '../../model/schema'
import { get, playerMode, state } from '../../data/store'
import { ui } from '../../app/ui'
import { useReadOnly } from '../../composables/useReadOnly'
import { ask } from '../../app/ask'
import { noteUndo } from '../../app/undoNote'
import { formatMoney } from '../../rules/rules'
import { currentPc } from '../../character/sheet'
import { sheetOf } from '../../character/sheetData'
import { setField } from '../../data/edit'
import { addShop, addStockLine, budgetOf, buyFromShop, cantBuy, removeShop, removeStockLine, setStockLine, stockRows } from '../../items/shop'
import { DEFAULT_BUDGET, hasShop, shopBuys, validMarkup } from '../../items/shopPrices'
import MoneyInput from '../edit/MoneyInput.vue'
import { live } from '../../sync/live'
import { clearBoard, onBoard, showOnBoard } from '../../board/board'
import AppIcon from '../ui/AppIcon.vue'
import ToggleChip from '../ui/ToggleChip.vue'
import EntryLink from '../entry/EntryLink.vue'
import FieldInput from '../edit/FieldInput.vue'
import ShopTable from './ShopTable.vue'

const props = defineProps<{ e: Entry; form?: boolean }>()
const ro = useReadOnly()
/** The GM changes the shop right here (not in a player's world, nor on what's read-only). */
const canEdit = computed(() => !ro.value && !playerMode.value)
const shop = computed(() => hasShop(props.e))
/** Changing it now: after Edit, and on a shop with nothing in stock yet. */
const editing = ref(false)
watch(() => props.e.id, () => { editing.value = false })
const edit = computed(() => canEdit.value && (props.form || editing.value || !rows.value.length))
const def = (k: string) => TYPES[props.e.type].fields.find(f => f.key === k)
const keeperDef = computed(() => def('shopkeeper'))
/** Its stock; in a player's world without the GM-only items, which that world doesn't have. */
const rows = computed(() => stockRows(props.e).filter(r => !playerMode.value || get(r.item)))
const markup = computed(() => props.e.fields.markup as number | undefined)
const buys = computed(() => shopBuys(props.e))
const budget = computed(() => budgetOf(props.e))

// "Sell to …": the character open now, while the world can change
const buyer = computed(() => (props.form || state.readOnly || playerMode.value ? undefined : currentPc.value))
const purse = computed(() => (buyer.value ? sheetOf(buyer.value)?.money ?? 0 : 0))
const why = (i: number) => (buyer.value ? cantBuy(buyer.value, props.e, i) : 'No character')
function sell(i: number) {
  if (!buyer.value) return
  const t = buyFromShop(buyer.value, props.e, i)
  noteUndo(t.ok ? t.note : t.why, t.ok ? t.undo : undefined)
}

async function remove() {
  const n = rows.value.length, f = props.e.fields
  const lose = [n ? `its stock (${n} item${n === 1 ? '' : 's'})` : '', f.markup != null ? 'its markup' : '', buys.value.length ? 'what it buys' : '',
    f.budget != null ? 'its budget' : '', f.shopkeeper ? 'its keeper' : ''].filter(Boolean)
  if (lose.length && !(await ask({ title: `Remove ${props.e.name}'s shop?`, text: `${lose.join(', ').replace(/^./, c => c.toUpperCase())} go. The items themselves stay.`, yes: 'Remove the shop', danger: true }))) return
  if (onBoard(props.e)) clearBoard()
  removeShop(props.e)
}

// "Add a shop", in the Edit menu of a place or an NPC without one
const me = Symbol('shop')
watchEffect(() => {
  const add = canEdit.value && !shop.value && !props.form
  if (add) {
    ui.pageActionsBy = me
    ui.pageActions = [{ label: 'Add a shop', icon: 'scales', title: 'Sell items here: a stock with prices, what it buys from the party, and the board in live sessions', run: () => { addShop(props.e); editing.value = true } }]
  } else if (ui.pageActionsBy === me) { ui.pageActions = []; ui.pageActionsBy = null }
})
onUnmounted(() => { if (ui.pageActionsBy === me) { ui.pageActions = []; ui.pageActionsBy = null } })
</script>

<template>
  <section v-if="shop" class="shop-section">
    <h2>Shop
      <span v-if="!edit && e.fields.shopkeeper" class="muted small card-hint">kept by <EntryLink :id="String(e.fields.shopkeeper)" icon /></span>
    </h2>
    <p class="shop-bar small">
      <span v-if="!edit" class="muted">
        Prices: {{ markup == null || markup === 1 ? 'the list price' : `×${markup} the list price` }}.
        <template v-if="buys.length && validMarkup(e)">Buys {{ buys.join(', ') }} at {{ validMarkup(e) === 1 ? 'the list price' : `the list price ÷ ${validMarkup(e)}` }}<template v-if="!playerMode">, {{ formatMoney(budget) }} left to spend</template>.</template>
      </span>
      <ToggleChip v-if="canEdit && !form && (live.host.hosting || onBoard(e))" :on="onBoard(e)"
                  :title="onBoard(e) ? 'Take it off the board' : 'Show this shop to the players on their Home page: they buy and sell there themselves (GM-only items stay hidden)'"
                  @toggle="onBoard(e) ? clearBoard() : showOnBoard(e)">On the board</ToggleChip>
      <span v-if="canEdit && !form && onBoard(e) && !live.host.hosting" class="muted">players see it once you host</span>
      <span v-if="canEdit" class="shop-actions">
        <button v-if="edit" type="button" class="link-btn small" title="Take the shop off, its stock and prices with it" @click="remove">Remove shop</button>
        <button v-if="rows.length && !form" type="button" class="chip-btn" :class="{ on: edit }" :title="edit ? 'Done changing the shop' : 'Change the stock, the prices and what it buys'" @click="editing = !editing"><Ico n="edit" /> {{ edit ? 'Done' : 'Edit' }}</button>
      </span>
    </p>
    <div v-if="edit" class="shop-settings">
      <div v-if="keeperDef" class="sf-field"><span class="sf-label">Keeper</span><FieldInput :def="keeperDef" :entry="e" /></div>
      <div class="sf-field"><span class="sf-label" title="Its prices: the item's value × this (1: the list price)">Price markup</span><FieldInput :def="def('markup')!" :entry="e" /></div>
      <div class="sf-field"><span class="sf-label" title="The item kinds it buys from the party, at their value ÷ the markup">Buys</span><FieldInput :def="def('buys')!" :entry="e" /></div>
      <div class="sf-field"><span class="sf-label" :title="`The money it has for buying from the party: what it pays comes out, what it sells goes in. Empty: ${DEFAULT_BUDGET} of the main coin`">Budget</span><MoneyInput :model-value="budget" @update:model-value="v => setField(e, 'budget', v)" /></div>
    </div>

    <p v-if="buys.length && !validMarkup(e)" class="warn-note small"><AppIcon ui="warning" /> It buys nothing until its price markup is 1 or more, so it never pays more than it charges.</p>
    <ShopTable :rows="rows" :edit="edit" @set="(i, p) => setStockLine(e, i, p)" @remove="i => removeStockLine(e, i)" @add="id => addStockLine(e, id)">
      <template v-if="buyer" #actionHead><span class="muted small">{{ buyer.name }}: {{ formatMoney(purse) }}</span></template>
      <template v-if="buyer" #action="{ row: r, i }">
        <button type="button" class="chip-btn" :disabled="!!why(i)" :title="why(i) ?? `Add it to ${buyer.name}'s inventory and take ${formatMoney(r.price)} from their purse`" @click="sell(i)">Sell to {{ buyer.name.split(' ')[0] }}</button>
      </template>
    </ShopTable>
  </section>
</template>
