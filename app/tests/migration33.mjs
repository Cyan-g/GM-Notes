// Data version 33: parts and lines get ids, keeping every stored key. It imports app modules, so it runs bundled:
// npx rolldown tests/migration33.mjs --file <tmp>/m33.mjs --platform node && node <tmp>/m33.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/migrations.ts'

const d = {
  version: 32,
  meta: { rules: { active: 'a', presets: [{ id: 'a', name: '5e', values: { abilityIncrease: 'species' } }, { id: 'b', name: 'B', values: { abilityIncrease: 'background', bonusSpecies: 'on' } }] } },
  relations: [],
  entries: {
    warlock: { id: 'warlock', type: 'class', name: 'Warlock', fields: { speciesTraits: [
      { id: 'inv', name: 'Invocations', grants: [{ kind: 'skill', id: 'Arcana' }], spells: [{ spell: 'hex', how: 'long' }],
        choice: { kind: 'option', options: [{ id: 'tome', name: 'Pact of the Tome', choices: [{ kind: 'spell' }, { kind: 'spell', id: 'mine' }], grants: [{ kind: 'tool', id: 'x' }, { kind: 'tool', id: 'y' }] }] } },
    ] }, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' },
    wand: { id: 'wand', type: 'item', name: 'Wand', fields: { spells: [{ spell: 'web', how: 'charges' }, { spell: 'hold', how: 'long' }] }, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' },
    pc: { id: 'pc', type: 'pc', name: 'P', fields: { sheet: { inventory: [{ item: 'wand', qty: 1, used: [1] }, { item: 'rope', qty: 2, id: 'keep' }], treasury: [{ item: 'gem', qty: 3 }] } }, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' },
  },
}
assert.equal(upgrade(d), true)
assert.equal(d.version, 33)
// the old switch became the two it stood for, and is gone
assert.deepEqual(d.meta.rules.presets[0].values, { bonusBackground: 'off' })
assert.deepEqual(d.meta.rules.presets[1].values, { bonusSpecies: 'on' })
// parts: their place's label, so the keys picks were stored under stay the same; an own id stays
const t = d.entries.warlock.fields.speciesTraits[0]
assert.equal(t.grants[0].key, 'g0')
assert.equal(t.grants[0].id, 'Arcana')
assert.equal(t.spells[0].id, 's0')
const o = t.choice.options[0]
assert.deepEqual(o.choices.map(c => c.id), ['c0', 'mine'])
assert.deepEqual(o.grants.map(g => g.key), ['g0', 'g1'])
// an item's spells, and a line's spent use by that id
assert.deepEqual(d.entries.wand.fields.spells.map(x => x.id), ['s0', 's1'])
const s = d.entries.pc.fields.sheet
assert.deepEqual(s.inventory[0].used, ['s1'])
// every line has an id; one it had stays
assert.ok(s.inventory[0].id && s.treasury[0].id)
assert.equal(s.inventory[1].id, 'keep')
// run again: nothing more
assert.equal(upgrade(d), false)
console.log('migration 33: ok')
