<script setup lang="ts">
// Levelling a character up, in one dialog: which class gains the level (or a new one, multiclassing), the hit points
// it adds (the die's average or a typed roll, plus CON), the features that level brings, the subclass when it's due,
// the feat (or Ability Score Improvement) at the class's feat levels, and how many more spells the class gets.
// The subclass is picked as in the creator (its features up to the new level and their spells beside the list); the
// spells the new features give (Domain Spells) and what they'll ask to choose are listed before the level is taken.
// Choices the new features ask for are made in the dialog too, right after (or later, from "to pick" on the sheet).
import { ask } from '../../app/ask'
import { stripSource } from '../../model/text'
import Dropdown from '../ui/Dropdown.vue'
import HitDieChoice from './HitDieChoice.vue'
import { hpGain, hpMode } from '../../character/hitPoints'
import SkillGrid from './SkillGrid.vue'
import { pickFrame } from '../../character/skillFrames'
import { computed, ref, watch } from 'vue'
import ModalFrame from '../ui/ModalFrame.vue'
import type { CharacterSheet, ClassLine, Entry, Spellbook } from '../../model/types'
import { classesOf, totalLevel } from '../../model/classes'
import { EPIC_BOON_LEVEL, basicsOf, hitDieOf, multiclassOf, subclassLevelOf, dieOf, classEntry, classOptionsFor, className, castsByCheck, knownTiersAt } from '../../character/classRules'
import { bonusApplied, bonusOpen, type BonusChoice } from '../../character/abilityBonus'
import { byType, entries, get } from '../../data/store'
import { castingAbility, maxHpOf, skillLevel, spellStats } from '../../character/sheet'
import { classSlotsAt } from '../../spells/slots'
import MarkdownView from '../entry/MarkdownView.vue'
import FeatureChoices from './FeatureChoices.vue'
import { editSheet, profsToEdit, sheetToEdit } from '../../character/sheetData'
import { SKILLS, mod, ABILITY_KEYS, ORD } from '../../model/dnd'
import { itemNamed } from '../../entries/lookup'
import { featsAllowed, forPreset, levelCap, profFor, rule, term } from '../../rules/rules'
import { gearTotals, scoreWith, sum } from '../../character/effects'
import { choiceOpen, featBonusFor, speciesTraits, isToolKind } from '../../character/species'
import { traitsOf } from '../../model/traits'
import { applyFeat, featGroups as featGroups_, featLacks } from '../../character/feats'
import { changed } from '../../data/edit'
import { renderInline } from '../../text/markdown'
import FeatScoreTable from './FeatScoreTable.vue'
import EntryLink from '../entry/EntryLink.vue'
import WzChooser, { type ChooserItem } from '../wizard/WzChooser.vue'
import { phone } from '../../app/shell'
import WizardPage from '../world/WizardPage.vue'
import { byLevel, choiceCandidates, choiceWords, howText } from '../../character/species'
import type { Trait } from '../../model/types'

const props = defineProps<{ pc: Entry; s: CharacterSheet }>()
const emit = defineEmits<{ close: [] }>()

const lines = computed(() => classesOf(props.pc))
const total = computed(() => totalLevel(props.pc))
const main = computed(() => [...lines.value].sort((a, b) => b.level - a.level)[0])
/** The class gaining the level: one the character has, or a new one. */
const cls = ref<string>(main.value?.class ?? '')
const line = computed<ClassLine | undefined>(() => lines.value.find(l => l.class === cls.value))
// a new class only when the ruleset allows multiclassing (or the character has no class yet)
const others = computed(() => (lines.value.length && rule('multiclassing', props.pc) === 'off' ? [] : classOptionsFor(props.pc).filter(o => !lines.value.some(l => l.class === o.id))))
const label = (id: string) => className(id)
const newLevel = computed(() => (line.value?.level ?? 0) + 1)

// ---- hit points ----
const die = computed(() => (line.value ? dieOf(line.value) : cls.value ? hitDieOf(cls.value) : props.s.hitDie || 'd8'))
const size = computed(() => Number(die.value.replace(/\D/g, '')) || 8)
const con = computed(() => mod(scoreWith(props.s, 'con', gearTotals(props.pc, props.s))))
/** What rolls the level's hit points with advantage (a Dwarf's Stout), if anything. */
const hpAdv = computed(() => gearTotals(props.pc, props.s).hpRollAdv)
/** The roll (HitDieChoice): undefined the average, null rolled but not typed yet. */
const roll = ref<number | null | undefined>(undefined)
/** What the level adds, as the Ruleset counts it (hitPoints.ts); null while a roll is missing. */
/** The CON modifier the level adds: none after level 1 where only level 1 counts it (Shadowdark). */
const conAdds = computed(() => (rule('hpCon', props.pc) === 'first' ? 0 : con.value))
const gain = computed(() => hpGain(hpMode(props.pc), roll.value, size.value, conAdds.value))

// ---- subclass and features ----
const subclasses = computed(() => forPreset((byType.value.get('subclass') ?? []).filter(e => e.fields.class === cls.value), props.pc).sort((a, b) => a.name.localeCompare(b.name)))
const needsSub = computed(() => newLevel.value === subclassLevelOf(cls.value) && !line.value?.subclass && subclasses.value.length > 0)
const sub = ref('')
const subId = computed(() => line.value?.subclass ?? (needsSub.value ? sub.value : ''))
const features = computed(() => [classEntry(cls.value), get(subId.value || undefined)].flatMap(e => (e ? traitsOf(e).filter(t => (t.level ?? 1) === newLevel.value).map(t => ({ from: e, t })) : [])))
/** The subclasses as the creator lists them: how many features each has up to the new level. */
const subItems = computed<ChooserItem[]>(() => subclasses.value.map(e => {
  const n = traitsOf(e).filter(t => (t.level ?? 1) <= newLevel.value).length
  return { id: e.id, label: e.name, hint: `${n} feature${n === 1 ? '' : 's'}` }
}))
/** The spells the class's and subclass's features give at the new level (Domain Spells at Cleric 5), by feature, and
 * by each option of a feature's choice that brings its own (Circle of the Land: Arid Land's, Polar Land's…). */
const featSpells = computed(() => [classEntry(cls.value), get(subId.value || undefined)].flatMap(e => (e ? traitsOf(e) : []).flatMap(t =>
  [{ name: t.name, spells: t.spells }, ...(t.choice?.options ?? []).map(o => ({ name: `${t.name}, ${o.name}`, spells: o.spells }))].map(x => ({
    key: `${e!.id}.${x.name}`, name: x.name, from: e!,
    spells: (x.spells ?? []).filter(sp => sp.how !== 'known' && (sp.from ?? t.level ?? 1) === newLevel.value),
  })))).filter(x => x.spells.length))
/** What a new feature will ask to choose, in a line: "1 option: Archery, Defense, Dueling…" (the list when short). */
function choiceLine_(t: Trait) {
  const c = t.choice
  if (!c) return ''
  const n = byLevel(c.steps, newLevel.value, c.count ?? 1)
  if (!n) return ''
  const all = choiceCandidates(c, props.pc)
  const fits = c.kind === 'option' ? all.filter(o => (c.options?.find(x => x.id === o.id)?.needs?.level ?? 0) <= newLevel.value) : all
  return `${n} ${choiceWords(c, n)}${fits.length && fits.length <= 12 ? `: ${fits.map(o => o.label).join(', ')}` : fits.length ? ` (${fits.length} to choose from)` : ''}`
}
/** The new features' choice lines, worked out once (a spell choice looks through every spell). */
const choiceLines = computed(() => new Map(features.value.map(f => [f.t, choiceLine_(f.t)])))
const choiceLine = (t: Trait) => choiceLines.value.get(t) ?? ''

// ---- feat ----
const featLevels = computed(() => (cls.value ? basicsOf(cls.value).featLevels : undefined) ?? [4, 8, 12, 16, 19])
const featDue = computed(() => rule('feats', props.pc) !== 'none' && featLevels.value.includes(newLevel.value))
const boon = computed(() => newLevel.value === EPIC_BOON_LEVEL)
/** Why a feat can't be taken now (feats.ts): the level it needs, the feats it needs, already taken, the scores. */
/** Why each feat doesn't fit yet, worked out once per render of the list (not twice per option). */
const lacksAll = computed(() => new Map((byType.value.get('feat') ?? []).map(f => [f.id, featLacks(props.pc, props.s, f, total.value + 1, a => scoreNow(a))])))
const lacks = (f: Entry) => lacksAll.value.get(f.id) ?? featLacks(props.pc, props.s, f, total.value + 1, a => scoreNow(a))
/** The feats on offer, by kind (Epic Boons at 19). */
const featGroups = computed(() => featGroups_(boon.value, false, props.pc))
const featNote = (f: Entry) => (lacks(f) ? ` (${lacks(f)})` : f.fields.prerequisite ? ` (${f.fields.prerequisite})` : '')
const feat = ref('')
const choice = ref<BonusChoice>({ picks: [] })
const featBonus = computed(() => featBonusFor(get(feat.value || undefined), props.s.saves))
/** The scores as they are now on the sheet (before what the increase adds). */
/** What the scores feed now, for the feat's table: hit points, the spellcasting. */
const castNow = computed(() => castingAbility(props.pc, props.s))
const spellNow = computed(() => (castNow.value ? spellStats(props.pc, castNow.value) : undefined))
const baseScores = computed(() => Object.fromEntries(ABILITY_KEYS.map(a => [a, props.s.abilities[a] ?? 10])) as Record<(typeof ABILITY_KEYS)[number], number>)

// ---- multiclassing: the scores it asks for, and what the new class brings ----
const isNew = computed(() => !!cls.value && !line.value && lines.value.length > 0)
const mc = computed(() => (isNew.value ? multiclassOf(cls.value) : undefined))
const scoreNow = (a: string) => scoreWith(props.s, a as (typeof ABILITY_KEYS)[number], gearTotals(props.pc, props.s))
const needText = (c: string) => { const m = multiclassOf(c); return m ? `${label(c)} ${m.primary.map(a => a.toUpperCase()).join(m.any ? ' or ' : ' + ')} 13` : '' }
/** What the classes ask for and the character lacks: "Wizard: INT 13 (has 10)". */
const prereqs = computed(() => {
  if (!isNew.value || rule('multiclassing', props.pc) === 'free') return []
  const need = (c: string) => {
    const m = multiclassOf(c)
    if (!m) return ''
    const short = (a: string) => `${a.toUpperCase()} 13 (has ${scoreNow(a)})`
    const low = m.primary.filter(a => scoreNow(a) < 13)
    if (m.any ? low.length < m.primary.length : !low.length) return ''
    return `${label(c)}: ${m.any ? m.primary.map(short).join(' or ') : low.map(short).join(', ')}`
  }
  return [cls.value, ...lines.value.map(l => l.class)].map(need).filter(Boolean)
})
const allowAnyway = ref(false)
const mcSkills = ref<string[]>([])
const mcInstrument = ref('')
// another class looked at: its multiclass picks, the GM's OK and the feat's scores start over
watch(cls, () => { mcSkills.value = []; mcInstrument.value = ''; allowAnyway.value = false; choice.value = { picks: [] } })
/** The new class's skills on the skill grid: only its list, its count; the picks show as they'll be. */
const mcFrame = computed(() => {
  const from = (cls.value ? basicsOf(cls.value).skills?.from : undefined) ?? []
  const f = pickFrame({
    candidates: from.length ? from : SKILLS.map(x => x.name), picked: mcSkills.value, count: mc.value?.skills ?? 0, prof: profFor(newLevel.value, props.pc),
    levelOf: n => skillLevel(props.pc, props.s, n),
    toggle: n => { mcSkills.value = mcSkills.value.includes(n) ? mcSkills.value.filter(x => x !== n) : [...mcSkills.value, n] },
  })
  return { ...f, level: (n: string) => (mcSkills.value.includes(n) ? Math.max(1, skillLevel(props.pc, props.s, n)) : undefined) }
})
const instruments = computed(() => entries.value.filter(isToolKind).sort((a, b) => a.name.localeCompare(b.name)))
const gains = computed(() => (mc.value ? [...mc.value.armor.map(x => (x === 'Shield' ? 'Shields' : get(x)?.name ?? `${x} armor`)), ...mc.value.weapons.map(x => `${x} weapons`), ...mc.value.tools.map(t => get(t)?.name ?? t)] : []))
const pickFeat = (id: string) => { feat.value = id; choice.value = { picks: [] } }

// ---- spells: what the class's table gives at the new level ----
/** A check caster's spells known per tier: before and at the new level, where they change. */
const tierGains = computed(() => {
  if (!castsByCheck(cls.value)) return []
  const was = newLevel.value > 1 ? knownTiersAt(cls.value, newLevel.value - 1) : [], now = knownTiersAt(cls.value, newLevel.value)
  return now.map((n, i) => ({ tier: i + 1, was: was[i] ?? 0, now: n })).filter(x => x.now !== x.was)
})
const spells = computed(() => {
  const r = cls.value ? basicsOf(cls.value) : undefined
  if (castsByCheck(cls.value) || (!r?.cantrips && !r?.prepared)) return undefined
  const was = (l?: number[]) => (newLevel.value > 1 ? l?.[newLevel.value - 2] ?? 0 : 0), now = (l?: number[]) => l?.[newLevel.value - 1] ?? 0
  // more cantrips from features (Thaumaturge, Magician): the numbers match the Spellbook's
  const more = sum(gearTotals(props.pc, props.s).cantrips)
  return {
    cantrips: [was(r.cantrips) + (r.cantrips ? more : 0), now(r.cantrips) + (r.cantrips ? more : 0)] as const,
    prepared: [was(r.prepared), now(r.prepared)] as const,
    book: r.spellbook ? (newLevel.value === 1 ? r.spellbook : 2) : 0,
  }
})

// ---- what grows at the new level: more picks (invocations, Metamagic), a scaling value, pact slots ----
const atStep = <T,>(steps: [number, T][] | undefined, l: number) => steps?.filter(([x]) => x <= l).at(-1)?.[1]
const grows = computed(() => {
  const n = newLevel.value, out: string[] = []
  for (const e of [classEntry(cls.value), get(subId.value || undefined)]) {
    for (const t of e ? traitsOf(e) : []) {
      if ((t.level ?? 1) >= n) continue // a new feature is listed above
      const c0 = atStep(t.choice?.steps, n - 1), c1 = atStep(t.choice?.steps, n)
      if (c1 != null && c1 !== c0) out.push(`${t.name}: ${c0 ?? 0} → ${c1}`)
      const s0 = atStep(t.scale?.steps, n - 1), s1 = atStep(t.scale?.steps, n)
      if (s1 != null && s1 !== s0) out.push(`${t.scale!.label || t.name}: ${s0 ?? '—'} → ${s1}`)
      const u0 = atStep(t.uses?.steps, n - 1), u1 = atStep(t.uses?.steps, n)
      if (u1 != null && u1 !== u0) out.push(`${t.name} uses: ${u0 ?? 0} → ${u1}`)
    }
  }
  if (basicsOf(cls.value).caster === 'pact' && n > 1) {
    const a = classSlotsAt('pact', n - 1).pact!, b = classSlotsAt('pact', n).pact!
    if (a.count !== b.count || a.level !== b.level) out.push(`Pact slots: ${a.count} × ${ORD[a.level]} → ${b.count} × ${ORD[b.level]}`)
  }
  return out
})
/** A feature's text: its first paragraph, the rest folded. */
const firstPara = (t: string) => t.split(/\n\s*\n/)[0]
const restOf = (t: string) => t.split(/\n\s*\n/).slice(1).join('\n\n')
/** After the level is taken: the choices it opened, made here before closing. */
const phase = ref<'level' | 'choices'>('level')

// ---- what's still missing ----
/** What the level can't be taken without: the class and its hit points. */
const needed = computed(() => [
  !cls.value && 'a class',
  gain.value == null && (roll.value != null ? `a roll from 1 to ${size.value} (${roll.value} isn't one)` : `a roll from 1 to ${size.value}`),
].filter(Boolean) as string[])
/** Everything still to pick: what's needed, and what can be picked later on the sheet (asked before levelling up). */
const open = computed(() => [
  ...needed.value,
  needsSub.value && !sub.value && 'a subclass',
  featDue.value && !feat.value && (boon.value ? 'an Epic Boon' : 'a feat'),
  featDue.value && feat.value && bonusOpen(featBonus.value, choice.value) > 0 && 'the feat’s ability scores',
  prereqs.value.length > 0 && !allowAnyway.value && 'the multiclassing scores (or the GM’s OK)',
  !!mc.value?.skills && mcSkills.value.length < mc.value.skills && `${mc.value.skills - mcSkills.value.length} skill`,
  !!mc.value?.instruments && !mcInstrument.value && 'a musical instrument',
].filter(Boolean) as string[])

async function apply() {
  if (needed.value.length || total.value >= levelCap(props.pc)) return
  const later = open.value.filter(x => !needed.value.includes(x))
  if (later.length && !(await ask({ title: 'Level up anyway?', text: `Still to pick: ${later.join(', ')}.\n\nThey can be picked later on the sheet (its Edit page, or "to pick").`, yes: 'Level up', no: 'Keep picking' }))) return
  const pc = props.pc
  // what was picked, taken before the class line changes (the dialog's numbers follow the class level)
  const hp = gain.value!, takeFeat = featDue.value && feat.value ? get(feat.value) : undefined, epic = boon.value
  const add = bonusApplied(featBonus.value, choice.value), sp = spells.value
  const brings = mc.value, skills = [...mcSkills.value], instrument = mcInstrument.value
  // max HP before: the current HP goes up by what the maximum does (the level's HP, a per-level bonus, a higher CON)
  const maxBefore = maxHpOf(pc, sheetToEdit(pc))
  // the class line
  const l: ClassLine[] = JSON.parse(JSON.stringify(lines.value))
  const at = l.find(x => x.class === cls.value)
  if (at) { at.level += 1; if (needsSub.value && sub.value) at.subclass = sub.value }
  else l.push({ class: cls.value, level: 1 })
  pc.fields.classLevels = l
  delete pc.fields.level
  // XP that starts over with each level (Shadowdark): back to 0
  const xpRestart = rule('experience', pc) === 'level10'
  editSheet(pc, s => {
    if (xpRestart) delete s.xp
    // hit points: the level's (a sheet without a maximum keeps none); a higher CON from the feat below adds the
    // difference for every level by itself (sheet.ts baseMaxHp), this one included
    if (s.maxHp != null) s.maxHp += hp
    // the feat: its ability increases go into the scores (at most 20); a named feat is listed with the features
    if (takeFeat) {
      applyFeat(s, takeFeat, add, epic)
    }
    // a new class's proficiencies (multiclassing)
    if (brings) {
      const p = profsToEdit(s)
      const addTo = (l: string[], xs: string[]) => { for (const x of xs) if (!l.includes(x)) l.push(x) }
      addTo(p.armor, brings.armor)
      addTo(p.weapons, brings.weapons)
      for (const t of [...brings.tools, ...(instrument ? [instrument] : [])]) {
        const id = get(t)?.type === 'item' ? t : itemNamed(t)?.id
        if (id) addTo(p.tools, [id]); else p.other = [p.other, t].filter(Boolean).join(', ')
      }
      for (const sk of skills) s.skills[sk] ??= 1
    }
    // spells: more to prepare, and a wizard's two new spellbook spells are theirs to pick in the Spellbook
    if (sp) {
      const book: Spellbook = s.spellbook ?? { slots: Array.from({ length: 9 }, () => ({ max: 0, used: 0 })), known: [], prepared: [], always: [] }
      const [was, now] = sp.prepared
      if (now !== was) book.preparedMax = (book.preparedMax ?? was) + (now - was)
      s.spellbook = book
    }
  })
  // the current HP goes up by as much as the maximum did
  editSheet(pc, s => {
    const after = maxHpOf(pc, s)
    if (s.hp != null && after != null && maxBefore != null) s.hp = Math.min(after, s.hp + Math.max(0, after - maxBefore))
  })
  changed(pc)
  // choices the new level opened (an invocation, Expertise, a mastery): made here, then done
  const pending = speciesTraits(pc, sheetToEdit(pc)).some(a => a.active && choiceOpen(a))
  if (pending) phase.value = 'choices'
  else emit('close')
}
/** Picks made here that closing would lose. */
const dirty = () => roll.value != null || !!sub.value || !!feat.value || mcSkills.value.length > 0 || !!mcInstrument.value || choice.value.picks.length > 0 || cls.value !== (main.value?.class ?? '')
</script>

<template>
  <ModalFrame class="levelup" :class="{ 'lu-wide': needsSub }" aria-label="Level up" :title="phase === 'choices' ? `Level ${total}: its choices` : `Level up to ${total + 1}`" :dirty="dirty" ask="Close the level-up? The picks made here are lost." @close="emit('close')">
    <FeatureChoices v-if="phase === 'choices'" :pc="pc" :s="s" />
    <template v-else>
    <section>
      <h3>Class</h3>
      <Dropdown v-model="cls" aria-label="Class gaining the level" @change="sub = ''; feat = ''">
        <option v-for="l in lines" :key="l.class" :value="l.class">{{ label(l.class) }} {{ l.level }} → {{ l.level + 1 }}</option>
        <optgroup v-if="others.length" label="A new class (multiclassing)">
          <option v-for="o in others" :key="o.id" :value="o.id">{{ o.label }} 1</option>
        </optgroup>
      </Dropdown>
      <template v-if="isNew">
        <div v-if="prereqs.length" class="lu-warn small">
          <b>Multiclassing needs 13 in each class's main score:</b>
          <ul><li v-for="p in prereqs" :key="p">{{ p }}</li></ul>
          <label><input v-model="allowAnyway" type="checkbox" /> The GM allows it anyway</label>
        </div>
        <p v-else-if="rule('multiclassing', pc) !== 'free'" class="small muted">Meets the multiclassing scores ({{ [cls, ...lines.map(l => l.class)].map(needText).filter(Boolean).join(', ') }}).</p>
        <p v-if="!multiclassOf(cls)" class="small muted">{{ label(cls) }} has no multiclassing rules here; add its proficiencies on the Edit page.</p>
        <p v-else class="small">Gains: {{ gains.join(', ') || 'no armor, weapon or tool proficiencies' }}</p>
        <div v-if="mc?.skills" class="lu-pick">
          <span class="small">Skill{{ mc.skills === 1 ? '' : 's' }} from {{ label(cls) }} ({{ mcSkills.length }}/{{ mc.skills }}):</span>
          <SkillGrid compact no-saves :pc="pc" :s="s" :prof="profFor(newLevel, pc)" :frame="mcFrame" :class="{ 'wz-todo': mcSkills.length < mc.skills }" />
        </div>
        <div v-if="mc?.instruments" class="lu-pick">
          <span class="small">Musical instrument:</span>
          <Dropdown v-model="mcInstrument" aria-label="Musical instrument">
            <option value="">Pick one…</option>
            <option v-for="e in instruments" :key="e.id" :value="e.id">{{ e.name }}</option>
          </Dropdown>
        </div>
      </template>
    </section>

    <section>
      <h3>Hit points</h3>
      <HitDieChoice v-model="roll" :die="die" :con="conAdds" :no-con="rule('hpCon', pc) === 'first'" :mode="hpMode(pc)" :adv="hpAdv" />
    </section>

    <!-- the subclass as in the creator: the list, and beside it the one looked at (its features up to the new level,
         their spells); clicking the picked one again leaves it unpicked. A phone: the creator's boxes (.wz-parea), a tap
         opens one as a page with its Take button -->
    <section v-if="needsSub" :class="{ 'wz-parea': phone }">
      <h3>{{ term('subclass', pc) }}</h3>
      <WzChooser :items="subItems" :picked="sub || null" toggles :label="term('subclass', pc, 'Plural')" :need="!sub" :intro="`Click ${term('subclass', pc, 'a')} on the left to see what it gives; clicking takes it.`" @pick="id => (sub = sub === id ? '' : id)">
        <template #detail="{ item, picked }">
          <p v-if="!picked" class="small muted wz-ch-hint-line">Click {{ item.label }} on the left to take it.</p>
          <WizardPage v-if="get(item.id)" :e="get(item.id)!" :title="item.label" :level="newLevel" :who="pc" />
        </template>
      </WzChooser>
    </section>

    <section>
      <h3>New features</h3>
      <ul v-if="features.length" class="lu-feats">
        <li v-for="f in features" :key="f.from.id + f.t.name"><b>{{ f.t.name }}</b> <span class="muted small">· {{ f.from.name }}</span>
          <div v-if="f.t.text" class="small lu-text"><MarkdownView :source="firstPara(String(f.t.text))" />
            <details v-if="restOf(String(f.t.text))" class="lu-more"><summary class="small">more</summary><MarkdownView :source="restOf(String(f.t.text))" /></details></div>
          <div v-if="choiceLine(f.t)" class="small lu-asks"><span class="muted">Asks for</span> {{ choiceLine(f.t) }}</div></li>
      </ul>
      <p v-else-if="!grows.length" class="muted small">None listed for {{ label(cls) }} {{ newLevel }}<template v-if="!classEntry(cls)"> (the world has no class entry for it)</template>.</p>
      <ul v-if="grows.length" class="plain small lu-grows"><li v-for="g in grows" :key="g">{{ g }}</li></ul>
      <p class="muted small">Choices they ask for come right after Level up.</p>
    </section>

    <section v-if="featDue">
      <h3>{{ boon ? 'Epic Boon' : featsAllowed(pc) ? `${term('feat', pc)} or Ability Score Improvement` : 'Ability Score Improvement' }}</h3>
      <p v-if="!boon && !featsAllowed(pc)" class="muted small">This world's Ruleset allows only the Ability Score Improvement here, not other {{ term('feat', pc, 'plural') }}.</p>
      <Dropdown :value="feat" :aria-label="term('feat', pc)" @change="pickFeat(($event.target as HTMLSelectElement).value)">
        <option value="">Pick one…</option>
        <optgroup v-for="g in featGroups" :key="g.kind" :label="g.label">
          <option v-for="f in g.list" :key="f.id" :value="f.id" :disabled="!!lacks(f)">{{ f.name }}{{ featNote(f) }}</option>
        </optgroup>
      </Dropdown>
      <p v-if="feat" class="small"><EntryLink :id="feat" /><template v-if="get(feat)?.fields.prerequisite"> · <i>{{ get(feat)?.fields.prerequisite }}</i></template> <span class="muted" v-html="renderInline(stripSource(get(feat)?.fields.summary))" /></p>
      <FeatScoreTable v-if="featBonus" :key="feat" v-model="choice" :bonus="featBonus" :before="baseScores" :pc="pc" :s="s" :prof="profFor(total, pc)" :level="total"
                      :hp="maxHpOf(pc, s)" :casting="castNow" :spell="spellNow" :primary="multiclassOf(cls)?.primary" />
    </section>

    <!-- the spells the features give at this level: what they are, before taking them -->
    <section v-if="featSpells.length">
      <h3>Spells from features</h3>
      <ul class="plain small lu-feat-spells">
        <li v-for="f in featSpells" :key="f.key"><b>{{ f.name }}</b> <span class="muted">· {{ f.from.name }}:</span>{{ ' ' }}
          <template v-for="(x, i) in f.spells" :key="x.spell"><template v-if="i">, </template><EntryLink :id="x.spell" /> <span class="muted">({{ howText(x) }})</span></template></li>
      </ul>
    </section>
    <section v-if="tierGains.length">
      <h3>Spells</h3>
      <ul class="plain small">
        <li v-for="g in tierGains" :key="g.tier">Tier {{ g.tier }} spells known: {{ g.was }} → <b>{{ g.now }}</b> (learn {{ g.now - g.was }} in the Spellbook)</li>
      </ul>
    </section>
    <section v-if="spells">
      <h3>Spells</h3>
      <ul class="plain small">
        <li v-if="spells.cantrips[1] !== spells.cantrips[0]">Cantrips: {{ spells.cantrips[0] }} → <b>{{ spells.cantrips[1] }}</b> (learn {{ spells.cantrips[1] - spells.cantrips[0] }} in the Spellbook)</li>
        <li v-if="spells.prepared[1] !== spells.prepared[0]">Prepared spells: {{ spells.prepared[0] }} → <b>{{ spells.prepared[1] }}</b></li>
        <li v-if="spells.book">Spellbook: add {{ spells.book }} spells</li>
        <li class="muted">Spell slots follow the class levels by themselves.</li>
      </ul>
    </section>

    </template>
    <template #foot>
      <template v-if="phase === 'choices'"><span class="muted small">These can also be made later, from "to pick" on the sheet.</span><span class="spacer" /><button class="primary" @click="emit('close')">Done</button></template>
      <template v-else>
        <span v-if="open.length" class="muted small">Still to pick: {{ open.join(', ') }}</span>
        <span class="spacer" />
        <button @click="emit('close')">Cancel</button>
        <button class="primary" :disabled="needed.length > 0" :title="needed.length ? `Needs ${needed.join(' and ')}` : open.length ? 'Some picks are still open: asks first' : undefined" @click="apply">Level up</button>
      </template>
    </template>
  </ModalFrame>
</template>
