// A player's side of a live session (the same protocol as electron/live.cjs, whose GM side serves it): find the GM
// by UDP or by a typed address, join with the code once (the code is turned into a key with scrypt and never sent; the
// GM's app answers with this app's own key), keep an event stream open while the GM hosts, read the world from the
// GM, see the board and trade at it, and send the player's characters. Every request after joining carries a stamp
// sealed with this app's key; bodies, answers and events are sealed. The phone never hosts.
import { Lan, lanRequest } from './lan'
import { b64, codeKey, seal, unb64, unseal, unsealJson } from './devicesCrypto'

const PORT = 47100
const HELLO = 'gm-notes-live?'
/** The protocol: 2 is the sealed one. */
const V = 2
const FILE = /^files\/[0-9a-f]{32}(\.[a-z0-9]{1,6})?$/
const OLD_GM = "Your GM's GM Notes is older than yours: they need to update it before you can join."
const NOT_GM = "That isn't your GM's session (it couldn't answer with the code)."
type Target = { host: string; port: number }
export type LiveKey = { id: string; key: string }
/** `code`: a world saved before the sealed sessions; it joins with it once and keeps the key instead. */
export interface LiveFollow { worldId: string; host?: string; port?: number; device?: LiveKey; code?: string; who?: string; me?: string }
type PlayerState = { state: 'off' | 'searching' | 'connected' | 'wrong-code' | 'old-gm'; host?: string; port?: number }

const enc = new TextEncoder()
const text = (b: Uint8Array) => new TextDecoder().decode(b)
const nonce = () => b64(crypto.getRandomValues(new Uint8Array(12)))

export function createLiveClient(hooks: { saveLiveHost(host: string, port: number): void; saveLiveDevice(device: LiveKey): void }) {
  const players = new Set<(s: PlayerState) => void>(), published = new Set<(d: string) => void>(), shared = new Set<(d: string) => void>(), boards = new Set<(d: string) => void>()
  let follow: LiveFollow | null = null
  let gen = 0
  let streamId = ''
  /** The stream's events didn't open with this app's key: not the GM's app after all. */
  let streamBad = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let state: PlayerState = { state: 'off' }
  const setState = (s: PlayerState['state'], extra: Partial<PlayerState> = {}) => { state = { state: s, ...extra }; for (const cb of players) cb(state) }
  const keyOf = (d: LiveKey) => unb64(d.key)

  // the plugin's events, for the one stream this client keeps (each sealed with this app's key)
  void Lan.addListener('stream', m => {
    if (m.id !== streamId || m.event !== 'sealed' || !m.data || !follow?.device) return
    const id = m.id
    unsealJson<{ e: string; d: string }>(keyOf(follow.device), unb64(m.data)).then(x => {
      if (id !== streamId) return
      if (x.e === 'published' && x.d) for (const cb of published) cb(x.d)
      if (x.e === 'shared' && x.d) for (const cb of shared) cb(x.d)
      // the board (src/board): what the GM shows the table now, "null" when taken down
      if (x.e === 'board' && x.d) for (const cb of boards) cb(x.d)
    }, () => { if (id === streamId) { streamBad = true; void Lan.closeStream({ id }).catch(() => undefined) } })
  })
  void Lan.addListener('streamOpen', m => {
    if (m.id !== streamId || !follow?.host || !follow.port) return
    setState('connected', { host: follow.host, port: follow.port })
  })
  void Lan.addListener('streamClosed', m => {
    if (m.id !== streamId || !follow) return
    const g = Number(m.id.split(':')[0])
    if (g !== gen) return
    // cut off, or the GM's world forgot this app: it needs the code again (tried now and then: a fake GM answering 401
    // mustn't park it for good; the key stays until a new one comes)
    if (m.status === 401) { setState('wrong-code'); retryAt(g, 60_000); return }
    if (m.status === 426) { setState('old-gm'); retryAt(g, 60_000); return }
    setState('searching')
    // dropped while connected: soon again; never connected (or not the GM): a calmer retry
    retryAt(g, m.status === 200 && !streamBad ? 3000 : 20_000)
  })

  const errorOf = (r: { status: number; body: Uint8Array }) => { try { return JSON.parse(text(r.body)).error as string } catch { return `The GM's app answered ${r.status}.` } }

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

  /** The headers that say which app this is: its id and a stamp sealed with its key. */
  const stampFor = async (d: LiveKey, rel: string, extra: Record<string, string> = {}) =>
    ({ 'x-gm-device': d.id, 'x-gm-auth': b64(await seal(keyOf(d), { path: rel, t: Date.now(), n: nonce(), ...extra })) })

  /** A GM's /hello: the world and salt of a sealed session, `old` for one from before, or null. */
  async function hello(t: Target, timeout = 2500): Promise<{ worldId: string; title: string; salt: string; old?: false } | { old: true; worldId: string } | null> {
    try {
      const r = await lanRequest(t, '/hello', { timeout })
      const x = r.status === 200 ? JSON.parse(text(r.body)) : null
      if (x?.app !== 'gm-notes') return null
      return Number(x.v) >= V && typeof x.salt === 'string' ? { worldId: String(x.worldId), title: String(x.title ?? ''), salt: x.salt } : { old: true, worldId: String(x.worldId) }
    } catch { return null }
  }

  /** Join a GM's session with its code: { ok, worldId, title, device } or { error }. */
  async function join(t: Target, code: string, who = ''): Promise<{ ok: true; worldId: string; title: string; device: LiveKey } | { ok?: false; error: string }> {
    const h = await hello(t, 8000)
    if (!h) return { error: `No GM Notes session answers at ${t.host}:${t.port}.` }
    if (h.old) return { error: OLD_GM }
    const k = await codeKey(code, h.salt), n = nonce()
    let r
    try { r = await lanRequest(t, '/join', { method: 'POST', body: await seal(k, { who: who || 'Android', n }), timeout: 15_000, headers: { 'content-type': 'application/octet-stream' } }) } catch { return { error: `No GM Notes session answers at ${t.host}:${t.port}.` } }
    if (r.status !== 200) return { error: errorOf(r) }
    let x: { n?: string; id?: string; key?: string; worldId?: string; title?: string }
    try { x = await unsealJson(k, r.body) } catch { return { error: NOT_GM } }
    if (x?.n !== n || typeof x.id !== 'string' || typeof x.key !== 'string') return { error: NOT_GM }
    return { ok: true, worldId: String(x.worldId), title: String(x.title ?? ''), device: { id: x.id, key: x.key } }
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
    if (!(cfg?.device || cfg?.code) || !cfg.worldId) return
    follow = { ...cfg }
    void connect(gen)
  }

  async function connect(g: number) {
    clearTimeout(retry)
    if (!follow || g !== gen) return
    if (state.state !== 'searching') setState('searching')
    let target: Target | null = null
    let h: Awaited<ReturnType<typeof hello>> = null
    if (follow.host && follow.port) {
      h = await hello({ host: follow.host, port: follow.port })
      if (h?.worldId === follow.worldId) target = { host: follow.host, port: follow.port }
    }
    if (!target && g === gen) {
      const x = (await discover()).find(d => d.worldId === follow?.worldId)
      if (x) { target = { host: x.host, port: x.port }; h = await hello(target); hooks.saveLiveHost(x.host, x.port) }
    }
    if (g !== gen || !follow) return
    if (!target || !h) return retryAt(g, 20_000)
    follow.host = target.host; follow.port = target.port
    if (h.old) { setState('old-gm'); return retryAt(g, 60_000) }
    // a world saved with the code (before the sealed sessions): join with it once, then keep the key instead
    if (!follow.device && follow.code) {
      const r = await join(target, follow.code, follow.who)
      if (g !== gen || !follow) return
      if (!r.ok) { const wrong = /wrong code/i.test(r.error); if (wrong) setState('wrong-code'); return retryAt(g, wrong ? 60_000 : 20_000) }
      follow.device = r.device; delete follow.code
      hooks.saveLiveDevice(r.device)
    }
    if (!follow.device) { setState('wrong-code'); return }
    streamId = `${g}:${Date.now()}`
    streamBad = false
    // "connected" once the GM's app took the stamp and the stream is open (streamOpen above), not before
    try {
      await Lan.openStream({ id: streamId, host: target.host, port: target.port, path: '/events',
        headers: await stampFor(follow.device, 'events', { who: follow.who || 'Android', me: follow.me ?? '' }) })
    } catch { setState('searching'); retryAt(g, 20_000) }
  }

  /** A file of the followed world from the GM: its bytes, null when the GM has no such file, undefined with no live session to read from. */
  async function read(rel: string): Promise<Uint8Array | null | undefined> {
    const d = follow?.device
    if (!d || !follow?.host || !follow.port || (rel !== 'world.json' && !FILE.test(rel))) return undefined
    try {
      const r = await lanRequest({ host: follow.host, port: follow.port }, '/' + rel, { headers: await stampFor(d, rel), timeout: 30_000 })
      if (r.status === 200) return await unseal(keyOf(d), r.body)
      if (r.status === 404) return rel === 'world.json' ? undefined : null
      return undefined
    } catch { return undefined }
  }

  /** A sealed POST to the GM: the answer as it came. */
  async function post(rel: string, body: string, timeout: number) {
    const d = follow!.device!
    return lanRequest({ host: follow!.host!, port: follow!.port! }, '/' + rel, { method: 'POST', headers: { ...(await stampFor(d, rel)), 'content-type': 'application/octet-stream' }, body: await seal(keyOf(d), enc.encode(body)), timeout })
  }

  /** Send the player's characters (JSON text) to the GM: { ok } or { error }. */
  async function sendCharacters(body: string): Promise<{ ok: true } | { error: string }> {
    if (!follow?.device || !follow.host || !follow.port || state.state !== 'connected') return { error: 'Not connected to the GM.' }
    try {
      const r = await post('character', body, 30_000)
      return r.status === 202 ? { ok: true } : { error: errorOf(r) }
    } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
  }

  /** Buy or sell at the board (JSON text: world, character, action, …): how it went, { ok, note } or { error }. */
  async function trade(body: string): Promise<{ ok: true; note: string } | { error: string }> {
    if (!follow?.device || !follow.host || !follow.port || state.state !== 'connected') return { error: 'Not connected to the GM.' }
    const d = follow.device
    try {
      // the GM's app answers within 10 s
      const r = await post('trade', body, 15_000)
      if (r.status !== 200) return { error: errorOf(r) }
      try { return await unsealJson(keyOf(d), r.body) } catch { return { error: "The GM's app answered something odd." } }
    } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
  }

  return {
    discover, join, parseAddress, followLive, stopPlayer, read, sendCharacters, trade,
    status: () => state,
    onPlayer: (cb: (s: PlayerState) => void) => { players.add(cb) },
    onPublished: (cb: (d: string) => void) => { published.add(cb) },
    onShared: (cb: (d: string) => void) => { shared.add(cb) },
    onBoard: (cb: (d: string) => void) => { boards.add(cb) },
  }
}
