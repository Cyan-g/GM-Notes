// Data version 35: an item with a focus that can't be held or worn becomes a Spellcasting focus. npx jiti tests/migration35.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'

const item = (id, fields) => ({ id, type: 'item', name: id, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const d = {
  version: 34, meta: {}, relations: [],
  entries: {
    orb: item('orb', { kind: 'Other', focus: ['Arcane focus'] }),
    wand: item('wand', { kind: 'Adventuring Gear', focus: 'Arcane focus' }),
    staff: item('staff', { kind: 'Weapon', focus: ['Arcane focus', 'Druidic focus'] }),
    symbol: item('symbol', { kind: 'Accessory', focus: ['Holy symbol'] }),
    rope: item('rope', { kind: 'Adventuring Gear' }),
    none: item('none', { kind: 'Other', focus: [] }),
  },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 35)
assert.equal(d.entries.orb.fields.kind, 'Spellcasting focus')
assert.equal(d.entries.wand.fields.kind, 'Spellcasting focus')
assert.equal(d.entries.staff.fields.kind, 'Weapon')
assert.equal(d.entries.symbol.fields.kind, 'Accessory')
assert.equal(d.entries.rope.fields.kind, 'Adventuring Gear')
assert.equal(d.entries.none.fields.kind, 'Other')
console.log('migration 35: ok')
