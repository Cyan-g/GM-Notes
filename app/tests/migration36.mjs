// Data version 36: values an item's kind doesn't use are removed (app kinds only). npx jiti tests/migration36.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'
import { staleItemFields } from '../src/model/schema.ts'

const item = (id, fields) => ({ id, type: 'item', name: id, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const d = {
  version: 35, meta: {}, relations: [],
  entries: {
    orb: item('orb', { kind: 'Spellcasting focus', focus: ['Arcane focus'], effect: 'Grows from sap.', magical: true }),
    ring: item('ring', { kind: 'Ring', damage: '1d4', effects: [{ on: 'ac', value: 1 }], presetStats: { sd: { damage: '1d6', value: 5 } } }),
    plate: item('plate', { kind: 'Armor', armorType: 'Heavy', focus: ['Holy symbol'], armorClass: 18 }),
    shield: item('shield', { kind: 'Armor', armorType: 'Shield', focus: ['Holy symbol'] }),
    potion: item('potion', { kind: 'Potion', effect: 'Heals 2d4+2.' }),
    own: item('own', { kind: 'Wondrous', damage: '1d4' }),
    none: item('none', { effects: [{ on: 'ac', value: 1 }] }),
  },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 36)
const F = id => d.entries[id].fields
assert.deepEqual(F('orb'), { kind: 'Spellcasting focus', focus: ['Arcane focus'], magical: true })
assert.deepEqual(F('ring'), { kind: 'Ring', effects: [{ on: 'ac', value: 1 }], presetStats: { sd: { value: 5 } } })
assert.deepEqual(F('plate'), { kind: 'Armor', armorType: 'Heavy', armorClass: 18 })
assert.deepEqual(F('shield').focus, ['Holy symbol'])
assert.equal(F('potion').effect, 'Heals 2d4+2.')
assert.equal(F('own').damage, '1d4')
assert.ok(F('none').effects)
// the live rule (the editor's) agrees with the frozen step on what it finds
assert.deepEqual(staleItemFields({ kind: 'Ring', damage: '1d4', effect: 'x' }).map(x => x.key), ['damage', 'effect'])
console.log('migration 36: ok')
