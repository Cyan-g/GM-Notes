// The QR code's link that a phone scans instead of typing an address and a code: written and read back, and anything
// else refused. app/qrLink.ts.
import assert from 'node:assert/strict'
import { qrLink, readQrLink, targetsOf } from '../src/app/qrLink'

const join = { kind: 'join', code: 'K7QM-4XPT', addresses: ['192.168.1.20', '10.0.0.5'], port: 47100 }
assert.deepEqual(readQrLink(qrLink(join)), join, 'a live session link reads back as it was')
const pair = { kind: 'pair', code: 'ABCD-1234', addresses: ['my-pc.tail1234.ts.net'], port: 47115 }
assert.deepEqual(readQrLink(qrLink(pair)), pair, 'a pairing link with a host name and another port')
assert.deepEqual(targetsOf(join, 47100), ['192.168.1.20', '10.0.0.5'], 'the usual port is left out')
assert.deepEqual(targetsOf(pair, 47110), ['my-pc.tail1234.ts.net:47115'], 'another port is added')
assert.equal(readQrLink('gmnotes://join?c=k7qm4xpt&a=192.168.1.20').code, 'K7QM4XPT', 'a code without the dash, in small letters')

for (const bad of ['https://example.com', 'gmnotes://join?c=K7QM-4XPT', 'gmnotes://join?a=192.168.1.20',
  'gmnotes://open?c=K7QM-4XPT&a=192.168.1.20', 'gmnotes://join?c=K7QM-4XPT&a=192.168.1.20&p=99999',
  'gmnotes://join?c=<b>&a=192.168.1.20', 'gmnotes://join?c=K7QM-4XPT&a=evil.com/x%20y'])
  assert.equal(readQrLink(bad), null, `refused: ${bad}`)
assert.deepEqual(readQrLink('gmnotes://join?c=K7QM-4XPT&a=user@host,192.168.1.2').addresses, ['192.168.1.2'], 'an address that is not one is dropped')
