// A device that only connects out (a phone) joins with a code once the user at the computer allows it (a refusal ends
// pairing), pulls changes, and pushes its own changes and pictures
// with POST /changes and POST /file (electron/devices.cjs). Runs a computer's side in this process on a small world
// built for the test, and plays the phone with Node's own crypto (the page's sealing is checked against it in
// devicesCrypto.mjs). Also: a paired computer that doesn't answer is called 3 times, then left alone until Retry.
// npx jiti tests/devicesPush.cjs
const assert = require('node:assert'), crypto = require('node:crypto'), http = require('node:http'), fs = require('node:fs'), path = require('node:path')
const { WorldDb } = require('../electron/db.cjs')
const { createDevices, seal, unseal } = require('../electron/devices.cjs')
const { plainCode, networks } = require('../electron/net.cjs')
const { makeWorld } = require('./fixtureWorld.cjs')

const world = makeWorld('gm-push-test-'), dir = world.dir
const db = new WorldDb(dir, { device: 'desk' })
const pairs = {}
const applied = [], files = [], asked = []
/** What the user at the computer answers to the next device asking to pair. */
let answer = true
const d = createDevices({
  send() {}, me: () => ({ id: 'desk', name: 'Desktop' }),
  world: () => ({ db, worldId: db.setting('worldId') ?? 'w1', title: 'Test world', dir }),
  pairs: () => pairs, savePairs() {},
  apply: async (id, batch) => { applied.push({ id, batch }); return { files: batch.items.filter(x => x.kind === 'file').map(x => ({ p: x.key, origin: { at: x.at, device: x.device } })) } },
  acceptFile: async (id, p, data, origin) => { files.push({ id, p, data, origin }) },
  allow: async who => { asked.push(who); return answer },
})
const ok = (name, f) => f().then(() => console.log('ok  ', name))

const request = (port, rel, { key, id, method = 'GET', body } = {}) => new Promise((resolve, reject) => {
  const headers = {}
  if (key) { headers['x-gm-device'] = id; headers['x-gm-auth'] = seal(key, { path: rel, t: Date.now() }).toString('base64') }
  if (body) { headers['content-type'] = 'application/octet-stream'; headers['content-length'] = body.length }
  const req = http.request({ host: '127.0.0.1', port, path: '/' + rel, method, headers }, res => {
    const parts = []; res.on('data', c => parts.push(c)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(parts) }))
  })
  req.on('error', reject); req.end(body)
})

;(async () => {
  let st = await d.startPairing()
  await ok('the first pairing of a world keeps its code (the server starting must not end it)', async () => { assert.ok(st.pairing?.code); assert.ok(st.port) })
  const port = st.port
  let key, phone = 'phone-1'
  const tryPair = async (id, name) => {
    const salt = JSON.parse((await request(port, 'pair-salt')).body.toString()).salt
    const k = crypto.scryptSync(plainCode(st.pairing.code), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
    return { k, r: await request(port, 'pair', { method: 'POST', body: seal(k, { id, name, port: 47110 }) }) }
  }
  await ok('the right code alone isn\'t enough: refused at the computer, the device gets nothing and pairing ends', async () => {
    answer = false
    const { r } = await tryPair('stranger-phone', 'Not mine')
    assert.equal(r.status, 403)
    assert.equal(asked.at(-1).name, 'Not mine'); assert.equal(asked.at(-1).title, 'Test world')
    assert.ok(!pairs[db.setting('worldId') ?? 'w1']?.peers['stranger-phone'])
    assert.equal(d.status().pairing, null)
  })
  await ok('no answer in time is a no too', async () => {
    st = await d.startPairing(); answer = 'late'
    const { r } = await tryPair('slow-phone', 'Slow')
    assert.equal(r.status, 403)
    assert.match(JSON.parse(r.body.toString()).error, /in time/)
  })
  await ok('a phone pairs with the code, once allowed, and gets the world key', async () => {
    st = await d.startPairing(); answer = true
    const { k, r } = await tryPair(phone, 'Phone')
    assert.equal(r.status, 200)
    key = Buffer.from(JSON.parse(unseal(k, r.body).toString()).key, 'base64')
    assert.ok(pairs[db.setting('worldId') ?? 'w1'].peers[phone])
  })
  await ok('it pulls the computer\'s changes and counts as there while it asks', async () => {
    const r = await request(port, 'changes?since=0', { key, id: phone })
    assert.equal(r.status, 200)
    assert.ok(JSON.parse(unseal(key, r.body).toString()).items.length >= 0)
    assert.equal(d.status().devices.find(x => x.id === phone).state, 'connected')
  })
  await ok('its pushed changes are handed to the window, and the answer names the pictures it needs', async () => {
    const batch = { log: 'L', device: phone, upTo: 2, more: false, items: [{ kind: 'entry', key: 'x', op: 'delete', at: '2026-12-01T10:00:00.000Z', device: phone }, { kind: 'file', key: 'images/a.png', op: 'put', at: '2026-12-01T10:00:01.000Z', device: phone }] }
    const r = await request(port, 'changes', { key, id: phone, method: 'POST', body: seal(key, batch) })
    assert.equal(r.status, 200)
    const got = JSON.parse(unseal(key, r.body).toString())
    assert.equal(got.ok, true)
    assert.deepEqual(got.files.map(f => f.p), ['images/a.png'])
    assert.equal(applied.length, 1); assert.equal(applied[0].id, phone); assert.equal(applied[0].batch.items.length, 2)
  })
  await ok('its pictures are accepted, sealed, with the origin they carry', async () => {
    const bytes = crypto.randomBytes(5000)
    const q = `file?p=${encodeURIComponent('images/a.png')}&at=${encodeURIComponent('2026-12-01T10:00:01.000Z')}&device=${phone}`
    const r = await request(port, q, { key, id: phone, method: 'POST', body: seal(key, bytes) })
    assert.equal(r.status, 200)
    assert.ok(files[0].data.equals(bytes)); assert.equal(files[0].p, 'images/a.png'); assert.equal(files[0].origin.device, phone)
  })
  await ok('a path that is not a picture is refused, and so is a device that is not paired', async () => {
    const r = await request(port, `file?p=${encodeURIComponent('../x')}`, { key, id: phone, method: 'POST', body: seal(key, Buffer.from('x')) })
    assert.equal(r.status, 400)
    const other = await request(port, 'changes', { key, id: 'stranger', method: 'POST', body: seal(key, { items: [] }) })
    assert.equal(other.status, 401)
  })
  // a computer on no network at all calls nobody (paused 'no-network'), so this needs one
  if (networks().some(n => !n.address.startsWith('169.254.'))) await ok('a paired computer that never answers is called 3 times, then only again on Retry', async () => {
    let calls = 0
    const gone = http.createServer((req, res) => { calls++; res.writeHead(500); res.end() })
    await new Promise(r => gone.listen(0, '127.0.0.1', r))
    const wid = db.setting('worldId') ?? 'w1'
    pairs[wid].peers['gone-pc'] = { name: 'Old laptop', host: '127.0.0.1', port: gone.address().port }
    const wait = () => new Promise(r => setTimeout(r, 150))
    const state = () => d.status().devices.find(x => x.id === 'gone-pc')
    for (let i = 0; i < 3; i++) { d.hello(); await wait() }
    assert.equal(calls, 3)
    assert.equal(state().paused, 'not-found')
    d.hello(); d.hello(); await wait()
    assert.equal(calls, 3, 'no more calls while paused')
    d.retry('gone-pc'); await wait()
    assert.equal(calls, 4)
    assert.equal(state().paused, null, 'a new round after Retry')
    delete pairs[wid].peers['gone-pc']
    gone.close()
  })
  else console.log('skip  the 3-misses check: this computer is on no network')
})().then(() => { d.stop(); db.close(); world.cleanUp(); process.exit(0) }, e => { console.error(e); d.stop(); db.close(); world.cleanUp(); process.exit(1) })
