// Data version 42: an NPC's or creature's stats become one full stat block per rule preset (fields.stats): the 5e
// block written out (SRD monster and base creature under it) under "standard", each short block under its preset
// with movement as speed and attacks as actions, the creature's type in its blocks. npx jiti tests/migration42.mjs
import assert from 'node:assert/strict'
import { upgrade, upgradeEntries, splitAttacks42 } from '../src/data/migrations.ts'

const SRD = { aboleth: { size: 'Large', creatureType: 'aberration', ac: 17, hp: 150, cr: '10', abilities: { str: 21, dex: 9, con: 15, int: 18, wis: 15, cha: 18 } } }
const srd = name => SRD[name.toLowerCase()]
const entry = (id, type, fields) => ({ id, type, name: id, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const SD = 'p-sd'
const world = (entries, presets) => ({
  version: 41, relations: [], entries: Object.fromEntries(entries.map(e => [e.id, e])),
  meta: { rules: { presets: presets ?? [{ id: 'standard', name: '5e', values: {} }, { id: SD, name: 'Shadowdark', values: { statblocks: 'short' } }, { id: 'p-other', name: 'Imported SD', values: { statblocks: 'short' } }] } },
})

// an SRD pointer, a based NPC, a short block, both, the type
const d = world([
  entry('abo', 'creature', { creatureType: 'Aberration', statblock: { srd: 'Aboleth', hp: 160 } }),
  entry('npc', 'npc', { statblock: { base: 'abo', name: 'x', ac: 12 } }),
  entry('arch', 'creature', { creatureType: 'Celestial', shortStats: { [SD]: { level: 12, ac: 18, hp: 54, movement: 'double near (fly)', attacks: '3 flaming sword +8 (2d10) and 1 shout +6 (1d4), or 1 smite +5 (1d6)', mods: { str: 4 }, noMorale: true, description: 'Winged.' } } }),
  entry('both', 'creature', { statblock: { srd: 'aboleth' }, shortStats: { [SD]: { ac: 16, attacks: 'tentacle' } } }),
  entry('typed', 'creature', { creatureType: 'Beast' }),
  entry('lost', 'creature', { statblock: { srd: 'Nothing Here' } }),
  entry('plain', 'npc', {}),
])
assert.equal(upgrade(d, srd), true)
assert.ok(d.version >= 42)
const s = id => d.entries[id].fields.stats
// (44 then writes a type as the type list's option: "aberration" → "Aberration")
const ABO = { ...SRD.aboleth, creatureType: 'Aberration' }
assert.deepEqual(s('abo'), { standard: { ...ABO, hp: 160 } })
assert.equal(d.entries.abo.fields.statblock, undefined)
assert.equal(d.entries.abo.fields.creatureType, undefined)
assert.deepEqual(s('npc').standard, { ...ABO, hp: 160, name: 'x', ac: 12 }, 'based on a creature: its stats written in, own on top')
assert.deepEqual(s('arch'), { [SD]: {
  level: 12, ac: 18, hp: 54, mods: { str: 4 }, noMorale: true, description: 'Winged.', speed: 'double near (fly)', creatureType: 'Celestial',
  actions: [{ name: '3 flaming sword', text: '+8 (2d10)' }, { name: '1 shout', text: '+6 (1d4), or 1 smite +5 (1d6)' }],
} })
assert.deepEqual(Object.keys(s('both')).sort(), [SD, 'standard'])
assert.deepEqual(s('both')[SD], { ac: 16, actions: [{ name: 'tentacle', text: '' }] })
assert.equal(s('both').standard.cr, '10')
assert.deepEqual(s('typed'), { standard: { creatureType: 'Beast' } }, 'a type alone is kept')
assert.match(s('lost').standard.description, /Nothing Here/)
assert.equal(s('plain'), undefined)

// no SRD monsters to hand: refused rather than lost
assert.throws(() => upgrade(world([entry('a', 'creature', { statblock: { srd: 'Aboleth' } })])), /SRD/)
// nothing to look up: fine without them
assert.equal(upgrade(world([entry('a', 'creature', { statblock: { ac: 3 } })])), true)

// a world whose first preset plays Shadowdark: the 5e block goes to the first 5e one
const w = world([entry('a', 'creature', { statblock: { ac: 3 } })], [{ id: 'sd', name: 'SD', values: { statblocks: 'short' } }, { id: 'five', name: '5e', values: {} }])
upgrade(w)
assert.deepEqual(w.entries.a.fields.stats, { five: { ac: 3 } })

// a file's entries
const u = upgradeEntries([entry('a', 'creature', { statblock: { srd: 'Aboleth' } })], 41, undefined, [], srd)
assert.equal(u.entries[0].fields.stats.standard.cr, '10')

assert.deepEqual(splitAttacks42('2 claw +3 (1d6, poison) and 1 bite +2 (1d4)'), [{ name: '2 claw', text: '+3 (1d6, poison)' }, { name: '1 bite', text: '+2 (1d4)' }])
console.log('migration42 ok')
