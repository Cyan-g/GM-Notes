// Trust in a live session, a GM and players on this computer: npx jiti tests/liveTrust.cjs
// Joining with the code gives an app its own key; the code and the world never cross the network readable; a wrong
// code, an old app, a replayed request and a cut-off app are refused; a new code keeps the apps that joined.
const assert = require('node:assert')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http')
const { createLive } = require('../electron/live.cjs')

const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(what, ok, ms = 8000) {
  const t = Date.now()
  while (!ok()) { if (Date.now() - t > ms) throw new Error(`waited too long for ${what}`); await sleep(20) }
}
/** A plain request: status, headers, body text. */
function get(port, rel, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/' + rel, method, headers }, res => {
      if (res.headers['content-type'] === 'text/event-stream') { res.destroy(); return resolve({ status: res.statusCode }) }
      const parts = []; res.on('data', d => parts.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(parts).toString('utf8') }))
    })
    req.on('error', reject); req.end(body)
  })
}
/** Between the players and the GM: passes everything on and keeps a copy of all of it, both ways. */
function wire(to) {
  const seen = []
  const server = http.createServer((req, res) => {
    const parts = []
    req.on('data', d => parts.push(d))
    req.on('end', () => {
      const body = Buffer.concat(parts)
      seen.push(req.url + JSON.stringify(req.headers) + body.toString('latin1'))
      const out = http.request({ host: '127.0.0.1', port: to, path: req.url, method: req.method, headers: req.headers }, r => {
        res.writeHead(r.statusCode, r.headers)
        r.on('data', d => { seen.push(d.toString('latin1')); res.write(d) })
        r.on('end', () => res.end())
      })
      out.on('error', () => res.destroy())
      out.end(body)
    })
  })
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, seen })))
}

;(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-trust-'))
  const SECRET = 'The dragon sleeps under Varaz'
  fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify({ published: '2026-12-16T10:00:00Z', note: SECRET }))
  const gmGot = [], aGot = [], bGot = []
  const gm = createLive({ send: (ch, data) => gmGot.push([ch, data]), saveLiveHost() {}, saveLiveDevice() {} })
  const a = createLive({ send: (ch, data) => aGot.push([ch, data]), saveLiveHost() {}, saveLiveDevice() {} })
  const savedB = []
  const b = createLive({ send: (ch, data) => bGot.push([ch, data]), saveLiveHost() {}, saveLiveDevice: d => savedB.push(d) })
  const code = gm.newCode()
  const h = await gm.startHost({ worldId: 'gm-world', title: 'Test', dir, code, devices: [] })
  const w = await wire(h.port)
  try {
    // an app from before the sealed sessions is told to update, on checking its code and on connecting
    assert.equal((await get(h.port, 'check', { headers: { 'x-gm-code': code } })).status, 426)
    assert.equal((await get(h.port, 'events', { headers: { 'x-gm-code': code } })).status, 426)

    // a wrong code: refused (and the GM's app learns no name)
    assert.deepEqual(await a.join({ host: '127.0.0.1', port: h.port }, 'AAAA-AAAA'), { error: 'Wrong code.' })

    // joining through the wire: the app gets its own key, the GM's window keeps it
    const j = await a.join({ host: '127.0.0.1', port: w.port }, code.toLowerCase(), 'Sam')
    assert.equal(j.ok, true); assert.equal(j.worldId, 'gm-world'); assert.equal(typeof j.device.key, 'string')
    const kept = gmGot.filter(([ch]) => ch === 'live:devices').at(-1)[1]
    assert.deepEqual(kept.map(d => [d.id, d.key, d.who]), [[j.device.id, j.device.key, 'Sam']])

    // connected through the wire: events and the world arrive, and nothing on the wire is readable
    a.followLive({ worldId: 'gm-world', host: '127.0.0.1', port: w.port, device: j.device, who: 'Sam', me: 'world-a' })
    await until('a connected', () => a.playerStatus().state === 'connected')
    await until('the published event', () => aGot.some(([ch, d]) => ch === 'live:published' && d === '2026-12-16T10:00:00Z'))
    assert.match((await a.read('world.json')).toString('utf8'), /dragon sleeps/)
    gm.setBoard(JSON.stringify({ kind: 'shop', name: 'The Gilded Anvil' }))
    await until('the board', () => aGot.some(([ch]) => ch === 'live:board'))
    const all = w.seen.join('\n')
    for (const s of [code, code.replace('-', ''), SECRET, 'Gilded Anvil', j.device.key]) assert.ok(!all.includes(s), `the wire shows ${s}`)
    assert.ok(w.seen.length > 4, 'the wire carried the session')

    // a request copied off the wire and sent again is refused
    const stamped = w.seen.find(s => s.startsWith('/world.json'))
    const hdr = JSON.parse(stamped.slice('/world.json'.length))
    assert.equal((await get(h.port, 'world.json', { headers: { 'x-gm-device': hdr['x-gm-device'], 'x-gm-auth': hdr['x-gm-auth'] } })).status, 401)
    // and so is a stamp for another path
    assert.equal((await get(h.port, 'files/' + '0'.repeat(32), { headers: { 'x-gm-device': hdr['x-gm-device'], 'x-gm-auth': hdr['x-gm-auth'] } })).status, 401)

    // a world saved with the code (an app from before) joins with it once and keeps a key instead
    b.followLive({ worldId: 'gm-world', host: '127.0.0.1', port: h.port, code, who: 'Kim', me: 'world-b' })
    await until('b connected', () => b.playerStatus().state === 'connected')
    assert.equal(savedB.length, 1)
    assert.deepEqual(gm.hostStatus().devices.map(d => d.who).sort(), ['Kim', 'Sam'])

    // a new code: for joining from now on; the apps that joined stay
    const code2 = gm.newCode()
    gm.changeCode(code2)
    await sleep(200)
    assert.equal(a.playerStatus().state, 'connected')
    assert.deepEqual(await b.join({ host: '127.0.0.1', port: h.port }, code), { error: 'Wrong code.' })

    // cut off: the app is dropped, needs the code again, and can't read anything
    const sam = gm.hostStatus().devices.find(d => d.who === 'Sam')
    assert.equal(gm.cutOff(sam.id), true)
    await until('a cut off', () => a.playerStatus().state === 'wrong-code')
    assert.equal(await a.read('world.json'), undefined)
    assert.deepEqual(gm.hostStatus().devices.map(d => d.who), ['Kim'])

    // the GM's world brings its apps back after hosting again (meta.liveDevices)
    const list = gmGot.filter(([ch]) => ch === 'live:devices').at(-1)[1]
    gm.stopHost()
    const h2 = await gm.startHost({ worldId: 'gm-world', title: 'Test', dir, code: code2, devices: list })
    assert.deepEqual(h2.devices.map(d => d.who), ['Kim'])

    // a cut-off app that keeps trying isn't locked out of typing the code again
    for (let i = 0; i < 6; i++) assert.equal(await a.read('world.json'), undefined)
    assert.equal((await a.join({ host: '127.0.0.1', port: h2.port }, code2, 'Sam')).ok, true)

    // five wrong codes from one address: locked out for a while
    b.stopPlayer()
    for (let i = 0; i < 5; i++) await a.join({ host: '127.0.0.1', port: h2.port }, 'BBBB-BBBB')
    assert.match((await a.join({ host: '127.0.0.1', port: h2.port }, code2)).error, /Too many/)
    console.log('live trust: ok')
  } finally {
    gm.stopAll(); a.stopAll(); b.stopAll(); w.server.close(); w.server.closeAllConnections?.()
    fs.rmSync(dir, { recursive: true, force: true })
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
