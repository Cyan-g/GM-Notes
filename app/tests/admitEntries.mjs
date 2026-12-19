// Entries coming in from outside (src/data/admit.ts): an imported file, the GM's publish and another device's changes all
// take in the same. A damaged entry is turned away whole, a bad field is left out and said, and the seed world passes
// (only its leftover fields go); the device merge (src/devicesync/merge.ts) leaves a turned-away entry as it is here. npx jiti tests/admitEntries.mjs
import assert from 'node:assert/strict'
import seed from '../src/seed/world.json' with { type: 'json' }
import { admitEntry, admitEntries, leftOutText } from '../src/data/admit.ts'
import { planMerge, applyPlan } from '../src/devicesync/merge.ts'
import { TYPES } from '../src/model/schema.ts'

const at = '2026-11-01T10:00:00.000Z'
const entry = (id, type, name, fields = {}, more = {}) => ({ id, type, name, aliases: [], tags: [], fields, body: '', visibility: 'known', created: at, updated: at, ...more })

// what a world of this version holds comes in as it is: nothing turned away, no field the schema knows dropped (only
// leftovers the data check calls "left over?", as the seed's classes' old `class` pick)
const all = Object.values(seed.entries)
const took = admitEntries(all)
assert.equal(took.rejected.length, 0, `turned away: ${took.rejected.join(', ')}`)
const known = e => ({ ...e, fields: Object.fromEntries(Object.entries(e.fields).filter(([k]) => TYPES[e.type].fields.some(f => f.key === k))) })
assert.deepEqual(took.entries, all.map(known), 'a seed entry lost a part on its way in')

// a field of the wrong kind, and one this app doesn't know: left out and said; the rest stays; lists and text made sound
const npc = entry('brakka', 'npc', 'Brakka', { born: 'long ago', mystery: 1 }, { aliases: ['B', 3], body: undefined, visibility: 'odd' })
const a = admitEntry(npc)
assert.ok(a.entry)
assert.equal('born' in a.entry.fields, false)
assert.equal('mystery' in a.entry.fields, false)
assert.deepEqual(a.entry.aliases, ['B'])
assert.equal(a.entry.body, '')
assert.equal(a.entry.visibility, 'secret')
assert.ok(a.problems.length >= 2 && a.problems.every(p => !p.serious))
assert.equal(npc.fields.born, 'long ago', 'the entry sent is left as it was (a copy is taken)')
assert.match(leftOutText(a.problems), /Brakka › /)

// damaged: turned away whole
for (const bad of [entry('x', 'npc', ''), entry('y', 'nope', 'Y'), { id: 'z', name: 'Z' }, null, entry('pc1', 'pc', 'Pip', { sheet: 'broken' })]) {
  const r = admitEntry(bad)
  assert.equal(r.entry, null, JSON.stringify(bad))
  assert.ok(r.problems.some(p => p.serious))
}
const mixed = admitEntries([entry('ok', 'npc', 'Fine'), entry('x', 'npc', '')])
assert.deepEqual(mixed.entries.map(e => e.id), ['ok'])
assert.deepEqual(mixed.rejected, ['x'])

// another device's changes: a damaged entry isn't taken (the one here stays), a bad field is dropped
const d = { version: seed.dataVersion, meta: {}, entries: { brakka: entry('brakka', 'npc', 'Brakka', {}, { body: 'Here.' }) }, relations: [] }
const later = '2026-11-02T10:00:00.000Z'
const batch = { log: 'l', device: 'dev-b', upTo: 2, more: false, items: [
  { kind: 'entry', key: 'brakka', op: 'put', at: later, device: 'dev-b', value: entry('brakka', 'npc', '', {}, { body: 'Broken there.' }) },
  { kind: 'entry', key: 'mira', op: 'put', at: later, device: 'dev-b', value: entry('mira', 'npc', 'Mira', { born: 'long ago' }) },
] }
const plan = planMerge(d, batch, {}, '', admitEntry)
applyPlan(d, plan)
assert.equal(d.entries.brakka.body, 'Here.')
assert.equal(plan.origin['entry:brakka'], undefined, 'not marked as taken')
assert.ok(d.entries.mira && !('born' in d.entries.mira.fields))
assert.ok(plan.leftOut.some(p => p.serious) && plan.leftOut.some(p => !p.serious))
// without a check (the merge's own tests), everything is taken as sent
assert.equal(planMerge({ ...d, entries: {} }, batch, {}, '').putEntries.length, 2)

console.log('ok   admitEntries')
