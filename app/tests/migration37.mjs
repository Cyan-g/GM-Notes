// Data version 37: armor of the type Clothing becomes the Clothing kind. npx jiti tests/migration37.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'

const item = (id, fields) => ({ id, type: 'item', name: id, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const d = {
  version: 36, meta: { lists: { 'item.armorType': [{ id: 'Light', label: 'Light' }, { id: 'Clothing', label: 'Clothing' }] } }, relations: [],
  entries: {
    boots: item('boots', { kind: 'Armor', armorType: 'Clothing', slot: 'Boots', magical: true, effects: [{ on: 'feature', text: 'x' }] }),
    clothes: item('clothes', { kind: 'Armor', armorType: 'Clothing', slot: 'Chest', weight: 4, presetStats: { sd: { armorType: 'Clothing', slots: 0 } } }),
    padded: item('padded', { kind: 'Armor', armorType: 'Clothing', armorClass: 11 }),
    leather: item('leather', { kind: 'Armor', armorType: 'Light', armorClass: 11, slot: 'Chest' }),
  },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 37)
const F = id => d.entries[id].fields
assert.deepEqual(F('boots'), { kind: 'Clothing', slot: 'Boots', magical: true, effects: [{ on: 'feature', text: 'x' }] })
assert.deepEqual(F('clothes'), { kind: 'Clothing', slot: 'Chest', weight: 4, presetStats: { sd: { slots: 0 } } })
assert.deepEqual(F('padded'), { kind: 'Clothing', effects: [{ on: 'acBase', value: 11, abilities: ['dex'] }] })
assert.equal(F('leather').kind, 'Armor')
assert.deepEqual(d.meta.lists['item.armorType'].map(o => o.id), ['Light'])
console.log('migration 37: ok')
