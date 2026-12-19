// Data version 44, creatures and NPCs: a block's morale immunity is its noMorale switch (a trait saying so turns it
// on; a trait saying only that goes), its condition immunities are condition ids (by name in the block's preset, an
// unknown word kept), its creature type the type list's option id with its tags. npx jiti tests/migration44creatures.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'

const entry = (id, type, stats) => ({ id, type, name: id, fields: { stats }, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const SD = 'p-sd'
// a preset with its own conditions: "Poisoned" renamed "Envenomed", and one of its own
const conditions = JSON.stringify([{ id: 'Poisoned', name: 'Envenomed', text: '' }, { id: 'Hexed', name: 'Hexed', text: '' }, { id: 'Exhaustion', name: 'Exhaustion', text: '' }])
const d = {
  version: 43, relations: [],
  meta: {
    rules: { presets: [{ id: 'standard', name: '5e', values: {} }, { id: SD, name: 'Shadowdark', values: { statblocks: 'short', conditions } }] },
    // the type list with an option of the world's own, and Beast renamed
    lists: { 'creature.creatureType': [{ id: 'Beast', label: 'Animal' }, { id: 'Humanoid', label: 'Humanoid' }, { id: 'Ooze', label: 'Ooze' }] },
  },
  entries: Object.fromEntries([
    entry('gob', 'creature', {
      standard: { creatureType: 'humanoid (goblinoid)', conditionImmunities: 'charmed, Frightened and poisoned; Sleepy' },
      [SD]: { creatureType: 'Humanoid', traits: [{ name: 'Immune to morale checks', text: '' }, { name: 'Keen', text: 'Sees well.' }] },
    }),
    entry('wolf', 'creature', { standard: { creatureType: 'animal' }, [SD]: { creatureType: 'Beast', conditionImmunities: 'Envenomed, hexed', traits: [{ name: 'Undead', text: 'It is immune to morale checks and never sleeps.' }] } }),
    entry('odd', 'npc', { standard: { creatureType: 'Swarm of Tiny Beasts', conditionImmunities: ['Poisoned'] }, [SD]: { traits: [{ name: 'Mindless', text: 'Immune to morale checks.' }] } }),
    entry('none', 'creature', { standard: { creatureType: ' ', conditionImmunities: ' , ' } }),
    ['plain', { id: 'plain', type: 'npc', name: 'plain', fields: {}, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' }],
  ].map(e => (Array.isArray(e) ? e : [e.id, e]))),
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 44)
const s = id => d.entries[id].fields.stats

// condition immunities: ids, matched in the block's own preset; an unknown word kept as typed
assert.deepEqual(s('gob').standard.conditionImmunities, ['Charmed', 'Frightened', 'Poisoned', 'Sleepy'])
assert.deepEqual(s('wolf')[SD].conditionImmunities, ['Poisoned', 'Hexed'], 'a renamed and an own condition of the preset')
assert.deepEqual(s('odd').standard.conditionImmunities, ['Poisoned'], 'already ids: left alone')
assert.equal(s('none')?.standard?.conditionImmunities, undefined, 'emptied (and the empty block dropped by the items part)')

// the type: the list's option id (by id or label), tags kept; one the list lacks keeps its words
assert.equal(s('gob').standard.creatureType, 'Humanoid (goblinoid)')
assert.equal(s('gob')[SD].creatureType, 'Humanoid')
assert.equal(s('wolf').standard.creatureType, 'Beast', 'by its label')
assert.equal(s('wolf')[SD].creatureType, 'Beast')
assert.equal(s('odd').standard.creatureType, 'Swarm of Tiny Beasts')
assert.equal(s('none')?.standard?.creatureType, undefined)

// morale: the switch; a trait that only said so goes, one that says more stays
assert.equal(s('gob')[SD].noMorale, true)
assert.deepEqual(s('gob')[SD].traits, [{ name: 'Keen', text: 'Sees well.' }])
assert.equal(s('wolf')[SD].noMorale, true)
assert.equal(s('wolf')[SD].traits.length, 1)
assert.equal(s('odd')[SD].noMorale, true)
assert.equal(s('odd')[SD].traits.length, 1, 'its name says more')
assert.equal(s('gob').standard.noMorale, undefined)
assert.equal(d.entries.plain.fields.stats, undefined)
console.log('migration 44 (creatures): ok')
