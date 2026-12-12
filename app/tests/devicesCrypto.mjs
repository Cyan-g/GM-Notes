// The page's sealing (src/android/devicesCrypto.ts) and the computer's (electron/devices.cjs) must read each other's output.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { seal, unseal, unsealJson, codeKey } from '../src/android/devicesCrypto.ts'
const require = createRequire(import.meta.url)
const dev = require('../electron/devices.cjs')

const key = crypto.randomBytes(32)
// page → computer
const a = await seal(key, { hello: 'wörld', n: 3 })
assert.deepEqual(JSON.parse(dev.unseal(key, Buffer.from(a)).toString('utf8')), { hello: 'wörld', n: 3 })
// computer → page
const b = dev.seal(key, { back: [1, 2, 3] })
assert.deepEqual(await unsealJson(key, new Uint8Array(b)), { back: [1, 2, 3] })
// bytes both ways, and a wrong key or a changed byte is refused
const bytes = crypto.randomBytes(100_000)
assert.ok(Buffer.from(await unseal(key, new Uint8Array(dev.seal(key, bytes)))).equals(bytes))
const c = await seal(key, bytes)
assert.ok(dev.unseal(key, Buffer.from(c)).equals(bytes))
await assert.rejects(() => unseal(crypto.randomBytes(32), c))
const d = Uint8Array.from(c); d[40] ^= 1
await assert.rejects(() => unseal(key, d))
// the code → key: the same as the computer's scrypt (the salt is its text)
const salt = crypto.randomBytes(16).toString('base64')
const mine = await codeKey('k7qm-4xpt', salt)
const theirs = crypto.scryptSync('K7QM4XPT', salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
assert.ok(Buffer.from(mine).equals(theirs))
console.log('ok')
