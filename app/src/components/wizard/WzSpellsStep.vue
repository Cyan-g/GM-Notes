<script setup lang="ts">
// The wizard's spells step: a tab per spell level (Cantrips, 1st, 2nd… with how many are taken), the level's spells as
// small tiles (name, school, what it rolls or the save, casting time if not an action, C and R), a name filter and
// Damage / Healing / Utility chips, and beside them the card of the spell looked at. A click looks at a spell; a
// second click (or the card's button) takes it. A cantrip is taken; a spell is prepared (a class without a book), or
// for a Wizard goes into the spellbook, prepared too while prepared spells are left. Preparing is optional: the
// Spellbook does it later as well.
// On a phone the tiles take as many columns as fit: tapping a tile ticks its checkbox (takes it), tapping its name opens
// its card as a page, with what taking it means (Take this cantrip, Into the spellbook, Prepare it) in a bar at the
// bottom.
import { computed, ref } from 'vue'
import { phone } from '../../app/shell'
import type { Entry, Id } from '../../model/types'
import { extraKnown, ownedSpells, spellChoices, spellCounts, wizard } from '../../character/wizard'
import { ORD } from '../../model/dnd'
import { rollsOf, saveText } from '../../spells/spells'
import { get } from '../../data/store'
import { useDraft } from '../../composables/useDraft'
import EntryLink from '../entry/EntryLink.vue'
import SpellCard from '../spells/SpellCard.vue'
import FilterBar from '../ui/FilterBar.vue'
import SegButtons from '../ui/SegButtons.vue'

const { d } = useDraft()
const sc = computed(() => spellChoices(d.value))
const counts = computed(() => spellCounts(d.value))
/** The name filter, kept by the wizard while it's open (going to another step and back keeps it). */
const spellFilter = defineModel<string>('filter', { default: '' })
const isCantrip = (id: Id) => sc.value.cantrips.some(e => e.id === id)
/** Why the last pick did nothing (everything of its kind taken), for the line above the list. */
const full = ref('')
function toggleSpell(key: 'cantrips' | 'spells' | 'book', id: Id, max?: number) {
  const l = d.value[key]
  if (l.includes(id)) { wizard.d[key] = l.filter(x => x !== id); full.value = ''; return }
  // all taken: say so (nothing happens otherwise)
  if (max != null && l.length >= max) { full.value = `${max} of ${max} ${key === 'cantrips' ? 'cantrips' : key === 'book' ? 'spellbook spells' : 'prepared spells'} taken: take one back to choose another.`; return }
  full.value = ''
  if (key === 'spells') wizard.d.book = d.value.book.filter(x => x !== id)
  if (key === 'book') wizard.d.spells = d.value.spells.filter(x => x !== id)
  wizard.d[key] = [...l, id]
}
/** The spells the character has already from elsewhere (species, background, feats, class features). */
const owned = computed(() => ownedSpells(d.value))
const hasIt = (id: Id) => owned.value.get(id)?.join(', ')
const picked = computed(() => [...d.value.cantrips, ...d.value.spells, ...d.value.book])
const isPicked = (id: Id) => picked.value.includes(id)

// ---- the level tabs ----
interface Tab { key: string; label: string; list: Entry[]; taken: number; open: boolean }
const tabs = computed<Tab[]>(() => {
  const out: Tab[] = []
  if (counts.value.cantrips !== 0 && sc.value.cantrips.length) {
    const left = counts.value.cantrips != null && d.value.cantrips.length < counts.value.cantrips
    out.push({ key: 'c', label: `Cantrips ${d.value.cantrips.length}${counts.value.cantrips != null ? ` / ${counts.value.cantrips}` : ''}`, list: sc.value.cantrips, taken: d.value.cantrips.length, open: left })
  }
  const bookLeft = bookCaster.value && Math.min(counts.value.book!, sc.value.spells.length) > d.value.spells.length + d.value.book.length
  for (const lv of [...new Set(sc.value.spells.map(e => Number(e.fields.level)))].sort((a, b) => a - b)) {
    const list = sc.value.spells.filter(e => Number(e.fields.level) === lv)
    const taken = list.filter(e => isPicked(e.id)).length
    // a check caster: a tab per tier, with how many of its spells known are taken
    const tierMax = counts.value.tiers?.[lv - 1]
    if (counts.value.tiers) { if (tierMax) out.push({ key: String(lv), label: `Tier ${lv} · ${taken} / ${tierMax}`, list, taken, open: taken < list.length && (taken < tierMax || anyLeft.value > 0) }); continue }
    out.push({ key: String(lv), label: `${ORD[lv]}${taken ? ` · ${taken}` : ''}`, list, taken, open: bookLeft })
  }
  return out
})
const tabKey = ref<string | null>(null)
/** The tab shown: the one clicked, else the first with something still to take, else the first. */
const tab = computed(() => tabs.value.find(x => x.key === tabKey.value) ?? tabs.value.find(x => x.open) ?? tabs.value[0])

// ---- what each spell does, in short, and the Damage / Healing / Utility chips ----
type Sort = 'damage' | 'healing' | 'utility'
function sortOf(e: Entry): Sort {
  const rolls = rollsOf(e)
  if (rolls.some(r => r.kind === 'damage')) return 'damage'
  if (rolls.length || e.fields.spellType === 'Healing') return 'healing'
  if (/\b\d+d\d+\b[^.]{0,40}\bdamage\b/i.test(String(e.fields.summary ?? ''))) return 'damage'
  return 'utility'
}
const sortFilter = ref<Sort | ''>('')
const SORTS = [{ value: '' as const, label: 'All' }, { value: 'damage' as const, label: 'Damage' }, { value: 'healing' as const, label: 'Healing' }, { value: 'utility' as const, label: 'Utility' }]
/** The tile's facts: school, its dice or save, casting time when not an action, C and R. */
function facts(e: Entry): string[] {
  const out: string[] = []
  const school = String(e.fields.school ?? '')
  if (school) out.push(school)
  const dmg = rollsOf(e).find(r => r.kind === 'damage'), heal = rollsOf(e).find(r => r.kind !== 'damage')
  const save = saveText(e)
  if (save) out.push(save)
  else if (e.fields.spellType === 'Attack') out.push('attack')
  if (dmg) out.push(dmg.dice)
  else if (heal) out.push(`heal ${heal.dice}`)
  const cast = String(e.fields.castingTime ?? '').toLowerCase()
  if (/reaction/.test(cast)) out.push('reaction')
  else if (/bonus/.test(cast)) out.push('bonus')
  else if (/minute|hour/.test(cast)) out.push(cast.split(',')[0])
  if (e.fields.concentration) out.push('concentration')
  if (e.fields.ritual) out.push('ritual')
  return out
}
const tiles = computed(() => {
  const q = spellFilter.value.trim().toLowerCase()
  return (tab.value?.list ?? []).filter(e => (!q || e.name.toLowerCase().includes(q)) && (!sortFilter.value || sortOf(e) === sortFilter.value))
    .slice().sort((a, b) => a.name.localeCompare(b.name))
})

// ---- looking and taking: a click looks, a second click takes (or the card's button) ----
const looked = ref<Id | null>(null)
const lookedEntry = computed(() => (looked.value ? get(looked.value) : undefined))
function clickTile(id: Id) {
  if (looked.value === id) pick(id); else looked.value = id
}
/** On a phone: the spell's name opens its card as a page. */
function openPage(id: Id) { looked.value = id; pageOpen.value = true; window.scrollTo(0, 0) }
/** On a phone: the tile's checkbox, ticked or not as the pick turned out (a full level refuses it). */
function check(id: Id, ev: Event) { pick(id); (ev.target as HTMLInputElement).checked = isPicked(id) }
/** On a phone: the spell looked at is open as a page. */
const pageOpen = ref(false)
function closePage() { pageOpen.value = false; window.scrollTo(0, 0) }
function keyTile(ev: KeyboardEvent, id: Id) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); looked.value = id; pick(id) } }
/** A spellbook class (Wizard): its spells go into the book. */
const bookCaster = computed(() => counts.value.book != null)
const inBook = (id: Id) => d.value.spells.includes(id) || d.value.book.includes(id)
/** A Wizard's click: into the book (prepared while there's room), or out of it. */
function toBook(id: Id) {
  if (inBook(id)) { wizard.d.spells = d.value.spells.filter(x => x !== id); wizard.d.book = d.value.book.filter(x => x !== id); full.value = ''; return }
  const max = counts.value.book!
  if (d.value.spells.length + d.value.book.length >= max) { full.value = `${max} of ${max} spellbook spells taken: take one out to choose another.`; return }
  full.value = ''
  if (counts.value.prepared == null || d.value.spells.length < counts.value.prepared) wizard.d.spells = [...d.value.spells, id]
  else wizard.d.book = [...d.value.book, id]
}
/** In the book: prepared, or only in the book. */
function togglePrepared(id: Id) {
  if (d.value.spells.includes(id)) { wizard.d.spells = d.value.spells.filter(x => x !== id); wizard.d.book = [...d.value.book, id]; full.value = ''; return }
  if (counts.value.prepared != null && d.value.spells.length >= counts.value.prepared) { full.value = `${counts.value.prepared} of ${counts.value.prepared} prepared spells taken: unprepare one first.`; return }
  full.value = ''
  wizard.d.book = d.value.book.filter(x => x !== id); wizard.d.spells = [...d.value.spells, id]
}
/** A check caster's extra spells of any tier it knows (a talent's) not taken yet. */
const anyLeft = computed(() => { const x = extraKnown(d.value); return x.n - x.used })
/** A check caster's spell: known, up to its tier's count, then the extra ones of any tier. */
function toggleKnown(id: Id) {
  const t = Number(get(id)?.fields.level) || 0, max = counts.value.tiers?.[t - 1] ?? 0
  const l = d.value.spells
  if (l.includes(id)) { wizard.d.spells = l.filter(x => x !== id); full.value = ''; return }
  if (!max || (l.filter(x => Number(get(x)?.fields.level) === t).length >= max && anyLeft.value <= 0)) { full.value = `${max} of ${max} tier ${t} spells taken: take one back to choose another.`; return }
  full.value = ''
  wizard.d.spells = [...l, id]
}
function pick(id: Id) {
  if (counts.value.tiers) toggleKnown(id)
  else if (isCantrip(id)) toggleSpell('cantrips', id, counts.value.cantrips)
  else if (bookCaster.value) toBook(id)
  else toggleSpell('spells', id, counts.value.prepared)
}
</script>

<template>
  <div class="wz-spells" :class="{ 'wz-sp-page': phone && pageOpen }">
    <div v-if="!phone || !pageOpen" class="wz-sp-main">
      <p class="small wz-ch-top">
        <template v-if="counts.tiers">Spells known: {{ counts.tiers.map((n, i) => n ? `tier ${i + 1}: ${d.spells.filter(id => Number(get(id)?.fields.level) === i + 1).length} / ${n}` : '').filter(Boolean).join(' · ') }}<template v-if="counts.anyTier"> · {{ counts.anyTier }} more of any tier ({{ Math.max(0, anyLeft) }} left)</template> <span class="muted">(cast with a spellcasting check: d20 + the casting ability against 10 + the tier)</span></template>
        <template v-else-if="counts.cantrips != null">{{ d.cantrips.length }} / {{ counts.cantrips }} cantrips · {{ d.spells.length }} / {{ counts.prepared }} prepared <span class="muted">(optional: the Spellbook prepares them later too)</span></template>
        <template v-else>{{ d.cantrips.length }} cantrips · {{ d.spells.length }} spells</template>
        <template v-if="sc.maxLevel && !counts.tiers"> · up to {{ ORD[sc.maxLevel] }} level</template>
        <template v-if="counts.book != null"> · spellbook {{ d.spells.length + d.book.length }} / {{ counts.book }}</template>
      </p>
      <p v-if="full" class="small wz-need-line" role="status">{{ full }}</p>
      <!-- a tab per level -->
      <SegButtons v-if="tabs.length" class="wz-sp-tabs" tabs :model-value="tab?.key" :options="tabs.map(x => ({ value: x.key, label: x.label, class: { 'wz-todo': x.open } }))" label="Spell levels" @update:model-value="k => (tabKey = k ?? null)" />
      <!-- the name filter and what kind of spell -->
      <FilterBar v-model="spellFilter" class="wz-sp-filters" input-class="wz-filter" label="Filter the spells by name" :shown="tiles.length">
        <SegButtons v-model="sortFilter" :options="SORTS" toggle empty="" label="Kind of spell" />
        <template #count> · {{ phone ? 'tap a name to read it' : 'click to read, click again to take' }}</template>
      </FilterBar>
      <!-- the level's spells as tiles -->
      <!-- a phone's tiles are checkboxes, no listbox's options -->
      <div class="wz-sp-grid" :class="{ 'wz-todo': tab?.open }" :role="phone ? 'group' : 'listbox'" :aria-label="`${tab?.label ?? ''} spells`" :aria-multiselectable="phone ? undefined : true">
        <template v-for="e in tiles" :key="e.id">
        <!-- a phone: the tile is its checkbox's label (for=: else it would be the name's); the name is a button of its
             own (a label leaves those alone) -->
        <label v-if="phone" :for="`wz-sp-${e.id}`" class="wz-sp-tile wz-sp-row" :class="{ on: isPicked(e.id), had: !!hasIt(e.id) }" :title="hasIt(e.id) ? `Already has it: ${hasIt(e.id)}` : ''">
          <button type="button" class="wz-sp-name" @click="openPage(e.id)">{{ e.name }}</button>
          <span class="wz-sp-facts">{{ facts(e).join(' · ') }}<template v-if="bookCaster && d.spells.includes(e.id)"> · prepared</template><template v-else-if="d.book.includes(e.id)"> · in the book</template></span>
          <input :id="`wz-sp-${e.id}`" type="checkbox" class="wz-sp-check" :checked="isPicked(e.id)" :aria-label="`Take ${e.name}`" @change="check(e.id, $event)" />
        </label>
        <button v-else type="button" class="wz-sp-tile" role="option" :aria-selected="isPicked(e.id)"
                :class="{ on: isPicked(e.id), looked: looked === e.id, had: !!hasIt(e.id) }" :title="hasIt(e.id) ? `Already has it: ${hasIt(e.id)}` : ''"
                @click="clickTile(e.id)" @keydown="keyTile($event, e.id)">
          <span class="wz-sp-name"><span class="wz-sp-tick"><Ico v-if="isPicked(e.id)" n="done" /></span>{{ e.name }}</span>
          <span class="wz-sp-facts">{{ facts(e).join(' · ') }}<template v-if="bookCaster && d.spells.includes(e.id)"> · prepared</template><template v-else-if="d.book.includes(e.id)"> · in the book</template></span>
        </button>
        </template>
        <p v-if="!tiles.length" class="muted small">{{ sc.cantrips.length || sc.spells.length ? 'No spell matches.' : 'The world has no spells for this class (a spell\'s Classes field lists who can cast it).' }}</p>
      </div>
    </div>

    <!-- the spell looked at -->
    <div v-if="!phone || pageOpen" class="wz-ch-detail">
      <button v-if="phone" type="button" class="wz-ch-back" @click="closePage">‹ {{ tab?.label ?? 'Spells' }}</button>
      <p v-if="phone && full" class="small wz-need-line" role="status">{{ full }}</p>
      <template v-if="lookedEntry">
        <div class="wz-spell-pick">
          <template v-if="counts.tiers">
            <button type="button" class="chip-btn" :class="{ on: d.spells.includes(lookedEntry.id), primary: !d.spells.includes(lookedEntry.id) }" @click="toggleKnown(lookedEntry.id)"><Ico v-if="d.spells.includes(lookedEntry.id)" n="done" />{{ d.spells.includes(lookedEntry.id) ? 'Known' : 'Know this spell' }}</button>
          </template>
          <template v-else-if="isCantrip(lookedEntry.id)">
            <button type="button" class="chip-btn" :class="{ on: isPicked(lookedEntry.id), primary: !isPicked(lookedEntry.id) }" @click="toggleSpell('cantrips', lookedEntry.id, counts.cantrips)"><Ico v-if="isPicked(lookedEntry.id)" n="done" />{{ isPicked(lookedEntry.id) ? 'Cantrip taken' : 'Take this cantrip' }}</button>
          </template>
          <template v-else-if="bookCaster">
            <button type="button" class="chip-btn" :class="{ on: inBook(lookedEntry.id), primary: !inBook(lookedEntry.id) }" :title="inBook(lookedEntry.id) ? 'In the spellbook. Click to take it out' : 'Put it in the spellbook'" @click="toBook(lookedEntry.id)"><Ico v-if="inBook(lookedEntry.id)" n="done" />{{ inBook(lookedEntry.id) ? 'In the spellbook' : 'Into the spellbook' }}</button>
            <button v-if="inBook(lookedEntry.id)" type="button" class="chip-btn" :class="{ on: d.spells.includes(lookedEntry.id) }" :title="d.spells.includes(lookedEntry.id) ? 'Prepared. Click to keep it in the book only' : 'Prepare it as well'" @click="togglePrepared(lookedEntry.id)"><Ico v-if="d.spells.includes(lookedEntry.id)" n="done" />{{ d.spells.includes(lookedEntry.id) ? 'Prepared' : 'Prepare it' }}</button>
          </template>
          <button v-else type="button" class="chip-btn" :class="{ on: d.spells.includes(lookedEntry.id), primary: !d.spells.includes(lookedEntry.id) }" @click="toggleSpell('spells', lookedEntry.id, counts.prepared)"><Ico v-if="d.spells.includes(lookedEntry.id)" n="done" />{{ d.spells.includes(lookedEntry.id) ? 'Prepared' : 'Prepare it' }}</button>
          <span v-if="hasIt(lookedEntry.id)" class="small muted">Already has it: {{ hasIt(lookedEntry.id) }}</span>
        </div>
        <h3 class="wz-page-head">{{ lookedEntry.name }}</h3>
        <SpellCard :e="lookedEntry" />
      </template>
      <div v-else class="wz-ch-intro">
        <p>Click a spell to read it here; click it again, or the button above its card, to take it.</p>
        <p class="muted small">The tabs hold each level; the chips show only spells that deal damage, heal, or do neither.</p>
      </div>
      <p v-if="owned.size" class="small muted">Already has: <template v-for="([id, from], i) in [...owned]" :key="id"><template v-if="i">, </template><EntryLink :id="id" /> ({{ from.join(', ') }})</template></p>
    </div>
  </div>
</template>
