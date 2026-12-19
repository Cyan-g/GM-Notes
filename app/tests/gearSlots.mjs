// Gear slots: which slots items fit and where equipped lines sit: npx jiti tests/gearSlots.mjs
import assert from 'node:assert'
import { slotsFor, placeGear, pickSlot, isShield, isTwoHanded } from '../src/items/gearSlots.ts'

const sword = { kind: 'Weapon', properties: ['Versatile'] }
const dagger = { kind: 'Weapon', properties: ['Finesse', 'Light', 'Thrown'] }
const greatsword = { kind: 'Weapon', properties: ['Heavy', 'Two-Handed'] }
const shield = { kind: 'Armor', armorType: 'Shield' }
const chain = { kind: 'Armor', armorType: 'Heavy' }
const helm = { kind: 'Armor', slot: 'Head' }
const ring = { kind: 'Ring' }

assert.deepEqual(slotsFor(sword), ['main', 'off'])
assert.deepEqual(slotsFor(shield), ['off', 'main'])
assert.deepEqual(slotsFor({ kind: 'Armor', slot: 'Shield' }), ['off', 'main'])
assert.deepEqual(slotsFor(chain), ['body'])
assert.deepEqual(slotsFor({ kind: 'Armor', slot: 'Chest', armorType: 'Light' }), ['body'])
assert.deepEqual(slotsFor(helm), ['head'])
assert.deepEqual(slotsFor(ring), [])
assert.ok(isTwoHanded(greatsword))
// a shield by its armor type or by the slot it's worn on; nothing else is one
assert.ok(isShield(shield) && isShield({ kind: 'Armor', slot: 'Shield' }))
assert.ok(!isShield(chain) && !isShield(sword) && !isShield(undefined))

const L = (f, more = {}) => ({ fits: slotsFor(f), twoHanded: isTwoHanded(f), ...more })

// sword and shield: main and off hand; the ring is other gear
let p = placeGear([L(sword), L(shield), L(ring), L(chain)])
assert.equal(p.at.main, 0); assert.equal(p.at.off, 1); assert.equal(p.at.body, 3)
assert.deepEqual(p.other, [2]); assert.deepEqual(p.overflow, [])

// a greatsword fills both hands; a shield then finds no hand
p = placeGear([L(greatsword), L(shield)])
assert.equal(p.at.main, 0); assert.equal(p.at.off, 0); assert.deepEqual(p.overflow, [1])
// a shield in the main hand, a weapon in the off hand; two shields, one in each hand
p = placeGear([L(shield, { slot: 'main' }), L(dagger)])
assert.equal(p.at.main, 0); assert.equal(p.at.off, 1)
p = placeGear([L(shield), L(shield)])
assert.equal(p.at.off, 0); assert.equal(p.at.main, 1)

// a line that says its slot gets it first: the dagger asked for the off hand
p = placeGear([L(sword), L(dagger, { slot: 'off' })])
assert.equal(p.at.main, 0); assert.equal(p.at.off, 1)
p = placeGear([L(dagger, { slot: 'off' }), L(sword)])
assert.equal(p.at.off, 0); assert.equal(p.at.main, 1)

// a versatile weapon held in two hands
p = placeGear([L(sword, { twoHands: true }), L(dagger)])
assert.equal(p.at.main, 0); assert.equal(p.at.off, 0); assert.deepEqual(p.overflow, [1])
assert.equal(p.slotOf.get(0), 'main')

// picking: the free hand first, a target when it fits, else the first slot
assert.equal(pickSlot(L(dagger), { main: 0 }), 'off')
assert.equal(pickSlot(L(dagger), { main: 0, off: 1 }), 'main')
assert.equal(pickSlot(L(dagger), {}, 'off'), 'off')
assert.equal(pickSlot(L(helm), {}, 'off'), 'head')
assert.equal(pickSlot(L(ring), {}), undefined)
console.log('gear slots: ok')
