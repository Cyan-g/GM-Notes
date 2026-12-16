// Syncing a world with the user's other devices over the network (the merge itself happens in the window,
// src/devicesync). Every device with the world open runs a small HTTP server (TCP 47110, or the next free port up
// to 47119) and listens on UDP 47110 for other devices looking for the same world. The devices know each other
// from pairing: one shows a code, the other types it in, gets the world's sync key and a full copy of the world.
//
// Everything after pairing is sealed with the world's key (AES-256-GCM): requests carry a sealed stamp (the path and
// the time), answers are sealed. Pairing itself: the joining device fetches a salt, turns the code into a key with
// scrypt, and sends its name sealed with that; a device that can open it knows the code, and gets the world's key
// back sealed the same way, once whoever is at the showing device allows it (asked in its window; no answer in 90 s is
// a no, and a no ends pairing). Five wrong tries end pairing; pairing ends by itself after ten minutes.
//
// Swapping changes: each device keeps an event stream open to each other device it found; "changed" on that stream
// (sent after every save) tells the window to ask for the changes after the last point it got (GET /changes).
// Pictures and files are fetched by path (GET /file), only from images/ and files/.
const http = require('node:http')
const dgram = require('node:dgram')
const os = require('node:os')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { peerKey } = require('../shared/pairs.js')

const PORT = 47110
const HELLO = 'gm-notes-devices'
const FILE = /^(images|files)\/[^/\\]+$/
const PAIR_MS = 10 * 60_000
/** How long a device with the right code waits for the user at this one to allow it. */
const ASK_MS = 90_000
/** A request's stamp may be this far off (clocks between devices differ a little). */
const STAMP_MS = 10 * 60_000
/** The most a request body may weigh (pairing sends a name). */
const MAX_BODY = 64 * 1024
/** A device that only connects out (a phone) sends its changes and pictures to this one: a batch or a picture may be big. */
const MAX_PUSH = 200 * 1024 * 1024
/** A device that only connects out counts as there while it asked for something within this long. */
const SEEN_MS = 2 * 60_000

// codes, addresses and JSON replies: shared with live.cjs
const { newCode, plainCode, networks, json } = require('./net.cjs')
/** Sealed with a 32-byte key: 12 bytes IV, 16 bytes tag, the ciphertext. */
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
const codeKey = (code, salt) => crypto.scryptSync(plainCode(code), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })

function sealed(res, key, data) { res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }); res.end(seal(key, data)) }
function readBody(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0
    req.on('data', d => { size += d.length; if (size > max) { reject(new Error('Too big')); req.destroy() } else parts.push(d) })
    req.on('end', () => resolve(Buffer.concat(parts)))
    req.on('error', reject)
  })
}
/** "192.168.1.20", "192.168.1.20:47111", "laptop.tail1234.ts.net" → { host, port }. */
function parseAddress(s) {
  const m = String(s ?? '').trim().match(/^\[?([A-Za-z0-9.\-:]+?)\]?(?::(\d{2,5}))?$/)
  return m ? { host: m[1], port: Number(m[2] || PORT) } : null
}

/**
 * @param {{
 *   send: (channel: string, data: unknown) => void,
 *   me: () => { id: string, name: string },
 *   world: () => null | { db: any, worldId: string, title: string, dir: string },
 *   pairs: () => Record<string, any>, savePairs: () => void,
 *   apply: (id: string, batch: any) => Promise<{ files: { p: string, origin?: { at: string, device: string } }[] }>,
 *   acceptFile: (id: string, p: string, data: Buffer, origin?: { at: string, device: string }) => Promise<void>,
 *   allow: (who: { name: string, host: string, title: string }) => Promise<true | false | 'late'>,
 * }} hooks  send: to the window. me: this device. world: the open world. pairs: config.devices (by world ID), kept by main.cjs.
 *   allow: asks the window whether a device with the right code may pair ('late': nobody answered within ASK_MS).
 */
function createDevices(hooks) {
  /** @type {null | { server: http.Server, udp: dgram.Socket | null, port: number, worldId: string, beat: NodeJS.Timeout, fails: Map<string, { n: number, until: number }> }} */
  let srv = null
  /** Pairing: open for a while with a code; the salt the joining device turns the code into a key with. */
  let pairing = null
  /** The other devices of the open world as found on the network (by device ID). */
  const peers = new Map()
  /** Event streams this device's server holds for the others (to tell them "changed"). */
  const streams = new Set()
  /** Paired devices that only connect out (a phone): when each last asked for something. */
  const seen = new Map()
  const isSeen = id => (seen.get(id) ?? 0) > Date.now() - SEEN_MS || [...streams].some(s => s.id === id)
  /**
   * Calling a paired device that isn't there: calls in a row that got no stream, and the devices left alone after 3
   * (`not-found`); with no network here at all, none is called (`no-network`). Hello on the network goes on (it's how
   * the others find this computer). A new round comes with Retry, a new network, the world opened again, or the
   * device itself asking here.
   */
  const MISSES = 3
  const misses = new Map()
  const paused = new Set()
  /** The addresses at the last look, to notice joining a network. */
  let lastNet = null
  const onNetwork = () => networks().some(n => !n.address.startsWith('169.254.'))
  function missed(id) {
    const k = (misses.get(id) ?? 0) + 1
    misses.set(id, k)
    if (k >= MISSES) paused.add(id)
  }

  const pairOf = worldId => hooks.pairs()[worldId]
  /** The key to talk to device `id` of a world with (its own, when its pairing brought another; shared/pairs.js). */
  const keyOf = (worldId, id) => { const k = peerKey(pairOf(worldId), id); return k ? Buffer.from(k, 'base64') : null }
  const openPair = () => { const w = hooks.world(); return w ? pairOf(w.worldId) : null }

  function status() {
    const w = hooks.world(), pair = w ? pairOf(w.worldId) : null
    return {
      me: hooks.me(), port: srv?.port ?? null, addresses: networks().map(n => n.address),
      pairing: pairing ? { code: pairing.code, until: pairing.until } : null,
      devices: Object.entries(pair?.peers ?? {}).map(([id, p]) => {
        const live = peers.get(id)
        const state = live?.state === 'connected' || isSeen(id) ? 'connected' : (live?.state ?? 'away')
        const why = state === 'connected' ? null : !onNetwork() ? 'no-network' : paused.has(id) ? 'not-found' : null
        return { id, name: p.name, state, host: live?.host ?? p.host ?? null, port: live?.port ?? p.port ?? null, lastSync: p.since || null, clockOff: live?.clockOff ?? 0, paused: why }
      }),
    }
  }
  const tell = () => hooks.send('devices:status', status())

  // ======================= serving the others =======================

  function authorized(req, rel) {
    const w = hooks.world()
    if (!w) return null
    const id = String(req.headers['x-gm-device'] ?? ''), key = keyOf(w.worldId, id)
    if (!key || !pairOf(w.worldId)?.peers?.[id]) return null
    try {
      const stamp = unsealJson(key, Buffer.from(String(req.headers['x-gm-auth'] ?? ''), 'base64'))
      if (stamp.path !== rel || Math.abs(Date.now() - Number(stamp.t)) > STAMP_MS) return null
    } catch { return null }
    return { w, key, id }
  }

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://local')
    const rel = url.pathname.slice(1) + url.search
    const ip = req.socket.remoteAddress ?? ''
    const h = srv
    if (!h) return json(res, 503, { error: 'Not running' })
    const f = h.fails.get(ip)
    if (f && f.until > Date.now()) return json(res, 429, { error: 'Too many wrong tries. Try again in a few minutes.' })
    const failed = () => { const n = (f?.n ?? 0) + 1; h.fails.set(ip, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 }) }

    // ---- pairing (no key yet) ----
    if (url.pathname === '/pair-salt') {
      if (!pairing || pairing.until < Date.now()) return json(res, 404, { error: 'This device isn\'t pairing right now.' })
      return json(res, 200, { salt: pairing.salt, title: hooks.world()?.title ?? '' })
    }
    if (url.pathname === '/pair' && req.method === 'POST') {
      const w = hooks.world()
      if (!pairing || pairing.until < Date.now() || !w) return json(res, 404, { error: 'This device isn\'t pairing right now.' })
      let who
      try { who = unsealJson(pairing.key, await readBody(req)) } catch {
        failed()
        if (++pairing.wrong >= 5) { pairing = null; tell() }
        return json(res, 401, { error: 'Wrong code.' })
      }
      if (!who?.id || typeof who.id !== 'string') return json(res, 400, { error: 'No device.' })
      // the right code isn't enough: whoever is at this computer allows it (anyone nearby may have seen the code)
      if (pairing.asking) return json(res, 409, { error: 'The computer is asking about another device right now. Try again in a moment.' })
      const name = String(who.name ?? 'Another device').slice(0, 60), host = ip.replace(/^::ffff:/, ''), asked = pairing
      asked.asking = true
      asked.until = Math.max(asked.until, Date.now() + ASK_MS + 10_000)
      tell()
      const yes = await hooks.allow({ name, host, title: w.title }).catch(() => false)
      asked.asking = false
      if (pairing !== asked || hooks.world()?.worldId !== w.worldId) return json(res, 404, { error: 'This device isn\'t pairing right now.' })
      if (yes !== true) {
        pairing = null
        tell()
        return json(res, 403, { error: yes === 'late' ? 'Nobody allowed it on the computer in time.' : 'It wasn\'t allowed on the computer.' })
      }
      const pair = pairOf(w.worldId)
      pair.peers[who.id] = { name, got: 0, log: '', since: new Date().toISOString(), host, port: Number(who.port) || PORT }
      hooks.savePairs()
      const me = hooks.me()
      sealed(res, pairing.key, { key: pair.key, worldId: w.worldId, title: w.title, device: me.id, name: me.name })
      pairing = null
      tell()
      return
    }

    // ---- everything else: a paired device of the open world ----
    const a = authorized(req, rel)
    if (!a) {
      // a device of another world here, while that one isn't open: no wrong try (it would lock the device out), just say so
      const id = String(req.headers['x-gm-device'] ?? ''), open = hooks.world()?.worldId
      // the open world waits for the copy question there (main.cjs copyPending): say so, no wrong try
      const waiting = hooks.waiting?.()
      if (id && waiting && pairOf(waiting)?.peers?.[id]) return json(res, 409, { error: 'The world there looks like a copy: answer the question at its top first.' })
      if (id && !pairOf(open)?.peers?.[id] && Object.entries(hooks.pairs()).some(([wid, p]) => wid !== open && p?.peers?.[id])) return json(res, 409, { error: 'Another world is open there right now.' })
      failed(); return json(res, 401, { error: 'Not one of this world\'s devices.' })
    }
    h.fails.delete(ip)
    const wasSeen = isSeen(a.id)
    seen.set(a.id, Date.now())
    // it's there after all: a new round of calls for it
    const unpaused = paused.delete(a.id)
    misses.delete(a.id)
    if (unpaused || !wasSeen) tell()
    // a device that asks is there: talk back to it (its server's port comes with every request)
    const back = Number(req.headers['x-gm-port'])
    if (back && peers.get(a.id)?.state !== 'connected') setTimeout(() => connect(a.id, ip.replace(/^::ffff:/, ''), back), 50)
    if (url.pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      res.write(`event: hello\ndata: ${JSON.stringify({ time: Date.now(), device: hooks.me().id })}\n\n`)
      const s = { res, id: a.id }
      streams.add(s)
      req.on('close', () => streams.delete(s))
      return
    }
    // a device that only connects out sends its own changes here, and the pictures they point to
    if (url.pathname === '/changes' && req.method === 'POST') {
      let batch
      try { batch = unsealJson(a.key, await readBody(req, MAX_PUSH)) } catch { return json(res, 400, { error: 'Not readable.' }) }
      const r = await hooks.apply(a.id, batch)
      const saved = pairOf(a.w.worldId)?.peers?.[a.id]
      if (saved) { saved.since = new Date().toISOString(); hooks.savePairs() }
      tell()
      return sealed(res, a.key, { ok: true, files: r.files })
    }
    if (url.pathname === '/file' && req.method === 'POST') {
      const p = String(url.searchParams.get('p') ?? '')
      if (!FILE.test(p)) return json(res, 400, { error: 'Not a picture or file.' })
      let data
      try { data = unseal(a.key, await readBody(req, MAX_PUSH)) } catch { return json(res, 400, { error: 'Not readable.' }) }
      const at = String(url.searchParams.get('at') ?? ''), device = String(url.searchParams.get('device') ?? '')
      await hooks.acceptFile(a.id, p, data, at && device ? { at, device } : undefined)
      return sealed(res, a.key, { ok: true })
    }
    if (url.pathname === '/changes') {
      const since = Number(url.searchParams.get('since')) || 0
      return sealed(res, a.key, a.w.db.changeBatch(since))
    }
    if (url.pathname === '/file') {
      const p = String(url.searchParams.get('p') ?? '')
      if (!FILE.test(p)) return json(res, 400, { error: 'Not a picture or file.' })
      return fs.readFile(path.join(a.w.dir, ...p.split('/')), (err, data) => (err ? json(res, 404, { error: 'No such file.' }) : sealed(res, a.key, data)))
    }
    if (url.pathname === '/world') {
      // a full copy for a device that just paired: the database (consistent, as of `seq`) and the pictures' paths
      const tmp = path.join(os.tmpdir(), `gm-notes-copy-${crypto.randomUUID()}.sqlite`)
      try {
        const st = a.w.db.logState()
        a.w.db.copyTo(tmp)
        const files = ['images', 'files'].flatMap(d => { try { return fs.readdirSync(path.join(a.w.dir, d)).map(n => `${d}/${n}`).filter(x => FILE.test(x)) } catch { return [] } })
        return sealed(res, a.key, { seq: st.seq, log: st.log, files, db: fs.readFileSync(tmp).toString('base64') })
      } finally { try { fs.unlinkSync(tmp) } catch {} }
    }
    json(res, 404, { error: 'Not found' })
  }

  // ======================= finding the others =======================

  function helloFor(w, extra = {}) { return Buffer.from(JSON.stringify({ t: HELLO, worldId: w.worldId, device: hooks.me().id, port: srv?.port, ...extra })) }
  function broadcast(msg) {
    if (!srv?.udp) return
    for (const t of new Set(['255.255.255.255', ...networks().map(n => n.broadcast)])) srv.udp.send(msg, PORT, t, () => {})
  }
  /** Say hello to every paired device: on the networks, and straight to the last address each was seen at. */
  function sayHello() {
    const w = hooks.world(), pair = openPair()
    if (!w || !srv?.udp || !pair || !Object.keys(pair.peers ?? {}).length) return
    const msg = helloFor(w)
    // joined a network (or another one): a new round of calls for every device; none at all without one
    const net = networks().map(n => n.address).sort().join(',')
    if (lastNet !== null && net !== lastNet && onNetwork()) { paused.clear(); misses.clear() }
    const changedNet = net !== lastNet
    lastNet = net
    if (changedNet) tell()
    broadcast(msg)
    if (!onNetwork()) return
    for (const [id, p] of Object.entries(pair.peers)) {
      if (peers.get(id)?.state === 'connected' || paused.has(id)) continue
      if (p.host) srv.udp.send(msg, PORT, p.host, () => {})
      if (p.host && p.port) connect(id, p.host, p.port)
    }
  }
  function onUdp(buf, r) {
    let m
    try { m = JSON.parse(buf.toString()) } catch { return }
    if (m?.t !== HELLO) return
    const w = hooks.world()
    // "who is pairing?": answered by a device that is
    if (m.pairAsk) {
      if (pairing && pairing.until > Date.now() && w && srv) srv.udp?.send(Buffer.from(JSON.stringify({ t: HELLO, pairing: true, title: w.title, port: srv.port, name: hooks.me().name, device: hooks.me().id })), r.port, r.address, () => {})
      return
    }
    if (!w || m.worldId !== w.worldId || m.device === hooks.me().id || !openPair()?.peers?.[m.device]) return
    if (!m.reply) srv?.udp?.send(helloFor(w, { reply: true }), r.port, r.address, () => {})
    if (m.port) connect(m.device, r.address, Number(m.port))
  }

  // ======================= talking to the others =======================

  function request(target, rel, key, timeout = 30_000, method = 'GET', body = null) {
    const me = hooks.me()
    const headers = key ? { 'x-gm-device': me.id, 'x-gm-auth': seal(key, { path: rel, t: Date.now() }).toString('base64'), ...(srv ? { 'x-gm-port': String(srv.port) } : {}) } : {}
    if (body) { headers['content-type'] = 'application/octet-stream'; headers['content-length'] = body.length }
    return new Promise((resolve, reject) => {
      const req = http.request({ host: target.host, port: target.port, path: '/' + rel, method, headers, timeout }, res => {
        const parts = []
        res.on('data', d => parts.push(d))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(parts) }))
        res.on('error', reject)
      })
      req.on('timeout', () => req.destroy(new Error('The other device didn\'t answer in time.')))
      req.on('error', reject)
      req.end(body ?? undefined)
    })
  }
  const errorOf = r => { try { return JSON.parse(r.body.toString()).error } catch { return `The other device answered ${r.status}.` } }

  /** Keep an event stream open to a paired device found at host:port. */
  function connect(id, host, port) {
    const w = hooks.world(), key = w && keyOf(w.worldId, id)
    if (!w || !key) return
    const known = peers.get(id)
    if (known && (known.state === 'connected' || known.state === 'connecting') && known.host === host && known.port === port) return
    known?.req?.destroy()
    const p = { state: 'connecting', host, port, req: null, clockOff: 0 }
    peers.set(id, p)
    const rel = 'events'
    const req = http.get({ host, port, path: '/' + rel, headers: { 'x-gm-device': hooks.me().id, 'x-gm-auth': seal(key, { path: rel, t: Date.now() }).toString('base64'), ...(srv ? { 'x-gm-port': String(srv.port) } : {}) } }, res => {
      if (res.statusCode !== 200) { res.resume(); p.state = 'away'; missed(id); tell(); return }
      p.state = 'connected'; p.opened = true
      misses.delete(id); paused.delete(id)
      const pair = openPair(), saved = pair?.peers?.[id]
      if (saved && (saved.host !== host || saved.port !== port)) { saved.host = host; saved.port = port; hooks.savePairs() }
      tell()
      hooks.send('devices:changed', id)
      let buf = ''
      res.setEncoding('utf8')
      res.on('data', d => {
        buf += d
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2)
          const ev = block.match(/^event: (.+)$/m)?.[1], data = block.match(/^data: (.*)$/m)?.[1]
          if (ev === 'hello') { try { p.clockOff = Math.round((Date.now() - JSON.parse(data).time) / 1000) } catch {} tell() }
          if (ev === 'changed') hooks.send('devices:changed', id)
        }
      })
      res.on('end', () => { if (peers.get(id) === p) { p.state = 'away'; tell() } })
      res.on('error', () => { if (peers.get(id) === p) { p.state = 'away'; tell() } })
    })
    // no stream at all: a miss (after 3, left alone until Retry)
    req.on('error', () => { if (peers.get(id) === p) { p.state = 'away'; if (!p.opened) missed(id); tell() } })
    p.req = req
    tell()
  }

  /** The changes a paired device has after the point this one got to: { batch, since }. */
  async function pull(id) {
    const w = hooks.world(), pair = openPair(), saved = pair?.peers?.[id], live = peers.get(id), key = w && keyOf(w.worldId, id)
    if (!w || !saved || !key) throw new Error('Not one of this world\'s devices.')
    const target = live?.state === 'connected' ? live : saved.host ? { host: saved.host, port: saved.port || PORT } : null
    if (!target) throw new Error(`${saved.name} isn't reachable.`)
    let r = await request(target, `changes?since=${saved.got || 0}`, key)
    if (r.status !== 200) throw new Error(errorOf(r))
    let batch = unsealJson(key, r.body)
    // its log was started over (a restore): everything again, from the top
    if (saved.log && batch.log !== saved.log && saved.got) {
      r = await request(target, 'changes?since=0', key)
      if (r.status !== 200) throw new Error(errorOf(r))
      batch = unsealJson(key, r.body)
    }
    return { batch, since: saved.since || '', first: !saved.got }
  }
  /** The window took a batch in: remember how far, and when they last talked. */
  function pulled(id, upTo, log) {
    const saved = openPair()?.peers?.[id]
    if (!saved) return
    saved.got = upTo; saved.log = log; saved.since = new Date().toISOString()
    hooks.savePairs()
    tell()
  }
  /** Fetch a picture or file from a paired device into the open world's folder. */
  async function fetchFile(id, p) {
    if (!FILE.test(p)) throw new Error('Not a picture or file.')
    const w = hooks.world(), saved = openPair()?.peers?.[id], live = peers.get(id), key = w && keyOf(w.worldId, id)
    if (!w || !saved || !key) throw new Error('Not one of this world\'s devices.')
    const target = live?.state === 'connected' ? live : { host: saved.host, port: saved.port || PORT }
    const r = await request(target, `file?p=${encodeURIComponent(p)}`, key, 120_000)
    if (r.status !== 200) throw new Error(errorOf(r))
    const f = path.join(w.dir, ...p.split('/'))
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, unseal(key, r.body))
    return f
  }

  // ======================= starting, stopping, pairing =======================

  /** Run for the open world while it has paired devices or is pairing. */
  async function start() {
    const w = hooks.world()
    if (!w) return stop()
    const pair = pairOf(w.worldId)
    if (!pairing && !Object.keys(pair?.peers ?? {}).length) return stop()
    if (srv && srv.worldId === w.worldId) { sayHello(); return }
    // (stopping what ran for another world must not end the pairing that is just being opened)
    const keep = pairing
    stop()
    pairing = keep
    const server = http.createServer((req, res) => { handle(req, res).catch(e => { try { json(res, 500, { error: e.message }) } catch {} }) })
    let port = 0
    for (let p = PORT; p < PORT + 10 && !port; p++) {
      port = await new Promise(resolve => {
        const fail = () => { server.removeAllListeners('listening'); resolve(0) }
        server.once('error', fail)
        server.listen(p, '0.0.0.0', () => { server.off('error', fail); resolve(p) })
      })
    }
    if (!port) throw new Error(`Ports ${PORT}–${PORT + 9} are all in use on this computer.`)
    let udp = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    udp.on('message', onUdp)
    udp.on('error', () => { try { udp?.close() } catch {} udp = null; if (srv) srv.udp = null })
    await new Promise(resolve => { try { udp.bind(PORT, () => { try { udp.setBroadcast(true) } catch {} resolve() }) } catch { udp = null; resolve() } })
    // say hello now and every minute, and keep the event streams alive
    const beat = setInterval(() => { for (const s of streams) s.res.write(': ping\n\n'); sayHello() }, 60_000)
    srv = { server, udp, port, worldId: w.worldId, beat, fails: new Map() }
    sayHello()
    tell()
  }
  function stop() {
    for (const p of peers.values()) p.req?.destroy()
    peers.clear()
    for (const s of streams) { try { s.res.end() } catch {} }
    streams.clear()
    misses.clear(); paused.clear(); lastNet = null
    if (srv) {
      clearInterval(srv.beat)
      try { srv.udp?.close() } catch {}
      srv.server.close(); srv.server.closeAllConnections?.()
      srv = null
    }
    pairing = null
    tell()
  }
  /** After a save here: tell every connected device. */
  function changed() { for (const s of streams) s.res.write('event: changed\ndata: 1\n\n') }

  /** Open pairing for the open world: a code to type in on the other device (made a sync key first, if none). */
  async function startPairing() {
    const w = hooks.world()
    if (!w) throw new Error('No world is open.')
    const all = hooks.pairs()
    if (!all[w.worldId]) { all[w.worldId] = { key: crypto.randomBytes(32).toString('base64'), peers: {} }; hooks.savePairs() }
    const code = newCode(), salt = crypto.randomBytes(16).toString('base64')
    pairing = { code, salt, key: codeKey(code, salt), until: Date.now() + PAIR_MS, wrong: 0 }
    await start()
    tell()
    return status()
  }
  function stopPairing() { pairing = null; start().catch(() => {}); tell() }

  /** Devices on the networks that are pairing right now (for the joining device): [{ host, port, title, name }]. */
  function findPairing(ms = 1500) {
    return new Promise(resolve => {
      const found = new Map()
      const sock = dgram.createSocket('udp4')
      const ask = () => { for (const t of new Set(['255.255.255.255', ...networks().map(n => n.broadcast)])) sock.send(JSON.stringify({ t: HELLO, pairAsk: true }), PORT, t, () => {}) }
      sock.on('message', (buf, r) => {
        try { const m = JSON.parse(buf.toString()); if (m?.t === HELLO && m.pairing && m.port && !found.has(m.device || `${r.address}:${m.port}`)) found.set(m.device || `${r.address}:${m.port}`, { host: r.address, port: Number(m.port), title: String(m.title ?? ''), name: String(m.name ?? '') }) } catch {}
      })
      sock.on('error', () => {})
      sock.bind(0, () => { try { sock.setBroadcast(true) } catch {} ask(); setTimeout(ask, ms / 3) })
      setTimeout(() => { try { sock.close() } catch {} resolve([...found.values()]) }, ms)
    })
  }

  /**
   * Join a world another device is pairing: with its code, at `target` ({ host, port }). Returns what the window
   * needs to make the local copy: the key, the world's ID and title, the other device, the database (base64), its
   * log position, and the pictures to fetch. Nothing is written here; main.cjs makes the folder. When `have(worldId)`
   * says this computer has that world already (paired again), only the pairing comes (`copy: null`).
   */
  async function join(target, code, onProgress = () => {}, have = () => false) {
    let r = await request(target, 'pair-salt', null, 10_000)
    if (r.status !== 200) throw new Error(errorOf(r))
    const { salt } = JSON.parse(r.body.toString())
    const k = codeKey(code, salt), me = hooks.me()
    onProgress('Waiting for a yes on the other device', 0, 1)
    r = await request(target, 'pair', null, ASK_MS + 30_000, 'POST', seal(k, { id: me.id, name: me.name, port: srv?.port ?? PORT }))
    if (r.status !== 200) throw new Error(errorOf(r))
    const got = unsealJson(k, r.body)
    const key = Buffer.from(got.key, 'base64')
    const pairing = { key: got.key, worldId: got.worldId, title: got.title, device: got.device, name: got.name, host: target.host, port: target.port }
    if (have(got.worldId)) return { ...pairing, copy: null }
    onProgress('Copying the world', 0, 1)
    // the copy is asked for as this device, now one of the world's devices
    const asMe = (rel, t) => {
      const headers = { 'x-gm-device': me.id, 'x-gm-auth': seal(key, { path: rel, t: Date.now() }).toString('base64') }
      return new Promise((resolve, reject) => {
        const req = http.get({ host: target.host, port: target.port, path: '/' + rel, headers, timeout: t }, res => {
          const parts = []; res.on('data', d => parts.push(d)); res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(parts) })); res.on('error', reject)
        })
        req.on('timeout', () => req.destroy(new Error('The other device didn\'t answer in time.'))); req.on('error', reject)
      })
    }
    r = await asMe('world', 300_000)
    if (r.status !== 200) throw new Error(errorOf(r))
    const world = unsealJson(key, r.body)
    // only pictures and files by a plain name (a device can't send anything else into the new world's folder)
    world.files = (world.files ?? []).filter(p => typeof p === 'string' && FILE.test(p))
    // a picture that doesn't come (a network hiccup) is tried once more at the end; one still missing is fetched by the
    // first sync, which checks every picture the world uses (devicesync/devices.ts, fetchMissed)
    const files = [], again = []
    const fetchOne = async p => {
      try {
        const f = await asMe(`file?p=${encodeURIComponent(p)}`, 120_000)
        if (f.status === 200) files.push({ path: p, data: unseal(key, f.body) })
        return true
      } catch { return false }
    }
    for (let i = 0; i < world.files.length; i++) {
      onProgress('Copying pictures and files', i, world.files.length)
      if (!await fetchOne(world.files[i])) again.push(world.files[i])
    }
    for (const p of again) await fetchOne(p)
    return { ...pairing, copy: { seq: world.seq, log: world.log, db: Buffer.from(world.db, 'base64'), files } }
  }

  /** Forget a paired device (it can't sync with this world any more until paired again). */
  function forget(id) {
    const pair = openPair()
    if (!pair?.peers?.[id]) return
    delete pair.peers[id]
    peers.get(id)?.req?.destroy(); peers.delete(id)
    for (const s of streams) if (s.id === id) { try { s.res.end() } catch {} streams.delete(s) }
    seen.delete(id)
    hooks.savePairs()
    start().catch(() => {})
    tell()
  }

  /**
   * "Sync now" with a device that only connects out (a phone runs no server, so it can't be asked for its changes): it
   * is told on its event stream to sync (it then sends its changes and gets this one's). False when it holds no stream
   * here, or this device reaches it itself (then it is pulled from as usual).
   */
  /** Try again: a new round of calls to one paused device, or all of them (Retry in My devices). */
  function retry(id) {
    const pair = openPair()
    if (!pair) return
    const ids = id ? [id] : Object.keys(pair.peers ?? {})
    for (const x of ids) { paused.delete(x); misses.delete(x); const p = pair.peers[x]; if (p?.host && p.port && peers.get(x)?.state !== 'connected') connect(x, p.host, p.port) }
    if (srv) sayHello()
    tell()
  }
  function nudge(id) {
    const held = [...streams].filter(s => s.id === id)
    if (!held.length || peers.get(id)?.state === 'connected') return false
    for (const s of held) s.res.write('event: sync\ndata: 1\n\n')
    return true
  }

  // `hello`: say hello now, as the beat does every minute (for the tests)
  return { start, stop, status, changed, startPairing, stopPairing, findPairing, join, pull, pulled, fetchFile, forget, retry, nudge, parseAddress, hello: sayHello }
}

module.exports = { createDevices, seal, unseal, ASK_MS }
