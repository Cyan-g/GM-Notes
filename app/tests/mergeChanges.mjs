// The TaleSpire panel's change merged into the window's character (src/data/mergeChanges.ts): only what the panel
// changed is taken, and a change that reached the window meanwhile stays.
import assert from 'node:assert/strict'
import { mergeChanges, mergeFight } from '../src/data/mergeChanges.ts'

const DEEPER = { fields: { sheet: {} } }
const base = { id: 'p', name: 'Hero', fields: { level: 3, sheet: { hp: 20, conditions: [], spellbook: { slots: [{ max: 2, used: 0 }] } } } }
// the GM's damage arrived in the window; the player spent a slot in the panel meanwhile
const now = { ...base, fields: { ...base.fields, sheet: { ...base.fields.sheet, hp: 8 } } }
const next = { ...base, fields: { ...base.fields, sheet: { ...base.fields.sheet, spellbook: { slots: [{ max: 2, used: 1 }] } } } }
const out = mergeChanges(now, base, next, DEEPER)
assert.equal(out.fields.sheet.hp, 8, "the GM's damage stays")
assert.equal(out.fields.sheet.spellbook.slots[0].used, 1, "the player's slot is taken")
assert.equal(out.fields.level, 3)
console.log('ok   two changes to different parts of the sheet both stay')

// the same part changed on both sides: the panel's (the later) wins
const both = mergeChanges(now, base, { ...base, fields: { ...base.fields, sheet: { ...base.fields.sheet, hp: 25 } } }, DEEPER)
assert.equal(both.fields.sheet.hp, 25)
// a part the panel removed goes; one it added comes
const less = mergeChanges(now, { ...base, body: 'x' }, { ...base, fields: { ...base.fields, sheet: { ...base.fields.sheet, inspiration: true } } }, DEEPER)
assert.equal('body' in less, false)
assert.equal(less.fields.sheet.inspiration, true)
assert.equal(less.fields.sheet.hp, 8)
// nothing changed in the panel: the window's version as it is
assert.deepEqual(mergeChanges(now, base, base, DEEPER), now)
// the result is a copy: changing it leaves the panel's version alone
const copy = mergeChanges(now, base, next, DEEPER); copy.fields.sheet.spellbook.slots[0].used = 2
assert.equal(next.fields.sheet.spellbook.slots[0].used, 1)
console.log('ok   the same part: the panel wins; removed and added parts; no change; a copy')

// the GM's panel changed the fight: each fighter merged by id
const f0 = { round: 1, turn: 0, combatants: [{ id: 'a', hp: 10, conditions: [] }, { id: 'b', hp: 7, conditions: [] }] }
// the window meanwhile: b took damage, c joined
const fNow = { ...f0, combatants: [{ id: 'a', hp: 10, conditions: [] }, { id: 'b', hp: 3, conditions: [] }, { id: 'c', hp: 5, conditions: [] }] }
// the panel: a is poisoned, the turn moved
const fNext = { ...f0, turn: 1, combatants: [{ id: 'a', hp: 10, conditions: ['Poisoned'] }, { id: 'b', hp: 7, conditions: [] }] }
const fight = mergeFight(fNow, f0, fNext)
assert.equal(fight.turn, 1)
assert.deepEqual(fight.combatants.map(c => [c.id, c.hp, c.conditions.join()]), [['a', 10, 'Poisoned'], ['b', 3, ''], ['c', 5, '']])
// the panel removed b and added d
const less2 = mergeFight(fNow, f0, { ...f0, combatants: [f0.combatants[0], { id: 'd', hp: 1, conditions: [] }] })
assert.deepEqual(less2.combatants.map(c => c.id), ['a', 'd', 'c'])
console.log('ok   a fight: fighters merged by id, added and removed ones, the window\'s newcomer stays')
