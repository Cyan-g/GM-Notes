// The character the creator is making, worked out as a sheet (wizard.ts draftSheet): the numbers its steps and the
// stats panel show, the same way the finished sheet will. Each is worked out only when read.
import { profFor, rule } from '../rules/rules'
import { computed } from 'vue'
import { draftPc, draftRules, draftSheet, hpOf, ownedSpells, rules, wizard } from '../character/wizard'
import { ABILITY_KEYS, SKILLS, mod, type Ability } from '../model/dnd'
import { armorClass, initiative, passivePerception, saveBonus, score, skillBonus, skillLevel, speedOf, speedWhy, spellStats } from '../character/sheet'
import { castingOf, multiclassOf } from '../character/classRules'
import { get } from '../data/store'

export function useDraftSheet() {
  const d = computed(() => wizard.d)
  const sheet = computed(() => draftSheet(d.value, true))
  const pc = computed(() => draftPc(d.value, sheet.value))
  const prof = computed(() => profFor(d.value.level, draftRules(d.value)))
  /** What the draft's preset leaves out: the proficiency bonus, skills, saving throws. */
  const lacks = computed(() => ({ prof: rule('proficiency', draftRules(d.value)) === 'off', skills: rule('skills', draftRules(d.value)) === 'none', saves: rule('saves', draftRules(d.value)) === 'plain' }))
  /** Each ability: score, modifier, saving throw (and whether proficient in it). */
  const abilities = computed(() => ABILITY_KEYS.map(a => {
    const s = score(pc.value, sheet.value, a)
    return { a, score: s, mod: mod(s), save: saveBonus(pc.value, sheet.value, a, prof.value), saveProf: (sheet.value.saves ?? []).includes(a) }
  }))
  /** Every skill with its bonus and proficiency (0, 1 or 2 for expertise). */
  const skills = computed(() => SKILLS.map(x => ({ ...x, bonus: skillBonus(pc.value, sheet.value, x.name, prof.value), level: skillLevel(pc.value, sheet.value, x.name) })))
  const hp = computed(() => (d.value.cls ? hpOf(d.value) : undefined))
  const ac = computed(() => armorClass(pc.value, sheet.value).ac)
  const init = computed(() => initiative(pc.value, sheet.value))
  const speed = computed(() => speedOf(pc.value, sheet.value) ?? '30 ft')
  /** Why it differs from the species' speed (armor too heavy for the STR, a load). */
  const speedNote = computed(() => speedWhy(pc.value, sheet.value).join(', '))
  const passive = computed(() => passivePerception(pc.value, sheet.value, prof.value))
  /** The class's spellcasting ability, and the attack and DC it gives. */
  const casting = computed<Ability | undefined>(() => (d.value.cls ? castingOf(d.value.cls) : undefined))
  const spell = computed(() => (casting.value ? spellStats(pc.value, casting.value) : undefined))
  /** The class's main scores (Fighter: Strength or Dexterity). */
  const primary = computed(() => { const m = d.value.cls ? multiclassOf(d.value.cls) : undefined; return { list: m?.primary ?? [], any: !!m?.any } })
  /** Its spells so far, by kind: cantrips, prepared, only in the book, and from elsewhere (species, feats). */
  const spells = computed(() => {
    const name = (id: string) => get(id)?.name ?? id
    const own = new Set([...d.value.cantrips, ...d.value.spells, ...d.value.book])
    return {
      cantrips: d.value.cantrips.map(name), prepared: d.value.spells.map(name), book: d.value.book.map(name),
      other: [...ownedSpells(d.value)].filter(([id]) => !own.has(id)).map(([id, from]) => `${name(id)} (${from.join(', ')})`),
    }
  })
  const r = computed(() => rules(d.value))
  return { d, r, sheet, pc, prof, abilities, skills, hp, ac, init, speed, speedNote, passive, casting, spell, primary, spells, lacks }
}
