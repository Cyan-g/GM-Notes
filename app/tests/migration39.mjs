// Data version 39: item kinds carry their subtypes; Ingredient type becomes the subtype, and subtypes that only repeat
// other fields lose that part. npx jiti tests/migration39.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'
import { optionsIn } from '../src/model/lists.ts'

const item = (id, fields) => ({ id, type: 'item', name: id, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const d = {
  version: 38, meta: { lists: { 'item.category': [{ id: 'Plant', label: 'Herb' }, { id: 'Mineral', label: 'Mineral' }] } }, relations: [],
  entries: {
    moss: item('moss', { kind: 'Ingredient', category: 'Plant' }),
    rapier: item('rapier', { kind: 'Weapon', subtype: 'Melee (Rapier)', baseWeapon: 'Rapier' }),
    bow: item('bow', { kind: 'Weapon', subtype: 'Ranged (Longbow)', baseWeapon: 'Longbow' }),
    odd: item('odd', { kind: 'Weapon', subtype: 'Melee (Rapier)', baseWeapon: 'Dagger' }),
    wand: item('wand', { kind: 'Weapon', subtype: 'Wand' }),
    plate: item('plate', { kind: 'Armor', subtype: 'Heavy Armor (Chest)', armorType: 'Heavy', slot: 'Chest' }),
    boots: item('boots', { kind: 'Armor', subtype: 'Light Armor (Boots)', armorType: 'Light', slot: 'Chest' }),
    shield: item('shield', { kind: 'Armor', subtype: 'Shield', armorType: 'Shield' }),
    cloak: item('cloak', { kind: 'Clothing', subtype: 'Clothing (Cloak)' }),
    robe: item('robe', { kind: 'Clothing', subtype: 'Clothing' }),
    lyre: item('lyre', { kind: 'Instrument', subtype: 'Instrument (Lyre)', toolType: 'lyre' }),
    horn: item('horn', { kind: 'Instrument', subtype: 'Instrument (Horn)' }),
  },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 39)
const F = id => d.entries[id].fields
assert.deepEqual(F('moss'), { kind: 'Ingredient', subtype: 'Herb' })
assert.equal(F('rapier').subtype, 'Melee')
assert.equal(F('bow').subtype, 'Ranged')
assert.equal(F('odd').subtype, 'Melee (Rapier)', 'a base weapon that differs keeps the text')
assert.equal(F('plate').subtype, undefined)
assert.equal(F('boots').subtype, 'Light Armor (Boots)', 'a slot that differs keeps the text')
assert.equal(F('shield').subtype, undefined)
assert.equal(F('cloak').subtype, 'Cloak')
assert.equal(F('robe').subtype, undefined)
assert.equal(F('lyre').subtype, undefined)
assert.equal(F('horn').subtype, 'Instrument (Horn)', 'without a Type it keeps the text')
assert.equal(d.meta.lists['item.category'], undefined)
const subs = k => optionsIn(d.meta, 'item.kind').find(o => o.id === k)?.subtypes
assert.deepEqual(subs('Ingredient'), ['Herb', 'Mineral'])
assert.deepEqual(subs('Weapon'), ['Melee', 'Melee (Rapier)', 'Ranged', 'Wand'])
assert.deepEqual(subs('Clothing'), ['Cloak'])
assert.deepEqual(subs('Armor'), ['Light Armor (Boots)'])
assert.equal(subs('Potion'), undefined)

// a world with no item kinds stored keeps the starting ones, Ingredient's subtypes among them
const fresh = { version: 38, meta: {}, relations: [], entries: {} }
upgrade(fresh)
assert.equal(fresh.meta.lists['item.kind'], undefined)
assert.deepEqual(optionsIn(fresh.meta, 'item.kind').find(o => o.id === 'Ingredient')?.subtypes, ['Plant', 'Mineral', 'Body Part', 'Fluid', 'Other'])
console.log('migration 39: ok')
