<script setup lang="ts">
// The wizard's equipment step: the class's starting kit options, the background's items or gold, and what goes into
// the inventory. With rolled gold (Shadowdark): the 2d6 roll typed in (× 5 gp), the Crawling Kit in one click, and the
// gear slots it all takes. What the world has no item for comes from the SRD's gear (or is made as a plain item) when the
// character is made, and the step says so. A pack shows what it's unpacked into (its Backpack and what's in it).
import { formatMoney } from '../../rules/rules'
import Dropdown from '../ui/Dropdown.vue'
import { computed, onMounted } from 'vue'
import { backgroundGold, backgroundKit, classKitsOf, crawlingKit, draftSheet, kitLineSource, packOf, rolledGold, wizard } from '../../character/wizard'
import { loadSrdGear, srdGearReady } from '../../items/kitItems'
import type { KitLine } from '../../character/classRules'
import { loadOf } from '../../character/effects'
import { itemNamed } from '../../entries/lookup'
import { get } from '../../data/store'
import { inputNumberOr, inputValue as val } from '../../app/dom'
import { useDraft } from '../../composables/useDraft'
import EntryLink from '../entry/EntryLink.vue'
import OptionCards from '../ui/OptionCards.vue'

const { d, taken } = useDraft()
const kits = computed(() => classKitsOf(d.value.cls))
onMounted(loadSrdGear)
/** Everything taken, a pack's contents with it: in a row to show (a pack's after it, in brackets), and as lines. */
const shown = computed(() => taken.value.items.flatMap((l, i) => {
  const pack = packOf(l)
  const sep = i ? ', ' : ''
  return [{ text: sep }, { l }, ...(pack.length ? [{ text: ' (unpacked: ' }, ...pack.flatMap((x, k) => [{ text: k ? ', ' : '' }, { l: x }]), { text: ')' }] : [])] as { text?: string; l?: KitLine }[]
}))
const allLines = computed(() => shown.value.flatMap(x => (x.l ? [x.l] : [])))
/** The kit lines by where their item comes from. */
const linesFrom = (from: ReturnType<typeof kitLineSource>) => allLines.value.filter(l => kitLineSource(l) === from).map(l => `${l.amount ? l.amount + ' × ' : ''}${l.name}`)
const fromSrd = computed(() => linesFrom('srd'))
const asNew = computed(() => linesFrom('new'))
const unchosen = computed(() => linesFrom('none'))
const MARK: Record<string, string> = { srd: 'SRD', new: 'new', none: 'to pick' }
const SOURCE: Record<string, string> = { srd: 'Added to this world from the SRD when the character is made', new: 'Made as a new item with just its name', none: 'Nothing picked for it yet: left out' }
const bgKit = computed(() => backgroundKit(d.value))
const bgGold = computed(() => backgroundGold(d.value))
/** The background kit's lines the player picks an item for (Wayfarer: a gaming set of their choice). */
const picks = computed(() => (get(d.value.background)?.fields.equipment?.items ?? []).map((l, i) => ({ l, i })).filter(x => x.l.among?.length))
const pickName = (id: string) => get(id)?.name ?? id
function setPick(i: number, id: string) { wizard.d.kitPicks = { ...(wizard.d.kitPicks ?? {}), [i]: id } }
// ---- rolled gold ----
const gold = computed(() => rolledGold(d.value))
const kit = computed(() => crawlingKit())
const kitItems = computed(() => (kit.value ? packOf({ name: kit.value.name, item: kit.value.id }) : []).map(l => `${l.amount ? l.amount + ' × ' : ''}${l.name}`).join(', '))
const setGold = (ev: Event) => { wizard.d.goldRoll = inputNumberOr(ev, undefined, { whole: true }) }
/** The gear slots the starting gear takes, against the character's (Shadowdark: STR, at least 10). */
const slots = computed(() => (gold.value ? loadOf(undefined, draftSheet(d.value, true)) : undefined))
</script>

<template>
  <p v-if="!srdGearReady()" class="small muted" role="status"><span class="spinner" aria-hidden="true" />Loading the SRD gear…</p>
  <template v-if="gold">
    <h3>Starting gold</h3>
    <p class="small">Roll 2d6 and multiply by 5: the gold pieces to buy gear with (from the gear list, on the sheet).</p>
    <label class="wz-gold small" :class="{ 'wz-todo': d.goldRoll == null }">2d6 rolled: <input type="number" min="2" max="12" :value="d.goldRoll ?? ''" placeholder="2–12" @change="setGold" /> × 5 = <b>{{ (d.goldRoll ?? 0) * 5 }} gp</b></label>
    <p v-if="d.goldRoll != null && (d.goldRoll < 2 || d.goldRoll > 12)" class="small warn-text">2d6 makes 2 to 12.</p>
    <label v-if="kit" class="wz-kit"><input type="checkbox" :checked="!!d.crawlingKit" @change="wizard.d.crawlingKit = ($event.target as HTMLInputElement).checked || undefined" />
      <span><b><EntryLink :id="kit.id" /></b> for {{ formatMoney(Number(kit.fields.value) || 0) }} of the gold: {{ kitItems || 'nothing in its Contents yet' }}</span></label>
    <p v-if="slots" class="small">Gear slots: <b :class="{ 'warn-text': slots.state === 'over' }">{{ slots.carried }} of {{ slots.capacity }}</b> <span class="muted">(STR, at least 10; coins past the first 100 take a slot per 100)</span></p>
  </template>
  <template v-else-if="kits.length">
    <h3>From the class</h3>
    <OptionCards :options="kits.map((k, i) => ({ value: i, title: String.fromCharCode(65 + i), text: `${k.items.map(l => `${l.amount ? l.amount + ' × ' : ''}${l.name}`).join(', ')}${k.items.length && k.money ? ' and ' : ''}${k.money ? formatMoney(k.money) : ''}` }))"
                 :model-value="d.classKit" :cols="1" label="The class's starting equipment" @update:model-value="v => wizard.d.classKit = v" />
  </template>
  <p v-else-if="d.cls" class="muted small">This class has no starting equipment here; add it on the sheet.</p>
  <template v-if="!gold && (bgKit || bgGold)">
    <h3>From the background</h3>
    <OptionCards :options="[
      ...(bgKit ? [{ value: 'items' as const, title: 'A', text: `${bgKit.items.map(l => `${l.amount ? l.amount + ' × ' : ''}${l.name}`).join(', ')}${bgKit.money ? ` and ${formatMoney(bgKit.money)}` : ''}` }] : []),
      ...(bgGold ? [{ value: 'money' as const, title: 'B', text: formatMoney(bgGold) }] : []),
    ]" :model-value="d.bgKit" :cols="1" label="The background's starting equipment" @update:model-value="v => wizard.d.bgKit = v" />
    <p v-for="p in d.bgKit === 'items' ? picks : []" :key="p.i" class="small wz-kit-pick">
      <label>{{ p.l.name || 'Pick one' }}:
        <Dropdown :value="d.kitPicks?.[p.i] ?? ''" @change="setPick(p.i, val($event))">
          <option value="" disabled>Pick one…</option>
          <option v-for="id in p.l.among" :key="id" :value="id">{{ pickName(id) }}</option>
        </Dropdown></label>
    </p>
  </template>
  <!-- everything the character gets, in one list; what the world doesn't have yet is marked -->
  <h3>Goes into the inventory</h3>
  <p class="small"><template v-for="({ l, text }, i) in shown" :key="i"><template v-if="!l">{{ text }}</template><template v-else>{{ l.amount ? l.amount + ' × ' : '' }}<EntryLink v-if="kitLineSource(l) === 'world'" :id="(l.item ?? itemNamed(l.name)!.id)" /><template v-else>{{ l.name }}<sup class="wz-new" :title="SOURCE[kitLineSource(l)]">{{ MARK[kitLineSource(l)] }}</sup></template></template></template>
    <template v-if="taken.money">{{ taken.items.length ? '; ' : '' }}{{ formatMoney(taken.money) }}</template></p>
  <p v-if="fromSrd.length || asNew.length" class="small muted"><template v-if="fromSrd.length"><sup class="wz-new">SRD</sup> added to this world from the SRD when the character is made. </template><template v-if="asNew.length"><sup class="wz-new">new</sup> not in this world or the SRD: made with just its name (fill it in on its page).</template></p>
  <p v-if="unchosen.length" class="small warn-text">Left out, as nothing was picked for it: {{ unchosen.join(', ') }}. Pick it on the Background step, or add it on the sheet.</p>
</template>
