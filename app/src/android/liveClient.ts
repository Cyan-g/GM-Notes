// A player's side of a live session (the same protocol as electron/live.cjs, whose DM side serves it): find the DM
// by UDP or by a typed address, check the code, keep an event stream open while the DM hosts, read the world from
// the DM, and send the player's characters. The phone never hosts.
import { Lan, lanRequest } from './lan'

const PORT = 47100
const HELLO = 'gm-notes-live?'
const FILE = /^files\/[0-9a-f]{32}(\.[a-z0-9]{1,6})?$/
type Target = { host: string; port: number }
export interface LiveFollow { worldId: string; host?: string; port?: number; code: string; who?: string; me?: string }
type PlayerState = { state: 'off' | 'searching' | 'connected' | 'wrong-code'; host?: string; port?: number }

const text = (b: Uint8Array) => new TextDecoder().decode(b)

export function createLiveClient(hooks: { saveLiveHost(host: string, port: number): void }) {
  const players = new Set<(s: PlayerState) => void>(), published = new Set<(d: string) => void>(), shared = new Set<(d: string) => void>()
  let follow: LiveFollow | null = null
  let gen = 0
  let streamId = ''
  let retry: ReturnType<typeof setTimeout> | undefined
  let state: PlayerState = { state: 'off' }
  const setState = (s: PlayerState['state'], extra: Partial<PlayerState> = {}) => { state = { state: s, ...extra }; for (const cb of players) cb(state) }

  // the plugin's events, for the one stream this client keeps
  void Lan.addListener('stream', m => {
    if (m.id !== streamId) return
    if (m.event === 'published' && m.data) for (const cb of published) cb(m.data)
    if (m.event === 'shared' && m.data) for (const cb of shared) cb(m.data)
  })
  void Lan.addListener('streamClosed', m => {
    if (m.id !== streamId || !follow) return
    const g = Number(m.id.split(':')[0])
    if (g !== gen) return
    if (m.status === 401) { setState('wrong-code'); return }
    setState('searching')
    // dropped while connected: soon again; never connected: a calmer retry
    retryAt(g, m.status === 200 ? 3000 : 20_000)
  })

  const errorOf = (r: { status: number; body: Uint8Array }) => { try { return JSON.parse(text(r.body)).error as string } catch { return `The DM's app answered ${r.status}.` } }

  /** "192.168.1.20" or "192.168.1.20:47100" → a target. */
  function parseAddress(s: string): Target | null {
    const m = String(s ?? '').trim().match(/^([\w.-]+)(?::(\d{2,5}))?$/)
    return m ? { host: m[1], port: Number(m[2] ?? PORT) } : null
  }

  /** Ask the local network who is hosting. */
  async function discover(ms = 1500) {
    try {
      const { found } = await Lan.discover({ hello: HELLO, port: PORT, ms })
      const out = new Map<string, { worldId: string; title: string; host: string; port: number }>()
      for (const f of found) {
        try {
          const x = JSON.parse(f.reply)
          if (x?.app === 'gm-notes' && x.worldId && x.port) out.set(`${x.worldId}@${f.host}`, { worldId: String(x.worldId), title: String(x.title ?? ''), host: f.host, port: Number(x.port) })
        } catch { /* not ours */ }
      }
      return [...out.values()]
    } catch { return [] }
  }

  const get = (t: Target, rel: string, code: string, timeout = 8000) => lanRequest(t, '/' + rel, { headers: code ? { 'x-gm-code': code } : {}, timeout })

  /** Check a code with a DM's app: { ok, worldId, title } or { error }. */
  async function check(t: Target, code: string) {
    try {
      const r = await get(t, 'check', code)
      if (r.status === 200) return JSON.parse(text(r.body))
      return { error: errorOf(r) }
    } catch { return { error: `No GM Notes session answers at ${t.host}:${t.port}.` } }
  }

  function stopPlayer() {
    gen++
    follow = null
    clearTimeout(retry)
    if (streamId) void Lan.closeStream({ id: streamId }).catch(() => undefined)
    streamId = ''
    if (state.state !== 'off') setState('off')
  }
  function retryAt(g: number, ms: number) { clearTimeout(retry); if (g === gen) retry = setTimeout(() => void connect(g), ms) }

  function followLive(cfg: LiveFollow | null | undefined) {
    stopPlayer()
    if (!cfg?.code || !cfg.worldId) return
    follow = { ...cfg }
    void connect(gen)
  }

  async function connect(g: number) {
    clearTimeout(retry)
    if (!follow || g !== gen) return
    if (state.state !== 'searching') setState('searching')
    let target: Target | null = null
    if (follow.host && follow.port) {
      try {
        const r = await get({ host: follow.host, port: follow.port }, 'hello', '', 2500)
        if (r.status === 200 && JSON.parse(text(r.body)).worldId === follow.worldId) target = { host: follow.host, port: follow.port }
      } catch { /* not there any more */ }
    }
    if (!target && g === gen) {
      const x = (await discover()).find(d => d.worldId === follow?.worldId)
      if (x) { target = { host: x.host, port: x.port }; hooks.saveLiveHost(x.host, x.port) }
    }
    if (g !== gen || !follow) return
    if (!target) return retryAt(g, 20_000)
    follow.host = target.host; follow.port = target.port
    streamId = `${g}:${Date.now()}`
    setState('connected', { host: target.host, port: target.port })
    try {
      await Lan.openStream({ id: streamId, host: target.host, port: target.port, path: '/events',
        headers: { 'x-gm-code': follow.code, 'x-gm-who': encodeURIComponent(follow.who || 'Android'), 'x-gm-world': follow.me ?? '' } })
    } catch { setState('searching'); retryAt(g, 20_000) }
  }

  /** A file of the followed world from the DM: its bytes, null when the DM has no such file, undefined with no live session to read from. */
  async function read(rel: string): Promise<Uint8Array | null | undefined> {
    if (!follow?.host || !follow.port || (rel !== 'world.json' && !FILE.test(rel))) return undefined
    try {
      const r = await get({ host: follow.host, port: follow.port }, rel, follow.code, 30_000)
      if (r.status === 200) return r.body
      if (r.status === 404) return rel === 'world.json' ? undefined : null
      return undefined
    } catch { return undefined }
  }

  /** Send the player's characters (JSON text) to the DM: { ok } or { error }. */
  async function sendCharacters(body: string): Promise<{ ok: true } | { error: string }> {
    if (!follow?.host || !follow.port || state.state !== 'connected') return { error: 'Not connected to the DM.' }
    try {
      const r = await lanRequest({ host: follow.host, port: follow.port }, '/character', { method: 'POST', headers: { 'x-gm-code': follow.code, 'content-type': 'application/json' }, body: new TextEncoder().encode(body), timeout: 30_000 })
      return r.status === 202 ? { ok: true } : { error: errorOf(r) }
    } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
  }

  return {
    discover, check, parseAddress, followLive, stopPlayer, read, sendCharacters,
    status: () => state,
    onPlayer: (cb: (s: PlayerState) => void) => { players.add(cb) },
    onPublished: (cb: (d: string) => void) => { published.add(cb) },
    onShared: (cb: (d: string) => void) => { shared.add(cb) },
  }
}
