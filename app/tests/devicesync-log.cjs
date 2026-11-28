// Tests the change log (sync step 1) on a small world built for the test (fixtureWorld.cjs) in a temp folder, which is
// removed at the end. npx jiti tests/devicesync-log.cjs
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert')
const { WorldDb } = require('../electron/db.cjs')
const { makeWorld } = require('./fixtureWorld.cjs')
const world = makeWorld('gm-log-test-'), tmp = world.dir
const backup = path.join(tmp, 'backups', 'before-the-test.sqlite')
let w = new WorldDb(tmp, { device: 'dev-A' }), r
process.on('exit', () => { w.close(); r?.close(); world.cleanUp() })
const ok = (name, f) => { f(); console.log('ok  ', name) }

const s0 = w.logState()
ok('a new copy of a world has a log ID and an empty log', () => { assert.ok(s0.log); assert.equal(s0.seq, 0) })
w.copyTo(backup)

let { data: d, rev } = w.load()
const e = structuredClone(Object.values(d.entries).find(x => x.type === 'npc'))
e.body += '\n\nLog test.'; e.updated = new Date().toISOString()
const rel = d.relations[0]
const meta = { ...d.meta, today: { ...(d.meta.today ?? {}), day: 99 }, theme: { preset: 'dungeon' } }
rev = w.save({ rev, upsert: [e], relUpsert: [{ ...rel, note: 'log test' }], meta, play: { tracker: { round: 3 }, follow: d.follow ?? null } })
ok('one save: the entry, the relation and meta.today, not the theme or follow', () => {
  const l = w.changesSince(0)
  assert.deepEqual(l.map(x => `${x.kind}:${x.key}:${x.op}`).sort(), [`entry:${e.id}:put`, `relation:${rel.id}:put`, 'setting:meta.today:put', 'setting:tracker:put'].sort())
  assert.ok(l.every(x => x.device === 'dev-A'))
})

const before = w.logState().seq
rev = w.save({ rev, upsert: [{ ...e, body: e.body + ' Again.' }], meta })
ok('the same entry again: still one line, with a higher number; unchanged meta not logged', () => {
  const l = w.changesSince(0)
  assert.equal(l.filter(x => x.key === e.id).length, 1)
  assert.ok(l.find(x => x.key === e.id).seq > before)
  assert.deepEqual(w.changesSince(before).map(x => x.key), [e.id])
})

const victim = Object.values(d.entries).find(x => x.type === 'item' && !d.relations.some(r => r.a === x.id || r.b === x.id))
rev = w.save({ rev, remove: [victim.id], relRemove: [rel.id] })
ok('deletions are logged as deletes', () => {
  const l = w.changesSince(0)
  assert.equal(l.find(x => x.key === victim.id).op, 'delete')
  assert.equal(l.find(x => x.key === rel.id).op, 'delete')
})

rev = w.save({ rev, upsert: [{ ...e, name: e.name + ' (B)' }], origin: { [`entry:${e.id}`]: { device: 'dev-B', at: '2026-11-22T10:00:00.000Z' } } })
ok('a change from another device keeps its device and time', () => {
  const x = w.changesSince(0).find(x => x.key === e.id)
  assert.equal(x.device, 'dev-B'); assert.equal(x.at, '2026-11-22T10:00:00.000Z')
})

w.logFile('images/abc.png', 'put'); w.logFile('backups/x.sqlite', 'put'); w.logFile('images/sub/x.png', 'put')
ok('pictures are logged, backups and sub-folders are not', () => {
  const files = w.changesSince(0).filter(x => x.kind === 'file').map(x => x.key)
  assert.deepEqual(files, ['images/abc.png'])
})

// going back to the backup made at the start, as main.cjs does it (db:restore)
const fresh = { ...e, id: 'log-test-new', name: 'Made after the backup' }
rev = w.save({ rev, upsert: [fresh], relUpsert: [{ id: 'log-test-rel', a: fresh.id, b: e.id, kind: 'ally', visibility: 'known' }] })
const id1 = w.logState().log, had = w.ids()
w.close()
fs.copyFileSync(backup, path.join(tmp, 'dndesk.sqlite'))
w = new WorldDb(tmp, { device: 'dev-A' })
w.newLog(); w.logRestored(had)
ok('a restore gives the log a new ID', () => assert.notEqual(w.logState().log, id1))
ok('…and logs the restored world as changed now on this device, so it spreads to the others', () => {
  const l = w.changesSince(0), op = key => l.find(x => x.key === key)?.op
  assert.equal(op(victim.id), 'put', 'an entry deleted after the backup comes back')
  assert.equal(op(rel.id), 'put', 'so does a deleted connection')
  assert.equal(op(e.id), 'put', 'an entry changed after the backup is sent as it was')
  assert.equal(op(fresh.id), 'delete', 'an entry made after the backup goes')
  assert.equal(op('log-test-rel'), 'delete', 'so does its connection')
  assert.equal(l.filter(x => x.kind === 'entry' && x.op === 'put').length, world.entries)
  assert.ok(l.some(x => x.key === 'meta.today') && !l.some(x => x.key === 'meta.theme'), 'shared settings, not the look')
  assert.ok(l.every(x => x.device === 'dev-A' && x.at === l[0].at), 'all by this device, at one time')
})

ok('the world still loads and checks out', () => { assert.equal(w.integrity(), 'ok'); assert.equal(Object.keys(w.load().data.entries).length, world.entries) })
w.close()
r = new WorldDb(tmp, { readOnly: true })
ok('a read-only copy reads the log too', () => assert.ok(r.changesSince(0).length >= 6))
console.log('all passed')
