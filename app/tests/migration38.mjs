// Data version 38: inventory slots in whole numbers (a share of a slot becomes how many share it). npx jiti tests/migration38.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'

const item = (id, fields) => ({ id, type: 'item', name: id, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const d = {
  version: 37, meta: {}, relations: [],
  entries: {
    arrows: item('arrows', { kind: 'Weapon', presetStats: { sd: { slots: 0.05, value: 1 } } }),
    rations: item('rations', { kind: 'Adventuring Gear', slots: 0.3333 }),
    spikes: item('spikes', { kind: 'Adventuring Gear', presetStats: { sd: { slots: 0.1 } } }),
    plate: item('plate', { kind: 'Armor', presetStats: { sd: { slots: 3 } } }),
    tools: item('tools', { kind: 'Tool', presetStats: { sd: { slots: 0 } } }),
    odd: item('odd', { kind: 'Other', slots: 1.5 }),
  },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 38)
const F = id => d.entries[id].fields
assert.deepEqual(F('arrows').presetStats.sd, { perSlot: 20, value: 1 })
// (44 adds its Used as: Rations)
assert.deepEqual(F('rations'), { kind: 'Adventuring Gear', perSlot: 3, usedAs: 'Rations' })
assert.deepEqual(F('spikes').presetStats.sd, { perSlot: 10 })
assert.deepEqual(F('plate').presetStats.sd, { slots: 3 })
assert.deepEqual(F('tools').presetStats.sd, { slots: 0 })
assert.equal(F('odd').slots, 2)
console.log('migration 38: ok')
