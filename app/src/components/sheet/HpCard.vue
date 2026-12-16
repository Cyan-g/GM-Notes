<script setup lang="ts">
// The play sheet's hit points card: current, maximum and temporary HP, the damage / heal box (the tracker's amounts),
// what the character resists, the dying timer or death saves at 0 HP, and the concentration save after damage (a spellcasting check for a Shadowdark focus spell).
// Split out of CharacterSheet.vue.
import { ask } from '../../app/ask'
import { computed, ref } from 'vue'
import type { CharacterSheet, DeathSaveState, Entry } from '../../model/types'
import { useReadOnly, useReadOnlyShared } from '../../composables/useReadOnly'
import { changed } from '../../data/edit'
import { hrefEntry } from '../../app/router'
import { conHpPart, focusCheck, focusCheckText, maxHpOf, saveBonus, setMaxHp } from '../../character/sheet'
import { sheetOrBlank, sheetToEdit } from '../../character/sheetData'
import { classesOf } from '../../model/classes'
import { concentrationDc, signed } from '../../model/dnd'
import { breakdown, concentrationAdv, deathSaveAdv, gearTotals, partsDown } from '../../character/effects'
import { endConcentration, hpChanged, isDead, massiveDamage, noDeathSaves, setConditions, settleDeathSaves } from '../../character/conditions'
import { parseHpInput } from '../../combat/tracker'
import { profFor, rule } from '../../rules/rules'
import { noteUndo } from '../../app/undoNote'
import { totalLevel } from '../../model/classes'
import DeathSaves from './DeathSaves.vue'
import { inputNumberOrNone } from '../../app/dom'

const props = defineProps<{ pc: Entry }>()
const ro = useReadOnly()
/** HP and death saves: changeable on a player's character at the GM's too (sharedParts.ts). */
const roShared = useReadOnlyShared()
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const gt = computed(() => gearTotals(props.pc, s.value))
const prof = computed(() => profFor(totalLevel(props.pc), props.pc))
const classes = computed(() => classesOf(props.pc))
const maxHp = computed(() => maxHpOf(props.pc, s.value))
/** The small bar's colour: healthy, bloodied (half or less) or down, as in the Combat tracker. */
const hpState = computed(() => { const now = s.value.hp ?? maxHp.value ?? 0, max = maxHp.value ?? 0; return !max ? '' : now <= 0 ? 'down' : now <= max / 2 ? 'bloodied' : 'healthy' })
/** What max HP is made of beyond the number set: a CON change since, and gear or features. */
const hpParts = computed(() => [conHpPart(props.pc, s.value), ...gt.value.maxHp].filter(p => !!p))
/** Damage the character resists or is immune to right now (Rage, a species, a ring), for the line under Damage / heal. */
const resists = computed(() => {
  const r = [...new Set(gt.value.resistances.map(x => x.type.toLowerCase()))], im = [...new Set((gt.value.damageImmunities ?? []).map(x => String((x as { type?: string }).type ?? x).toLowerCase()))]
  return [r.length && `Resistant to ${r.join(', ')}: halve it`, im.length && `immune to ${im.join(', ')}`].filter(Boolean).join('; ')
})
function edit(fn: (s: CharacterSheet) => void) { if (ro.value) return; fn(sheetToEdit(props.pc)); changed(props.pc) }
function editShared(fn: (s: CharacterSheet) => void) { if (roShared.value) return; fn(sheetToEdit(props.pc)); changed(props.pc) }

/** Damage or healing typed into the HP box, as in the tracker (parseHpInput): "7" or "-7" damage, "+5" heals, "=20"
 * sets, "t5" temporary HP; temp HP soaks damage first. */
async function hit(ev: Event) {
  const input = ev.target as HTMLInputElement
  const p = parseHpInput(input.value)
  input.value = ''
  if (!p || (!p.n && p.op !== '=')) return
  const { op, n } = p
  // three failed death saves: dead; healing brings them back only if the player or GM says so (a revivify)
  if (op === '+' && isDead(s.value.deathSaves) && !(await ask({ title: `Heal ${props.pc.name}?`, text: `${props.pc.name} is dead (three failed death saves). Healing brings them back only if something in the game does (a revivify).`, yes: 'Heal anyway', no: 'Leave them' }))) return
  editShared(x => {
    const before = x.hp ?? maxHp.value ?? 0
    let hp = before
    if (op === 't') { x.tempHp = Math.max(x.tempHp ?? 0, n) || undefined; return }
    if (op === '=') hp = maxHp.value != null ? Math.min(maxHp.value, n) : n
    else if (op === '-') {
      let dmg = n
      const soak = Math.min(x.tempHp ?? 0, dmg)
      if (soak) { x.tempHp = (x.tempHp ?? 0) - soak || undefined; dmg -= soak }
      // massive damage: said, not done (the GM decides)
      const massive = massiveDamage(props.pc.name, hp, dmg, maxHp.value)
      if (massive) noteUndo(massive)
      hp = Math.max(0, hp - dmg)
      // still standing and concentrating: a CON save to keep it
      if ((hp > 0 || !maxHp.value) && x.conditions?.includes('Concentrating')) concDc.value = concentrationDc(n, rule('concentrationCap', props.pc) === '2014' ? Infinity : 30)
    } else hp = maxHp.value != null ? Math.min(maxHp.value, hp + n) : hp + n
    x.hp = hp
    if (maxHp.value) hpChanged(props.pc, x, before, hp, hp < before)
  })
}
/** Typed straight into the current HP box. */
function setHpNow(ev: Event) {
  editShared(x => {
    const before = x.hp ?? maxHp.value ?? 0
    x.hp = inputNumberOrNone(ev)
    if (maxHp.value) hpChanged(props.pc, x, before, x.hp ?? maxHp.value, (x.hp ?? before) < before)
  })
}
/** The CON save the last damage asks for while concentrating (gone once answered). */
const concDc = ref<number | null>(null)
/** Shadowdark: a focus spell is kept by a spellcasting check, not a CON save. */
const focus = computed(() => focusCheck(props.pc))
const concDone = (kept: boolean) => { if (!kept) editShared(x => endConcentration(props.pc, x)); concDc.value = null }
const dying = computed(() => !!maxHp.value && (s.value.hp ?? maxHp.value) <= 0)
const timer = computed(() => rule('death', props.pc) === 'timer')
const setSaves = (d: DeathSaveState) => editShared(x => { if (noDeathSaves(d)) delete x.deathSaves; else x.deathSaves = settleDeathSaves(d) })
const nat20 = () => editShared(x => { const b = x.hp ?? 0; x.hp = 1; hpChanged(props.pc, x, b, 1, false) })
/** The bar: current HP and temporary HP after it. When the two together are more than the maximum (temp HP at full
 * health), the bar holds both, so the temporary HP always shows. */
const barTotal = computed(() => Math.max(maxHp.value ?? 0, (s.value.hp ?? maxHp.value ?? 0) + (s.value.tempHp ?? 0)))
const hpPct = computed(() => (barTotal.value ? Math.max(0, Math.min(100, (100 * (s.value.hp ?? maxHp.value ?? 0)) / barTotal.value)) : 0))
const tempPct = computed(() => (barTotal.value && s.value.tempHp ? Math.min(100 - hpPct.value, (100 * s.value.tempHp) / barTotal.value) : 0))
</script>

<template>
  <div class="cs-hp">
    <div class="cs-hp-main">
      <span class="cs-label">Hit points</span>
      <div class="cs-hp-row">
        <input v-flash="s.hp ?? maxHp" class="cs-hp-now" type="number" :value="s.hp ?? maxHp ?? ''" placeholder="now" :disabled="roShared" title="Current HP" @change="setHpNow" />
        <span class="muted">/</span>
        <span :class="{ tip: hpParts.length, 'gear-mod': gt.maxHp.length, 'gear-down': partsDown(gt.maxHp) }" :data-tip="breakdown(`${s.maxHp ?? 0} set`, hpParts)"><input v-flash="maxHp" type="number" :value="maxHp ?? ''" :placeholder="'max'" :disabled="ro || classes.length > 0" title="Maximum HP" @change="edit(x => setMaxHp(pc, x, inputNumberOrNone($event)))" /></span>
        <label class="cs-hp-temp"><span class="muted small">temp</span>
          <input v-flash="s.tempHp ?? 0" type="number" :value="s.tempHp ?? ''" placeholder="0" :disabled="roShared" title="Temporary HP" @change="editShared(x => x.tempHp = inputNumberOrNone($event) || undefined)" /></label>
      </div>
      <!-- no class yet: nothing to work max HP out from, so it's typed here (homebrew, other rulesets) until one is picked -->
      <p v-if="!classes.length && !ro" class="muted small cs-noclass">No class yet: pick one on the <a :href="hrefEntry(pc.id, true)"><Ico n="edit" /> Edit page</a>, or type a max HP here.</p>
      <div v-if="maxHp" class="cs-hp-bar" :class="hpState"><i :style="{ width: hpPct + '%' }" /><b v-if="tempPct" class="cs-hp-tempbar" :title="`${s.tempHp} temporary HP`" :style="{ width: tempPct + '%' }" /></div>
    </div>
    <label class="cs-hp-change"><span class="cs-label">Damage / heal</span><input placeholder="7 dmg · +5 heal" title="A number is damage; or type +5 heal, =20 set, t5 temporary (as in the Combat tracker)" :disabled="roShared" @keydown.enter="hit" @change="hit" />
      <!-- what the sheet knows the character resists or is immune to: said, the player halves it -->
      <small v-if="resists" class="muted cs-resist" :title="resists">{{ resists }}</small></label>
    <p v-if="dying && timer && !s.conditions?.includes('Dead') && s.conditions?.includes('Dying')" class="small warn-note">Dying: for d4 + CON rounds (at least 1) (roll it; the Combat tracker counts them down on the Dying chip). A natural 20 on a d20 on their turn: back with 1 HP. <button type="button" class="chip-btn" :disabled="roShared" @click="nat20">Natural 20: 1 HP</button> <button type="button" class="chip-btn" :disabled="roShared" title="An ally's check stabilized them (Shadowdark: DC 15 Intelligence, in reach): no longer dying, unconscious at 0 HP until healed" @click="editShared(x => setConditions(pc, x, (x.conditions ?? []).filter(c => c !== 'Dying')))">Stabilized</button></p>
    <p v-else-if="dying && timer && !s.conditions?.includes('Dead')" class="small muted">Stable: unconscious at 0 HP until healed.</p>
    <DeathSaves v-else-if="dying && !timer" :saves="s.deathSaves ?? { ok: 0, fail: 0 }" :adv="deathSaveAdv(gt)" :ro="roShared" @set="setSaves" @nat20="nat20" />
    <div v-if="concDc != null && s.conditions?.includes('Concentrating')" class="cs-conc-check">
      <span v-if="focus">Focus: <b>{{ focusCheckText(focus) }}</b> <span v-if="focus.bonus != null" class="muted">(spellcasting check {{ signed(focus.bonus) }})</span></span>
      <span v-else>Concentration: <b>CON save DC {{ concDc }}</b> <span class="muted">(CON save {{ signed(saveBonus(pc, s, 'con', prof)) }})</span><template v-if="concentrationAdv(gt)">, {{ concentrationAdv(gt) }}</template></span>
      <button type="button" class="chip-btn conc-kept" @click="concDone(true)">Kept</button>
      <button type="button" class="chip-btn conc-lost" @click="concDone(false)">Lost</button>
    </div>
  </div>
</template>
