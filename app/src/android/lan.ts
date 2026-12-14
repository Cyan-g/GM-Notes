// The native "Lan" plugin (android/.../LanPlugin.java): plain HTTP to another device on the Wi-Fi, an event stream, and
// the UDP broadcast that finds a GM's session. The phone only connects out; it never runs a server.
import { registerPlugin } from '@capacitor/core'

interface LanPlugin {
  request(o: { host: string; port: number; path: string; method?: string; headers?: Record<string, string>; body?: string; timeout?: number }): Promise<{ status: number; body: string }>
  openStream(o: { id: string; host: string; port: number; path: string; headers?: Record<string, string> }): Promise<void>
  closeStream(o: { id: string }): Promise<void>
  discover(o: { hello: string; port: number; ms?: number }): Promise<{ found: { host: string; reply: string }[] }>
  /** Whether the phone is on a local network (Wi-Fi, Ethernet or a VPN), not mobile data alone. */
  network(): Promise<{ local: boolean }>
  addListener(event: 'network', cb: (m: { local: boolean }) => void): Promise<{ remove(): Promise<void> }>
  addListener(event: 'stream', cb: (m: { id: string; event: string; data: string }) => void): Promise<{ remove(): Promise<void> }>
  addListener(event: 'streamOpen', cb: (m: { id: string }) => void): Promise<{ remove(): Promise<void> }>
  addListener(event: 'streamClosed', cb: (m: { id: string; status?: number; reason?: string; error?: string }) => void): Promise<{ remove(): Promise<void> }>
}
export const Lan = registerPlugin<LanPlugin>('Lan')

export const bytesToBase64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }
export const base64ToBytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

/** One request to a device on the network: its status and body bytes. Throws when it can't be reached. */
export async function lanRequest(target: { host: string; port: number }, path: string, o: { method?: string; headers?: Record<string, string>; body?: Uint8Array; timeout?: number } = {}) {
  const r = await Lan.request({ host: target.host, port: target.port, path, method: o.method, headers: o.headers, body: o.body ? bytesToBase64(o.body) : undefined, timeout: o.timeout })
  return { status: r.status, body: base64ToBytes(r.body) }
}
