// Data version 41: a pack lists its Contents (read from "Contains: …"), and a pack a character holds is unpacked into
// the Backpack among them. npx jiti tests/migration41.mjs
import assert from 'node:assert/strict'
import { upgrade, upgradeEntries } from '../src/data/migrations.ts'

const item = (id, name, fields) => ({ id, type: 'item', name, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const pc = (id, inventory) => ({ id, type: 'pc', name: id, fields: { sheet: { inventory } }, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const d = {
  version: 40, meta: {}, relations: [],
  entries: {
    pack: item('pack', "Explorer's Pack", { kind: 'Adventuring Gear', subtype: 'Pack', summary: 'Contains: Backpack, Bedroll, 2 flasks of Oil, 10 days of Rations, Rope, 10 Torches and Waterskin.' }),
    backpack: item('backpack', 'Backpack', { kind: 'Container', holdsLb: 30 }),
    bedroll: item('bedroll', 'Bedroll', { kind: 'Adventuring Gear' }),
    oil: item('oil', 'Oil', { kind: 'Adventuring Gear' }),
    torch: item('torch', 'Torch', { kind: 'Adventuring Gear' }),
    rations: item('rations', 'Rations', { kind: 'Adventuring Gear' }),
    sack: item('sack', 'Sack', { kind: 'Container', holdsLb: 30, summary: 'Contains: 3 Torches.' }),
    plain: item('plain', 'Rope', { kind: 'Adventuring Gear', summary: 'Hemp rope.' }),
    a: pc('a', [{ id: 'l1', item: 'pack', qty: 1, inside: 'bag' }, { id: 'bag', item: 'sack', qty: 1 }]),
  },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 41)
assert.deepEqual(d.entries.pack.fields.contents.items, [
  { item: 'backpack' }, { item: 'bedroll' }, { item: 'oil', amount: 2 }, { item: 'rations', amount: 10 }, { item: 'plain' }, { item: 'torch', amount: 10 }, { name: 'Waterskin' },
])
assert.equal(d.entries.plain.fields.contents, undefined)
const inv = d.entries.a.fields.sheet.inventory
const box = inv.find(l => l.item === 'backpack')
assert.equal(box.inside, 'bag', 'the Backpack sits where the pack was')
assert.equal(inv.some(l => l.item === 'pack'), false)
assert.deepEqual(inv.filter(l => l.inside === box.id).map(l => [l.item ?? l.name, l.qty]), [['bedroll', 1], ['oil', 2], ['rations', 10], ['plain', 1], ['torch', 10], ['Waterskin', 1]])
// a container already held keeps what's in it (its Contents are for starting gear)
assert.deepEqual(inv.filter(l => l.inside === 'bag').map(l => l.item), ['backpack'])
assert.deepEqual(d.entries.sack.fields.contents.items, [{ item: 'torch', amount: 3 }])

// the seed: its packs come with their contents, the Backpack among them a container
const seed = (await import('../src/seed/world.json', { with: { type: 'json' } })).default
const up = upgradeEntries(seed.entries.filter(e => e.type === 'item').map(e => JSON.parse(JSON.stringify(e))), seed.dataVersion).entries
const ex = up.find(e => e.name === "Explorer's Pack")
assert.equal(ex.fields.contents.items[0].item, 'backpack')
assert.equal(up.find(e => e.id === 'backpack').fields.kind, 'Container')
console.log('migration 41: ok')
