// Syncing this phone's world with the user's other devices (electron/devices.cjs on a computer). The phone only
// connects out: it joins with the code the computer shows, asks the computer for its changes (kept in step by an event
// stream that says "changed", and a slow poll), and sends its own changes and pictures with POST /changes and
// POST /file, which a computer accepts from a paired device. The merge itself is the page's (src/devicesync).
import type { DeviceStatus, Paused } from '../storage/desktop'
import type { SyncBatch } from '../devicesync/merge'
import { Lan, lanRequest } from './lan'
import { b64, codeKey, seal, unb64, unseal, unsealJson } from './devicesCrypto'
import { peerKey } from '../../shared/pairs'
import { startWork, type Work } from '../app/backgroundWork'

const PORT = 47110
const HELLO = 'gm-notes-devices'
const FILE = /^(images|files)\/[^/\\]+$/
type Target = { host: string; port: number }
type Line = { at: string; device: string }
/** What is kept per paired device of a world (in the app's config; the shape of the computer's `config.devices`). */
/** `waitingSince`: since when this phone has changes the computer hasn't got yet (none: all sent). */
export interface Peer { name: string; /** its own sync key, when its pairing brought another than the world's (shared/pairs.js) */ key?: string; host?: string; port?: number; got?: number; log?: string; since?: string; sent?: number; sentLog?: string; waitingSince?: string }
export interface Pair { key: string; peers: Record<string, Peer> }

export interface Hooks {
  me(): Promise<{ id: string; name: string }>
  pairs(): Record<string, Pair>
  savePairs(): Promise<void>
  /** The open world's ID and its changes after `seq` (null: no world open). */
  world(): Promise<null | { id: string; changeBatch(seq: number): Promise<SyncBatch>; readFile(p: string): Promise<Uint8Array | null> }>
  /** A picture or file from another device, into the open world's folder (logged as that device's change). `light`: kept
   * as the light copy keeps it (devicesync/lightCopy.ts), a picture as its preview. */
  writeFile(p: string, bytes: Uint8Array, origin?: Line, light?: boolean): Promise<void>
}

const text = (b: Uint8Array) => new TextDecoder().decode(b)
const errorOf = (r: { status: number; body: Uint8Array }, who = 'The other device') => { try { return JSON.parse(text(r.body)).error as string } catch { return `${who} answered ${r.status}.` } }

export function createDevicesClient(hooks: Hooks) {
  const statusCbs = new Set<(s: DeviceStatus) => void>(), changedCbs = new Set<(id: string) => void>(), progressCbs = new Set<(p: { label: string; done: number; total: number }) => void>()
  /** The paired devices of the open world as they are now: connected (a stream is open) or away. */
  const live = new Map<string, { state: 'connected' | 'connecting' | 'away'; streamId: string; clockOff: number }>()
  let worldId: string | null = null
  let timers: ReturnType<typeof setInterval>[] = []
  let pushTimer: ReturnType<typeof setTimeout> | undefined
  let pushing = false, again = false
  let n = 0
  /**
   * Finding a computer that isn't there: tries in a row that found nothing (or whose stream never opened), and the
   * computers left alone after 3 (`not-found`), or all of them while the phone has no local network (`no-network`).
   * A paused one is tried again on Retry, on joining a local network, and when the app comes to the front again.
   */
  const MISSES = 3
  const misses = new Map<string, number>()
  const paused = new Map<string, Paused>()
  let offline = false
  function missed(id: string) {
    const k = (misses.get(id) ?? 0) + 1
    misses.set(id, k)
    if (k >= MISSES) paused.set(id, 'not-found')
    return k < MISSES
  }
  /** Whether the phone is on a local network now (asked each round; can't tell: as if it were). */
  const onNetwork = () => Lan.network().then(r => r.local, () => true)
  /** Why the last try with a device failed (shown under it in My devices); gone once it works again. */
  const errors = new Map<string, string>()
  const failedWith = (id: string, msg: string | null) => { if ((errors.get(id) ?? null) === msg) return; if (msg) errors.set(id, msg); else errors.delete(id); tell() }

  /** The key to talk to computer `id` of world `w` with: its own, when its pairing brought another (shared/pairs.js). */
  const keyOf = (w: string, id: string) => { const k = peerKey(hooks.pairs()[w], id); return k ? unb64(k) : null }

  // ---------- requests as this device ----------
  async function asMe(target: Target, rel: string, key: Uint8Array, o: { method?: string; body?: Uint8Array; timeout?: number } = {}) {
    const me = await hooks.me()
    const stamp = b64(await seal(key, { path: rel, t: Date.now() }))
    return lanRequest(target, '/' + rel, { method: o.method, body: o.body, timeout: o.timeout ?? 30_000, headers: { 'x-gm-device': me.id, 'x-gm-auth': stamp, ...(o.body ? { 'content-type': 'application/octet-stream' } : {}) } })
  }
  const targetOf = (p: Peer): Target | null => (p.host ? { host: p.host, port: p.port || PORT } : null)

  /** "192.168.1.20" or "192.168.1.20:47110" → a target. */
  function parseAddress(s: string): Target | null {
    const m = String(s ?? '').trim().match(/^\[?([A-Za-z0-9.\-:]+?)\]?(?::(\d{2,5}))?$/)
    return m ? { host: m[1], port: Number(m[2] || PORT) } : null
  }

  // ---------- what the page shows ----------
  async function status(): Promise<DeviceStatus> {
    const me = await hooks.me()
    const pair = worldId ? hooks.pairs()[worldId] : undefined
    return {
      me, port: null, addresses: [], pairing: null,
      devices: Object.entries(pair?.peers ?? {}).map(([id, p]) => ({ id, name: p.name, state: live.get(id)?.state ?? 'away', host: p.host ?? null, port: p.port ?? null, lastSync: p.since || null, clockOff: live.get(id)?.clockOff ?? 0, error: errors.get(id), waitingSince: p.waitingSince ?? null, paused: live.get(id)?.state === 'connected' ? null : offline ? 'no-network' : paused.get(id) ?? null })),
    }
  }
  const tell = () => { void status().then(s => { for (const cb of statusCbs) cb(s) }) }

  // ---------- finding a computer that is pairing ----------
  async function find(ms = 1500) {
    try {
      const { found } = await Lan.discover({ hello: JSON.stringify({ t: HELLO, pairAsk: true }), port: PORT, ms })
      const out = new Map<string, { host: string; port: number; title: string; name: string }>()
      for (const f of found) {
        try {
          const m = JSON.parse(f.reply)
          if (m?.t === HELLO && m.pairing && m.port) out.set(String(m.device || `${f.host}:${m.port}`), { host: f.host, port: Number(m.port), title: String(m.title ?? ''), name: String(m.name ?? '') })
        } catch { /* not ours */ }
      }
      return [...out.values()]
    } catch { return [] }
  }

  // ---------- joining ----------
  /**
   * Join the world a computer is pairing, with its code. Gives what the app needs to make the local copy: the key, the
   * world's identity, the database file's bytes, the log position, and a way to fetch each picture. When `have` says
   * this phone has a copy of that world already (paired again), only the pairing comes (`copy: null`): that copy is
   * synced instead of fetching the whole world again.
   */
  async function join(target: Target, code: string, progress: (label: string, done: number, total: number) => void = () => undefined, have: (worldId: string) => Promise<boolean> = async () => false) {
    let r = await lanRequest(target, '/pair-salt', { timeout: 10_000 })
    if (r.status !== 200) throw new Error(errorOf(r))
    const { salt } = JSON.parse(text(r.body)) as { salt: string }
    const k = await codeKey(code, salt), me = await hooks.me()
    // the computer asks whoever is at it to allow this phone (up to 90 s)
    progress('Waiting for a yes on the computer', 0, 1)
    r = await lanRequest(target, '/pair', { method: 'POST', body: await seal(k, { id: me.id, name: me.name, port: PORT }), timeout: 120_000, headers: { 'content-type': 'application/octet-stream' } })
    if (r.status !== 200) throw new Error(errorOf(r))
    const got = await unsealJson<{ key: string; worldId: string; title: string; device: string; name: string }>(k, r.body)
    const key = unb64(got.key)
    const pairing = { key: got.key, worldId: got.worldId, title: got.title, device: got.device, name: got.name, host: target.host, port: target.port }
    if (await have(got.worldId)) return { ...pairing, copy: null }
    progress('Copying the world', 0, 1)
    r = await asMe(target, 'world', key, { timeout: 300_000 })
    if (r.status !== 200) throw new Error(errorOf(r))
    const world = await unsealJson<{ seq: number; log: string; files: string[]; db: string }>(key, r.body)
    const files = (world.files ?? []).filter(p => typeof p === 'string' && FILE.test(p))
    return {
      ...pairing,
      copy: {
        seq: world.seq, log: world.log, db: unb64(world.db), files,
        /** A picture or file of the world, or null when the computer doesn't have it. */
        async fetch(p: string) {
          const f = await asMe(target, `file?p=${encodeURIComponent(p)}`, key, { timeout: 120_000 })
          return f.status === 200 ? unseal(key, f.body) : null
        },
      },
    }
  }

  // ---------- taking a computer's changes (the page merges) ----------
  async function pull(id: string) {
    const pair = worldId ? hooks.pairs()[worldId] : undefined, saved = pair?.peers[id], key = worldId ? keyOf(worldId, id) : null
    if (!saved || !key) throw new Error("Not one of this world's devices.")
    const target = targetOf(saved)
    if (!target) throw new Error(`${saved.name} isn't reachable.`)
    let r = await asMe(target, `changes?since=${saved.got || 0}`, key)
    if (r.status !== 200) throw new Error(errorOf(r))
    let batch = await unsealJson<SyncBatch>(key, r.body)
    // its log was started over (a restore): everything again, from the top
    if (saved.log && batch.log !== saved.log && saved.got) {
      r = await asMe(target, 'changes?since=0', key)
      if (r.status !== 200) throw new Error(errorOf(r))
      batch = await unsealJson<SyncBatch>(key, r.body)
    }
    return { batch, since: saved.since || '', first: !saved.got }
  }
  async function pulled(id: string, upTo: number, log: string) {
    const saved = worldId ? hooks.pairs()[worldId]?.peers[id] : undefined
    if (!saved) return
    saved.got = upTo; saved.log = log; saved.since = new Date().toISOString()
    await hooks.savePairs()
    tell()
  }
  async function fetchFile(id: string, p: string, origin?: Line, light = false) {
    if (!FILE.test(p)) throw new Error('Not a picture or file.')
    const saved = worldId ? hooks.pairs()[worldId]?.peers[id] : undefined, key = worldId ? keyOf(worldId, id) : null
    const target = saved && targetOf(saved)
    if (!saved || !key || !target) throw new Error("Not one of this world's devices.")
    const r = await asMe(target, `file?p=${encodeURIComponent(p)}`, key, { timeout: 120_000 })
    if (r.status !== 200) throw new Error(errorOf(r))
    await hooks.writeFile(p, await unseal(key, r.body), origin, light)
    return true
  }
  /** A picture or file of the open world from whichever paired computer answers (the light copy fetching what's opened
   * large): its bytes, or null when none of them could give it. */
  async function fetchAny(p: string) {
    if (!FILE.test(p) || !worldId) return null
    for (const [id, saved] of Object.entries(hooks.pairs()[worldId]?.peers ?? {})) {
      const target = targetOf(saved), key = keyOf(worldId, id)
      if (!target || !key) continue
      try {
        const r = await asMe(target, `file?p=${encodeURIComponent(p)}`, key, { timeout: 120_000 })
        if (r.status === 200) return await unseal(key, r.body)
      } catch { /* the next one */ }
    }
    return null
  }

  // ---------- sending this phone's changes ----------
  /** Soon after a save here (several saves in a row go out together). */
  /** Something changed here (a save, a picture): each computer has it waiting from now on, until it's sent. */
  function changedHere() {
    const peers = worldId ? Object.values(hooks.pairs()[worldId]?.peers ?? {}) : []
    const fresh = peers.filter(p => !p.waitingSince)
    if (fresh.length) { const now = new Date().toISOString(); for (const p of fresh) p.waitingSince = now; void hooks.savePairs(); tell() }
    pushSoon()
  }
  /** Changes made here are waiting to go: that counts as work going on (app/backgroundWork.ts), so leaving the app
   * right after an edit still sends it; ended when a round of sending is over. */
  let sending: Work | undefined
  const waiting = () => !!worldId && Object.values(hooks.pairs()[worldId]?.peers ?? {}).some(p => p.waitingSince)
  function pushSoon(ms = 3000) {
    if (!worldId || !Object.keys(hooks.pairs()[worldId]?.peers ?? {}).length) return
    if (waiting() && !sending && !offline) sending = startWork("Sending this phone's changes")
    clearTimeout(pushTimer)
    pushTimer = setTimeout(() => void pushNow(), ms)
  }
  async function pushNow() {
    if (pushing) { again = true; return }
    pushing = true
    if (waiting() && !sending && !offline) sending = startWork("Sending this phone's changes")
    try {
      do {
        again = false
        const w = await hooks.world()
        const pair = w ? hooks.pairs()[w.id] : undefined
        if (!w || !pair) break
        // no local network: nothing to reach (the changes wait, and go on Retry or the next Wi-Fi)
        if (offline) break
        for (const [id, saved] of Object.entries(pair.peers)) {
          const target = targetOf(saved), key = keyOf(w.id, id)
          // a computer not found 3 times is left alone until Retry
          if (!target || !key || paused.has(id)) continue
          // away or refused: sent at the next try, and the reason shows in My devices meanwhile
          try { await pushTo(w, key, id, saved, target); failedWith(id, null) } catch (e) { failedWith(id, `Sending this phone's changes failed: ${(e as Error).message}`) }
        }
      } while (again)
    } finally { pushing = false; sending?.end(); sending = undefined }
  }
  async function pushTo(w: NonNullable<Awaited<ReturnType<Hooks['world']>>>, key: Uint8Array, id: string, saved: Peer, target: Target) {
    for (let round = 0; round < 50; round++) {
      let batch = await w.changeBatch(saved.sent || 0)
      // this copy's log was started over (a restore): everything again, from the top
      if (saved.sentLog && batch.log !== saved.sentLog && saved.sent) batch = await w.changeBatch(0)
      // what came from that computer needs no trip back
      const items = batch.items.filter(x => x.device !== id)
      if (items.length) {
        const r = await asMe(target, 'changes', key, { method: 'POST', body: await seal(key, { ...batch, items }), timeout: 120_000 })
        if (r.status !== 200) throw new Error(errorOf(r))
        const done = await unsealJson<{ ok: boolean; files?: { p: string; origin?: Line }[] }>(key, r.body)
        // the pictures its merge needs: sent after the changes that name them
        for (const f of done.files ?? []) {
          if (!FILE.test(f.p)) continue
          // a light copy has only a preview of a picture from another computer: the whole one comes from there (the
          // preview is never sent as the picture); none to be had, and it's left out
          const bytes = await w.readFile(f.p) ?? await fetchAny(f.p)
          if (!bytes) continue
          const q = `file?p=${encodeURIComponent(f.p)}${f.origin ? `&at=${encodeURIComponent(f.origin.at)}&device=${encodeURIComponent(f.origin.device)}` : ''}`
          const up = await asMe(target, q, key, { method: 'POST', body: await seal(key, bytes), timeout: 120_000 })
          if (up.status !== 200) throw new Error(errorOf(up))
        }
      }
      saved.sent = batch.upTo; saved.sentLog = batch.log
      if (!batch.more && saved.waitingSince) { delete saved.waitingSince; tell() }
      await hooks.savePairs()
      if (!batch.more) return
    }
  }

  // ---------- staying in touch ----------
  const streamHandlers: Promise<unknown>[] = []
  function listen() {
    if (streamHandlers.length) return
    streamHandlers.push(Lan.addListener('stream', m => {
      const id = [...live.entries()].find(([, v]) => v.streamId === m.id)?.[0]
      if (!id) return
      if (m.event === 'hello') { try { live.get(id)!.clockOff = Math.round((Date.now() - JSON.parse(m.data).time) / 1000) } catch { /* no clock */ } tell() }
      if (m.event === 'changed') for (const cb of changedCbs) cb(id)
      // "Sync now" on the computer: send what is waiting here, and get its changes
      if (m.event === 'sync') { pushSoon(0); for (const cb of changedCbs) cb(id) }
    }))
    streamHandlers.push(Lan.addListener('streamOpen', m => {
      const id = [...live.entries()].find(([, v]) => v.streamId === m.id)?.[0]
      if (!id) return
      live.get(id)!.state = 'connected'
      misses.delete(id); paused.delete(id)
      failedWith(id, null)
      tell()
      for (const cb of changedCbs) cb(id)
    }))
    streamHandlers.push(Lan.addListener('streamClosed', m => {
      const id = [...live.entries()].find(([, v]) => v.streamId === m.id)?.[0]
      if (!id) return
      const opened = live.get(id)!.state === 'connected'
      live.get(id)!.state = 'away'
      failedWith(id, streamError(m))
      // refused (unpaired there, or the clocks are too far apart): asking again every 15 s would only lock this phone out
      if (m.status === 401) { tell(); return }
      // one that never opened is a miss; after 3, left alone until Retry. A 409 is no miss: the computer is there, with
      // another world open or a copy question to answer, and the phone keeps asking
      const more = opened || m.status === 409 || missed(id)
      tell()
      const g = worldId
      if (more) setTimeout(() => { if (worldId === g) void connect(id) }, 15_000)
    }))
  }
  // the computer's own reason, where it gives one that says more than the code (another world open, the copy question)
  const streamError = (m: { status?: number; reason?: string; error?: string }) =>
    m.status === 401 ? "The computer doesn't accept this phone: it forgot it, another world is open there, or the two clocks are more than 10 minutes apart. Set both clocks right, or pair again."
      : m.status === 429 ? 'The computer is refusing this phone for a few minutes after too many failed tries.'
      : m.status === 409 ? (m.reason ? `The computer says: ${m.reason}` : 'GM Notes there has another world open, or asks whether its world is a copy (answer it there).')
      : m.status && m.status !== 200 ? `The computer answered ${m.status}.`
      : m.error ? `The connection broke: ${m.error}` : null
  /** An event stream to one paired computer (found again by broadcast when it moved); none while it's paused. */
  async function connect(id: string) {
    const pair = worldId ? hooks.pairs()[worldId] : undefined, saved = pair?.peers[id], key = worldId ? keyOf(worldId, id) : null
    if (!worldId || !saved || !key) return
    if (live.get(id)?.state === 'connected' || live.get(id)?.state === 'connecting' || paused.has(id)) return
    // no local network (mobile data only): no tries at all until one comes (the 'network' event) or Retry
    offline = !await onNetwork()
    if (offline) { live.set(id, { state: 'away', streamId: '', clockOff: 0 }); tell(); return }
    let target = targetOf(saved)
    // not answering where it was: ask the network for it (it answers a paired device's hello). The probe asks for
    // something open to anyone: a request it can't check would count as a wrong try there (5 lock this phone out).
    const ok = target && await lanRequest(target, '/pair-salt', { timeout: 2500 }).then(() => true, () => false)
    if (!ok) {
      try {
        const { found } = await Lan.discover({ hello: JSON.stringify({ t: HELLO, worldId, device: (await hooks.me()).id }), port: PORT, ms: 1500 })
        for (const f of found) { try { const m = JSON.parse(f.reply); if (m?.t === HELLO && m.device === id && m.port) { target = { host: f.host, port: Number(m.port) }; saved.host = target.host; saved.port = target.port; await hooks.savePairs() } } catch { /* not ours */ } }
      } catch { /* no network */ }
    }
    if (!target) {
      live.set(id, { state: 'away', streamId: '', clockOff: 0 })
      const more = missed(id)
      tell()
      const g = worldId
      if (more) setTimeout(() => { if (worldId === g) void connect(id) }, 30_000)
      return
    }
    const rel = 'events', me = await hooks.me()
    const streamId = `dev:${id}:${++n}`
    live.set(id, { state: 'connecting', streamId, clockOff: 0 })
    tell()
    void Lan.openStream({ id: streamId, host: target.host, port: target.port, path: '/' + rel, headers: { 'x-gm-device': me.id, 'x-gm-auth': b64(await seal(key, { path: rel, t: Date.now() })) } }).catch(() => undefined)
  }

  /** The open world is now `id` (null: none): stay in touch with its paired computers. */
  function start(id: string | null) {
    if (id === worldId && timers.length) return
    stop()
    worldId = id
    if (!id || !Object.keys(hooks.pairs()[id]?.peers ?? {}).length) { tell(); return }
    listen()
    for (const peer of Object.keys(hooks.pairs()[id].peers)) void connect(peer)
    // a stream may be missed (a sleeping phone): ask for changes now and then anyway, and send what is waiting
    // (not a paused one, nor any while there's no local network)
    timers = [setInterval(() => { if (offline) return; for (const peer of Object.keys(hooks.pairs()[id]?.peers ?? {})) if (!paused.has(peer)) for (const cb of changedCbs) cb(peer); pushSoon(0) }, 60_000)]
    pushSoon(1000)
  }
  function stop() {
    for (const t of timers) clearInterval(t)
    timers = []
    clearTimeout(pushTimer)
    // a push that was waiting won't run now: its work is over
    if (!pushing) { sending?.end(); sending = undefined }
    for (const v of live.values()) if (v.streamId) void Lan.closeStream({ id: v.streamId }).catch(() => undefined)
    live.clear()
    misses.clear(); paused.clear(); offline = false
    worldId = null
  }
  /** Try again: a new round of 3 tries for one paused computer, or all of them (Retry, a new network, the app in front). */
  function retry(id?: string) {
    if (!worldId) return
    offline = false
    const ids = id ? [id] : Object.keys(hooks.pairs()[worldId]?.peers ?? {})
    for (const x of ids) { paused.delete(x); misses.delete(x) }
    tell()
    for (const x of ids) void connect(x)
    pushSoon(0)
  }
  /** The app is in front again: a new round of tries for every computer, and what is waiting is sent. */
  const wake = () => retry()
  // joining a local network (home again): a new round of tries; leaving one: none until the next
  void Lan.addListener('network', m => { if (m.local) retry(); else if (worldId) { offline = true; tell() } }).catch(() => undefined)
  async function forget(id: string) {
    const pair = worldId ? hooks.pairs()[worldId] : undefined
    if (!pair?.peers[id]) return
    delete pair.peers[id]
    const v = live.get(id)
    if (v?.streamId) void Lan.closeStream({ id: v.streamId }).catch(() => undefined)
    live.delete(id)
    await hooks.savePairs()
    tell()
  }

  return {
    status, find, join, pull, pulled, fetchFile, fetchAny, forget, parseAddress, start, stop, wake, retry, pushSoon, pushNow, changedHere,
    onStatus: (cb: (s: DeviceStatus) => void) => { statusCbs.add(cb) },
    onChanged: (cb: (id: string) => void) => { changedCbs.add(cb) },
    onJoinProgress: (cb: (p: { label: string; done: number; total: number }) => void) => { progressCbs.add(cb) },
    progress: (label: string, done: number, total: number) => { for (const cb of progressCbs) cb({ label, done, total }) },
  }
}
