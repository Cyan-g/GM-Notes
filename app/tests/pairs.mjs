// A world's pairings on one device (shared/pairs.js): npx jiti tests/pairs.mjs
import assert from 'node:assert'
import { addPairing, peerKey } from '../shared/pairs.js'

const peer = name => ({ name, host: '10.0.0.2', port: 47110, got: 0, log: '', since: '' })
// the first pairing brings the world's key
let pair = addPairing(undefined, { key: 'A', device: 'laptop' }, peer('Laptop'))
assert.deepEqual(pair, { key: 'A', peers: { laptop: peer('Laptop') } })
assert.equal(peerKey(pair, 'laptop'), 'A')
// a second computer with the same key: one more device, nothing kept apart
pair = addPairing(pair, { key: 'A', device: 'desk' }, peer('Desk'))
assert.deepEqual(Object.keys(pair.peers), ['laptop', 'desk'])
assert.equal(peerKey(pair, 'desk'), 'A')
// a computer that made its own key: the others stay, its key is kept for it alone
pair = addPairing(pair, { key: 'B', device: 'office' }, peer('Office'))
assert.equal(pair.key, 'A')
assert.deepEqual(Object.keys(pair.peers), ['laptop', 'desk', 'office'])
assert.equal(peerKey(pair, 'office'), 'B')
assert.equal(peerKey(pair, 'laptop'), 'A')
// paired again with the world's key: its own key goes
pair = addPairing(pair, { key: 'A', device: 'office' }, peer('Office'))
assert.equal(peerKey(pair, 'office'), 'A')
assert.equal(pair.peers.office.key, undefined)
// a device that isn't paired: the world's key (the server's check fails on the device ID first)
assert.equal(peerKey(pair, 'nobody'), 'A')
assert.equal(peerKey(undefined, 'x'), null)
console.log('pairs ok')
