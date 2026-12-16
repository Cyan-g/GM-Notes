<script setup lang="ts">
// The Edit page's bar at the top of a character's sheet: what the sheet works out, in one line (level, proficiency,
// AC, speed, initiative, passive perception, the spell save DC or spellcasting check), and below it what's set by hand:
// the level and hit die (without a class), max HP with the dice's average beside it, AC, speed and size.
// Split out of CharacterSheet.vue.
import Dropdown from '../ui/Dropdown.vue'
import { useReadOnly } from '../../composables/useReadOnly'
import { computed } from 'vue'
import type { CharacterSheet, Entry } from '../../model/types'
import { DICE, classesOf } from '../../model/classes'
import { casterOf, castsByCheck, dieOf } from '../../character/classRules'
import { changed } from '../../data/edit'
import { armorClass, baseMaxHp, castingAbility, initiative, levelOf, passivePerception, setMaxHp, speedOf, baseSpeed } from '../../character/sheet'
import { sheetToEdit } from '../../character/sheetData'
import { dieSize, mod, signed, type Ability } from '../../model/dnd'
import { gearTotals, scoreWith, sum } from '../../character/effects'
import { distanceBand, term, profFor, rule } from '../../rules/rules'
import { speciesSizes } from '../../character/species'
import { inputNumberOrNone } from '../../app/dom'

const props = defineProps<{ pc: Entry; s: CharacterSheet }>()
/** Shown only while building; nothing changes in a read-only world, nor on a character that's read-only here. */
const ro = useReadOnly()
const level = computed(() => levelOf(props.pc))
const prof = computed(() => profFor(level.value, props.pc))
/** What the character's preset leaves out: the proficiency bonus, skills. */
const noProf = computed(() => rule('proficiency', props.pc) === 'off')
const noSkills = computed(() => rule('skills', props.pc) === 'none')
/** The walking speed in Shadowdark's distances (close, near, far), where the preset uses them. */
const band = computed(() => (rule('distances', props.pc) === 'bands' ? distanceBand(Number(String(speedOf(props.pc, props.s) ?? '30').match(/\d+/)?.[0] ?? 30)) : ''))
const ac = computed(() => armorClass(props.pc, props.s))
const cast = computed(() => castingAbility(props.pc, props.s))
const classes = computed(() => classesOf(props.pc))
/** Every casting class casts by checks (Shadowdark): a spellcasting check instead of a save DC and spell attack. */
const byChecks = computed(() => { const c = classes.value.filter(l => casterOf(l.class) !== 'none'); return c.length > 0 && c.every(l => castsByCheck(l.class)) })
/** The numbers include what the active gear changes (effects.ts). */
const gt = computed(() => gearTotals(props.pc, props.s))
const scoreOf = (a: Ability) => scoreWith(props.s, a, gt.value)
const initTotal = computed(() => initiative(props.pc, props.s))
const castMod = computed(() => (cast.value ? mod(scoreOf(cast.value)) : 0))
const spellDC = computed(() => 8 + prof.value + castMod.value + sum(gt.value.spellDC))
const spellAtk = computed(() => prof.value + castMod.value + sum(gt.value.spellAttack))
const sizes = computed(() => speciesSizes(props.pc))

function edit(fn: (s: CharacterSheet) => void) {
  if (ro.value) return
  fn(sheetToEdit(props.pc))
  changed(props.pc)
}
/** Feet typed as "35" or "35 ft"; nothing typed (or no number) is none. */
const feet = (ev: Event) => { const m = (ev.target as HTMLInputElement).value.match(/\d+/); return m ? Number(m[0]) : undefined }
/** The typed speed as shown: "35 ft". */
const ft = (n: number | undefined) => (n != null ? `${n} ft` : '')
function setLevel(ev: Event) {
  if (ro.value) return
  const v = inputNumberOrNone(ev)
  if (v == null) delete props.pc.fields.level; else props.pc.fields.level = Math.min(20, Math.max(1, Math.round(v)))
  changed(props.pc)
}

// ---- the hit points the dice give on average (the player may have rolled instead; their call) ----
const avgHp = computed(() => {
  const con = mod(scoreOf('con'))
  const lines = classes.value.length ? classes.value.map(l => ({ die: dieOf(l), n: Number(l.level) || 0 })) : [{ die: props.s.hitDie || 'd8', n: level.value }]
  let total = 0, first = true
  for (const l of lines) for (let k = 0; k < l.n; k++) { total += Math.max(1, (first ? (dieSize(l.die) || 8) : (dieSize(l.die) || 8) / 2 + 1) + con); first = false }
  return total || undefined
})
const avgText = computed(() => {
  const con = mod(scoreOf('con')), first = classes.value[0] ? dieOf(classes.value[0]) : props.s.hitDie || 'd8'
  return `${first} in full at level 1, the average after, ${signed(con)} CON each level`
})
</script>

<template>
  <div class="cs-build">
    <p class="cs-summary small">
      <span>Level <b>{{ level }}</b></span><span v-if="!noProf">Proficiency <b>{{ signed(prof) }}</b></span><span>AC <b>{{ ac.ac }}</b></span><span>Speed <b>{{ speedOf(pc, s) ?? '30 ft' }}</b><template v-if="band"> ({{ band }})</template></span><span>Initiative <b>{{ signed(initTotal) }}</b></span><span v-if="!noSkills">Passive Perception <b>{{ passivePerception(pc, s, prof) }}</b></span><span v-if="cast && byChecks">Spellcasting check <b>{{ signed(spellAtk) }}</b></span><span v-else-if="cast">Spell save DC <b>{{ spellDC }}</b></span>
    </p>
    <div class="cs-set">
      <label v-if="!classes.length"><span>Level</span><input type="number" min="1" max="20" :value="pc.fields.level ?? ''" placeholder="1" @change="setLevel" /></label>
      <label v-if="!classes.length"><span>Hit die</span><Dropdown :value="s.hitDie || 'd8'" @change="edit(x => x.hitDie = ($event.target as HTMLSelectElement).value)"><option v-for="d in DICE" :key="d" :value="d">{{ d }}</option></Dropdown></label>
      <div class="cs-set-hp">
        <label><span>Max HP</span><input type="number" :value="baseMaxHp(pc, s) ?? ''" :placeholder="avgHp ? String(avgHp) : 'max'" title="Maximum HP" @change="edit(x => setMaxHp(pc, x, inputNumberOrNone($event)))" /></label>
        <small v-if="avgHp && baseMaxHp(pc, s) !== avgHp" class="muted" :title="avgText">average {{ avgHp }} <button type="button" class="link-btn" @click="edit(x => setMaxHp(pc, x, avgHp))">use it</button></small>
      </div>
      <label><span>AC</span><input type="number" :value="s.acOverride ?? ''" :placeholder="`auto (${ac.ac})`" title="Type an AC to use instead of the worked-out one" @change="edit(x => x.acOverride = inputNumberOrNone($event))" /></label>
      <label><span>Speed</span><input :value="ft(s.speed)" :placeholder="ft(baseSpeed(pc, s) ?? 30)" @change="edit(x => x.speed = feet($event))" /></label>
      <label v-if="sizes.length > 1" :title="`The ${term('species', pc, 'lower')} lets the player pick its size`"><span>Size</span><Dropdown :value="s.size && sizes.includes(s.size) ? s.size : sizes[0]" @change="edit(x => x.size = ($event.target as HTMLSelectElement).value === sizes[0] ? undefined : ($event.target as HTMLSelectElement).value)"><option v-for="z in sizes" :key="z" :value="z">{{ z }}</option></Dropdown></label>
    </div>
  </div>
</template>
