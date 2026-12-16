// Live sessions on the local network: the GM's GM Notes sends the players' version of the world straight to the
// players' apps on the same Wi-Fi / LAN, instead of (and besides) the shared Drive folder.
//
// GM: "Host" starts a small HTTP server (TCP 47100, or the next free port up to 47109) that serves the last "Send now"
// from <userData>/live/<world id>/ in the publish format (world.json + files/<hash>), and a UDP socket on 47100 that
// answers players looking for sessions. Connected players hold an event stream open; "Send now" tells them a new
// version is there, and their app fetches it like it reads the Drive folder. A player sends two things: their
// characters linked to a shared campaign (POST /character, up to 30 MB), handed to the GM's window, which keeps them
// read-only (playerCharacters.ts); and a buy or sell at the board (POST /trade), held open until the GM's window says
// how it went (10 s at most). Nothing is written here.
//
// Trust (sealed like device sync, net.cjs): the code never travels. Joining: the player's app turns the code into a key
// with scrypt and the salt from /hello, and sends its name sealed with it (POST /join); the GM's app can open it only if
// the code is right, and answers, sealed the same way, with the nonce it was sent (so a fake GM on the network learns
// nothing and can't pretend) and a key of the player's app's own. From then on every request carries a stamp sealed
// with that key (path, time, a one-time nonce, who and which world), bodies and answers are sealed, and so is every
// event. The GM's world keeps the keys (meta.liveDevices, so every computer of the GM's knows them; never published);
// "Cut off" forgets one. Five wrong codes from one address lock it out for five minutes. Apps from before this
// (they send the code itself) are told to update.
//
// The board (src/board): what the GM shows the table right now, a shop for instance. The GM's window hands it over as
// JSON text; every connected player gets it as a `board` event, a player who connects gets the current one, and
// taking it down sends `null`.
//
// Player: a world that follows a GM world may also know its live session (address, port, its app's key). The app finds
// the GM again by the world ID when its address changed, keeps the event stream open while the GM hosts, and reads the
// world from the GM while connected; otherwise from the Drive folder, if it has one.
const http = require('node:http')
const dgram = require('node:dgram')
const os = require('node:os')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const PORT = 47100
const HELLO = 'gm-notes-live?'
/** The protocol: 2 is the sealed one. */
const V = 2
const FILE = /^files\/[0-9a-f]{32}(\.[a-z0-9]{1,6})?$/
/** The most a player's characters may weigh, pictures included (sealed: a little more). */
const MAX_CHARACTERS = 30 * 1024 * 1024
/** The most a trade request or a join may weigh: one line of JSON. */
const MAX_TRADE = 64 * 1024
/** How long a trade waits for the GM's window. */
const TRADE_WAIT = 10_000
/** A request's stamp may be this far off (clocks between computers and phones differ a little). */
const STAMP_MS = 10 * 60_000
const OLD_PLAYER = "Your GM's GM Notes is newer than yours: update GM Notes to join this session."
const OLD_GM = "Your GM's GM Notes is older than yours: they need to update it before you can join."

// codes, addresses, JSON replies and the sealing: shared with devices.cjs
const { newCode, networks, json, seal, unseal, unsealJson, codeKey, sealed, readBody } = require('./net.cjs')
const newSalt = () => crypto.randomBytes(16).toString('base64')
const nonce = () => crypto.randomBytes(12).toString('base64')

/**
 * @param {{ send: (channel: string, data: unknown) => void, saveLiveHost: (host: string, port: number) => void, saveLiveDevice: (device: { id: string, key: string }) => void }} hooks
 *   send: to the window; saveLiveHost: the GM was found at a new address (remembered for next time); saveLiveDevice:
 *   this app joined the GM's session with the code and got its own key (kept instead of the code).
 */
function createLive(hooks) {
  // ======================= the GM's side =======================
  /**
   * @typedef {{ id: string, key: string, who: string, added: string }} Known  a player's app as the GM's world keeps it
   * @typedef {{ res: http.ServerResponse, device: string, key: Buffer, who: string, ip: string, world: string }} Client
   * @type {null | { server: http.Server, udp: dgram.Socket | null, port: number, worldId: string, title: string, dir: string, code: string, salt: string, codeKey: Buffer, devices: Map<string, Known>, clients: Set<Client>, fails: Map<string, { n: number, until: number }>, seen: Map<string, number>, ping: NodeJS.Timeout, board: string | null }}
   */
  let host = null
  /** Trades waiting for the GM's window to answer, by their number. */
  const trades = new Map()
  let tradeNo = 0
  /** An event for one player's stream: sealed with its app's key, on one line. */
  const event = (c, name, data) => `event: sealed\ndata: ${seal(c.key, { e: name, d: String(data) }).toString('base64')}\n\n`

  const publishedIn = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8')).published ?? null } catch { return null } }

  function hostStatus() {
    if (!host) return { hosting: false }
    const on = new Set([...host.clients].map(c => c.device))
    return {
      hosting: true, port: host.port, code: host.code, title: host.title,
      addresses: networks().map(n => n.address),
      players: [...host.clients].map(c => c.who),
      devices: [...host.devices.values()].map(d => ({ id: d.id, who: d.who, added: d.added, connected: on.has(d.id) })),
      published: publishedIn(host.dir),
    }
  }
  const tellHost = () => hooks.send('live:host', hostStatus())
  /** The players' apps the world knows changed: the window keeps them in the world (meta.liveDevices). */
  const tellDevices = () => { if (host) hooks.send('live:devices', [...host.devices.values()]) }

  /** A wrong code from this address: five in a row lock it out for five minutes. */
  function failed(h, ip) {
    const n = (h.fails.get(ip)?.n ?? 0) + 1
    h.fails.set(ip, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 })
  }
  /** The player's app a request comes from, by its sealed stamp; or null, answered already. */
  function authed(h, req, res, rel) {
    if (req.headers['x-gm-code'] != null && req.headers['x-gm-device'] == null) { json(res, 426, { error: OLD_PLAYER }); return null }
    const d = h.devices.get(String(req.headers['x-gm-device'] ?? ''))
    let s = null
    if (d) { try { s = unsealJson(Buffer.from(d.key, 'base64'), Buffer.from(String(req.headers['x-gm-auth'] ?? ''), 'base64')) } catch { s = null } }
    const now = Date.now()
    // (not counted towards the lockout, which guards the code: an app's key can't be guessed, and a cut-off app that
    // keeps trying mustn't lock its phone out of typing the code again)
    if (!s || s.path !== rel || !(Math.abs(now - Number(s.t)) <= STAMP_MS) || typeof s.n !== 'string' || h.seen.has(s.n)) {
      json(res, 401, { error: d ? 'Not accepted.' : 'Your GM cut this app off, or their world forgot it: type the code again.' })
      return null
    }
    // a stamp counts once (no replaying a buy), kept until it's too old anyway (by its own time: one dated ahead lasts longer)
    h.seen.set(s.n, Number(s.t) + STAMP_MS)
    if (h.seen.size > 5000) for (const [n, until] of h.seen) if (until < now) h.seen.delete(n)
    return { d, key: Buffer.from(d.key, 'base64'), who: typeof s.who === 'string' ? s.who.slice(0, 60) : '', world: typeof s.me === 'string' ? s.me.slice(0, 100) : '' }
  }

  async function handle(req, res) {
    const h = host
    if (!h) return json(res, 503, { error: 'Not hosting' })
    let url, rel
    try { url = new URL(req.url ?? '/', 'http://local'); rel = decodeURIComponent(url.pathname.slice(1)) } catch { return json(res, 400, { error: 'Bad address' }) }
    if (rel === 'hello') return json(res, 200, { app: 'gm-notes', v: V, worldId: h.worldId, title: h.title, port: h.port, salt: h.salt })
    const ip = req.socket.remoteAddress ?? ''
    const f = h.fails.get(ip)
    if (f && f.until > Date.now()) return json(res, 429, { error: 'Too many wrong tries. Try again in a few minutes.' })
    // an app from before the sealed sessions checks its code here
    if (rel === 'check') return json(res, 426, { error: OLD_PLAYER })

    if (rel === 'join' && req.method === 'POST') {
      let msg
      try { msg = unsealJson(h.codeKey, await readBody(req, MAX_TRADE)) } catch { failed(h, ip); return json(res, 401, { error: 'Wrong code.' }) }
      if (host !== h) return json(res, 503, { error: 'Not hosting' })
      h.fails.delete(ip)
      const d = { id: crypto.randomBytes(9).toString('base64url'), key: crypto.randomBytes(32).toString('base64'), who: String(msg?.who ?? '').slice(0, 60) || ip.replace(/^::ffff:/, ''), added: new Date().toISOString() }
      h.devices.set(d.id, d)
      tellDevices(); tellHost()
      return sealed(res, h.codeKey, { n: String(msg?.n ?? ''), id: d.id, key: d.key, worldId: h.worldId, title: h.title, published: publishedIn(h.dir) })
    }

    const a = authed(h, req, res, rel)
    if (!a) return
    if (rel === 'events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      const c = { res, device: a.d.id, key: a.key, who: a.who || a.d.who, ip, world: a.world }
      // the name the GM sees follows the player's current character
      if (a.who && a.who !== a.d.who) { a.d.who = a.who; tellDevices() }
      h.clients.add(c)
      const p = publishedIn(h.dir)
      if (p) res.write(event(c, 'published', p))
      if (h.board) res.write(event(c, 'board', h.board))
      req.on('close', () => { h.clients.delete(c); tellHost() })
      tellHost()
      return
    }
    if (rel === 'character' && req.method === 'POST') {
      let msg
      try { msg = JSON.parse(unseal(a.key, await readBody(req, MAX_CHARACTERS + 1024)).toString('utf8')) } catch { return json(res, 400, { error: 'Not readable.' }) }
      if (!msg || typeof msg !== 'object' || typeof msg.player !== 'string' || !Array.isArray(msg.characters)) return json(res, 400, { error: 'Not characters.' })
      hooks.send('live:character', msg)
      return json(res, 202, { ok: true })
    }
    if (rel === 'trade' && req.method === 'POST') {
      let msg
      try { msg = unsealJson(a.key, await readBody(req, MAX_TRADE)) } catch { return json(res, 400, { error: 'Not readable.' }) }
      if (!msg || typeof msg !== 'object' || typeof msg.world !== 'string' || typeof msg.character !== 'string' || !['buy', 'sell'].includes(msg.action)) return json(res, 400, { error: 'Not a trade.' })
      if (!h.board) return json(res, 409, { error: 'The board is empty.' })
      const id = ++tradeNo
      const timer = setTimeout(() => answerTrade(id, { error: "The GM's app didn't answer." }), TRADE_WAIT)
      trades.set(id, { res, timer, key: a.key })
      res.on('close', () => { const t = trades.get(id); if (t?.res === res) { clearTimeout(t.timer); trades.delete(id) } })
      hooks.send('live:trade', { ...msg, id })
      return
    }
    if (rel === 'world.json' || FILE.test(rel)) {
      return fs.readFile(path.join(h.dir, ...rel.split('/')), (err, data) => {
        if (err) return json(res, 404, { error: rel === 'world.json' ? 'The GM hasn\'t sent anything yet.' : 'No such file.' })
        sealed(res, a.key, data)
      })
    }
    json(res, 404, { error: 'Not found' })
  }

  /**
   * Start hosting the open world. Its last "Send now" (if any) is served right away. `devices`: the players' apps the
   * world knows (meta.liveDevices).
   */
  async function startHost({ worldId, title, dir, code, devices }) {
    stopHost()
    fs.mkdirSync(dir, { recursive: true })
    // whatever a request does wrong ends in an answer, never in an exception in the main process
    const server = http.createServer((req, res) => {
      try { Promise.resolve(handle(req, res)).catch(() => { try { json(res, 500, { error: 'Something went wrong' }) } catch { /* answered already */ } }) }
      catch { try { json(res, 500, { error: 'Something went wrong' }) } catch { /* answered already */ } }
    })
    let port = 0
    for (let p = PORT; p < PORT + 10 && !port; p++) {
      port = await new Promise(resolve => {
        const fail = () => { server.removeAllListeners('listening'); resolve(0) }
        server.once('error', fail)
        server.listen(p, '0.0.0.0', () => { server.off('error', fail); resolve(p) })
      })
    }
    if (!port) throw new Error(`Ports ${PORT}–${PORT + 9} are all in use on this computer.`)
    // Finding the session: answer players' "anyone hosting?" (only the GM's computer listens).
    let udp = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    udp.on('message', (msg, r) => {
      if (msg.toString() === HELLO && host) udp?.send(JSON.stringify({ app: 'gm-notes', v: V, worldId: host.worldId, title: host.title, port: host.port }), r.port, r.address)
    })
    udp.on('error', () => { try { udp?.close() } catch {} udp = null; if (host) host.udp = null })
    try { udp.bind(PORT) } catch { udp = null }
    const ping = setInterval(() => { for (const c of host?.clients ?? []) c.res.write(': ping\n\n') }, 25_000)
    const salt = newSalt()
    const known = new Map()
    for (const d of Array.isArray(devices) ? devices : []) {
      if (d && typeof d.id === 'string' && typeof d.key === 'string' && Buffer.from(d.key, 'base64').length === 32) known.set(d.id, { id: d.id, key: d.key, who: String(d.who ?? ''), added: String(d.added ?? '') })
    }
    host = { server, udp, port, worldId, title, dir, code, salt, codeKey: codeKey(code, salt), devices: known, clients: new Set(), fails: new Map(), seen: new Map(), ping, board: null }
    tellHost()
    return hostStatus()
  }

  function stopHost() {
    if (!host) return
    const h = host
    host = null
    clearInterval(h.ping)
    for (const id of [...trades.keys()]) answerTrade(id, { error: 'The GM stopped hosting.' })
    for (const c of h.clients) { try { c.res.end() } catch {} }
    try { h.udp?.close() } catch {}
    h.server.close()
    h.server.closeAllConnections?.()
    tellHost()
  }

  /** After "Send now": tell every connected player. */
  function sent() {
    if (!host) return
    const p = publishedIn(host.dir)
    if (p) for (const c of host.clients) c.res.write(event(c, 'published', p))
    tellHost()
  }

  /**
   * The GM changed what a player's character shares with them (HP, conditions, inventory, relations): to that
   * player's app only (`to`: its world ID). One line of JSON.
   */
  function sendShared(text) {
    if (!host) return { error: 'Not hosting.' }
    let to = ''
    try { to = String(JSON.parse(text).to ?? '') } catch { return { error: 'Not JSON.' } }
    let n = 0
    for (const c of host.clients) if (c.world && c.world === to) { c.res.write(event(c, 'shared', text)); n++ }
    return { ok: true, sent: n }
  }

  /** The GM's window put something on the board (JSON text), or took it down (null): to every connected player. */
  function setBoard(text) {
    if (!host) return { error: 'Not hosting.' }
    host.board = text == null || text === '' || text === 'null' ? null : String(text)
    for (const c of host.clients) c.res.write(event(c, 'board', host.board ?? 'null'))
    return { ok: true, players: host.clients.size }
  }
  /** The GM's window says how a trade went ({ ok, note } or { error }): the answer to the player's request, sealed. */
  function answerTrade(id, result) {
    const t = trades.get(id)
    if (!t) return false
    trades.delete(id)
    clearTimeout(t.timer)
    try { sealed(t.res, t.key, result && typeof result === 'object' ? result : { error: 'No answer.' }) } catch { /* the player went */ }
    return true
  }

  /** A new code: only for joining from now on; apps that joined keep their own keys (Cut off removes one). */
  function changeCode(code) {
    if (!host) return
    host.code = code
    host.salt = newSalt()
    host.codeKey = codeKey(code, host.salt)
    host.fails.clear()
    tellHost()
  }
  /** Forget a player's app: its stream ends, and it needs the code to come back. */
  function cutOff(id) {
    if (!host || !host.devices.delete(String(id))) return false
    for (const c of [...host.clients]) if (c.device === id) { host.clients.delete(c); try { c.res.end() } catch {} }
    tellDevices(); tellHost()
    return true
  }

  // ======================= a player's side =======================

  /** Ask the local networks who is hosting; the answers within `ms`. */
  function discover(ms = 1500) {
    return new Promise(resolve => {
      const found = new Map()
      const sock = dgram.createSocket('udp4')
      const ask = () => {
        const targets = new Set(['255.255.255.255', ...networks().map(n => n.broadcast)])
        for (const t of targets) sock.send(HELLO, PORT, t, () => {})
      }
      sock.on('message', (msg, r) => {
        try {
          const x = JSON.parse(msg.toString())
          if (x?.app === 'gm-notes' && x.worldId && x.port) found.set(`${x.worldId}@${r.address}`, { worldId: String(x.worldId), title: String(x.title ?? ''), host: r.address, port: Number(x.port) })
        } catch {}
      })
      sock.on('error', () => {})
      sock.bind(0, () => {
        try { sock.setBroadcast(true) } catch {}
        ask()
        setTimeout(ask, ms / 3)
      })
      setTimeout(() => { try { sock.close() } catch {} resolve([...found.values()]) }, ms)
    })
  }

  /** The headers that say which app this is: its id and a stamp sealed with its key. */
  const stampFor = (device, rel, extra = {}) => ({ 'x-gm-device': device.id, 'x-gm-auth': seal(Buffer.from(device.key, 'base64'), { path: rel, t: Date.now(), n: nonce(), ...extra }).toString('base64') })

  /** One request to a GM's app: { status, body }. Throws when it can't be reached. */
  function request(target, rel, { method = 'GET', headers = {}, body, timeout = 8000 } = {}) {
    return new Promise((resolve, reject) => {
      // a fresh connection each time (agent: false): a kept-alive one may be from a session that has ended
      const req = http.request({ host: target.host, port: target.port, path: '/' + rel, method, timeout, agent: false, headers: body ? { ...headers, 'content-type': 'application/octet-stream', 'content-length': body.length } : headers }, res => {
        const parts = []
        res.on('data', d => parts.push(d))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(parts) }))
        res.on('error', reject)
      })
      req.on('timeout', () => req.destroy(new Error("The GM's app didn't answer.")))
      req.on('error', reject)
      req.end(body)
    })
  }
  const errorOf = r => { try { return JSON.parse(r.body.toString()).error } catch { return `The GM's app answered ${r.status}.` } }
  /** A GM's /hello: { worldId, title, salt } of a sealed session, { old } of one from before, or null. */
  async function hello(target, timeout = 2500) {
    try {
      const r = await request(target, 'hello', { timeout })
      const x = r.status === 200 ? JSON.parse(r.body.toString()) : null
      if (x?.app !== 'gm-notes') return null
      return Number(x.v) >= V && typeof x.salt === 'string' ? { worldId: String(x.worldId), title: String(x.title ?? ''), salt: x.salt } : { old: true, worldId: String(x.worldId) }
    } catch { return null }
  }

  /**
   * Join a GM's session with its code: { ok, worldId, title, device } or { error }. The answer proves the GM's app
   * knows the code too (it opened ours and sent our nonce back).
   */
  async function join(target, code, who = '') {
    const h = await hello(target, 8000)
    if (!h) return { error: `No GM Notes session answers at ${target.host}:${target.port}.` }
    if (h.old) return { error: OLD_GM }
    const k = codeKey(code, h.salt), n = nonce()
    let r
    try { r = await request(target, 'join', { method: 'POST', body: seal(k, { who: who || os.hostname(), n }) }) } catch { return { error: `No GM Notes session answers at ${target.host}:${target.port}.` } }
    if (r.status !== 200) return { error: errorOf(r) }
    let x
    try { x = unsealJson(k, r.body) } catch { return { error: "That isn't your GM's session (it couldn't answer with the code)." } }
    if (x?.n !== n || typeof x.id !== 'string' || typeof x.key !== 'string') return { error: "That isn't your GM's session (it couldn't answer with the code)." }
    return { ok: true, worldId: String(x.worldId), title: String(x.title ?? ''), published: x.published ?? null, device: { id: x.id, key: x.key } }
  }

  /** Send the player's characters (JSON text) to the GM's live session; { ok } or { error }. */
  async function sendCharacters(text) {
    if (!follow?.device || playerState.state !== 'connected') return { error: 'Not connected to the GM.' }
    try {
      const r = await request(follow, 'character', { method: 'POST', headers: stampFor(follow.device, 'character'), body: seal(Buffer.from(follow.device.key, 'base64'), Buffer.from(String(text), 'utf8')), timeout: 30_000 })
      return r.status === 202 ? { ok: true } : { error: errorOf(r) }
    } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
  }

  /** Buy or sell at the board (JSON text: world, character, action, …): how it went, { ok, note } or { error }. */
  async function trade(text) {
    if (!follow?.device || playerState.state !== 'connected') return { error: 'Not connected to the GM.' }
    const key = Buffer.from(follow.device.key, 'base64')
    try {
      const r = await request(follow, 'trade', { method: 'POST', headers: stampFor(follow.device, 'trade'), body: seal(key, Buffer.from(String(text), 'utf8')), timeout: TRADE_WAIT + 5000 })
      if (r.status !== 200) return { error: errorOf(r) }
      try { return unsealJson(key, r.body) } catch { return { error: "The GM's app answered something odd." } }
    } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
  }

  /** "192.168.1.20" or "192.168.1.20:47100" → a target. */
  function parseAddress(text) {
    const m = String(text ?? '').trim().match(/^([\w.-]+)(?::(\d{2,5}))?$/)
    return m ? { host: m[1], port: Number(m[2] ?? PORT) } : null
  }

  /** @type {null | { worldId: string, host: string, port: number, device?: { id: string, key: string }, code?: string, who: string, me?: string }} */
  let follow = null
  let gen = 0
  let stream = null
  let retry = null
  /** off | searching | connected | wrong-code (needs the code again) | old-gm (the GM's app needs an update) */
  let playerState = { state: 'off' }
  const setState = (state, extra = {}) => { playerState = { state, ...extra }; hooks.send('live:player', playerState) }

  function stopPlayer() {
    gen++
    follow = null
    clearTimeout(retry)
    try { stream?.destroy() } catch {}
    stream = null
    if (playerState.state !== 'off') setState('off')
  }

  /** Keep in touch with the GM's live session of the followed world (while the GM hosts). */
  function followLive(cfg) {
    stopPlayer()
    if (!(cfg?.device || cfg?.code) || !cfg.worldId) return
    follow = { ...cfg }
    connect(gen)
  }

  async function connect(g) {
    clearTimeout(retry)
    if (!follow || g !== gen) return
    const again = ms => { if (g === gen) retry = setTimeout(() => connect(g), ms) }
    if (playerState.state !== 'searching') setState('searching')
    let target = null, h = null
    if (follow.host) {
      h = await hello(follow)
      if (h?.worldId === follow.worldId) target = { host: follow.host, port: follow.port }
    }
    if (!target && g === gen) {
      const x = (await discover()).find(d => d.worldId === follow?.worldId)
      if (x) { target = { host: x.host, port: x.port }; h = await hello(target); hooks.saveLiveHost(x.host, x.port) }
    }
    if (g !== gen || !follow) return
    if (!target || !h) return again(20_000)
    follow.host = target.host; follow.port = target.port
    if (h.old) { setState('old-gm'); return again(60_000) }
    // a world saved with the code (before the sealed sessions): join with it once, then keep the key instead
    if (!follow.device && follow.code) {
      const r = await join(target, follow.code, follow.who)
      if (g !== gen || !follow) return
      if (r.error) { const wrong = /wrong code/i.test(r.error); if (wrong) setState('wrong-code'); return again(wrong ? 60_000 : 20_000) }
      follow.device = r.device; delete follow.code
      hooks.saveLiveDevice(r.device)
    }
    if (!follow.device) { setState('wrong-code'); return }
    const key = Buffer.from(follow.device.key, 'base64')
    const req = http.get({ host: target.host, port: target.port, path: '/events', headers: stampFor(follow.device, 'events', { who: follow.who || os.hostname(), me: follow.me ?? '' }) }, res => {
      if (g !== gen) { res.destroy(); return }
      // cut off, or the GM's world forgot this app: it needs the code again (the key stays until a new one comes)
      // (tried again now and then: a fake GM answering 401 mustn't park this app for good)
      if (res.statusCode === 401) { res.resume(); setState('wrong-code'); return again(60_000) }
      if (res.statusCode === 426) { res.resume(); setState('old-gm'); return again(60_000) }
      if (res.statusCode !== 200) { res.resume(); return again(20_000) }
      setState('connected', { host: target.host, port: target.port })
      let buf = '', bad = false
      res.setEncoding('utf8')
      res.on('data', d => {
        buf += d
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2)
          const ev = block.match(/^event: (.+)$/m)?.[1], data = block.match(/^data: (.*)$/m)?.[1]
          if (ev !== 'sealed' || !data) continue
          let m
          // not sealed with this app's key: not the GM's app after all
          try { m = unsealJson(key, Buffer.from(data, 'base64')) } catch { bad = true; res.destroy(); return }
          if (m.e === 'published' && m.d) hooks.send('live:published', m.d)
          if (m.e === 'shared' && m.d) hooks.send('live:shared', m.d)
          if (m.e === 'board' && m.d) hooks.send('live:board', m.d)
        }
      })
      res.on('close', () => { if (g === gen) { setState('searching'); again(bad ? 20_000 : 3000) } })
    })
    req.on('error', () => { if (g === gen) { setState('searching'); again(20_000) } })
    stream = req
  }

  /**
   * A file of the followed world from the GM's live session: the bytes, null if the GM has no such file, or
   * undefined when there's no live session to read from (then the Drive folder is used).
   */
  async function read(rel) {
    if (!follow?.device || !follow.host || (rel !== 'world.json' && !FILE.test(rel))) return undefined
    try {
      const r = await request(follow, rel, { headers: stampFor(follow.device, rel), timeout: 30_000 })
      if (r.status === 200) return unseal(Buffer.from(follow.device.key, 'base64'), r.body)
      if (r.status === 404) return rel === 'world.json' ? undefined : null
      return undefined
    } catch { return undefined }
  }

  return {
    newCode, startHost, stopHost, hostStatus, sent, changeCode, cutOff, sendShared, setBoard, answerTrade,
    discover, join, parseAddress, followLive, stopPlayer, read, sendCharacters, trade,
    playerStatus: () => playerState,
    stopAll() { stopHost(); stopPlayer() },
  }
}

module.exports = { createLive, newCode }
