// The world over HTTP (electron/dbHttp.cjs), as the dev server and the desktop app's own servers serve it: database
// calls read and, only where allowed, write; pictures and files are read, listed and, only where allowed, written; nothing
// outside the data folder is reachable. A small world in a temp folder, served on a free port, removed at the end.
const assert = require('node:assert')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { WorldDb } = require('../electron/db.cjs')
const { handleDb, handleData, relOf } = require('../electron/dbHttp.cjs')
const { makeWorld } = require('./fixtureWorld.cjs')

const world = makeWorld('gm-dbhttp-test-')
fs.mkdirSync(path.join(world.dir, 'images'), { recursive: true })
fs.writeFileSync(path.join(world.dir, 'images', 'a b.png'), 'picture')
let ro = null, rw = null
const open = write => (write ? (rw ??= new WorldDb(world.dir)) : rw ?? (ro ??= new WorldDb(world.dir, { readOnly: true })))

// "/rw/…" may write, "/ro/…" may not: the same handlers, as the dev server with and without ?write
const server = http.createServer((req, res) => {
  const [, mode, kind, ...rest] = req.url.split('/')
  const rel = relOf(rest.join('/')), write = mode === 'rw'
  if (kind === 'db') return handleDb(req, res, rel, { open, root: world.dir, write, readOnly: 'read-only here' })
  if (kind === 'data') return handleData(req, res, relOf(req.url.slice(`/${mode}/data/`.length)), { root: world.dir, write })
  res.statusCode = 404; res.end()
})

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (mode, method, ...args) => {
    const r = await fetch(`${base}/${mode}/db/${method}`, { method: 'POST', body: JSON.stringify(args) })
    return { status: r.status, body: await r.json() }
  }

  const loaded = await call('ro', 'load', [], [])
  assert.equal(loaded.status, 200)
  assert.ok(Object.values(loaded.body.result.data.entries).some(e => e.name === 'Mira Vell'), 'the world loads read-only')
  const { rev } = loaded.body.result
  const mira = Object.values(loaded.body.result.data.entries).find(e => e.name === 'Mira Vell')
  const change = { rev, upsert: [{ ...mira, body: 'Changed.', updated: new Date().toISOString() }], remove: [], relUpsert: [], relRemove: [] }

  const refused = await call('ro', 'save', change)
  assert.equal(refused.status, 400)
  assert.equal(refused.body.error, 'read-only here')
  const check = new WorldDb(world.dir, { readOnly: true })
  assert.equal(check.load().data.entries[mira.id].body, mira.body, 'a refused save changes nothing')
  check.close()
  assert.equal((await call('ro', 'history', mira.id)).status, 200, 'reading the history is allowed read-only')
  assert.equal((await call('ro', 'nonsense')).status, 400)
  console.log('ok   database: loads and reads read-only; a save is refused with the given message and changes nothing')

  const saved = await call('rw', 'save', change)
  assert.equal(saved.status, 200)
  assert.ok(saved.body.result > rev)
  assert.equal((await call('rw', 'load', [], [])).body.result.data.entries[mira.id].body, 'Changed.')
  console.log('ok   database: a writing request saves')

  const get = p => fetch(`${base}/ro/data/${p}`)
  assert.equal(await (await get('images/a%20b.png')).text(), 'picture')
  assert.deepEqual(await (await get('images/')).json(), ['a b.png'])
  assert.deepEqual(await (await get('nothing/')).json(), [])
  assert.equal((await get('images/none.png')).status, 404)
  assert.equal((await get('..%2F..%2Fsecret.txt')).status, 403, 'nothing outside the data folder')
  assert.equal((await fetch(`${base}/ro/data/images/new.png`, { method: 'PUT', body: 'x' })).status, 405)
  assert.equal((await fetch(`${base}/ro/data/images/a%20b.png`, { method: 'DELETE' })).status, 405)
  assert.ok(fs.existsSync(path.join(world.dir, 'images', 'a b.png')), 'a refused delete leaves the file')
  console.log('ok   files: read and listed read-only, nothing outside the folder; PUT and DELETE refused')

  assert.equal((await fetch(`${base}/rw/data/images/new.png`, { method: 'PUT', body: 'new' })).status, 200)
  assert.equal(fs.readFileSync(path.join(world.dir, 'images', 'new.png'), 'utf8'), 'new')
  assert.equal((await fetch(`${base}/rw/data/images/new.png`, { method: 'DELETE' })).status, 200)
  assert.ok(!fs.existsSync(path.join(world.dir, 'images', 'new.png')))
  console.log('ok   files: a writing request puts and deletes')
}

main().then(
  () => { server.close(); ro?.close(); rw?.close(); world.cleanUp() },
  e => { console.error(e); server.close(); ro?.close(); rw?.close(); world.cleanUp(); process.exit(1) },
)
