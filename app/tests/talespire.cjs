// The TaleSpire panel's server (electron/talespire.cjs), without Electron: a small world in a temp folder and a made-up
// dist/ with a panel.html. It turns away a request without the key or with a wrong Host; with the key it serves the
// page (and sets the key as a cookie for what the page loads after), loads the world read-only, refuses saves, serves
// only the world's pictures and files, tells an open event stream "changed", and passes TaleSpire's news on.
const assert = require('node:assert')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { WorldDb } = require('../electron/db.cjs')
const { createTalespire, newKey } = require('../electron/talespire.cjs')
const { makeWorld } = require('./fixtureWorld.cjs')

const world = makeWorld('gm-talespire-test-')
fs.mkdirSync(path.join(world.dir, 'images'), { recursive: true })
fs.writeFileSync(path.join(world.dir, 'images', 'goblin.png'), 'picture')
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-talespire-dist-'))
fs.mkdirSync(path.join(dist, 'assets'))
fs.writeFileSync(path.join(dist, 'panel.html'), '<!DOCTYPE html><title>panel</title>')
fs.writeFileSync(path.join(dist, 'assets', 'panel.js'), 'console.log(1)')
fs.writeFileSync(path.join(dist, 'index.html'), 'the app')

const db = new WorldDb(world.dir)
const sent = []
let open = true
const ts = createTalespire({ send: (channel, data) => sent.push({ channel, data }), world: () => (open ? { db, dir: world.dir } : null), dist })

/** A request with any Host (fetch can't set one): status, headers and body. */
function request(port, p, { method = 'GET', host = `127.0.0.1:${port}`, headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host, ...headers } }, res => {
      const parts = []
      res.on('data', d => parts.push(d))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(parts).toString('utf8') }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

async function main() {
  const key = newKey()
  const st = await ts.start(key)
  assert.ok(st.on && st.port >= 47120 && st.port <= 47129, 'on a port from 47120')
  assert.equal(st.url, `http://127.0.0.1:${st.port}/panel/?k=${key}`)
  const port = st.port
  const k = { 'x-gmn-key': key }

  assert.equal((await request(port, '/panel/')).status, 401, 'no key: turned away')
  assert.equal((await request(port, '/panel/?k=wrong')).status, 401, 'a wrong key: turned away')
  assert.equal((await request(port, `/panel/?k=${key}`, { host: `evil.example:${port}` })).status, 403, 'a wrong Host: turned away')
  assert.equal((await request(port, '/panel/ping')).status, 200, 'the ping needs no key')
  assert.equal((await request(port, '/panel/ping', { host: 'evil.example' })).status, 403, 'not even the ping on a wrong Host')
  console.log('ok   turned away without the key, with a wrong key or a wrong Host')

  const page = await request(port, `/panel/?k=${key}`, { host: `localhost:${port}` })
  assert.equal(page.status, 200)
  assert.match(page.text, /<title>panel/)
  assert.match(String(page.headers['set-cookie']), new RegExp(`gmn-key=${key}; Path=/; HttpOnly; SameSite=Strict`))
  assert.equal((await request(port, `/panel?k=${key}`)).headers.location, `/panel/?k=${key}`, '/panel goes to /panel/')
  const asset = await request(port, '/panel/assets/panel.js', { headers: { cookie: `other=1; gmn-key=${key}` } })
  assert.equal(asset.status, 200, 'an asset with the key as a cookie')
  assert.match(asset.headers['content-type'], /javascript/)
  assert.equal((await request(port, '/panel/index.html', { headers: k })).status, 404, 'only panel.html and assets/')
  assert.equal((await request(port, '/panel/..%2Findex.html', { headers: k })).status, 404)
  console.log('ok   the page with the key (and the key as a cookie after), its assets, nothing else of dist/')

  const call = (method, ...args) => request(port, `/__db/${method}`, { method: 'POST', headers: k, body: JSON.stringify(args) }).then(r => ({ status: r.status, body: JSON.parse(r.text) }))
  const loaded = await call('load', [], [])
  assert.equal(loaded.status, 200)
  const mira = Object.values(loaded.body.result.data.entries).find(e => e.name === 'Mira Vell')
  assert.ok(mira, 'the world loads')
  const saved = await call('save', { rev: loaded.body.result.rev, upsert: [{ ...mira, body: 'Changed.' }], remove: [], relUpsert: [], relRemove: [] })
  assert.equal(saved.status, 400, 'save does not exist here')
  assert.equal(db.load().data.entries[mira.id].body, mira.body, 'and changed nothing')
  assert.equal((await call('history', mira.id)).status, 200)
  assert.equal((await request(port, '/__db/load', { headers: k })).status, 405, 'database calls are POST')
  console.log('ok   loads the world read-only; save is refused and changes nothing')

  assert.equal((await request(port, '/__data/images/goblin.png', { headers: k })).text, 'picture')
  assert.deepEqual(JSON.parse((await request(port, '/__data/images/', { headers: k })).text), ['goblin.png'])
  for (const p of ['/__data/dndesk.sqlite', '/__data/images/..%2Fdndesk.sqlite', '/__data/backups/', '/__data/images/a/b.png'])
    assert.equal((await request(port, p, { headers: k })).status, 404, `not ${p}`)
  assert.equal((await request(port, '/__data/images/new.png', { method: 'PUT', headers: k, body: 'x' })).status, 404, 'no writing')
  console.log('ok   only the world\'s pictures and files, read only')

  open = false
  assert.equal((await call('load', [], [])).status, 503, 'no world open: said so')
  open = true

  // the event stream: "changed" after a save
  const got = await new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/events', headers: k }, res => {
      let text = ''
      res.on('data', d => {
        text += d
        if (text.includes(': hello')) { if (!text.includes('changed')) ts.changed() }
        if (text.includes('event: changed')) { req.destroy(); resolve(text) }
      })
    })
    req.on('error', reject)
  })
  assert.match(got, /event: changed/)
  assert.ok(sent.some(s => s.channel === 'talespire:status' && s.data.connected), 'the window hears a panel is open')
  console.log('ok   an open event stream hears "changed"; the window hears a panel is connected')

  const news = await request(port, '/ts', { method: 'POST', headers: k, body: JSON.stringify({ kind: 'hp', id: 'm1', hp: 22, max: 111 }) })
  assert.equal(news.status, 200)
  assert.deepEqual(sent.find(s => s.channel === 'talespire:event')?.data, { kind: 'hp', id: 'm1', hp: 22, max: 111 })
  assert.equal((await request(port, '/ts', { method: 'POST', headers: k, body: 'x'.repeat(70 * 1024) }).catch(() => ({ status: 400 }))).status, 400, 'too big')
  assert.equal((await request(port, '/ts', { method: 'POST', body: '{}' })).status, 401)
  console.log('ok   TaleSpire\'s news goes to the window; too big or without the key, not')

  // a player's panel: their character goes to the window (which takes it in), the database here stays as it was
  const pc = { id: 'p1', type: 'pc', name: 'Hero', fields: {} }
  const before = { ...pc, name: 'Old name' }
  assert.equal((await request(port, '/panel/save', { method: 'POST', headers: k, body: JSON.stringify({ entry: pc, base: before }) })).status, 200)
  assert.deepEqual(sent.at(-1), { channel: 'talespire:event', data: { kind: 'save', entry: pc, base: before } }, 'with the character as the panel had it')
  // the GM's panel: the fight, with how the panel had it and the party characters it changed
  const fight = { round: 1, turn: 0, combatants: [] }
  assert.equal((await request(port, '/panel/save', { method: 'POST', headers: k, body: JSON.stringify({ tracker: fight, base: fight, entries: [{ entry: pc, base: before }] }) })).status, 200)
  assert.deepEqual(sent.at(-1), { channel: 'talespire:event', data: { kind: 'fight', tracker: fight, base: fight, entries: [{ entry: pc, base: before }] } }, 'the fight goes to the window')
  assert.equal((await request(port, '/panel/save', { method: 'POST', headers: k, body: '{}' })).status, 400, 'no character: refused')
  assert.equal((await request(port, '/panel/save', { method: 'POST', body: JSON.stringify({ entry: pc }) })).status, 401, 'no key: refused')
  assert.equal((await request(port, '/panel/save', { method: 'GET', headers: k })).status, 404)
  assert.equal(db.load().data.entries[mira.id].body, mira.body, 'the database unchanged')
  console.log('ok   a player\'s panel: their character goes to the window; nothing else, nothing without the key')

  ts.stop()
  assert.deepEqual(ts.status(), { on: false, connected: false })
  // stopped: nothing listens, or a connection kept open from before gets "Off" (nothing of the world)
  const after = await request(port, `/panel/?k=${key}`).then(r => r.status, () => 'closed')
  assert.ok(after === 'closed' || after === 503, `stopped: ${after}`)
  console.log('ok   stopped')
}

main().then(
  () => { ts.stop(); db.close(); world.cleanUp(); fs.rmSync(dist, { recursive: true, force: true }) },
  e => { console.error(e); ts.stop(); db.close(); world.cleanUp(); fs.rmSync(dist, { recursive: true, force: true }); process.exit(1) },
)
