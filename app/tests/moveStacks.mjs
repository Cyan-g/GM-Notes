// Moving a part of a stack between the pack, a container and the treasury, and how many there's room for:
// npx jiti tests/moveStacks.mjs
import assert from 'node:assert'
import { state } from '../src/data/store.ts'
import { fromTreasury, putInto, splitLine, toTreasury } from '../src/items/gear.ts'
import { roomFor } from '../src/items/moveAmount.ts'

const item = (id, fields) => ({ id, type: 'item', name: id, aliases: [], tags: [], body: '', fields })
const world = mode => {
  state.db = {
    meta: { title: 'T', rules: { active: 'p', presets: [{ id: 'p', name: 'P', base: 'standard', values: { carryingCapacity: mode } }] } },
    entries: {
      torch: item('torch', { kind: 'Gear', weight: 1 }),
      pack: item('pack', { kind: 'Container', weight: 5, holdsLb: 30, holds: 3 }),
    },
    relations: {},
  }
}
const sheet = more => ({ rules: 'p', abilities: { str: 1, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, saves: [], skills: {}, features: [], inventory: [], ...more })
const qty = l => (l ?? []).map(x => `${x.item ?? x.name}${x.inside ? `@${x.inside}` : ''}:${x.qty}`)
world('capacity')

// one by one out of the treasury: they stack in the pack, and the rest stays
let s = sheet({ treasury: [{ id: 'a', item: 'torch', qty: 12 }] })
fromTreasury(s, 0, 1); fromTreasury(s, 0, 1)
assert.deepEqual(qty(s.inventory), ['torch:2']); assert.deepEqual(qty(s.treasury), ['torch:10'])
assert.notEqual(s.inventory[0].id, 'a')
toTreasury(s, 0, 1)
assert.deepEqual(qty(s.inventory), ['torch:1']); assert.deepEqual(qty(s.treasury), ['torch:11'])
// an empty stack doesn't turn into one
s = sheet({ treasury: [{ id: 'a', item: 'torch', qty: 0 }] })
fromTreasury(s, 0)
assert.deepEqual(qty(s.inventory), ['torch:0']); assert.equal(s.treasury, undefined)
// a line of its own (no item) stacks by its name
s = sheet({ treasury: [{ id: 'a', name: 'Letters', qty: 3 }] })
fromTreasury(s, 0, 1); fromTreasury(s, 0, 1)
assert.deepEqual(qty(s.inventory), ['Letters:2'])

// into a container and out again, in parts
s = sheet({ inventory: [{ id: 'b', item: 'pack', qty: 1 }, { id: 'a', item: 'torch', qty: 12 }] })
assert.equal(putInto(s, 1, s.inventory[0], 5), '')
assert.equal(putInto(s, s.inventory.findIndex(l => l.item === 'torch' && !l.inside), s.inventory[0], 2), '')
assert.deepEqual(qty(s.inventory).sort(), ['pack:1', 'torch:5', 'torch@b:7'])
putInto(s, s.inventory.findIndex(l => l.inside), undefined, 3)
assert.deepEqual(qty(s.inventory).sort(), ['pack:1', 'torch:8', 'torch@b:4'])
assert.equal(new Set(s.inventory.map(l => l.id)).size, 3)
// a container with something in it isn't split from its contents
s.inventory.find(l => l.item === 'pack').qty = 2
const box = s.inventory.findIndex(l => l.item === 'pack')
assert.equal(splitLine(s, box, 1), box)

// the room: by weight (STR 1: 15 lb; 5 torches carried), by the container's own, and by slots
const pc = x => ({ id: 'pc', type: 'pc', name: 'Ann', aliases: [], tags: [], body: '', fields: { sheet: x } })
s = sheet({ inventory: [{ id: 'c', item: 'torch', qty: 5 }], treasury: [{ id: 'a', item: 'torch', qty: 12 }] })
assert.equal(roomFor(pc(s), s.treasury[0], 'pack'), 10)
assert.equal(roomFor(pc(s), s.inventory[0], 'treasury'), undefined)
assert.deepEqual(qty(s.treasury), ['torch:12'])
s.inventory[0].qty = 30
assert.equal(roomFor(pc(s), s.treasury[0], 'pack'), 0)
// over the limit already: moving between the pack and a plain container adds nothing
s = sheet({ inventory: [{ id: 'b', item: 'pack', qty: 1 }, { id: 'a', item: 'torch', qty: 40 }] })
assert.equal(roomFor(pc(s), s.inventory[1], s.inventory[0]), 30)
world('slots')
s = sheet({ inventory: [{ id: 'b', item: 'pack', qty: 1 }, { id: 'c', item: 'torch', qty: 5 }], treasury: [{ id: 'a', item: 'torch', qty: 12 }] })
assert.equal(roomFor(pc(s), s.treasury[0], 'pack'), 4)
assert.equal(roomFor(pc(s), s.treasury[0], s.inventory[0]), 3)
world('off')
assert.equal(roomFor(pc(s), s.treasury[0], 'pack'), undefined)
console.log('moving parts of stacks: ok')
