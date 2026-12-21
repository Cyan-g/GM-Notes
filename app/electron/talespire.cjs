// The TaleSpire panel's server: a small HTTP server on this computer only (127.0.0.1, TCP 47120 or the next free port
// up to 47129), off until switched on in Settings. TaleSpire's Symbiote opens its page (/panel/, the app's panel.html)
// and reads the open world through it, read-only: the database's load and history (dbHttp.cjs), the world's pictures
// and files, and "changed" on an event stream after every save here, so the panel reloads.
//
// Only TaleSpire on this computer is meant to reach it, so:
// - it listens on 127.0.0.1 only;
// - every request carries the key (a random secret in config, put into the Symbiote's address as ?k=): in the address,
//   in the x-gmn-key header, or in the cookie the page gets with its first load (pictures can't send a header);
// - the Host must be 127.0.0.1 or localhost with this port (a web page can't reach it by a name it controls);
// - nothing it answers allows another site to read it (no CORS), and it never writes the world itself.
// TaleSpire's own news for the window (a mini's HP, the turn order) comes in as POST /ts and goes to the window as is;
// a player's panel's change to their character comes in as POST /panel/save and goes to the window, which takes in
// that one character only (src/data/panelSave.ts) and saves it; the GM's panel's change to the fight comes in the
// same way and the window takes in the tracker and the party characters in it.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { handleDb, handleData, relOf } = require('./dbHttp.cjs')
const { json, readBody } = require('./net.cjs')

const PORT = 47120
const COOKIE = 'gmn-key'
/** What TaleSpire may send in one POST /ts. */
const MAX_TS = 64 * 1024
/** A panel's change (POST /panel/save): a player's character, or the GM's fight with the party's characters. */
const MAX_SAVE = 8 * 1024 * 1024
/** The world's pictures and files: the panel reads nothing else of the data folder (not the database file). */
const FILE = /^(images|files)\/([^/\\]+)?$/
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.pdf': 'application/pdf' }
const typeOf = f => TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream'

/** A new key: 32 random bytes, as letters safe in an address. */
const newKey = () => crypto.randomBytes(32).toString('base64url')
/** Two keys the same (compared in constant time). */
function sameKey(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''))
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y)
}
/** The cookie `name` of a request. */
function cookieOf(req, name) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return ''
}

/**
 * @param {{
 *   send: (channel: string, data: unknown) => void,
 *   world: () => null | { db: any, dir: string },
 *   dist: string,
 *   extra?: () => Record<string, unknown>,
 * }} hooks  send: to the window. world: the open world (null when none is open, or it's locked).
 *   dist: the built pages (panel.html and its assets). extra: more for the status (whether it's added to TaleSpire).
 */
function createTalespire(hooks) {
  /** @type {null | { server: http.Server, port: number, key: string, beat: NodeJS.Timeout }} */
  let srv = null
  /** The panels holding an event stream open. */
  const streams = new Set()
  const tell = () => hooks.send('talespire:status', status())

  /** The page and its assets from dist/: /panel/ is panel.html, /panel/assets/x is dist/assets/x. */
  function servePage(res, rel) {
    const file = path.resolve(hooks.dist, rel === '' ? 'panel.html' : rel)
    const inside = path.relative(hooks.dist, file)
    if (inside.startsWith('..') || path.isAbsolute(inside) || (rel !== '' && !rel.startsWith('assets/'))) return json(res, 404, { error: 'Not here' })
    let data
    try { data = fs.readFileSync(file) } catch { return json(res, 404, { error: 'Not here' }) }
    res.writeHead(200, { 'content-type': typeOf(file), 'cache-control': rel === '' ? 'no-store' : 'max-age=31536000, immutable', 'x-content-type-options': 'nosniff' })
    res.end(data)
  }

  async function handle(req, res) {
    const s = srv
    if (!s) return json(res, 503, { error: 'Off' })
    const url = new URL(req.url ?? '/', 'http://x')
    // Only this computer's names for it: a page on a name it controls (DNS rebinding) is turned away
    const host = String(req.headers.host ?? '').toLowerCase()
    if (host !== `127.0.0.1:${s.port}` && host !== `localhost:${s.port}`) return json(res, 403, { error: 'Wrong host' })
    // Whether GM Notes is there (the Symbiote's own page, served by TaleSpire, asks before it moves to /panel/; so any
    // page may read it): nothing about the world
    if (url.pathname === '/panel/ping') { res.setHeader('access-control-allow-origin', '*'); return json(res, 200, { app: 'gm-notes' }) }
    const fromUrl = url.searchParams.get('k')
    const given = fromUrl ?? req.headers['x-gmn-key'] ?? cookieOf(req, COOKIE)
    if (!sameKey(given, s.key)) return json(res, 401, { error: 'This panel\'s key is not the one GM Notes has: add it to TaleSpire again from GM Notes\' Settings.' })
    // the page opened with the key in its address: its pictures, assets and event stream carry it as a cookie after
    if (fromUrl) res.setHeader('set-cookie', `${COOKIE}=${s.key}; Path=/; HttpOnly; SameSite=Strict`)

    const p = url.pathname
    // (/panel without its slash: the page's ./assets/ would point at /assets/)
    if (req.method === 'GET' && p === '/panel') { res.writeHead(302, { location: `/panel/${url.search}` }); return res.end() }
    // a player's panel changed their character: GM Notes (the window) takes it in, only that character, and saves it
    if (req.method === 'POST' && p === '/panel/save') {
      let body
      try { body = JSON.parse((await readBody(req, MAX_SAVE)).toString('utf8')) } catch { return json(res, 400, { error: 'Not JSON, or too big' }) }
      // the GM's panel changed the fight: the tracker (and the party characters in it), taken in the same way
      if (body && typeof body.tracker === 'object' && body.tracker) {
        hooks.send('talespire:event', { kind: 'fight', tracker: body.tracker, base: body.base, entries: Array.isArray(body.entries) ? body.entries : [] })
        return json(res, 200, { ok: true })
      }
      if (!body || typeof body.entry !== 'object' || !body.entry) return json(res, 400, { error: 'No character in it' })
      hooks.send('talespire:event', { kind: 'save', entry: body.entry, base: body.base })
      return json(res, 200, { ok: true })
    }
    if (req.method === 'GET' && p === '/panel/') return servePage(res, '')
    if (req.method === 'GET' && p.startsWith('/panel/')) return servePage(res, relOf(p.slice('/panel'.length)))
    if (req.method === 'GET' && p === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      res.write(': hello\n\n')
      const stream = { res }
      streams.add(stream)
      tell()
      req.on('close', () => { streams.delete(stream); tell() })
      return
    }
    if (req.method === 'POST' && p === '/ts') {
      let news
      try { news = JSON.parse((await readBody(req, MAX_TS)).toString('utf8')) } catch { return json(res, 400, { error: 'Not JSON, or too big' }) }
      hooks.send('talespire:event', news)
      return json(res, 200, { ok: true })
    }
    const w = hooks.world()
    if (p.startsWith('/__db/')) {
      if (req.method !== 'POST') return json(res, 405, { error: 'POST only' })
      if (!w) return json(res, 503, { error: 'No world is open in GM Notes.' })
      return handleDb(req, res, p.slice('/__db/'.length), { open: () => w.db, root: w.dir, write: false, readOnly: 'The TaleSpire panel only shows the world: change it in GM Notes.' })
    }
    if (p.startsWith('/__data/')) {
      if (!w) return json(res, 503, { error: 'No world is open in GM Notes.' })
      const rel = relOf(p.slice('/__data'.length))
      if (req.method !== 'GET' || !FILE.test(rel)) return json(res, 404, { error: 'Not here' })
      res.setHeader('cache-control', 'no-store')
      res.setHeader('x-content-type-options', 'nosniff')
      if (!rel.endsWith('/')) res.setHeader('content-type', typeOf(rel))
      return handleData(req, res, rel, { root: w.dir, write: false })
    }
    json(res, 404, { error: 'Not here' })
  }

  /** Starts one at a time (the start with the app, a toggle, Add, a new key), so no server is left behind; a stop meanwhile wins. */
  let queue = Promise.resolve(), stops = 0
  const inTurn = job => { const r = queue.then(job); queue = r.catch(() => {}); return r }
  /** Switch it on with this key (the port is the first free one from 47120). */
  const start = key => inTurn(() => startNow(key))
  async function startNow(key) {
    if (srv && srv.key === key) return status()
    stopNow()
    const stopsBefore = stops
    const server = http.createServer((req, res) => { handle(req, res).catch(e => { try { json(res, 500, { error: e.message }) } catch {} }) })
    let port = 0
    for (let p = PORT; p < PORT + 10 && !port; p++) {
      port = await new Promise(resolve => {
        const fail = () => { server.removeAllListeners('listening'); resolve(0) }
        server.once('error', fail)
        server.listen(p, '127.0.0.1', () => { server.off('error', fail); resolve(p) })
      })
    }
    if (!port) throw new Error(`Ports ${PORT}–${PORT + 9} are all in use on this computer.`)
    server.on('error', () => {})
    // switched off while it was starting
    if (stops !== stopsBefore) { server.close(); return status() }
    // keep the event streams alive
    const beat = setInterval(() => { for (const s of streams) s.res.write(': ping\n\n') }, 30_000)
    srv = { server, port, key, beat }
    tell()
    return status()
  }
  function stop() { stops++; stopNow() }
  function stopNow() {
    for (const s of streams) { try { s.res.end() } catch {} }
    streams.clear()
    if (srv) {
      clearInterval(srv.beat)
      srv.server.close(); srv.server.closeAllConnections?.()
      srv = null
    }
    tell()
  }
  /** After a save here, or another world opened: every open panel loads again. */
  function changed() { for (const s of streams) s.res.write('event: changed\ndata: 1\n\n') }
  /** On, its port and the panel's address (with the key), and whether a panel is open now. */
  function status() {
    const extra = hooks.extra?.() ?? {}
    return srv ? { on: true, port: srv.port, url: `http://127.0.0.1:${srv.port}/panel/?k=${srv.key}`, connected: streams.size > 0, ...extra } : { on: false, connected: false, ...extra }
  }
  return { start, stop, changed, status, tell }
}

module.exports = { createTalespire, newKey, PORT }
