// A small world for the tests that need a database (devicesync-log.cjs, devicesync-merge.mjs): the app's seed (what
// every new world starts with: SRD spells, items, classes) plus a few NPCs, a place and connections between them,
// written by the real database code (electron/db.cjs) into a folder in the system's temp folder.
// It starts with an empty change log of its own, like a copy of a world taken to another device.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { WorldDb } = require('../electron/db.cjs')
const seed = require('../src/seed/world.json')

const at = '2026-11-01T10:00:00.000Z'
const entry = (id, type, name, body = '', fields = {}) => ({ id, type, name, aliases: [], tags: [], fields, body, visibility: 'known', created: at, updated: at })
const NPCS = ['Brakka Stonehand', 'Mira Vell', 'Old Tobin', 'Sister Ysolde', 'Captain Harl', 'Fenwick the Grey']
const slug = s => s.toLowerCase().replace(/[^a-z]+/g, '-')

/** The world as the app holds it in memory: the seed plus the test's own entries and connections. */
function fixtureData() {
  const entries = structuredClone(seed.entries)
  for (const n of NPCS) entries[slug(n)] = entry(slug(n), 'npc', n, `${n} is someone the party met.`)
  entries.millbrook = entry('millbrook', 'place', 'Millbrook', 'A village by the river.')
  const ids = NPCS.map(slug)
  const rel = (id, a, kind, b) => ({ id, a, b, kind, visibility: 'known' })
  const relations = [
    ...ids.map((id, i) => rel(`rel-home-${i}`, id, 'lives-in', 'millbrook')),
    rel('rel-ally-1', ids[3], 'ally', ids[4]), rel('rel-rival-1', ids[3], 'rival', ids[5]), rel('rel-ally-2', ids[4], 'ally', ids[5]),
  ]
  return { version: seed.dataVersion, meta: structuredClone(seed.meta), entries, relations }
}

/**
 * A new fixture world in a new temp folder (its name starts with `prefix`). Returns the folder, the number of entries,
 * and `cleanUp()`, which removes the folder (close every database opened in it first).
 */
function makeWorld(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  const d = fixtureData()
  const types = [...new Set(Object.values(d.entries).map(e => e.type))]
  const kinds = [...new Set(d.relations.map(r => r.kind))]
  const w = new WorldDb(dir, { device: 'fixture' })
  try { w.create(d, types, kinds); w.startOwnLog() } finally { w.close() }
  return { dir, entries: Object.keys(d.entries).length, cleanUp: () => fs.rmSync(dir, { recursive: true, force: true }) }
}

module.exports = { makeWorld }
