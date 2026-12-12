// The sealing of electron/devices.cjs, in the page: AES-256-GCM as 12 bytes IV, 16 bytes tag, then the ciphertext
// (WebCrypto puts the tag after the ciphertext, so the two are swapped), and the pairing code turned into a key with
// scrypt (N 2^15, r 8, p 1) exactly as the computer does it.
import { scryptAsync } from '@noble/hashes/scrypt'

const enc = new TextEncoder(), dec = new TextDecoder()
const toKey = (key: Uint8Array) => crypto.subtle.importKey('raw', key as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])

/** Sealed: IV, tag, ciphertext. `data`: bytes, or anything JSON. */
export async function seal(key: Uint8Array, data: unknown): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = data instanceof Uint8Array ? data : enc.encode(JSON.stringify(data))
  const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, await toKey(key), plain as BufferSource))
  const ct = out.subarray(0, out.length - 16), tag = out.subarray(out.length - 16)
  const all = new Uint8Array(12 + 16 + ct.length)
  all.set(iv, 0); all.set(tag, 12); all.set(ct, 28)
  return all
}
/** Open a sealed buffer (throws when the key is wrong or it was changed on the way). */
export async function unseal(key: Uint8Array, buf: Uint8Array): Promise<Uint8Array> {
  const iv = buf.subarray(0, 12), tag = buf.subarray(12, 28), ct = buf.subarray(28)
  const joined = new Uint8Array(ct.length + 16)
  joined.set(ct, 0); joined.set(tag, ct.length)
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 }, await toKey(key), joined as BufferSource))
}
export async function unsealJson<T = any>(key: Uint8Array, buf: Uint8Array): Promise<T> { return JSON.parse(dec.decode(await unseal(key, buf))) as T }

/** A code as typed, without spaces, dashes or case. */
export const plainCode = (c: string) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
/** The key a pairing code makes with the salt the computer gave (the salt is used as its text, as Node does). */
export const codeKey = (code: string, salt: string) => scryptAsync(enc.encode(plainCode(code)), enc.encode(salt), { N: 1 << 15, r: 8, p: 1, dkLen: 32, asyncTick: 20 })

export const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }
export const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
