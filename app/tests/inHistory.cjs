// Which pictures and files an earlier or deleted version still uses (shared/worldLogic.js inHistory), for the Data page's
// unused pictures and files (src/data/unusedFiles.ts). A small world in a temp folder, removed at the end.
const assert = require('node:assert')
const { WorldDb } = require('../electron/db.cjs')
const { makeWorld } = require('./fixtureWorld.cjs')
const world = makeWorld('gm-inhistory-test-')
const w = new WorldDb(world.dir, { device: 'dev-A' })
process.on('exit', () => { w.close(); world.cleanUp() })

let { data: d, rev } = w.load()
const [a, b] = Object.values(d.entries).filter(x => x.type === 'npc')
const now = () => new Date().toISOString()
// a's old version has a picture and a link in its text with a space in the name; then both are replaced
rev = w.save({ rev, upsert: [{ ...a, image: 'images/old face.png', body: 'See [the map](files/old%20map.pdf).', updated: now() }] })
rev = w.save({ rev, upsert: [{ ...a, image: 'images/new.png', body: '', updated: now() }], keep: [a.id] })
// b is deleted with its picture
rev = w.save({ rev, upsert: [{ ...b, image: 'images/gone.png', updated: now() }], keep: [b.id] })
rev = w.save({ rev, remove: [b.id] })

const found = w.inHistory(['images/old face.png', 'files/old map.pdf', 'images/gone.png', 'images/never.png', 'images/new.png'])
assert.deepEqual(found, ['images/old face.png', 'files/old map.pdf', 'images/gone.png'])
assert.deepEqual(w.inHistory([]), [])
// another letter case still counts (Windows finds the file either way)
assert.deepEqual(w.inHistory(['images/OLD FACE.png', 'IMAGES/gone.PNG']), ['images/OLD FACE.png', 'IMAGES/gone.PNG'])
console.log('ok   earlier and deleted versions keep their pictures and files; the current one and unknown ones are not listed')
