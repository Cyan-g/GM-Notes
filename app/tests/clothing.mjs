// Clothing and armor: a monk in boots keeps what works without armor, a robe is worn under chain mail, a robe's AC
// formula gives way to armor. npx jiti tests/clothing.mjs
import assert from 'node:assert/strict'
import { slotsFor, placeGear } from '../src/items/gearSlots.ts'

// clothing's slots: a body piece under the armor, the rest where it's worn, none: unlimited
assert.deepEqual(slotsFor({ kind: 'Clothing', slot: 'Chest' }), ['clothes'])
assert.deepEqual(slotsFor({ kind: 'Clothing', slot: 'Boots' }), ['feet'])
assert.deepEqual(slotsFor({ kind: 'Clothing' }), [])
assert.deepEqual(slotsFor({ kind: 'Armor', armorType: 'Heavy' }), ['body'])
// a robe and chain mail: both worn, each in its own slot
const L = f => ({ fits: slotsFor(f), twoHanded: false })
let p = placeGear([L({ kind: 'Clothing', slot: 'Chest' }), L({ kind: 'Armor', armorType: 'Heavy' })])
assert.equal(p.at.clothes, 0); assert.equal(p.at.body, 1); assert.deepEqual(p.overflow, [])
// two robes: one clothes slot
p = placeGear([L({ kind: 'Clothing', slot: 'Chest' }), L({ kind: 'Clothing', slot: 'Chest' })])
assert.deepEqual(p.overflow, [1])
// boots of silence (Clothing) and a hat: their slots; fine clothes without a slot: other gear, unlimited
p = placeGear([L({ kind: 'Clothing', slot: 'Boots' }), L({ kind: 'Clothing', slot: 'Head' }), L({ kind: 'Clothing' }), L({ kind: 'Clothing' })])
assert.equal(p.at.feet, 0); assert.equal(p.at.head, 1); assert.deepEqual(p.other, [2, 3])
console.log('clothing slots: ok')

// the sheet: armor class and what counts as wearing armor, on a small world
const { state } = await import('../src/data/store.ts')
const { armorClass } = await import('../src/character/sheet.ts')
const { gearTotals } = await import('../src/character/effects.ts')
const { countsAsArmor } = await import('../src/items/items.ts')
const item = (id, fields) => ({ id, type: 'item', name: id, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const entries = {
  chain: item('chain', { kind: 'Armor', armorType: 'Heavy', armorClass: 16, slot: 'Chest' }),
  robe: item('robe', { kind: 'Clothing', slot: 'Chest' }),
  archmage: item('archmage', { kind: 'Clothing', slot: 'Chest', magical: true, effects: [{ on: 'acBase', value: 15, abilities: ['dex'] }] }),
  boots: item('boots', { kind: 'Clothing', slot: 'Boots', magical: true, effects: [{ on: 'feature', text: 'Silent steps' }] }),
  // a ring with an unarmored speed bonus, as Unarmored Movement gives
  ring: item('ring', { kind: 'Ring', effects: [{ on: 'speed', value: 10, when: 'unarmored' }] }),
}
const sheet = inv => ({ abilities: { str: 10, dex: 14, con: 12, int: 10, wis: 14, cha: 10 }, saves: [], skills: {}, features: [],
  inventory: inv.map(([id, slot]) => ({ id, item: id, qty: 1, equipped: true, ...(slot ? { slot } : {}) })) })
state.db = { version: 36, meta: { title: 't', rules: { active: 'a', presets: [{ id: 'a', name: '5e', values: { gearSlots: 'on' } }] } }, entries, relations: [] }
assert.equal(countsAsArmor(entries.boots), false)
assert.equal(countsAsArmor(entries.chain), true)
// the archmage's robe alone: 15 + DEX (2) = 17; with chain mail on top, the armor's 16 (heavy: no DEX)
assert.equal(armorClass(undefined, sheet([['archmage', 'clothes']])).ac, 17)
assert.equal(armorClass(undefined, sheet([['archmage', 'clothes'], ['chain', 'body']])).ac, 16)
// a plain robe under chain mail: both worn, the chain's AC
assert.equal(armorClass(undefined, sheet([['robe', 'clothes'], ['chain', 'body']])).ac, 16)
// boots of silence don't count as armor: an unarmored speed bonus still applies
const fast = s => gearTotals(undefined, s).speed.reduce((n, p) => n + p.n, 0)
assert.equal(fast(sheet([['boots', 'feet'], ['ring']])), 10)
assert.equal(fast(sheet([['boots', 'feet'], ['ring'], ['chain', 'body']])), 0)
console.log('clothing on the sheet: ok')
