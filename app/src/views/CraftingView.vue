<script setup lang="ts">
// The crafter's workbench: known recipes (can I make it right now, and how many do I have?), the ingredient
// pouch, and the tools when there's no current character. Crafting takes the ingredients out of the pouch and
// puts the item in the inventory.
// With a current character it's theirs: recipes and tools on their sheet, ingredients and crafted things in their inventory.
import { ask } from '../app/ask'
import { formatMoney } from '../rules/rules'
import AppIcon from '../components/ui/AppIcon.vue'
import { computed } from 'vue'
import type { Entry, Id } from '../model/types'
import { byType, get } from '../data/store'
import { currentPc } from '../character/sheet'
import { activeBench } from '../items/crafting'
import { useReadOnly } from '../composables/useReadOnly'
import type { Entry as PcEntry } from '../model/types'
import { craftingRule, craftingTime, recipeCost } from '../items/crafting'
import EntryLink from '../components/entry/EntryLink.vue'
import { noteUndo } from '../app/undoNote'
import EntryPicker from '../components/edit/EntryPicker.vue'

/** On a character's page (their tab) it's theirs; on its own page, the current character's or the world's. */
const props = defineProps<{ pc?: PcEntry }>()
const owner = computed(() => props.pc ?? currentPc.value)
const c = computed(() => activeBench(props.pc))
/** Nothing changes here on a character that's read-only here, nor in a read-only world. */
const ro = useReadOnly()

// ---- proficiencies: the Tool items ----
// With a current character these are the tool proficiencies on their sheet, changed only there; the recipes show
// which ones are missing. Without one, the world's Workbench picks them here.
const TOOLS = computed(() => (byType.value.get('item') ?? []).filter(e => e.fields.kind === 'Tool').sort((a, b) => a.name.localeCompare(b.name)))
function toggleTool(t: string) {
  c.value.setTools(c.value.tools.includes(t) ? c.value.tools.filter(x => x !== t) : [...c.value.tools, t])
}

// ---- pouch ----
const have = (id: Id) => c.value.list('pouch').find(p => p.item === id)?.qty ?? 0
const addTo = (list: 'pouch' | 'made', id: Id, n = 1) => c.value.add(list, id, n)
const setQty = (list: 'pouch' | 'made', id: Id, v: string) => c.value.set(list, id, Math.max(0, Math.floor(Number(v) || 0)))
const rows = (list: 'pouch' | 'made') => c.value.list(list)
  .map(p => ({ ...p, e: get(p.item) }))
  .filter((r): r is { item: Id; qty: number; e: Entry } => !!r.e)
  .sort((a, b) => a.e.name.localeCompare(b.e.name))
const pouchRows = computed(() => rows('pouch'))
/** How many of a recipe's item are in the inventory; typing a number there changes it. */
const owned = (id: Id) => c.value.list('made').find(p => p.item === id)?.qty ?? 0
function setOwned(id: Id, v: string) {
  const n = Math.max(0, Math.floor(Number(v) || 0))
  if (n !== owned(id)) addTo('made', id, n - owned(id))
}
const pouchValue = computed(() => pouchRows.value.reduce((n, r) => n + r.qty * (Number(r.e.fields.value) || 0), 0))

// ---- recipes ----
const toolName = (e: Entry) => get(e.fields.craftingType)?.name ?? ''
const known = computed(() => c.value.known.map(id => get(id)).filter((e): e is Entry => !!e)
  .sort((a, b) => toolName(a).localeCompare(toolName(b)) || a.name.localeCompare(b.name)))
const lines = (e: Entry) => (e.fields.recipe) ?? []
const proficient = (e: Entry) => !e.fields.craftingType || c.value.tools.includes(e.fields.craftingType)
/** Whether the character carries the tool (crafting needs it at hand; said, not blocked). */
const carries = (tool: Id) => !!owner.value?.fields.sheet?.inventory?.some(l => l.item === tool && l.qty > 0)
const enough = (e: Entry) => lines(e).every(l => have(l.item) >= (l.amount || 1))
/** The ingredients are there (the tool proficiency is asked about, not required). */
const canCraft = (e: Entry) => enough(e) && lines(e).length > 0
async function craft(e: Entry) {
  if (!canCraft(e)) return
  if (!proficient(e) && !(await ask({ title: `Craft ${e.name} anyway?`, text: `${owner.value?.name ?? 'The character'} isn't proficient with ${get(String(e.fields.craftingType))?.name ?? 'the tool'}.`, yes: 'Craft anyway' }))) return
  for (const l of lines(e)) addTo('pouch', l.item, -(l.amount || 1))
  addTo('made', e.id, 1)
  // said where it's seen (the note at the bottom), with where it went
  noteUndo(`Crafted ${e.name}: it's in ${owner.value?.name ?? 'the'}${owner.value ? "'s" : ''} inventory`)
}
const learnable = computed(() => (byType.value.get('item') ?? []).filter(e => (e.fields.recipe)?.length).map(e => e.id))
function learn(id: Id) { if (!c.value.known.includes(id)) c.value.setKnown([...c.value.known, id]) }
function forget(id: Id) { c.value.setKnown(c.value.known.filter(x => x !== id)) }
const ingredientIds = computed(() => (byType.value.get('item') ?? []).filter(e => e.fields.kind === 'Ingredient').map(e => e.id))
</script>

<template>
  <div class="workbench">
    <!-- read-only here: every button and field is off at once -->
    <fieldset class="ro-fieldset" :disabled="ro">
    <!-- on a character's own tab the tab is the heading: no empty header line under it -->
    <header v-if="!pc" class="list-head">
      <h1><span class="icon"><AppIcon ui="workbench" /></span>Workbench<span v-if="owner" class="head-of">of <EntryLink :id="owner.id" /></span></h1>
    </header>

    <div class="wb-grid">
      <div class="wb-main">
        <section class="card">
          <h3>Known recipes <span class="muted small">{{ known.length }}</span></h3>
          <table v-if="known.length" class="grid wb-recipes">
            <thead><tr><th>Item</th><th>Crafted with</th><th>Ingredients</th><th class="num">Cost</th><th class="num">Value</th><th class="num" :title="craftingRule()">Time</th><th class="num" title="How many are in the inventory now">Owned</th><th></th><th class="wb-x" aria-label="Forget"></th></tr></thead>
            <tbody>
              <tr v-for="e in known" :key="e.id" :class="{ ready: canCraft(e) && proficient(e) }">
                <td><EntryLink :id="e.id" icon /></td>
                <td :class="{ missing: !proficient(e) }"><EntryLink v-if="e.fields.craftingType" :id="e.fields.craftingType" /><template v-else>—</template>
                  <!-- what's missing, in words: the proficiency (it can't be crafted), or the tool itself (said, not blocked) -->
                  <div v-if="!proficient(e)" class="small wb-why">needs {{ toolName(e) }} proficiency</div>
                  <div v-else-if="owner && e.fields.craftingType && !carries(e.fields.craftingType)" class="small muted wb-why" :title="`By the rules, crafting needs the tool at hand: ${toolName(e)} isn't in ${owner.name}'s inventory`">no {{ toolName(e) }} carried</div></td>
                <td>
                  <span v-for="l in lines(e)" :key="l.item" class="wb-need" :class="{ short: have(l.item) < (l.amount || 1) }">
                    <EntryLink :id="l.item" /> <span v-flash="have(l.item)" class="muted">{{ have(l.item) }}/{{ l.amount || 1 }}</span>
                  </span>
                </td>
                <td class="num">{{ formatMoney(recipeCost(e)) }}</td>
                <td class="num">{{ formatMoney(e.fields.value) }}</td>
                <td class="num">{{ craftingTime(e.fields.value) }}</td>
                <td class="num wb-owned"><input type="number" min="0" :value="owned(e.id)" :aria-label="`${e.name} in the inventory`" @change="setOwned(e.id, ($event.target as HTMLInputElement).value)" /></td>
                <td class="wb-actions">
                  <button class="chip-btn" :disabled="!canCraft(e)" :title="!canCraft(e) ? 'Not enough ingredients' : proficient(e) ? 'Use the ingredients from the pouch' : 'Not proficient with the tool: asks before crafting anyway'" @click="craft(e)">Craft</button>
                </td>
                <td class="wb-x"><button class="link-btn x" title="Forget this recipe" @click="forget(e.id)"><Ico n="close" /></button></td>
              </tr>
            </tbody>
          </table>
          <p v-else class="muted small">No recipes yet.</p>
          <EntryPicker add :types="['item']" :who="owner ?? undefined" :exclude="c.known" placeholder="Learn a recipe: type an item…"
                       :only="learnable" @pick="learn" />
        </section>

      </div>

      <aside class="wb-side">
        <!-- A current character's tools are the proficiencies on their sheet (set on its Edit page); only the world's
             own Workbench picks them here. -->
        <section v-if="!owner" class="card">
          <h3>Tool proficiencies</h3>
          <p class="muted small">The ones this Workbench can use: ticked.</p>
          <div class="chip-toggles wb-tools">
            <button v-for="t in TOOLS" :key="t.id" type="button" class="chip-toggle" :class="{ on: c.tools.includes(t.id) }" :aria-pressed="c.tools.includes(t.id)" @click="toggleTool(t.id)"><Ico v-if="c.tools.includes(t.id)" n="done" />{{ t.name }}</button>
          </div>
          <p v-if="!TOOLS.length" class="muted small">No tools yet: tools are items of the kind Tool.</p>
        </section>

        <section class="card">
          <h3>Ingredient pouch <span v-flash.neutral="pouchValue" class="muted small">{{ formatMoney(pouchValue) }}</span></h3>
          <p v-if="owner" class="muted small">The ingredients in {{ owner.name }}'s inventory.</p>
          <ul v-if="pouchRows.length" class="wb-list">
            <li v-for="r in pouchRows" :key="r.item">
              <EntryLink :id="r.item" />
              <span class="wb-qty">
                <button class="link-btn" title="Take one out" @click="addTo('pouch', r.item, -1)">−</button>
                <input v-flash="r.qty" type="number" min="0" :value="r.qty" @change="setQty('pouch', r.item, ($event.target as HTMLInputElement).value)" />
                <button class="link-btn" title="Add one" @click="addTo('pouch', r.item, 1)"><Ico n="plus" /></button>
              </span>
            </li>
          </ul>
          <p v-else class="muted small">The pouch is empty.</p>
          <EntryPicker add :types="['item']" :only="ingredientIds" placeholder="Add an ingredient…" @pick="(id: string) => addTo('pouch', id)" />
        </section>
      </aside>
    </div>
    </fieldset>
  </div>
</template>
