// A player's own entries when their DM's publish comes in (src/sync/takeIn.ts, used by sync/follow.ts): one with the id
// of a newly shared entry is adopted when it's the same, else moved aside and kept; adopted ones stay when unshared.
// npx jiti tests/followAdopt.mjs
import assert from 'node:assert/strict'
import { makeRoomForShared, releaseAdopted } from '../src/sync/takeIn.ts'

const at = '2026-11-01T10:00:00.000Z', later = '2026-11-20T10:00:00.000Z'
const entry = (id, type, name, body = '', updated = at) => ({ id, type, name, aliases: [], tags: [], fields: {}, body, visibility: 'known', created: at, updated })
const world = () => ({
  version: 33, meta: {},
  entries: Object.fromEntries([
    entry('fireball', 'spell', 'Fireball', 'A bright streak.'),
    entry('brakka', 'npc', 'Brakka', 'My Brakka: the smith I made up.'),
    entry('tobin', 'npc', 'Tobin', 'My Tobin.'),
    entry('tobin-own', 'npc', 'Tobin (older)', 'Moved aside once already.'),
    entry('harl', 'npc', 'Captain Harl', 'As the DM shared him last time.'),
    entry('dm-note', 'note', 'Rumours', 'Shared by the DM: [[brakka]] is looking for work.'),
    entry('my-notes', 'note', 'My notes', 'Met [[brakka]] at the inn, with [[brakka|the dwarf]].'),
    entry('pip', 'pc', 'Pip'),
  ].map(e => [e.id, e])),
  relations: [{ id: 'r-pip-brakka', a: 'pip', b: 'brakka', kind: 'ally', visibility: 'known' }],
})
const shared = [
  entry('fireball', 'spell', 'Fireball', 'A bright streak.', later),
  entry('brakka', 'npc', 'Brakka', "The DM's Brakka: a mercenary.", later),
  entry('tobin', 'npc', 'Tobin', "The DM's Tobin.", later),
  entry('harl', 'npc', 'Captain Harl', 'Changed by the DM since.', later),
]
const name = id => ({ brakka: 'Brakka' })[id] ?? id

const d = world(), oldIds = new Set(['harl', 'dm-note']), adopted = new Set()
const moved = makeRoomForShared(d, shared, oldIds, adopted, name)

// the same content (only the dates differ): adopted, not moved
assert.ok(adopted.has('fireball') && d.entries.fireball.body === 'A bright streak.')
assert.ok(!moved.has('fireball'))
// the player's own with the shared id: kept under a new id, next to a free one
assert.deepEqual([...moved], [['brakka', 'brakka-own'], ['tobin', 'tobin-own-2']])
assert.equal(d.entries['brakka-own'].body, 'My Brakka: the smith I made up.')
assert.equal(d.entries['brakka-own'].id, 'brakka-own')
assert.equal(d.entries['tobin-own'].name, 'Tobin (older)', 'the one moved earlier stays')
assert.equal(d.entries['tobin-own-2'].body, 'My Tobin.')
assert.ok(!d.entries.brakka && !d.entries.tobin, 'the ids are free for the shared entries')
assert.ok(!adopted.has('brakka') && !adopted.has('tobin'))
// the player's own links and connections follow their entry; the DM's shared text keeps pointing at the DM's
assert.equal(d.entries['my-notes'].body, 'Met [[brakka-own]] at the inn, with [[brakka-own|the dwarf]].')
assert.equal(d.relations[0].b, 'brakka-own')
assert.equal(d.entries['dm-note'].body, 'Shared by the DM: [[brakka]] is looking for work.')
// one already followed is the shared copy: left for the update to overwrite
assert.equal(d.entries.harl.body, 'As the DM shared him last time.')
assert.ok(!moved.has('harl') && !adopted.has('harl'))
console.log('followAdopt (taking in): ok')

// the DM stops sharing: an adopted entry stays the player's; a shared one that was never theirs goes
{
  const oldIds = new Set(['fireball', 'mage-armor', 'harl', 'gone-npc']), adopted = new Set(['fireball', 'mage-armor'])
  releaseAdopted(oldIds, new Set(['harl', 'mage-armor']), adopted)
  assert.deepEqual([...oldIds].sort(), ['gone-npc', 'harl', 'mage-armor'], 'fireball is no longer removed as unshared')
  assert.deepEqual([...adopted], ['mage-armor'], 'still shared: still adopted')
}
console.log('followAdopt (unsharing): ok')
