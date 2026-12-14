// The world database's rules (shared/worldLogic.js) run the same through the synchronous runner (the desktop) and the
// asynchronous one (Android's native SQLite plugin answers asynchronously): two copies of the same fixture world get
// the same saves, one through each, and must end up with the same data, history, change log and conflict answer.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
const require = createRequire(import.meta.url)
const { makeWorld } = require('./fixtureWorld.cjs')
const { WorldDb, FILE } = require('../electron/db.cjs')
const keys = require('../electron/syncKeys.json')
const { createLogic, runAsync } = await import('../shared/worldLogic.js')

const A = makeWorld('gm-async-a-'), B = makeWorld('gm-async-b-')
let sync, raw
try {
  sync = new WorldDb(A.dir, { device: 'dev' })
  const L = createLogic(keys, () => 'log-id')
  raw = new DatabaseSync(join(B.dir, FILE))
  const cache = new Map()
  // statements answered a tick later, as a plugin would
  const step = async ([kind, sql, params]) => {
    await new Promise(r => setTimeout(r, 0))
    if (kind === 'exec') return raw.exec(sql)
    let s = cache.get(sql); if (!s) cache.set(sql, s = raw.prepare(sql))
    return s[kind](...params)
  }
  const ctx = { device: 'dev', readOnly: false }

  const at = '2026-12-01T09:00:00.000Z'
  const mira = { id: 'mira-vell', type: 'npc', name: 'Mira Vell (changed)', aliases: [], tags: [], fields: {}, body: 'Changed.', visibility: 'known', created: at, updated: at }
  const changes = rev => ({ rev, upsert: [mira], remove: ['old-tobin'], relUpsert: [], relRemove: ['rel-ally-1'], meta: { title: 'Fixture' }, play: { tracker: { round: 2 } } })

  const rev0 = sync.load()
  assert.deepEqual(await runAsync(L.load(), step), rev0, 'the same world loaded')
  const r1 = sync.save(changes(rev0.rev)), r2 = await runAsync(L.save(ctx, changes(rev0.rev)), step)
  assert.equal(r2, r1, 'new revision')
  assert.deepEqual((await runAsync(L.load(), step)), sync.load(), 'world after the save')
  const noTimes = l => l.map(({ saved, ...x }) => x)   // the two saves were a moment apart
  assert.deepEqual(noTimes(await runAsync(L.history('mira-vell'), step)), noTimes(sync.history('mira-vell')), 'history of a changed entry')
  assert.deepEqual(noTimes(await runAsync(L.deleted(), step)), noTimes(sync.deleted()), 'deleted entries')
  const a = sync.changeBatch(0, 1e6), b = await runAsync(L.changeBatch(ctx, 0, 1e6), step)
  // the two saves were a moment apart: compare everything but the times
  const strip = ({ log, ...x }) => ({ ...x, items: x.items.map(({ at, ...i }) => i) })   // each world has its own log ID
  assert.deepEqual(strip(b), strip(a), 'the change log after the save')
  // the batch says the world's data version: a device at another version takes nothing from it (devicesync/devices.ts)
  assert.equal(a.version, sync.load().data.version ?? 1, 'the batch carries the data version')
  assert.deepEqual(await runAsync(L.ids(), step), sync.ids(), 'ids')

  // a save based on an old revision is refused the same way, and nothing is written
  let err1, err2
  try { sync.save(changes(rev0.rev)) } catch (e) { err1 = e }
  try { await runAsync(L.save(ctx, changes(rev0.rev)), step) } catch (e) { err2 = e }
  assert.ok(err1?.conflict && err2?.conflict, 'both refuse a save over a newer revision')
  assert.equal(err2.message, err1.message)
  assert.equal(await runAsync(L.setting('rev'), step), sync.setting('rev'), 'revision unchanged by the refused save')

  // a failure in the middle rolls everything back: an entry with no name breaks the table's rule
  const bad = rev => ({ rev, upsert: [{ ...mira, id: 'fine-one', name: 'Fine' }, { ...mira, id: 'bad-one', name: ' ' }], remove: [], relUpsert: [], relRemove: [] })
  const rev = sync.setting('rev')
  assert.throws(() => sync.save(bad(rev)))
  await assert.rejects(runAsync(L.save(ctx, bad(rev)), step))
  assert.equal(sync.load().data.entries['fine-one'], undefined, 'desktop rolled back')
  assert.equal((await runAsync(L.load(), step)).data.entries['fine-one'], undefined, 'async rolled back')
  console.log('ok')
} finally { sync?.close(); raw?.close(); A.cleanUp(); B.cleanUp() }
