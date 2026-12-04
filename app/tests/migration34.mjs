// Data version 34: an item with room of its own (Holds in slots or pounds) becomes a Container. npx jiti tests/migration34.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'

const item = (id, fields) => ({ id, type: 'item', name: id, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const d = {
  version: 33, meta: {}, relations: [],
  entries: {
    boh: item('boh', { kind: 'Other', magical: true, holds: 10, holdsLb: 500 }),
    pack: item('pack', { kind: 'Adventuring Gear', weight: 5, holdsLb: 30 }),
    hole: item('hole', { kind: 'Other', holds: 20 }),
    rope: item('rope', { kind: 'Adventuring Gear', weight: 10 }),
    zero: item('zero', { kind: 'Other', holds: 0 }),
  },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 34)
assert.equal(d.entries.boh.fields.kind, 'Container')
assert.equal(d.entries.pack.fields.kind, 'Container')
assert.equal(d.entries.hole.fields.kind, 'Container')
assert.equal(d.entries.rope.fields.kind, 'Adventuring Gear')
assert.equal(d.entries.zero.fields.kind, 'Other')
// the rest of an item stays
assert.deepEqual(d.entries.boh.fields, { kind: 'Container', magical: true, holds: 10, holdsLb: 500 })
console.log('migration 34: ok')
