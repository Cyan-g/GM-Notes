<script setup lang="ts">
// The character's six abilities with their saving throws and skills, the same everywhere: each skill with ○ not
// proficient, ● proficient, ◉ expertise, its number and where it comes from. What can be clicked, and what a click does,
// is the frame's (skillFrames.ts): free on the sheet's edit mode, only a step's or a choice's own picks elsewhere, the
// rest shown but locked. `compact`: one line per skill in six narrow columns (a choice, the level-up); otherwise the
// sheet's cards. The sheet puts its own parts in through the slots (the score field, the save button, the foot, a
// skill's advantage marker) and its numbers through `bonusOf`/`levelOf`.
// On a phone, a choice (`compact`) lists only the skills it can pick, a big row each, and the whole grid waits behind
// "See all skills". The creator's skills (`pickList`) are all 18 as boxes four to a row: its picks bright, the rest
// dimmed, those another part gives (the background) dashed.
import { computed, ref } from 'vue'
import { phone } from '../../app/shell'
import type { CharacterSheet, Entry } from '../../model/types'
import { ABILITIES, SKILLS, mod, signed, type Ability } from '../../model/dnd'
import { saveBonus, score, skillBonus, skillLevel } from '../../character/sheet'
import type { SkillFrame } from '../../character/skillFrames'

const props = defineProps<{
  /** The character and its sheet (the creator's draft: its draft character). */
  pc: Entry | undefined; s: CharacterSheet; prof: number; frame?: SkillFrame; compact?: boolean
  /** Where a skill the character has comes from, for its hover ("Acolyte"). */
  from?: (name: string) => string | undefined
  /** The sheet's own numbers (with what it's editing), when they differ from the stored sheet's. */
  levelOf?: (name: string) => number
  bonusOf?: (name: string) => number
  /** Hover tips on a skill's bonus (what adds to it) on the sheet. */
  bonusTip?: (name: string) => string | undefined
  /** Whether a skill's bonus is lowered (a penalty): drawn in the danger colour. */
  bonusDown?: (name: string) => boolean
  /** Leave out the saving throw line (a choice that's about skills only, or a preset without saves). */
  noSaves?: boolean
  /** Leave out the skills (a preset without skills: checks are plain ability checks). */
  noSkills?: boolean
  /** A choice, though not compact (the creator's skills): on a phone, every skill as a box (compact ones list their picks). */
  pickList?: boolean
}>()
const MARK = ['○', '●', '◉']
const LEVEL = ['not proficient', 'proficient', 'expertise']
const skillsOf = (a: Ability) => SKILLS.filter(x => x.ability === a)
const baseLevel = (n: string) => props.levelOf?.(n) ?? skillLevel(props.pc, props.s, n)
/** The level shown: the frame's (picks not on the sheet yet), else the sheet's. */
const levelShown = (n: string) => props.frame?.level?.(n) ?? baseLevel(n)
const bonusShown = (n: string) => (props.bonusOf?.(n) ?? skillBonus(props.pc, props.s, n, props.prof)) + (levelShown(n) - baseLevel(n)) * props.prof
const act = (n: string) => props.frame?.act(n)
function title(n: string) {
  const parts = [`${n}: ${LEVEL[levelShown(n)] ?? ''}`]
  const f = props.from?.(n)
  if (f && levelShown(n)) parts.push(`from ${f}`)
  const a = act(n), why = props.frame?.why?.(n)
  if (a) parts.push(a.label + (a.gain ? ` (${signed(bonusShown(n) + a.gain)})` : ''))
  else if (why) parts.push(why)
  return parts.join(' · ')
}
const locked = computed(() => !props.frame)
/** On a phone, a choice's skills as a list of what it can pick (and what it picked); the grid behind a button. */
const listed = computed(() => phone.value && !!props.frame && !props.noSkills && (props.compact || props.pickList))
const pickable = computed(() => props.pickList ? SKILLS : SKILLS.filter(x => !!act(x.name) || !!props.frame?.mark?.(x.name)))
/** Proficient through something else (the background, the species): not this choice's to change. */
const given = (n: string) => !act(n) && !props.frame?.mark?.(n) && levelShown(n) > 0
const shortOf = (a: Ability) => ABILITIES.find(x => x.key === a)?.short ?? ''
const allShown = ref(false)
</script>

<template>
  <!-- in a wrapper the compact columns follow (six, three or two by its width, never one left over) -->
  <div class="sg-wrap" :class="{ compact }">
  <template v-if="listed">
    <div class="skp-list" :class="{ 'skp-boxes': pickList }" role="group" aria-label="Skills to pick">
      <button v-for="sk in pickable" :key="sk.name" type="button" class="skp-row" :class="{ on: levelShown(sk.name) > 0, given: given(sk.name), [`sg-${frame?.mark?.(sk.name)}`]: !!frame?.mark?.(sk.name) }"
              :disabled="!act(sk.name)" :aria-pressed="levelShown(sk.name) > 0" :title="title(sk.name)" @click="act(sk.name)?.go()">
        <span class="cs-dot">{{ MARK[levelShown(sk.name)] ?? '○' }}</span>
        <span class="skp-name">{{ sk.name }} <small class="muted">{{ shortOf(sk.ability) }}</small></span>
        <b>{{ signed(bonusShown(sk.name)) }}</b>
        <small v-if="act(sk.name)?.gain" class="sg-then">→ {{ signed(bonusShown(sk.name) + act(sk.name)!.gain!) }}</small>
      </button>
      <p v-if="!pickable.length" class="muted small">No skills to pick here.</p>
    </div>
    <button v-if="!pickList" type="button" class="link-btn skp-all" :aria-expanded="allShown" @click="allShown = !allShown">{{ allShown ? 'Hide all skills' : 'See all skills' }}</button>
  </template>
  <section class="cs-abilities skill-grid" :class="{ compact, locked, 'skp-hidden': listed && !allShown }">
    <div v-for="a in ABILITIES" :key="a.key" class="cs-ability">
      <div class="cs-ab-head">
        <span class="cs-short" :title="a.label">{{ a.short }}</span>
        <slot name="mod" :a="a.key"><b class="cs-mod">{{ signed(mod(score(pc, s, a.key))) }}</b></slot>
        <slot name="score" :a="a.key"><span class="cs-score sg-score">{{ score(pc, s, a.key) }}</span></slot>
      </div>
      <slot v-if="!noSaves" name="save" :a="a.key">
        <div class="cs-skill cs-save" :class="{ on: s.saves.includes(a.key), 'sg-lock': !!frame }" :title="`${a.label} saving throw${s.saves.includes(a.key) ? ' (proficient)' : ''}`">
          <span class="cs-dot">{{ s.saves.includes(a.key) ? '●' : '○' }}</span><b>{{ signed(saveBonus(pc, s, a.key, prof)) }}</b><span>Saving throw</span>
        </div>
      </slot>
      <div v-if="!noSkills" class="cs-skills" :style="{ '--rows': Math.ceil(skillsOf(a.key).length / 2) }">
        <button v-for="sk in skillsOf(a.key)" :key="sk.name" type="button" class="cs-skill"
                :class="{ on: levelShown(sk.name) > 0, given: !!from?.(sk.name) && levelShown(sk.name) > 0, can: !!act(sk.name), [`sg-${frame?.mark?.(sk.name)}`]: !!frame?.mark?.(sk.name), off: !!frame && !act(sk.name) && !frame.mark?.(sk.name) }"
                :aria-disabled="!act(sk.name)" :tabindex="act(sk.name) ? 0 : -1" :aria-pressed="levelShown(sk.name) > 0" :title="title(sk.name)" @click="act(sk.name)?.go()">
          <span class="cs-dot">{{ MARK[levelShown(sk.name)] ?? '○' }}</span>
          <b v-flash="bonusShown(sk.name)" :class="{ 'gear-mod': !!bonusTip?.(sk.name), 'gear-down': !!bonusDown?.(sk.name), tip: !!bonusTip?.(sk.name) }" :data-tip="bonusTip?.(sk.name)">{{ signed(bonusShown(sk.name)) }}</b>
          <span>{{ sk.name }}</span>
          <slot name="extra" :name="sk.name" />
          <small v-if="act(sk.name)?.gain" class="sg-then">→ {{ signed(bonusShown(sk.name) + act(sk.name)!.gain!) }}</small>
          <small v-else-if="frame?.mark?.(sk.name) === 'back'" class="sg-then"><Ico n="undo" /></small>
          <small v-else-if="frame?.mark?.(sk.name) === 'selected'" class="sg-then"><Ico n="swap" /></small>
        </button>
        <p v-if="!skillsOf(a.key).length" class="cs-noskill">no skills</p>
      </div>
      <slot name="foot" :a="a.key" />
    </div>
  </section></div>
</template>
