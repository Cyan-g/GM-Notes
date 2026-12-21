// Data version 44, classes part: an Eldritch Knight or Arcane Trickster says it casts (a third caster with INT) in its
// basics, and a feat's armor training moves from its written prerequisite into its checked requirements. Then the
// app reads them: spell slots, casting ability and the feat's check. npx jiti tests/migration44classes.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'

const entry = (id, type, name, fields) => ({ id, type, name, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const entries = () => ({
  fighter: entry('fighter', 'class', 'Fighter', { srd: 'Fighter' }),
  rogue: entry('rogue', 'class', 'Rogue', { srd: 'Rogue' }),
  mage: entry('mage', 'class', 'Spellblade', {}),
  ek: entry('ek', 'subclass', 'Eldritch Knight', { class: 'fighter' }),
  at: entry('at', 'subclass', 'Arcane Trickster', { class: 'rogue' }),
  champ: entry('champ', 'subclass', 'Champion', { class: 'fighter' }),
  // not an SRD Fighter or Rogue: left alone; one that says how it casts already keeps it
  other: entry('other', 'subclass', 'Eldritch Knight', { class: 'mage' }),
  own: entry('own', 'subclass', 'Arcane Trickster (homebrew)', { class: 'rogue', basics: { caster: 'third', casting: 'cha' } }),
  heavy: entry('heavy', 'feat', 'Heavy Armor Master', { prerequisite: 'Heavy Armor Training', requirements: { scores: [{ ability: 'str', min: 13 }] } }),
  both: entry('both', 'feat', 'Defender', { prerequisite: 'Medium armor training, Shield Training' }),
  plain: entry('plain', 'feat', 'Alert', { prerequisite: 'Level 4+' }),
})

const d = { version: 43, meta: {}, relations: [], entries: entries() }
assert.equal(upgrade(d), true)
assert.ok(d.version >= 44)
const e = d.entries
assert.deepEqual(e.ek.fields.basics, { caster: 'third', casting: 'int' })
assert.deepEqual(e.at.fields.basics, { caster: 'third', casting: 'int' })
assert.equal(e.champ.fields.basics, undefined)
assert.equal(e.other.fields.basics, undefined)
assert.deepEqual(e.own.fields.basics, { caster: 'third', casting: 'cha' })
assert.deepEqual(e.heavy.fields.requirements, { scores: [{ ability: 'str', min: 13 }], armor: ['Heavy'] })
assert.equal(e.heavy.fields.prerequisite, 'Heavy Armor Training', 'the text stays as written')
assert.deepEqual(e.both.fields.requirements, { armor: ['Medium', 'Shield'] })
assert.equal(e.plain.fields.requirements, undefined)
console.log('migration 44 (classes): ok')

// the app reads them: the Eldritch Knight's slots and INT, the feat's armor training (with profsOf)
const { state } = await import('../src/data/store.ts')
const { ruleSlots } = await import('../src/spells/slots.ts')
const { castingAbility, castsByChecks, spellStats } = await import('../src/character/sheet.ts')
const { unmet, describeRequirements } = await import('../src/character/requirements.ts')
state.db = d
const sheet = proficiencies => ({ abilities: { str: 14, dex: 10, con: 10, int: 16, wis: 10, cha: 10 }, skills: {}, inventory: [], proficiencies })
const pc = (classLevels, s) => entry('pc', 'pc', 'Knight', { classLevels, sheet: s })
const knight = pc([{ class: 'fighter', level: 7, subclass: 'ek' }], sheet({ armor: ['Light', 'Medium'], weapons: [], tools: [], languages: [] }))
assert.deepEqual(ruleSlots(knight).slots.slice(0, 3), [4, 2, 0], 'an Eldritch Knight 7 has third-caster slots')
assert.equal(castingAbility(knight, knight.fields.sheet), 'int')
assert.equal(castsByChecks(knight), false)
assert.equal(spellStats(knight).dc, 8 + 3 + 3)
const champ = pc([{ class: 'fighter', level: 7, subclass: 'champ' }], sheet({ armor: [], weapons: [], tools: [], languages: [] }))
assert.deepEqual(ruleSlots(champ).slots.slice(0, 1), [0])
assert.equal(castingAbility(champ, champ.fields.sheet), undefined)
const score = a => knight.fields.sheet.abilities[a]
assert.deepEqual(unmet(knight, knight.fields.sheet, e.heavy, score, true), ['needs heavy armor training'])
assert.deepEqual(unmet(knight, knight.fields.sheet, e.both, score, true), ['needs shield training'])
assert.equal(describeRequirements(e.both), 'medium armor training · shield training')
console.log('subclass casting and armor training read: ok')
