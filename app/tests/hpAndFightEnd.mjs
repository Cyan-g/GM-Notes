// The one HP rule (tracker, sheet, companions) and what a party member keeps when a fight ends or a new encounter
// loads: npx jiti tests/hpAndFightEnd.mjs
import assert from 'node:assert'
import { changeHp } from '../src/character/hpChange.ts'
import { outlastFight, stillDown } from '../src/combat/afterFight.ts'

// damage: temporary HP first, stops at 0; a concentration save while still standing
assert.deepEqual(changeHp({ hp: 20, maxHp: 30, tempHp: 5 }, '-', 8), { hp: 17, tempHp: undefined, damage: 3, concentrationSave: true })
assert.deepEqual(changeHp({ hp: 4, maxHp: 30 }, '-', 10), { hp: 0, tempHp: undefined, damage: 10, concentrationSave: false })
assert.equal(changeHp({ hp: 4, maxHp: 30, tempHp: 10 }, '-', 6).tempHp, 4)
// no maximum known: the save is asked even at 0
assert.equal(changeHp({}, '-', 7).concentrationSave, true)
// no current HP: at the maximum
assert.equal(changeHp({ maxHp: 30 }, '-', 7).hp, 23)
// healing and setting stop at the maximum (the tracker's "=50" used not to)
assert.equal(changeHp({ hp: 25, maxHp: 30 }, '+', 10).hp, 30)
assert.equal(changeHp({ hp: 0, maxHp: 30 }, '+', 5).hp, 5)
assert.equal(changeHp({ hp: 10, maxHp: 30 }, '=', 50).hp, 30)
assert.equal(changeHp({ hp: 10 }, '=', 50).hp, 50)
// temporary HP don't stack: the higher stays
assert.deepEqual(changeHp({ hp: 10, maxHp: 30, tempHp: 8 }, 't', 5), { hp: 10, tempHp: 8, damage: 0, concentrationSave: false })
assert.equal(changeHp({ hp: 10, tempHp: 3 }, 't', 5).tempHp, 5)
console.log('changeHp: ok')

const pc = (conditions, more = {}) => ({ id: 'c1', name: 'Ann', isPlayer: true, init: 14, initMod: 2, conditions, ...more })
// standing: exhaustion and concentration outlast the fight, the rest and the fight's bookkeeping go
let a = outlastFight(pc(['Exhaustion', 'Concentrating', 'Poisoned', 'Prone'], { rounds: { Poisoned: 2 }, concChecks: [10] }), 12)
assert.deepEqual(a.conditions, ['Exhaustion', 'Concentrating'])
assert.equal(a.init, null); assert.equal(a.rounds, undefined); assert.equal(a.concChecks, undefined)
// down: still dying, with the Dying chip's rounds and the death saves
a = outlastFight(pc(['Unconscious', 'Dying', 'Blinded'], { rounds: { Dying: 3, Blinded: 1 }, deathSaves: { ok: 1, fail: 1 } }), 0)
assert.deepEqual(a.conditions, ['Unconscious', 'Dying'])
assert.deepEqual(a.rounds, { Dying: 3 }); assert.deepEqual(a.deathSaves, { ok: 1, fail: 1 })
// up again: the death saves go
assert.equal(outlastFight(pc([], { deathSaves: { ok: 1, fail: 0 } }), 5).deathSaves, undefined)
// dead counts as down whatever the HP
assert.ok(stillDown(pc(['Dead']), 3)); assert.ok(!stillDown(pc([]), undefined))
console.log('outlastFight: ok')
