<script setup lang="ts">
// One fighter in the initiative tracker, as one line: name (or its number in a group), AC, initiative, an HP bar, the
// conditions in effect as icons and a damage box. Selected, it opens a second line: damage, healing and temporary HP
// buttons, the conditions as chips (rounds left, what it concentrates on) with the add menu, switching side, removing.
// What needs the GM now shows under the line whatever it is: concentration saves (focus checks in Shadowdark), death
// saves or Shadowdark's dying, a morale check, legendary actions. A player character's AC, initiative bonus and HP are their sheet's.
import { ask } from '../../app/ask'
import Dropdown from '../ui/Dropdown.vue'
import AppIcon from '../ui/AppIcon.vue'
import { computed, nextTick, ref } from 'vue'
import type { Combatant } from '../../model/types'
import { byType, get, touch } from '../../data/store'
import SuggestInput from '../ui/SuggestInput.vue'
import { combatantStats } from '../../combat/summons'
import { signed } from '../../model/dnd'
import { conditionIdsFor, conditionName, conditionStyle, conditionText, conditionTone } from '../../rules/conditionList'
import ConditionIcon from '../ui/ConditionIcon.vue'
import DeathSaves from '../sheet/DeathSaves.vue'
import { applyHp, healsTheDead, deathSavesOf, dyingTimer, combatantRules, focusCheckOf, isParty, moraleOn, removeCombatant, fighterStats, saveRollNotes, setDeathSaves, stabilize } from '../../combat/tracker'
import { focusCheckText } from '../../character/sheet'
import { numberOrNone } from '../../app/dom'
import { useReadOnly } from '../../composables/useReadOnly'
import { choicesFor, hpOfferFor, ignoreMiniHp, linkMini, miniOf, miniText, takeMiniHp, tsLive } from '../../combat/talespire'

const props = defineProps<{ c: Combatant; current: boolean; selected: boolean
  /** In a group of copies: what tells it apart ("3"), shown in place of the name. */
  label?: string
  /** Say how to give it stats (the first one without, not every one). */
  hint?: boolean }>()
const emit = defineEmits<{ select: []; stats: [] }>()
const c = computed(() => props.c)
const st = computed(() => fighterStats(c.value))
/** A read-only world (the TaleSpire panel): the numbers as text, no inputs or buttons that change the fight. */
const ro = useReadOnly()
// ---- TaleSpire (while its panel is open): the mini this fighter is, and an enemy's HP offered from it ----
const ts = computed(() => !ro.value && tsLive())
const mini = computed(() => miniOf(c.value))
const tsHp = computed(() => (ts.value ? hpOfferFor(c.value, st.value.hp, !isParty(c.value)) : undefined))

// ---- HP ----
const max = computed(() => st.value.maxHp ?? 0)
// the bar holds current and temporary HP: with both together over the maximum (temp HP at full health) it scales to fit
const barTotal = computed(() => Math.max(max.value ?? 0, (st.value.hp ?? 0) + (st.value.tempHp ?? 0)))
const pct = computed(() => (barTotal.value ? Math.max(0, Math.min(100, ((st.value.hp ?? 0) / barTotal.value) * 100)) : 0))
const tempPct = computed(() => (barTotal.value && st.value.tempHp ? Math.min(100 - pct.value, (st.value.tempHp / barTotal.value) * 100) : 0))
const state = computed(() => (st.value.hp == null || !max.value ? '' : st.value.hp <= 0 ? 'down' : st.value.hp <= max.value / 2 ? 'bloodied' : 'healthy'))
const amount = ref('')
/** Max HP being changed: the bar shows it as text ("13 / 13") until clicked. */
const editMax = ref(false)
const maxBox = ref<HTMLInputElement>()
async function startMax() { editMax.value = true; await nextTick(); maxBox.value?.focus(); maxBox.value?.select() }
function endMax(raw: string) { if (!editMax.value) return; editMax.value = false; setNum('maxHp', raw) }
async function hp(op: '-' | '+' | 't' | '') {
  const v = amount.value.trim()
  if (!v) return
  const input = /^[+\-=tT]/.test(v) || !op ? v : op + v
  // healing the dead: only on the GM's yes (a revivify)
  if (healsTheDead(c.value, input) && !(await ask({ title: `Heal ${c.value.name}?`, text: `${c.value.name} is dead (three failed death saves). Healing brings them back only if something in the game does (a revivify).`, yes: 'Heal anyway', no: 'Leave them' }))) return
  if (applyHp(c.value, input, true)) amount.value = ''
}
const sheetNote = computed(() => (st.value.acFromSheet ? `From ${c.value.name}'s character sheet` : ''))

function setNum(key: 'init' | 'ac' | 'maxHp', raw: string) {
  const v = numberOrNone(raw)
  if (key === 'init') c.value.init = v ?? null
  else { c.value[key] = v; if (key === 'maxHp' && c.value.hp == null) c.value.hp = v }
  touch()
}

// ---- conditions: the ones in effect as chips, more from the menu ----
/** Whose rules its conditions follow (combatantRules: a character's own preset, else the fight's). */
const who = computed(() => combatantRules(c.value))
const missing = computed(() => conditionIdsFor(who.value).filter(x => !c.value.conditions.includes(x)))
function add(ev: Event) {
  const sel = ev.target as HTMLSelectElement
  if (sel.value) { c.value.conditions = [...c.value.conditions, sel.value]; touch() }
  sel.value = ''
}
function dropRounds(x: string) {
  if (!c.value.rounds) return
  delete c.value.rounds[x]
  if (!Object.keys(c.value.rounds).length) delete c.value.rounds
}
function remove(x: string) {
  c.value.conditions = c.value.conditions.filter(y => y !== x)
  dropRounds(x)
  if (x === 'Concentrating') { delete c.value.concChecks; delete c.value.concOn }
  touch()
}
function setRounds(x: string, raw: string) {
  const n = Math.floor(Number(raw))
  if (raw.trim() && n > 0) c.value.rounds = { ...(c.value.rounds ?? {}), [x]: n }
  else dropRounds(x)
  touch()
  editing.value = ''
}
/** A chip's rounds or what it concentrates on, being typed ('r:Blinded', 'on'): the field shows only then, or when set. */
const editing = ref('')
/** The card itself: the field being typed in is looked for in it, not in the page (another card may be editing too). */
const card = ref<HTMLElement>()
async function edit(what: string) {
  editing.value = what
  await nextTick()
  card.value?.querySelector<HTMLInputElement>('.cond-chip.editing input')?.focus()
}

// ---- concentration: on what, and the saves ----
/** A character's concentration spell, from their sheet. */
/** What it could be concentrating on: its own concentration spells (a creature's statblock) first, then the world's. */
const concSpells = computed(() => {
  const own = (sb.value?.spellcasting?.lists ?? []).flatMap(l => l.spells).map(id => get(id)).filter(e => e?.fields.concentration).map(e => e!.name)
  const all = (byType.value.get('spell') ?? []).filter(e => e.fields.concentration).map(e => e.name).sort((a, b) => a.localeCompare(b))
  return [...new Set([...own, ...all])]
})
const sheetConc = computed(() => { const pc = c.value.isPlayer ? get(c.value.entry) : undefined; return get(pc?.fields.sheet?.concentrating)?.name })
function setConcOn(v: string) { const t = v.trim(); if (t) c.value.concOn = t; else delete c.value.concOn; touch() }
function concDone(i: number, kept: boolean) {
  const left = (c.value.concChecks ?? []).filter((_, j) => j !== i)
  if (left.length) c.value.concChecks = left; else delete c.value.concChecks
  if (!kept) remove('Concentrating')
  touch()
}

// ---- death saves ----
/** Down and not dead: the dying note (Shadowdark's timer) or the death saves (5e). */
const dying = computed(() => isParty(c.value) && state.value === 'down' && !c.value.conditions.includes('Dead'))
const ds = computed(() => deathSavesOf(c.value))
/** The second line shows when selected, and while Shadowdark's dying needs its rounds typed on the Dying chip. */
const open = computed(() => !ro.value && (props.selected || (dying.value && !!dyingTimer(c.value) && c.value.conditions.includes('Dying'))))
const rollNotes = computed(() => saveRollNotes(c.value))
/** Shadowdark: a focus spell is kept by a spellcasting check, not a CON save. */
const focus = computed(() => focusCheckOf(c.value))
/** A creature's legendary actions per round (its statblock; in its lair, the lair count isn't assumed). */
const sb = computed(() => (c.value.isPlayer ? undefined : combatantStats(c.value)))
const legendary = computed(() => (c.value.inLair && sb.value?.legendaryLair ? sb.value.legendaryLair : sb.value?.legendaryUses ?? 0))
function toggleLair() { if (c.value.inLair) delete c.value.inLair; else c.value.inLair = true; touch() }
/** A creature or NPC with nothing to fight with: no statblock, no HP, no AC. */
const noStats = computed(() => !c.value.isPlayer && !sb.value && c.value.maxHp == null && c.value.ac == null)
function useLegendary(n: number) { const used = c.value.legendaryUsed ?? 0; c.value.legendaryUsed = used >= n ? n - 1 : n; if (!c.value.legendaryUsed) delete c.value.legendaryUsed; touch() }

/** Clicking into a box selects its number, so typing replaces it. */
const selectAll = (ev: FocusEvent) => (ev.target as HTMLInputElement).select()
function switchSide() { c.value.side = isParty(c.value) ? 'enemy' : 'party'; touch() }
</script>

<template>
  <article ref="card" class="fighter card" :class="[state, { current, selected, open, party: isParty(c), member: label != null }]" @click="emit('select')">
    <div class="fr-line">
      <span class="fr-who">
        <span v-if="current" class="turn-mark" title="Their turn"><Ico n="play" /></span>
        <button type="button" class="fighter-name link-btn" :title="`${c.name}${c.isPlayer ? ' (player character)' : ''}: show the statblock`" @click.stop="emit('stats')">{{ label ?? c.name }}</button>
        <!-- closed: the conditions as their pictures (the name and rounds on hover); open, as chips below -->
        <span v-if="!open && c.conditions.length" class="fr-conds">
          <span v-for="x in c.conditions" :key="x" class="tip" :data-tip="conditionName(x, who) + (c.rounds?.[x] ? ` (${c.rounds[x]} rds)` : '') + (conditionText(x, who) ? `: ${conditionText(x, who)}` : '')"><ConditionIcon :name="x" :who="who" /></span>
        </span>
        <span v-if="ts && mini" class="ts-mark muted" :title="`TaleSpire mini: ${mini.name}`"><AppIcon ui="map" /></span>
      </span>
      <label class="fr-num shield" :title="sheetNote || 'Armour class'">
        <b v-if="st.acFromSheet || ro" class="fighter-ac">{{ st.ac ?? '—' }}</b>
        <input v-else type="number" :value="c.ac ?? ''" placeholder="AC" aria-label="Armour class" @click.stop @focus="selectAll" @change="setNum('ac', ($event.target as HTMLInputElement).value)" />
      </label>
      <label class="fr-num" :title="`Initiative: d20 ${signed(st.initMod, '-')}`">
        <b v-if="ro" class="fighter-ac">{{ c.init ?? '—' }}</b>
        <input v-else type="number" :value="c.init ?? ''" :placeholder="signed(st.initMod, '-')" :class="{ unset: c.init == null }" aria-label="Initiative" @click.stop @focus="selectAll" @change="setNum('init', ($event.target as HTMLInputElement).value)" />
      </label>
      <div class="hp-bar" :class="state" :title="(max ? `${st.hp} / ${max} HP` : 'No max HP set') + (st.hpFromSheet ? ' · shared with the character sheet' : '')">
        <div class="hp-fill" :style="{ width: pct + '%' }" />
        <div v-if="tempPct" class="hp-temp" :style="{ left: pct + '%', width: tempPct + '%' }" />
        <span class="hp-text"><span class="hp-plate">
          <b class="hp-now">{{ st.hp ?? '—' }}</b> /
          <b v-if="st.hpFromSheet || ro" class="hp-max-ro">{{ max || '—' }}</b>
          <input v-else-if="editMax" ref="maxBox" type="number" class="hp-max" :value="c.maxHp ?? ''" title="Max HP" placeholder="max" @click.stop
                 @keydown.enter="($event.target as HTMLInputElement).blur()" @keydown.esc="editMax = false" @blur="endMax(($event.target as HTMLInputElement).value)" />
          <button v-else type="button" class="hp-max-text" :class="{ unset: !max }" title="Max HP: click to change" @click.stop="startMax">{{ max || 'set max' }}</button>
          <span v-if="st.tempHp" class="hp-temp-text" title="Temporary HP">+{{ st.tempHp }}</span>
        </span></span>
      </div>
      <span v-if="ro" />
      <input v-else v-model="amount" class="hp-amount" placeholder="± HP" :aria-label="`Damage or heal ${c.name}`" title="Amount. Enter = damage; or type +5 heal, =20 set, t5 temporary" @click.stop @focus="selectAll" @keydown.enter="hp('')" />
    </div>

    <!-- opened (selected): the buttons, the conditions as chips, side and removing -->
    <div v-if="open" class="fr-open" @click.stop>
      <button type="button" class="hp-btn dmg" title="Damage (the amount typed)" @click="hp('-')"><AppIcon ui="dagger" /></button>
      <button type="button" class="hp-btn heal" title="Heal (the amount typed)" @click="hp('+')">✚</button>
      <button type="button" class="hp-btn tmp" title="Temporary HP (the amount typed)" @click="hp('t')"><AppIcon ui="shield" /></button>
      <div class="conds">
        <span v-for="x in c.conditions" :key="x" class="cond-chip" :style="conditionStyle(x, who)" :class="['tone-' + conditionTone(x, who), { tip: !!conditionText(x, who), editing: editing === 'r:' + x || (x === 'Concentrating' && editing === 'on') }]" :data-tip="conditionText(x, who) ? `${conditionName(x, who)}: ${conditionText(x, who)}` : undefined">
          <ConditionIcon :name="x" :who="who" />{{ conditionName(x, who) }}
          <!-- concentrating on what: a character's spell from their sheet, else picked from its concentration spells or typed -->
          <template v-if="x === 'Concentrating'"><i v-if="sheetConc" class="cond-on">on {{ sheetConc }}</i>
            <SuggestInput v-else-if="editing === 'on'" class="cond-on-input" :value="c.concOn ?? ''" :options="concSpells" placeholder="the spell" :title="`What ${c.name} concentrates on`" @change="setConcOn(($event.target as HTMLInputElement).value); editing = ''" @keydown.escape.stop="editing = ''" />
            <button v-else-if="c.concOn" type="button" class="cond-on link-btn" :title="`Concentrating on ${c.concOn}: click to change`" @click="edit('on')">on {{ c.concOn }}</button>
            <button v-else type="button" class="cond-more link-btn" :title="`What ${c.name} concentrates on`" @click="edit('on')">on…</button></template>
          <!-- rounds left: shown when set ("3 rds"), typed after a click; until removed otherwise -->
          <input v-if="editing === 'r:' + x" type="number" min="1" class="cond-rounds" :value="c.rounds?.[x] ?? ''" placeholder="rds" :title="`Rounds left (counts down at the end of ${c.name}'s turn); empty: until removed`" @focus="selectAll" @change="setRounds(x, ($event.target as HTMLInputElement).value)" @blur="editing = ''" @keydown.escape.stop="editing = ''" />
          <button v-else-if="c.rounds?.[x]" type="button" class="cond-rds" :title="`${c.rounds[x]} rounds left (counts down at the end of ${c.name}'s turn): click to change`" @click="edit('r:' + x)">{{ c.rounds[x] }} rds</button>
          <button v-else type="button" class="cond-more cond-add-rds" :title="`Set rounds left (until removed now)`" :aria-label="`Rounds left for ${conditionName(x, who)}`" @click="edit('r:' + x)"><AppIcon ui="timeline" /></button>
          <button type="button" class="cond-x" :title="`Remove ${conditionName(x, who)}`" @click="remove(x)"><Ico n="close" /></button>
        </span>
        <Dropdown class="cond-add" :aria-label="`Add a condition to ${c.name}`" @change="add">
          <option value="">+ Condition</option>
          <option v-for="x in missing" :key="x" :value="x">{{ conditionName(x, who) }}</option>
        </Dropdown>
      </div>
      <!-- the TaleSpire mini this fighter is (while TaleSpire's panel is open): its turn follows, an enemy's HP is offered -->
      <Dropdown v-if="ts" class="cond-add ts-link" :value="c.tsMini ?? ''" :aria-label="`${c.name}'s TaleSpire mini`" :title="mini ? `TaleSpire mini: ${mini.name}` : `Link the TaleSpire mini: the turn follows TaleSpire's, and an enemy's HP is offered from it`" @change="linkMini(c, ($event.target as HTMLSelectElement).value || null)">
        <option value="">{{ c.tsMini ? 'No TaleSpire mini' : 'TaleSpire mini…' }}</option>
        <option v-for="o in choicesFor(c)" :key="o.mini.id" :value="o.mini.id">{{ miniText(o.mini) }}{{ o.takenBy ? ` (now ${o.takenBy}'s)` : '' }}</option>
      </Dropdown>
      <button type="button" class="link-btn" :title="isParty(c) ? 'Move to the enemies' : 'Move to the party'" :aria-label="isParty(c) ? 'Move to the enemies' : 'Move to the party'" @click="switchSide"><Ico n="swap" /></button>
      <button type="button" class="x cc-remove" title="Remove from the fight (Undo for a few seconds)" @click="removeCombatant(c.id)"><Ico n="close" /></button>
    </div>

    <!-- what needs the GM now, open or not -->
    <!-- an enemy's HP in TaleSpire differs: offered, applied by the tracker's HP rule on a click -->
    <p v-if="tsHp" class="small cc-ts" @click.stop>
      <span class="muted">TaleSpire:</span>
      <button type="button" class="chip-btn" :title="`Take the mini's HP: ${c.name} goes to ${tsHp.hp} HP here`" @click="takeMiniHp(c, tsHp)">{{ tsHp.hp }}<template v-if="tsHp.max"> / {{ tsHp.max }}</template> HP</button>
      <button type="button" class="link-btn small" title="Not now: asked again once the mini's HP changes" :aria-label="`Not now (${c.name}'s TaleSpire HP)`" @click="ignoreMiniHp(c, tsHp)"><Ico n="close" /></button>
    </p>
    <div v-if="legendary" class="cc-legendary small" @click.stop>
      <span class="muted">Legendary actions</span>
      <button v-for="n in legendary" :key="n" type="button" class="ds-box" :class="{ on: (c.legendaryUsed ?? 0) >= n }" :aria-label="`${n} used`" :title="(c.legendaryUsed ?? 0) >= n ? 'Used (click to take back)' : 'Use one'" :disabled="ro" @click="useLegendary(n)" />
      <span class="muted">{{ legendary - (c.legendaryUsed ?? 0) }} left · back at the start of its turn</span>
      <label v-if="sb?.legendaryLair" class="muted" title="In its lair it has more legendary actions"><input type="checkbox" :checked="!!c.inLair" :disabled="ro" @change="toggleLair" /> in its lair</label>
    </div>
    <p v-if="noStats && hint" class="small muted cc-nostats" @click.stop>No stats: type its HP and AC here, or give it a statblock on its page (or one from the SRD).</p>
    <p v-if="dying && dyingTimer(c) && c.conditions.includes('Dying')" class="small warn-note cc-dying" @click.stop>Dying: type the d4 + CON rounds (at least 1) on the Dying chip; they count down at the end of {{ c.name }}'s turn. <template v-if="!ro"><button type="button" class="chip-btn" @click="applyHp(c, '=1')">Natural 20: 1 HP</button> <button type="button" class="chip-btn" title="An ally's check stabilized them (Shadowdark: DC 15 Intelligence, in reach): no longer dying, unconscious at 0 HP until healed" @click="stabilize(c)">Stabilized</button></template></p>
    <p v-else-if="dying && dyingTimer(c)" class="small muted cc-dying" @click.stop>Stable: unconscious at 0 HP until healed.</p>
    <p v-if="c.morale && moraleOn()" class="small warn-note cc-morale" @click.stop>Morale check: DC 15 WIS (on a fail it flees or gives up). <button v-if="!ro" type="button" class="link-btn small" title="Done" @click="delete c.morale; touch()"><Ico n="close" /></button></p>
    <DeathSaves v-if="dying && !dyingTimer(c)" :ro="ro" :saves="ds" :adv="rollNotes.death" @set="d => { setDeathSaves(c, d); touch() }" @nat20="applyHp(c, '=1')" />

    <div v-for="(dc, i) in c.concChecks ?? []" :key="'cc' + i" class="conc-check" @click.stop>
      <span v-if="focus"><ConditionIcon name="Concentrating" /> Focus: <b>{{ focusCheckText(focus) }}</b><span v-if="focus.bonus != null" class="muted"> ({{ c.name }}'s spellcasting check {{ signed(focus.bonus) }})</span></span>
      <span v-else><ConditionIcon name="Concentrating" /> Concentration: <b>CON save DC {{ dc }}</b><span v-if="rollNotes.conSave" class="muted"> ({{ c.name }}'s CON save {{ rollNotes.conSave }})</span><template v-if="rollNotes.conc">, {{ rollNotes.conc }}</template></span>
      <template v-if="!ro"><button type="button" class="chip-btn conc-kept" @click="concDone(i, true)">Kept</button>
      <button type="button" class="chip-btn conc-lost" @click="concDone(i, false)">Lost</button></template>
    </div>
  </article>
</template>
