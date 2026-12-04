// Inventory slots: a stack's slots and the coins': npx jiti tests/inventorySlots.mjs
import assert from 'node:assert'
import { stackSlots, coinSlots } from '../src/items/inventorySlots.ts'

// Shadowdark's shared slots: 20 arrows, 3 rations, 10 iron spikes to a slot, rounded up per stack
assert.equal(stackSlots(20, 0.05), 1)
assert.equal(stackSlots(21, 0.05), 2)
assert.equal(stackSlots(40, 0.05), 2)
assert.equal(stackSlots(1, 0.05), 1)
assert.equal(stackSlots(3, 0.3333), 1)
assert.equal(stackSlots(4, 0.3333), 2)
assert.equal(stackSlots(6, 0.3333), 2)
assert.equal(stackSlots(10, 0.1), 1)
assert.equal(stackSlots(11, 0.1), 2)
// whole slots: a torch each, chainmail 2, a greatsword 2
assert.equal(stackSlots(3, 1), 3)
assert.equal(stackSlots(1, 2), 2)
assert.equal(stackSlots(2, 2), 4)
// nothing: an empty stack, a free item (the first backpack, a holy symbol)
assert.equal(stackSlots(0, 1), 0)
assert.equal(stackSlots(1, 0), 0)
assert.equal(stackSlots(-1, 1), 0)
// the stacks on their own add up to more than all of it at once (21 arrows and 4 rations: 4, not 3)
assert.equal(stackSlots(21, 0.05) + stackSlots(4, 0.3333), 4)

// coins: 100 a slot, the first 100 free
assert.equal(coinSlots(0), 0)
assert.equal(coinSlots(100), 0)
assert.equal(coinSlots(101), 1)
assert.equal(coinSlots(200), 1)
assert.equal(coinSlots(250), 2)
assert.equal(coinSlots(300), 2)
assert.equal(coinSlots(301), 3)

console.log('inventory slots: ok')

// the grid: boxes in order, 8 to a row; a box past a row's end goes on at the next row
import { layoutSlots } from '../src/items/inventorySlots.ts'
{
  const g = layoutSlots([{ key: 'a', size: 2 }, { key: 'b', size: 3 }, { key: 'c', size: 4 }, { key: 'd', size: 1 }], 16, 8)
  assert.deepEqual(g.pieces.map(x => [x.key, x.row, x.col, x.span, x.first, x.last]), [
    ['a', 0, 0, 2, true, true], ['b', 0, 2, 3, true, true], ['c', 0, 5, 3, true, false], ['c', 1, 0, 1, false, true], ['d', 1, 1, 1, true, true]])
  assert.equal(g.used, 10)
  assert.equal(g.free.length, 6)
  assert.deepEqual(g.free[0], { row: 1, col: 2 })
  assert.equal(g.rows, 2)
  assert.deepEqual(g.over, [])
}
{
  // from the first box that doesn't fit, the rest are over (even a small one after it)
  const g = layoutSlots([{ key: 'a', size: 9 }, { key: 'b', size: 2 }, { key: 'c', size: 1 }], 10, 8)
  assert.deepEqual(g.over, ['b', 'c'])
  assert.equal(g.free.length, 1)
  // a box of no slots isn't laid out
  assert.equal(layoutSlots([{ key: 'z', size: 0 }], 10, 4).pieces.length, 0)
  // four to a row: 10 cells are 3 rows
  assert.equal(layoutSlots([], 10, 4).rows, 3)
}
{
  // by column, two columns of 5 (10 slots): down the left, then the right; a box at a column's foot goes on at the top
  // of the next
  const g = layoutSlots([{ key: 'a', size: 1 }, { key: 'b', size: 2 }, { key: 'c', size: 3 }, { key: 'd', size: 1 }], 10, 2, true)
  assert.deepEqual(g.pieces.map(x => [x.key, x.row, x.col, x.span, x.first, x.last, x.down]), [
    ['a', 0, 0, 1, true, true, true], ['b', 1, 0, 2, true, true, true], ['c', 3, 0, 2, true, false, true], ['c', 0, 1, 1, false, true, true], ['d', 1, 1, 1, true, true, true]])
  assert.deepEqual(g.free[0], { row: 2, col: 1 })
  assert.equal(g.free.length, 3)
  assert.equal(g.rows, 5)
}
{
  // the coins split: what fits fills the free cells, only the rest is over
  const g = layoutSlots([{ key: 'a', size: 7 }, { key: 'coins', size: 5, split: true }], 10, 8)
  assert.deepEqual(g.pieces.filter(x => x.key === 'coins').map(x => [x.row, x.col, x.span, x.first, x.last]), [[0, 7, 1, true, false], [1, 0, 2, false, true]])
  assert.deepEqual(g.over, ['coins'])
  assert.equal(g.cut.coins, 2)
  assert.equal(g.free.length, 0)
  // all of it fits: nothing cut
  assert.deepEqual(layoutSlots([{ key: 'coins', size: 3, split: true }], 10, 8).cut, {})
  // no cell left: the whole box is over, uncut
  const full = layoutSlots([{ key: 'a', size: 10 }, { key: 'coins', size: 2, split: true }], 10, 8)
  assert.deepEqual(full.over, ['coins'])
  assert.equal(full.cut.coins, undefined)
}
console.log('slot grid: ok')
