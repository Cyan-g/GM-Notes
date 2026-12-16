// What the live sessions (live.cjs) and the paired devices (devices.cjs) both need on the local network: codes to
// type (no 0/O, 1/I) and compare in constant time, this computer's addresses with their broadcast addresses, a JSON
// reply, and the sealing (AES-256-GCM, a code turned into a key with scrypt; the phone's copy is
// src/android/devicesCrypto.ts). One copy, so the two can't drift apart.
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
/** Adapters of virtual machines, containers and VPN tools, by name: listed after the real network. */
const VIRTUAL = /vethernet|hyper-v|virtualbox|vmware|vbox|wsl|docker|radmin|hamachi|zerotier|tailscale|wireguard|openvpn|tap-|tun|npcap|loopback|bluetooth/i
/** A home-network address (192.168.x, 10.x, 172.16–31.x). */
const homeAddress = ip => ip[0] === 192 && ip[1] === 168 || ip[0] === 10 || ip[0] === 172 && ip[1] >= 16 && ip[1] <= 31
/**
 * This computer's addresses on the local networks (IPv4), with each network's broadcast address. The real network
 * comes first (the address shown to type in): a home address on a real adapter, then other real adapters, then
 * virtual ones (a VPN tool's 26.x, Hyper-V's switch); a link-local 169.254.x (no network there) last.
 */
function networks() {
  const out = []
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue
      const ip = a.address.split('.').map(Number), mask = a.netmask.split('.').map(Number)
      const rank = ip[0] === 169 && ip[1] === 254 ? 3 : VIRTUAL.test(name) ? 2 : homeAddress(ip) ? 0 : 1
      out.push({ address: a.address, broadcast: ip.map((n, i) => (n | (~mask[i] & 255))).join('.'), rank })
    }
  }
  return out.sort((x, y) => x.rank - y.rank).map(({ rank, ...n }) => n)
}
/** A JSON reply that's never cached. */
function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

/** Sealed with a 32-byte key: 12 bytes IV, 16 bytes tag, the ciphertext. `data`: bytes, or anything JSON. */
function seal(key, data) {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data), 'utf8')), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body])
}
/** Open a sealed buffer (throws if the key is wrong or it was changed on the way). */
function unseal(key, buf) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12))
  d.setAuthTag(buf.subarray(12, 28))
  return Buffer.concat([d.update(buf.subarray(28)), d.final()])
}
const unsealJson = (key, buf) => JSON.parse(unseal(key, buf).toString('utf8'))
/** A typed code turned into a key, with the salt the other side gave (slow on purpose: guessing codes takes long). */
const codeKey = (code, salt) => crypto.scryptSync(plainCode(code), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
/** A sealed 200 answer. */
function sealed(res, key, data) { res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }); res.end(seal(key, data)) }
/** A request's body, at most `max` bytes (then it fails and the request is dropped). */
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0
    req.on('data', d => { size += d.length; if (size > max) { reject(new Error('Too big')); req.destroy() } else parts.push(d) })
    req.on('end', () => resolve(Buffer.concat(parts)))
    req.on('error', reject)
  })
}

module.exports = { ALPHABET, newCode, plainCode, sameCode, networks, json, seal, unseal, unsealJson, codeKey, sealed, readBody }
