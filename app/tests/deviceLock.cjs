// The lock on GM worlds on a shared computer (electron/lock.cjs): only a salted hash of the PIN is kept, the right PIN
// opens it and nothing else does, wrong tries slow down, and while locked only the players' worlds open.
// npx jiti tests/deviceLock.cjs
const assert = require('node:assert/strict')
const { validPin, makeLock, checkPin, waitAfter, mayOpen } = require('../electron/lock.cjs')

// 4 to 6 digits, nothing else
for (const ok of ['1234', '00000', '987654']) assert.ok(validPin(ok), ok)
for (const bad of ['123', '1234567', '12a4', ' 1234', '', null, undefined, 1234]) assert.ok(!validPin(bad), String(bad))
assert.throws(() => makeLock('12'))

// the PIN itself is never kept, and two locks with the same PIN differ (salted)
const lock = makeLock('2468')
assert.deepEqual(Object.keys(lock).sort(), ['hash', 'salt'])
assert.ok(!JSON.stringify(lock).includes('2468'))
assert.notEqual(makeLock('2468').hash, lock.hash)

// the right PIN opens it; a wrong one, a malformed one or a broken lock doesn't
assert.ok(checkPin(lock, '2468'))
for (const wrong of ['2469', '24680', '0000', '', 'abcd', null]) assert.ok(!checkPin(lock, wrong), String(wrong))
assert.ok(!checkPin(null, '2468'))
assert.ok(!checkPin({ salt: lock.salt }, '2468'))
assert.ok(!checkPin({ salt: lock.salt, hash: 'short' }, '2468'))

// wrong tries: three free, then a second more each, at most 30 s
assert.deepEqual([0, 1, 2, 3, 4, 10, 100].map(waitAfter), [0, 0, 0, 1000, 2000, 8000, 30000])

// what may open
const gm = 'C:/W/Kir', copy = 'C:/W/Kir (player copy)', joined = 'C:/W/Joined', solo = 'C:/W/My hero'
const players = dir => [copy, joined, solo].includes(dir)
assert.ok([gm, copy, joined, solo].every(d => mayOpen({ lock: undefined, unlocked: false, players }, d)), 'no PIN: everything')
assert.ok([gm, copy, joined, solo].every(d => mayOpen({ lock, unlocked: true, players }, d)), 'PIN typed: everything')
assert.ok(!mayOpen({ lock, unlocked: false, players }, gm), 'locked: not the GM world')
assert.ok([copy, joined, solo].every(d => mayOpen({ lock, unlocked: false, players }, d)), 'locked: the players\' worlds')
assert.ok(!mayOpen({ lock, unlocked: false, players }, undefined), 'locked: no folder')
console.log('ok')
