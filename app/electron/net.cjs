// What the live sessions (live.cjs) and the paired devices (devices.cjs) both need on the local network: codes to
// type (no 0/O, 1/I) and compare in constant time, this computer's addresses with their broadcast addresses, and a
// JSON reply. One copy, so the two can't drift apart.
const os = require('node:os')
const crypto = require('node:crypto')

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
/** A new code like K7QM-4XPT. */
function newCode() {
  const b = crypto.randomBytes(8)
  let s = ''
  for (let i = 0; i < 8; i++) s += ALPHABET[b[i] % 32]
  return `${s.slice(0, 4)}-${s.slice(4)}`
}
/** A code as typed, without spaces, dashes or case. */
const plainCode = c => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
/** Two codes the same (compared in constant time). */
function sameCode(a, b) {
  const x = Buffer.from(plainCode(a)), y = Buffer.from(plainCode(b))
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y)
}
/** This computer's addresses on the local networks (IPv4), with each network's broadcast address. */
function networks() {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue
      const ip = a.address.split('.').map(Number), mask = a.netmask.split('.').map(Number)
      out.push({ address: a.address, broadcast: ip.map((n, i) => (n | (~mask[i] & 255))).join('.') })
    }
  }
  return out
}
/** A JSON reply that's never cached. */
function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

module.exports = { ALPHABET, newCode, plainCode, sameCode, networks, json }
