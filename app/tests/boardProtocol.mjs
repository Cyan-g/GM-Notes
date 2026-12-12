// Reading what the board's messages carry: npx jiti tests/boardProtocol.mjs
import assert from 'node:assert'
import { readBoard, readTrade } from '../src/board/protocol.ts'

// a shop board, with a broken line left out and odd values dropped
const b = readBoard(JSON.stringify({ kind: 'shop', id: 'forge', name: 'Forge', rev: 3, buys: ['Weapon', 5], markup: 1.5,
  lines: [{ at: 0, item: { id: 'sword', name: 'Sword', value: 1000, kind: 'Weapon' }, price: 1500, stock: 2 }, { at: 1 }, { at: 'x', item: { id: 'a' } }] }))
assert.equal(b.kind, 'shop')
assert.equal(b.lines.length, 1)
assert.deepEqual(b.lines[0], { at: 0, price: 1500, stock: 2, item: { id: 'sword', name: 'Sword', kind: 'Weapon', value: 1000, weight: undefined, summary: undefined } })
assert.deepEqual(b.buys, ['Weapon'])
assert.equal(b.rev, 3)
// taken down, unreadable, or a kind this app doesn't know
assert.equal(readBoard('null'), null)
assert.equal(readBoard('{oops'), undefined)
assert.equal(readBoard(JSON.stringify({ kind: 'handout', id: 'x', lines: [] })), undefined)

// trades
assert.deepEqual(readTrade({ id: 1, world: 'w', character: 'mira', action: 'buy', at: 2, item: 'sword' }), { id: 1, world: 'w', character: 'mira', item: 'sword', rev: undefined, price: undefined, action: 'buy', at: 2 })
assert.deepEqual(readTrade({ id: 2, world: 'w', character: 'mira', action: 'sell', line: 'l7', item: 'sword', rev: 4, price: 500 }), { id: 2, world: 'w', character: 'mira', item: 'sword', rev: 4, price: 500, action: 'sell', line: 'l7' })
assert.equal(readTrade({ id: 3, world: 'w', character: 'mira', action: 'buy', item: 'sword' }), undefined, 'a buy names its line')
assert.equal(readTrade({ id: 4, world: 'w', character: 'mira', action: 'steal', at: 0, item: 'sword' }), undefined)
assert.equal(readTrade({ world: 'w', character: 'mira', action: 'buy', at: 0, item: 'sword' }), undefined, 'no number')
assert.equal(readTrade(null), undefined)

console.log('board protocol: ok')
