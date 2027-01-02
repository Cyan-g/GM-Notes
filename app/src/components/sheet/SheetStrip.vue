<script setup lang="ts">
// The play sheet's strip: the numbers looked at most (level with Level up, proficiency, title, alignment, deity, AC,
// speed, initiative beside the abilities, XP, luck or inspiration). What's set by hand while building is on the build
// bar instead. Split out of CharacterSheet.vue.
import { computed } from 'vue'
import type { CharacterSheet, Entry } from '../../model/types'
import { useReadOnly } from '../../composables/useReadOnly'
import { inPanel } from '../../app/shell'
import { addRelation, changed, relationChanged, removeRelation } from '../../data/edit'
import { relationsWith } from '../../data/store'
import { armorClass, baseSpeed, initiative, otherSpeeds, speedOf, untrainedText, xpForNext, countsXp } from '../../character/sheet'
import { sheetOrBlank, sheetToEdit } from '../../character/sheetData'
import { classText, classesOf, totalLevel } from '../../model/classes'
import { get } from '../../data/store'
import { basicsOf } from '../../character/classRules'
import { deitiesFitting } from '../../world/deity'
import { signed } from '../../model/dnd'
import { advOf, breakdown, gearTotals, partsDown, sum, type Part } from '../../character/effects'
import { abilitiesBeside, alignmentsFor, distanceBand, levelCap, profFor, rule } from '../../rules/rules'
import { isShared } from '../../sync/sync'
import AppIcon from '../ui/AppIcon.vue'
import Dropdown from '../ui/Dropdown.vue'
import EntryLink from '../entry/EntryLink.vue'
import { inputNumberOrNone } from '../../app/dom'

const props = defineProps<{ pc: Entry }>()
const emit = defineEmits<{ levelup: [] }>()
const ro = useReadOnly()
const s = computed<CharacterSheet>(() => sheetOrBlank(props.pc))
const gt = computed(() => gearTotals(props.pc, s.value))
const level = computed(() => totalLevel(props.pc))
const prof = computed(() => profFor(level.value, props.pc))
const classes = computed(() => classesOf(props.pc))
const classLabel = computed(() => classText(props.pc, id => get(id)?.name))
const noProf = computed(() => rule('proficiency', props.pc) === 'off')
/** Neither skills nor saves: Initiative is in the strip (the abilities are a small card above the attacks). */
const beside = computed(() => abilitiesBeside(props.pc))
const alignments = computed(() => alignmentsFor(props.pc))
/** The deity the character worships: a "worships" relation (a Priest's, picked in the creator). */
const worships = computed(() => relationsWith(props.pc.id, 'worships', 'out', { current: true })[0])
const deity = computed(() => worships.value?.b)
/** A Deity pick for a class that worships one (its basics say so), or a character who already has one. */
const showDeity = computed(() => !!deity.value || classes.value.some(l => basicsOf(l.class).deity))
/** The deities that go with the character's alignment, and the one they worship whatever it is. */
const deities = computed(() => { const l = deitiesFitting(s.value.alignment), cur = get(deity.value); return cur && !l.includes(cur) ? [...l, cur] : l })
/** Worshipping another deity (or none) replaces the relation. */
function setDeity(id: string) {
  if (id === (deity.value ?? '')) return
  if (worships.value) removeRelation(worships.value.id)
  if (id) relationChanged(addRelation(props.pc.id, id, 'worships'))
}
/** The walking speed in Shadowdark's distances (close, near, far), where the preset uses them. */
const band = computed(() => (rule('distances', props.pc) === 'bands' ? distanceBand(Number(String(speedOf(props.pc, s.value) ?? '30').match(/\d+/)?.[0] ?? 30)) : ''))
const ac = computed(() => armorClass(props.pc, s.value))
const initTotal = computed(() => initiative(props.pc, s.value))
const initAdv = computed(() => advOf(gt.value.initiativeAdv))
const xpNext = computed(() => xpForNext(props.pc))
/** (not in TaleSpire's panel: it's for play, levelling up is in GM Notes) */
const canLevelUp = computed(() => !ro.value && !inPanel && !isShared(props.pc) && classes.value.length > 0 && level.value < levelCap(props.pc))
const levelReady = computed(() => canLevelUp.value && xpNext.value != null && (s.value.xp ?? 0) >= xpNext.value)
/** What inspiration does under the world's rules (Ruleset), for the star's tooltip. */
const inspirationTip = computed(() => (rule('inspiration', props.pc) === 'classic' ? 'Inspiration: spend it for advantage on one attack roll, saving throw or ability check' : 'Heroic Inspiration: spend it to reroll any one die right after rolling it'))
/** A total's tooltip: what it is without gear, then each item's part. */
const tipOf = (total: number, parts: Part[], fmt = signed) => breakdown(`${fmt(total - sum(parts))} without gear`, parts)
const ft = (n: number | undefined) => (n != null ? `${n} ft` : '')
function edit(fn: (s: CharacterSheet) => void) { if (ro.value) return; fn(sheetToEdit(props.pc)); changed(props.pc) }
</script>

<template>
  <div class="cs-strip">
    <div v-if="!classes.length" class="cs-stat"><span>Level</span><b>{{ pc.fields.level ?? 1 }}</b></div>
    <div v-else class="cs-stat" :title="classLabel"><span>Level</span><b v-flash.neutral="level">{{ level }}</b>
      <button v-if="canLevelUp" type="button" class="chip-btn cs-levelup" :class="{ primary: levelReady }" :title="levelReady ? 'Enough XP for the next level' : 'Class, hit points, new features, choices, feat and spells'" @click="emit('levelup')">Level up</button></div>
    <div v-if="!noProf" class="cs-stat"><span>Proficiency</span><b v-flash="prof">{{ signed(prof) }}</b></div>
    <label v-if="alignments.length || s.title" class="cs-stat cs-title" title="The character's title (Shadowdark: from the class's titles by level and alignment)"><span>Title</span><input :value="s.title ?? ''" :disabled="ro" placeholder="—" @change="edit(x => x.title = ($event.target as HTMLInputElement).value.trim() || undefined)" /></label>
    <label v-if="alignments.length || s.alignment" class="cs-stat" title="The character's alignment"><span>Alignment</span><Dropdown :value="s.alignment ?? ''" :disabled="ro" @change="edit(x => x.alignment = ($event.target as HTMLSelectElement).value || undefined)"><option value="">—</option><option v-for="al in alignments" :key="al" :value="al">{{ al }}</option><option v-if="s.alignment && !alignments.includes(s.alignment)" :value="s.alignment">{{ s.alignment }}</option></Dropdown></label>
    <div v-if="showDeity && ro" class="cs-stat cs-deity" title="The deity the character worships"><span>Deity</span><EntryLink v-if="deity" :id="deity" /><template v-else>—</template></div>
    <label v-else-if="showDeity" class="cs-stat cs-deity" title="The deity the character worships (those of their alignment; also a relation on the Edit page)"><span>Deity</span><Dropdown :value="deity ?? ''" @change="setDeity(($event.target as HTMLSelectElement).value)"><option value="">—</option><option v-for="g in deities" :key="g.id" :value="g.id">{{ g.name }}</option></Dropdown></label>
    <div class="cs-stat cs-ac tip" :tabindex="ac.untrained.length ? 0 : undefined" :class="{ warn: ac.untrained.length }" :data-tip="ac.from + (ac.untrained.length ? ` — ${untrainedText('armor', pc, ac.untrained)}` : '')"><span>Armor class<template v-if="ac.untrained.length"> <AppIcon ui="warning" /></template></span><b v-flash="ac.ac" :class="{ 'gear-mod': gt.ac.length }">{{ ac.ac }}</b></div>
    <label class="cs-stat" :class="{ tip: gt.speed.length }" :data-tip="breakdown(`${ft(baseSpeed(pc, s) ?? 30)} without gear`, gt.speed)"><span :class="{ 'gear-mod': gt.speed.length, 'gear-down': partsDown(gt.speed) }">Speed</span><b v-flash="speedOf(pc, s)" class="cs-speed">{{ speedOf(pc, s) ?? ft(baseSpeed(pc, s) ?? 30) }}</b><small v-if="band" class="muted">{{ band }}</small><small v-if="otherSpeeds(pc, s)" class="muted cs-speeds">{{ otherSpeeds(pc, s) }}</small></label>
    <div v-if="beside" class="cs-stat tip" :data-tip="tipOf(initTotal, gt.initiative) ?? 'Initiative: DEX modifier plus any bonus'"><span>Initiative<template v-if="initAdv.tip"> <i class="cs-adv tip" :class="initAdv.mode" :data-tip="initAdv.tip">{{ initAdv.mode ?? '±' }}</i></template></span><b v-flash="initTotal" :class="{ 'gear-mod': gt.initiative.length }">{{ signed(initTotal) }}</b></div>
    <label v-if="countsXp(pc)" class="cs-stat cs-xp" :title="xpNext ? `Level ${level + 1} at ${xpNext.toLocaleString()} XP` : 'Highest level'"><span>XP</span><input v-flash="s.xp ?? 0" type="number" min="0" :value="s.xp ?? ''" placeholder="0" :disabled="ro" @change="edit(x => x.xp = inputNumberOrNone($event) || undefined)" /><small v-if="xpNext" class="muted">/ {{ xpNext.toLocaleString() }}</small></label>
    <label v-if="rule('inspiration', pc) === 'luck'" class="cs-stat cs-luck" title="Luck tokens: spend one to reroll any roll you just made"><span>Luck tokens<small v-if="(s.luck ?? 0) > 1 && rule('luckMax', pc) === 'one'" class="warn-text" title="The Ruleset allows one luck token at a time"> · 1 at a time</small></span><input v-flash="s.luck ?? 0" type="number" min="0" :value="s.luck ?? 0" :disabled="ro" @change="edit(x => x.luck = inputNumberOrNone($event) || undefined)" /></label>
    <button v-else-if="rule('inspiration', pc) !== 'off'" class="cs-stat cs-insp" :class="{ on: s.inspiration }" :disabled="ro" :title="inspirationTip" @click="edit(x => x.inspiration = !x.inspiration || undefined)"><span>{{ rule('inspiration', pc) === 'heroic' ? 'Heroic Inspiration' : 'Inspiration' }}</span><b><AppIcon ui="star" :class="{ off: !(s.inspiration) }" /></b></button>
  </div>
</template>
